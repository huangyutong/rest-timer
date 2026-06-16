import { Injectable, signal, WritableSignal, OnDestroy, NgZone, inject } from '@angular/core';
import { BgMessage, DEFAULT_TIMER_STATE, TimerState } from '../models/timer-state.model';

@Injectable({ providedIn: 'root' })
export class TimerBridgeService implements OnDestroy {
  private readonly ngZone = inject(NgZone);

  readonly state: WritableSignal<TimerState> = signal(DEFAULT_TIMER_STATE);
  readonly displaySeconds: WritableSignal<number> = signal(DEFAULT_TIMER_STATE.remainingSeconds);

  private tickInterval: ReturnType<typeof setInterval> | null = null;

  private readonly storageListener = (
    changes: { [key: string]: chrome.storage.StorageChange },
    area:    string
  ) => {
    if (area !== 'local' || !changes['timerState']) return;
    this.ngZone.run(() => {
      const newState = changes['timerState'].newValue as TimerState;
      this.state.set(newState);
      this.syncDisplaySeconds(newState);
    });
  };

  constructor() {
    chrome.storage.local.get('timerState', (result) => {
      this.ngZone.run(() => {
        const stored = result['timerState'] as TimerState | undefined;
        if (stored) {
          this.state.set(stored);
          this.syncDisplaySeconds(stored);
        }
      });
    });

    chrome.storage.onChanged.addListener(this.storageListener);

    // Local tick for smooth countdown when running (background doesn't push every second)
    this.tickInterval = setInterval(() => {
      this.ngZone.run(() => {
        const s = this.state();
        if (s.status === 'running' && s.startedAt !== null) {
          const elapsed = Math.floor((Date.now() - s.startedAt) / 1000);
          this.displaySeconds.set(Math.max(0, s.remainingSeconds - elapsed));
        }
      });
    }, 500);
  }

  private syncDisplaySeconds(state: TimerState): void {
    if (state.status === 'running' && state.startedAt !== null) {
      const elapsed = Math.floor((Date.now() - state.startedAt) / 1000);
      this.displaySeconds.set(Math.max(0, state.remainingSeconds - elapsed));
    } else {
      this.displaySeconds.set(state.remainingSeconds);
    }
  }

  send(msg: BgMessage): void {
    chrome.runtime.sendMessage(msg).catch(console.error);
  }

  ngOnDestroy(): void {
    chrome.storage.onChanged.removeListener(this.storageListener);
    if (this.tickInterval) clearInterval(this.tickInterval);
  }
}
