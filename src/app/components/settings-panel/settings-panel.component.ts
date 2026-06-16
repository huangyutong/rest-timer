import { Component, effect, inject, input, NgZone, OnInit, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TimerSettings } from '../../models/timer-state.model';

@Component({
  selector: 'app-settings-panel',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './settings-panel.component.html',
  styleUrl: './settings-panel.component.scss',
})
export class SettingsPanelComponent implements OnInit {
  private readonly ngZone = inject(NgZone);

  settings = input.required<TimerSettings>();
  changed  = output<{ workMinutes: number; breakMinutes: number }>();

  readonly workMin  = signal(25);
  readonly breakMin = signal(5);
  readonly muted    = signal(false);

  constructor() {
    effect(() => {
      this.workMin.set(this.settings().workMinutes);
      this.breakMin.set(this.settings().breakMinutes);
    });
  }

  ngOnInit(): void {
    chrome.storage.local.get('soundMuted', (result) => {
      this.ngZone.run(() => this.muted.set(!!(result['soundMuted'])));
    });
  }

  apply(): void {
    this.changed.emit({
      workMinutes:  this.workMin(),
      breakMinutes: this.breakMin(),
    });
  }

  toggleMute(): void {
    const next = !this.muted();
    this.muted.set(next);
    chrome.storage.local.set({ soundMuted: next });
  }
}
