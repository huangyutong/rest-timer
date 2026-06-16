import { Component, computed, input, output } from '@angular/core';
import { TimerPhase, TimerStatus } from '../../models/timer-state.model';

@Component({
  selector: 'app-timer-display',
  standalone: true,
  templateUrl: './timer-display.component.html',
  styleUrl: './timer-display.component.scss',
})
export class TimerDisplayComponent {
  phase   = input.required<TimerPhase>();
  status  = input.required<TimerStatus>();
  minutes = input.required<number>();
  seconds = input.required<number>();

  start = output<void>();
  pause = output<void>();
  reset = output<void>();

  readonly mm = computed(() => String(this.minutes()).padStart(2, '0'));
  readonly ss = computed(() => String(this.seconds()).padStart(2, '0'));

  readonly phaseLabel = computed(() => {
    switch (this.phase()) {
      case 'work':  return 'Work Time';
      case 'break': return 'Break Time';
      default:      return 'Ready';
    }
  });

  readonly isRunning = computed(() => this.status() === 'running');
}
