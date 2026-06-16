/// <reference types="chrome" />

type ContentMsg =
  | { type: 'SHOW_BREAK'; breakMinutes: number }
  | { type: 'HIDE_BREAK' };

const OVERLAY_ID = 'rest-timer-cat-overlay';
const DIALOG_ID  = 'rest-timer-confirm-dialog';
const STYLE_ID   = 'rest-timer-styles';

let countdownInterval: ReturnType<typeof setInterval> | null = null;

// ── Audio manager ────────────────────────────────────────────────────────────

let isMuted = false;
let purrAudio: HTMLAudioElement | null = null;

chrome.storage.local.get('soundMuted', (r) => { isMuted = !!(r['soundMuted']); });
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;

  if (changes['soundMuted']) {
    isMuted = !!(changes['soundMuted'].newValue);
    if (isMuted) stopPurr(); else resumePurr();
  }

  if (changes['timerState']) {
    syncOverlayWithState(changes['timerState'].newValue as StoredTimerState | undefined);
  }
});

function playSound(file: string, opts?: { volume?: number; loop?: boolean }): HTMLAudioElement | null {
  if (isMuted) return null;
  const audio = new Audio(chrome.runtime.getURL(`sounds/${file}`));
  audio.volume  = opts?.volume ?? 0.75;
  audio.loop    = opts?.loop   ?? false;
  audio.play().catch(() => {}); // silently skip if file missing
  return audio;
}

function startPurr(): void {
  if (purrAudio) return;
  purrAudio = playSound('purr.mp3', { volume: 0.35, loop: true });
}

function stopPurr(): void {
  if (!purrAudio) return;
  purrAudio.pause();
  purrAudio.currentTime = 0;
  purrAudio = null;
}

function resumePurr(): void {
  if (purrAudio) { purrAudio.play().catch(() => {}); }
}

// ── Global styles (keyframes cannot go in inline style) ──────────────────────

// ── Countdown helpers ────────────────────────────────────────────────────────

// Scoped to overlay to avoid ID collisions with host page elements.
function overlayQuery<T extends Element>(selector: string): T | null {
  return document.getElementById(OVERLAY_ID)?.querySelector<T>(selector) ?? null;
}

function setCountdownDisplay(seconds: number): void {
  const el = overlayQuery<HTMLElement>('#rt-countdown');
  if (el) el.textContent = fmt(seconds);
}

function stopCountdown(): void {
  if (countdownInterval) { clearInterval(countdownInterval); countdownInterval = null; }
}

// Drive countdown from startedAt epoch so it always matches the background.
function startCountdown(checkpointSeconds: number, startedAt: number): void {
  stopCountdown();

  const tick = () => {
    const elapsed   = Math.floor((Date.now() - startedAt) / 1000);
    const remaining = Math.max(0, checkpointSeconds - elapsed);
    setCountdownDisplay(remaining);
    if (remaining === 0) stopCountdown();
  };

  tick();
  countdownInterval = setInterval(tick, 500);
}

function setPausedBadge(paused: boolean): void {
  const overlay = document.getElementById(OVERLAY_ID);
  if (!overlay) return;

  const countdown = overlay.querySelector<HTMLElement>('#rt-countdown');
  if (countdown) countdown.style.opacity = paused ? '0.45' : '1';

  const existing = overlay.querySelector<HTMLElement>('#rt-paused-badge');
  if (paused && !existing) {
    const badge = document.createElement('div');
    badge.id = 'rt-paused-badge';
    badge.textContent = '⏸ 已暫停';
    badge.style.cssText = `
      font-size: 13px; font-weight: 600; letter-spacing: 0.1em;
      color: rgba(255,255,255,0.5); margin-top: 8px;
      text-transform: uppercase;
    `;
    countdown?.insertAdjacentElement('afterend', badge);
  } else if (!paused && existing) {
    existing.remove();
  }
}

// Single source of truth for overlay↔storage sync.
function syncOverlayWithState(state: StoredTimerState | undefined): void {
  if (!state) return;

  const overlay = document.getElementById(OVERLAY_ID);

  if (state.phase !== 'break') {
    if (overlay) hideBreak();
    return;
  }

  if (!overlay) return;

  if (state.status === 'paused') {
    stopCountdown();
    setCountdownDisplay(state.remainingSeconds);
    setPausedBadge(true);
    purrAudio?.pause();
  } else if (state.status === 'running' && state.startedAt != null) {
    setPausedBadge(false);                                        // 立刻清除 badge
    startCountdown(state.remainingSeconds, state.startedAt);      // 從 checkpoint 恢復計時
    purrAudio?.play().catch(() => {});
  }
}

// ── Styles ───────────────────────────────────────────────────────────────────

function injectStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    @keyframes rt-bounce-out {
      0%   { transform: translateY(0)    scale(1); }
      20%  { transform: translateY(-40px) scale(1.05); }
      40%  { transform: translateY(0)    scale(0.95); }
      55%  { transform: translateY(-20px) scale(1.02); }
      70%  { transform: translateY(0)    scale(0.98); }
      85%  { transform: translateY(-8px) scale(1.01); }
      100% { transform: translateY(0)    scale(1); }
    }
    @keyframes rt-dialog-in {
      from { opacity: 0; transform: scale(0.88) translateY(12px); }
      to   { opacity: 1; transform: scale(1)    translateY(0); }
    }
    @keyframes rt-dialog-out {
      from { opacity: 1; transform: scale(1)    translateY(0); }
      to   { opacity: 0; transform: scale(0.92) translateY(8px); }
    }
    #${OVERLAY_ID} * { box-sizing: border-box; }
  `;
  document.head?.appendChild(style) ?? document.documentElement.appendChild(style);
}

// ── Utilities ────────────────────────────────────────────────────────────────

function fmt(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

// ── Confirmation dialog (4-step gauntlet) ────────────────────────────────────

interface DialogStep {
  emoji:    string;
  title:    string;
  body:     string;
  left:     { label: string; sub: string; color: string; action: 'bounce' | 'stay' };
  right:    { label: string; sub: string };
}

const DIALOG_STEPS: DialogStep[] = [
  {
    emoji: '🐱',
    title: '是否想讓牠離開？',
    body:  '牠只是想陪你好好休息<br>再等一下下嘛 ˊ_>ˋ',
    left:  { label: '讓牠再跳', sub: '跳走再回來',   color: '#f97316', action: 'bounce' },
    right: { label: '好，讓牠走', sub: '結束休息' },
  },
  {
    emoji: '🥺',
    title: '真的要讓牠走嗎？',
    body:  '牠都快哭了...<br>再陪牠一下嘛',
    left:  { label: '不忍心，留下', sub: '繼續休息', color: '#06b6d4', action: 'stay' },
    right: { label: '狠心離開',    sub: '繼續下一關' },
  },
  {
    emoji: '😿',
    title: '你有想過牠的感受嗎',
    body:  '牠特地從貓貓宇宙趕來<br>就是為了陪你休息的',
    left:  { label: '好啦好啦留下', sub: '繼續休息', color: '#a855f7', action: 'stay' },
    right: { label: '我很無情',     sub: '還是要走' },
  },
  {
    emoji: '🙀',
    title: '最後的最後！',
    body:  '確定真的要關閉嗎？<br>這次是真的最後一次了',
    left:  { label: '後悔了，不走', sub: '繼續休息', color: '#22c55e', action: 'stay' },
    right: { label: '確定，關閉',   sub: '結束休息' },
  },
];

const BTN_BASE = `
  flex: 1; padding: 12px 8px; border-radius: 12px;
  font-size: 13px; font-weight: 700; cursor: pointer;
  line-height: 1.35; transition: background 0.15s;
`;

function renderStep(step: DialogStep): string {
  return `
    <div id="rt-dialog-box" style="
      background: #1a1a2e;
      border: 1px solid rgba(255,255,255,0.12);
      border-radius: 24px;
      padding: 36px 32px 28px;
      width: 320px;
      text-align: center;
      color: #fff;
      animation: rt-dialog-in 0.28s cubic-bezier(0.34,1.56,0.64,1) both;
    ">
      <div style="font-size: 52px; line-height: 1; margin-bottom: 16px;">${step.emoji}</div>
      <h2 style="font-size: 18px; font-weight: 700; margin: 0 0 8px;">${step.title}</h2>
      <p style="font-size: 13px; color: rgba(255,255,255,0.45); margin: 0 0 28px; line-height: 1.6;">${step.body}</p>
      <div style="display: flex; gap: 10px;">
        <button id="rt-btn-left" style="${BTN_BASE}
          background: ${step.left.color}26;
          border: 1.5px solid ${step.left.color}80;
          color: ${step.left.color};">
          ${step.left.label}<br>
          <span style="font-size:11px;font-weight:400;opacity:0.7">${step.left.sub}</span>
        </button>
        <button id="rt-btn-right" style="${BTN_BASE}
          background: rgba(255,255,255,0.08);
          border: 1.5px solid rgba(255,255,255,0.2);
          color: rgba(255,255,255,0.8);">
          ${step.right.label}<br>
          <span style="font-size:11px;font-weight:400;opacity:0.7">${step.right.sub}</span>
        </button>
      </div>
    </div>
  `;
}

function createBackdrop(): HTMLElement {
  const el = document.createElement('div');
  el.id = DIALOG_ID;
  el.style.cssText = `
    all: initial;
    position: fixed !important;
    inset: 0 !important;
    z-index: 2147483647 !important;
    display: flex !important;
    align-items: center !important;
    justify-content: center !important;
    background: rgba(0,0,0,0.55) !important;
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif !important;
  `;
  return el;
}

function bounceVideo(): void {
  const video = document.getElementById('rt-cat-video') as HTMLVideoElement | null;
  if (!video) return;
  video.style.animation = 'rt-bounce-out 0.75s ease both';
  video.addEventListener('animationend', () => { video.style.animation = ''; }, { once: true });
}

function showConfirmDialog(): void {
  if (document.getElementById(DIALOG_ID)) return;
  const backdrop = createBackdrop();
  document.documentElement.appendChild(backdrop);
  mountStep(backdrop, 0);
}

function mountStep(backdrop: HTMLElement, index: number): void {
  const step   = DIALOG_STEPS[index];
  const isLast = index === DIALOG_STEPS.length - 1;

  backdrop.innerHTML = renderStep(step);
  playSound('meow.mp3', { volume: 0.6 }); // cat protests every step

  // Left button
  backdrop.querySelector('#rt-btn-left')?.addEventListener('click', () => {
    if (step.left.action === 'bounce') bounceVideo();
    dismissDialog();
  });

  // Right button
  backdrop.querySelector('#rt-btn-right')?.addEventListener('click', () => {
    if (isLast) {
      dismissDialog();
      hideBreak();
      chrome.runtime.sendMessage({ type: 'RESET' }).catch(() => {});
    } else {
      swapStep(backdrop, index + 1);
    }
  });

  backdrop.addEventListener('click', (e) => { if (e.target === backdrop) dismissDialog(); });
}

function swapStep(backdrop: HTMLElement, nextIndex: number): void {
  const box = backdrop.querySelector<HTMLElement>('#rt-dialog-box');
  if (!box) return;
  box.style.animation = 'rt-dialog-out 0.18s ease both';
  box.addEventListener('animationend', () => mountStep(backdrop, nextIndex), { once: true });
}

function dismissDialog(): void {
  const dialog = document.getElementById(DIALOG_ID);
  if (!dialog) return;
  const box = dialog.querySelector<HTMLElement>('#rt-dialog-box');
  if (box) {
    box.style.animation = 'rt-dialog-out 0.2s ease both';
    box.addEventListener('animationend', () => dialog.remove(), { once: true });
  } else {
    dialog.remove();
  }
}

// ── Overlay ──────────────────────────────────────────────────────────────────

function buildOverlay(initialSeconds: number): HTMLElement {
  const webm = chrome.runtime.getURL('videos/calico-cat.webm');
  const mov  = chrome.runtime.getURL('videos/calico-cat.mov');

  const overlay = document.createElement('div');
  overlay.id = OVERLAY_ID;

  overlay.style.cssText = `
    all: initial;
    position: fixed !important;
    inset: 0 !important;
    z-index: 2147483646 !important;
    background: rgba(10, 10, 20, 0.92) !important;
    display: flex !important;
    flex-direction: column !important;
    align-items: center !important;
    justify-content: center !important;
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif !important;
    color: #fff !important;
    opacity: 0 !important;
    transition: opacity 0.6s ease !important;
  `;

  overlay.innerHTML = `
    <div style="
      position: relative;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 28px;
    ">
      <!-- Cat video -->
      <video
        id="rt-cat-video"
        autoplay loop muted playsinline
        style="
          max-width: min(55vw, 420px);
          max-height: 52vh;
          border-radius: 20px;
          position: relative;
          z-index: 1;
        "
      >
        <source src="${webm}" type="video/webm">
        <source src="${mov}"  type="video/quicktime">
      </video>

      <!-- Memo block (populated after storage read) -->
      <div id="rt-memo" style="
        max-width: min(55vw, 420px);
        width: 100%;
        background: rgba(255,255,255,0.06);
        border: 1px solid rgba(255,255,255,0.1);
        border-radius: 12px;
        padding: 12px 16px;
        font-size: 14px;
        line-height: 1.65;
        color: rgba(255,255,255,0.75);
        white-space: pre-wrap;
        word-break: break-word;
        text-align: left;
        display: none;
        position: relative;
        z-index: 1;
      "></div>

      <!-- Text block -->
      <div style="text-align: center; position: relative; z-index: 1;">
        <div style="
          font-size: clamp(13px, 1.5vw, 15px);
          font-weight: 700;
          letter-spacing: 0.25em;
          text-transform: uppercase;
          color: #06b6d4;
          margin-bottom: 8px;
        ">Break Time</div>

        <div style="
          font-size: clamp(13px, 1.2vw, 14px);
          color: rgba(255,255,255,0.5);
          margin-bottom: 20px;
          letter-spacing: 0.1em;
        ">休息一下，讓眼睛放鬆</div>

        <div
          id="rt-countdown"
          style="
            font-size: clamp(48px, 6vw, 72px);
            font-weight: 700;
            font-variant-numeric: tabular-nums;
            letter-spacing: -0.02em;
            line-height: 1;
            margin-bottom: 28px;
          "
        >${fmt(initialSeconds)}</div>

        <!-- Skip button → triggers confirm dialog -->
        <button
          id="rt-skip-btn"
          style="
            padding: 10px 32px;
            background: transparent;
            border: 1.5px solid rgba(255,255,255,0.3);
            border-radius: 999px;
            color: rgba(255,255,255,0.7);
            font-size: 13px;
            font-weight: 600;
            cursor: pointer;
            letter-spacing: 0.05em;
            transition: border-color 0.2s, color 0.2s;
          "
          onmouseover="this.style.borderColor='rgba(255,255,255,0.7)';this.style.color='#fff'"
          onmouseout="this.style.borderColor='rgba(255,255,255,0.3)';this.style.color='rgba(255,255,255,0.7)'"
        >讓牠離開</button>
      </div>
    </div>
  `;

  return overlay;
}

// ── Show / Hide ──────────────────────────────────────────────────────────────

function showBreak(totalSeconds: number): void {
  const existing = document.getElementById(OVERLAY_ID);
  if (existing) existing.remove();
  stopCountdown();

  injectStyles();

  const overlay = buildOverlay(totalSeconds);
  document.documentElement.appendChild(overlay);

  requestAnimationFrame(() => {
    requestAnimationFrame(() => { overlay.style.opacity = '1'; });
  });

  // Play meow on appear, then start purring
  playSound('meow.mp3', { volume: 0.75 });
  setTimeout(() => startPurr(), 800);

  // Skip button → show confirm dialog
  overlay.querySelector('#rt-skip-btn')?.addEventListener('click', () => {
    showConfirmDialog();
  });

  // Sync countdown + memo from storage
  chrome.storage.local.get(['timerState', 'memo'], (result) => {
    const state = result['timerState'] as StoredTimerState | undefined;
    if (state?.phase === 'break' && state.status === 'running' && state.startedAt) {
      startCountdown(state.remainingSeconds, state.startedAt);
    } else {
      startCountdown(totalSeconds, Date.now());
    }

    const memo = (result['memo'] as string | undefined)?.trim();
    const memoEl = overlay.querySelector<HTMLElement>('#rt-memo');
    if (memoEl && memo) {
      memoEl.textContent = memo;
      memoEl.style.display = 'block';
    }
  });
}

function hideBreak(): void {
  dismissDialog();
  stopCountdown();
  stopPurr();

  const overlay = document.getElementById(OVERLAY_ID);
  if (!overlay) return;

  overlay.style.opacity = '0';
  setTimeout(() => overlay.remove(), 700);
}

// ── Message listener ─────────────────────────────────────────────────────────

chrome.runtime.onMessage.addListener((msg: ContentMsg) => {
  if (msg.type === 'SHOW_BREAK') showBreak(msg.breakMinutes * 60);
  if (msg.type === 'HIDE_BREAK') hideBreak();
});

interface StoredTimerState {
  phase:            string;
  status:           string;
  startedAt:        number | null;
  remainingSeconds: number;
  settings:         { breakMinutes: number };
}

// On page load: restore overlay if break is currently active
chrome.storage.local.get('timerState', (result) => {
  const state = result['timerState'] as StoredTimerState | undefined;
  if (!state || state.phase !== 'break') return;

  if (state.status === 'running' && state.startedAt) {
    const elapsed   = Math.floor((Date.now() - state.startedAt) / 1000);
    const total     = (state.settings?.breakMinutes ?? 5) * 60;
    const remaining = Math.max(0, total - elapsed);
    if (remaining > 0) {
      showBreak(remaining);
      // showBreak re-reads storage for accurate startedAt, so countdown is already correct
    }
  } else if (state.status === 'paused') {
    // Break is paused — show overlay frozen at remainingSeconds
    injectStyles();
    const overlay = buildOverlay(state.remainingSeconds);
    document.documentElement.appendChild(overlay);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => { overlay.style.opacity = '1'; });
    });
    setCountdownDisplay(state.remainingSeconds);
    overlay.querySelector('#rt-skip-btn')?.addEventListener('click', showConfirmDialog);
  }
});
