import { Component, computed, inject } from '@angular/core';
import { TimerBridgeService } from './services/timer-bridge.service';
import { TimerDisplayComponent } from './components/timer-display/timer-display.component';
import { SettingsPanelComponent } from './components/settings-panel/settings-panel.component';
import { MemoComponent } from './components/memo/memo.component';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [TimerDisplayComponent, SettingsPanelComponent, MemoComponent],
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss',
})
export class AppComponent {
  private readonly bridge = inject(TimerBridgeService);

  readonly state          = this.bridge.state;
  readonly displaySeconds = this.bridge.displaySeconds;

  readonly minutes = computed(() => Math.floor(this.displaySeconds() / 60));
  readonly seconds = computed(() => this.displaySeconds() % 60);

  start()  { this.bridge.send({ type: 'START' }); }
  pause()  { this.bridge.send({ type: 'PAUSE' }); }
  reset()  { this.bridge.send({ type: 'RESET' }); }

  updateSettings(e: { workMinutes: number; breakMinutes: number }): void {
    this.bridge.send({ type: 'UPDATE_SETTINGS', ...e });
  }
}
