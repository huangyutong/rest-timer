/// <reference types="chrome" />

type TimerPhase  = 'work' | 'break' | 'idle';
type TimerStatus = 'running' | 'paused' | 'stopped';

interface TimerSettings {
  workMinutes:  number;
  breakMinutes: number;
}

interface TimerState {
  phase:            TimerPhase;
  status:           TimerStatus;
  remainingSeconds: number;
  settings:         TimerSettings;
  startedAt:        number | null;
  pausedAt:         number | null;
}

type BgMessage =
  | { type: 'START' }
  | { type: 'PAUSE' }
  | { type: 'RESET' }
  | { type: 'UPDATE_SETTINGS'; workMinutes: number; breakMinutes: number }
  | { type: 'GET_STATE' };

const ALARM_WORK_END  = 'WORK_END';
const ALARM_BREAK_END = 'BREAK_END';

const DEFAULT_STATE: TimerState = {
  phase:            'idle',
  status:           'stopped',
  remainingSeconds: 25 * 60,
  settings:         { workMinutes: 25, breakMinutes: 5 },
  startedAt:        null,
  pausedAt:         null,
};

// ── State helpers ────────────────────────────────────────────────────────────

function getState(): Promise<TimerState> {
  return new Promise((resolve) => {
    chrome.storage.local.get('timerState', (result) => {
      resolve((result['timerState'] as TimerState | undefined) ?? { ...DEFAULT_STATE });
    });
  });
}

function setState(state: TimerState): Promise<void> {
  return new Promise((resolve) => {
    chrome.storage.local.set({ timerState: state }, resolve);
  });
}

// ── Badge helper ─────────────────────────────────────────────────────────────

function updateBadge(state: TimerState): void {
  if (state.status === 'stopped' || state.phase === 'idle') {
    chrome.action.setBadgeText({ text: '' });
    return;
  }
  const remaining =
    state.status === 'running' && state.startedAt
      ? Math.max(0, state.remainingSeconds - Math.floor((Date.now() - state.startedAt) / 1000))
      : state.remainingSeconds;

  const mins = Math.ceil(remaining / 60);
  chrome.action.setBadgeText({ text: String(mins) });
  chrome.action.setBadgeBackgroundColor({
    color: state.phase === 'work' ? '#f97316' : '#06b6d4',
  });
}

// ── Timer actions ────────────────────────────────────────────────────────────

async function handleStart(): Promise<void> {
  const state = await getState();
  if (state.status === 'running') return;

  const now = Date.now();
  await chrome.alarms.clear(ALARM_WORK_END);
  await chrome.alarms.clear(ALARM_BREAK_END);

  if (state.status === 'paused') {
    // Resume from pause — set alarm based on remaining seconds
    const alarmName    = state.phase === 'work' ? ALARM_WORK_END : ALARM_BREAK_END;
    const delayMinutes = state.remainingSeconds / 60;
    await chrome.alarms.create(alarmName, { delayInMinutes: delayMinutes });

    const newState: TimerState = {
      ...state,
      status:    'running',
      startedAt: now,
      pausedAt:  null,
    };
    await setState(newState);
    updateBadge(newState);
  } else {
    // Fresh work session
    const workSeconds = state.settings.workMinutes * 60;
    await chrome.alarms.create(ALARM_WORK_END, {
      delayInMinutes: state.settings.workMinutes,
    });

    const newState: TimerState = {
      ...state,
      phase:            'work',
      status:           'running',
      remainingSeconds: workSeconds,
      startedAt:        now,
      pausedAt:         null,
    };
    await setState(newState);
    updateBadge(newState);
  }
}

async function handlePause(): Promise<void> {
  const state = await getState();
  if (state.status !== 'running' || state.startedAt === null) return;

  await chrome.alarms.clear(ALARM_WORK_END);
  await chrome.alarms.clear(ALARM_BREAK_END);

  const elapsed   = Math.floor((Date.now() - state.startedAt) / 1000);
  const remaining = Math.max(0, state.remainingSeconds - elapsed);

  const newState: TimerState = {
    ...state,
    status:           'paused',
    remainingSeconds: remaining,
    startedAt:        null,
    pausedAt:         Date.now(),
  };
  await setState(newState);
  updateBadge(newState);
}

async function handleReset(): Promise<void> {
  await chrome.alarms.clear(ALARM_WORK_END);
  await chrome.alarms.clear(ALARM_BREAK_END);

  const state    = await getState();
  const newState: TimerState = {
    ...DEFAULT_STATE,
    settings:         state.settings,
    remainingSeconds: state.settings.workMinutes * 60,
  };
  await setState(newState);
  updateBadge(newState);
}

async function handleUpdateSettings(workMinutes: number, breakMinutes: number): Promise<void> {
  await chrome.alarms.clear(ALARM_WORK_END);
  await chrome.alarms.clear(ALARM_BREAK_END);

  const newState: TimerState = {
    ...DEFAULT_STATE,
    settings:         { workMinutes, breakMinutes },
    remainingSeconds: workMinutes * 60,
  };
  await setState(newState);
  updateBadge(newState);
}

// ── Desktop notification helper ──────────────────────────────────────────────

function showDesktopNotification(id: string, title: string, message: string): void {
  chrome.notifications.create(id, {
    type:     'basic',
    iconUrl:  'icons/icon128.png',
    title,
    message,
    priority: 2,
  });
}

// ── Alarm handlers ───────────────────────────────────────────────────────────

async function onWorkEnd(): Promise<void> {
  const state       = await getState();
  const breakSecs   = state.settings.breakMinutes * 60;

  await chrome.alarms.create(ALARM_BREAK_END, {
    delayInMinutes: state.settings.breakMinutes,
  });

  const newState: TimerState = {
    ...state,
    phase:            'break',
    status:           'running',
    remainingSeconds: breakSecs,
    startedAt:        Date.now(),
    pausedAt:         null,
  };
  await setState(newState);
  updateBadge(newState);

  showDesktopNotification(
    'break-start',
    '🐱 休息時間到！',
    `讓眼睛放鬆 ${state.settings.breakMinutes} 分鐘，記得喝水伸展一下！`,
  );
  await execMediaOnAllTabs(true);
  await notifyContent({ type: 'SHOW_BREAK', breakMinutes: state.settings.breakMinutes });
}

async function onBreakEnd(): Promise<void> {
  showDesktopNotification(
    'break-end',
    '⏰ 休息結束，繼續加油！',
    '新的一輪工作時間開始了。',
  );
  await notifyContent({ type: 'HIDE_BREAK' });
  await execMediaOnAllTabs(false);

  const state = await getState();
  await chrome.alarms.create(ALARM_WORK_END, {
    delayInMinutes: state.settings.workMinutes,
  });

  const newState: TimerState = {
    ...state,
    phase:            'work',
    status:           'running',
    remainingSeconds: state.settings.workMinutes * 60,
    startedAt:        Date.now(),
    pausedAt:         null,
  };
  await setState(newState);
  updateBadge(newState);
}

// ── Media control (MAIN world injection to bypass YouTube auto-resume) ──────

function pauseFunc(): void {
  (window as any).__rtBreakActive = true;
  document.querySelectorAll<HTMLMediaElement>('video, audio').forEach(el => {
    if (!el.paused) el.pause();
  });
  if (!(HTMLMediaElement.prototype as any).__rtOrigPlay) {
    (HTMLMediaElement.prototype as any).__rtOrigPlay = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      if ((window as any).__rtBreakActive) return Promise.resolve();
      return (HTMLMediaElement.prototype as any).__rtOrigPlay.call(this);
    };
  }
}

function resumeFunc(): void {
  (window as any).__rtBreakActive = false;
  const proto = HTMLMediaElement.prototype as any;
  if (proto.__rtOrigPlay) {
    proto.play = proto.__rtOrigPlay;
    delete proto.__rtOrigPlay;
  }
}

async function execMediaOnAllTabs(pause: boolean): Promise<void> {
  const tabs = await chrome.tabs.query({});
  for (const tab of tabs) {
    if (!tab.id || !tab.url || !isInjectableUrl(tab.url)) continue;
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        world:  'MAIN',
        func:   pause ? pauseFunc : resumeFunc,
      });
    } catch { /* tab may not allow scripting (e.g. chrome store) */ }
  }
}

// ── Content script messaging ─────────────────────────────────────────────────

function isInjectableUrl(url: string): boolean {
  return !url.startsWith('chrome://') && !url.startsWith('chrome-extension://') && !url.startsWith('about:');
}

async function notifyContent(msg: object): Promise<void> {
  // lastFocusedWindow is the correct query from a background service worker
  // (currentWindow is meaningless outside a browser action context)
  const tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });

  for (const tab of tabs) {
    if (!tab.id || !tab.url) continue;
    if (!isInjectableUrl(tab.url)) continue;
    try {
      await chrome.tabs.sendMessage(tab.id, msg);
    } catch {
      // content script not yet injected on this tab (e.g. just opened)
    }
  }
}

async function notifyAllTabs(msg: object): Promise<void> {
  const tabs = await chrome.tabs.query({});
  for (const tab of tabs) {
    if (!tab.id || !tab.url) continue;
    if (!isInjectableUrl(tab.url)) continue;
    try {
      await chrome.tabs.sendMessage(tab.id, msg);
    } catch {
      // content script not injected on this tab
    }
  }
}

// ── Event listeners ──────────────────────────────────────────────────────────

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM_WORK_END)  onWorkEnd().catch(console.error);
  if (alarm.name === ALARM_BREAK_END) onBreakEnd().catch(console.error);
});

chrome.runtime.onMessage.addListener((msg: BgMessage, _sender, sendResponse) => {
  const handle = async (): Promise<unknown> => {
    switch (msg.type) {
      case 'START':  await handleStart(); break;
      case 'PAUSE':  await handlePause(); break;
      case 'RESET':  await handleReset(); break;
      case 'UPDATE_SETTINGS':
        await handleUpdateSettings(msg.workMinutes, msg.breakMinutes);
        break;
      case 'GET_STATE':
        return getState();
    }
    return { ok: true };
  };

  handle().then(sendResponse).catch(console.error);
  return true; // keep async channel open
});

// On service worker startup: restore badge from persisted state
getState().then(updateBadge).catch(console.error);
