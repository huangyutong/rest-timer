export type TimerPhase  = 'work' | 'break' | 'idle';
export type TimerStatus = 'running' | 'paused' | 'stopped';

export interface TimerSettings {
  workMinutes:  number;
  breakMinutes: number;
}

export interface TimerState {
  phase:            TimerPhase;
  status:           TimerStatus;
  remainingSeconds: number;
  settings:         TimerSettings;
  startedAt:        number | null;
  pausedAt:         number | null;
}

export const DEFAULT_SETTINGS: TimerSettings = {
  workMinutes:  25,
  breakMinutes: 5,
};

export const DEFAULT_TIMER_STATE: TimerState = {
  phase:            'idle',
  status:           'stopped',
  remainingSeconds: 25 * 60,
  settings:         DEFAULT_SETTINGS,
  startedAt:        null,
  pausedAt:         null,
};

export type BgMessage =
  | { type: 'START' }
  | { type: 'PAUSE' }
  | { type: 'RESET' }
  | { type: 'UPDATE_SETTINGS'; workMinutes: number; breakMinutes: number }
  | { type: 'GET_STATE' };
