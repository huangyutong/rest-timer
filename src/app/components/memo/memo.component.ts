import { Component, inject, NgZone, OnDestroy, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Subject, Subscription } from 'rxjs';
import { debounceTime } from 'rxjs/operators';

@Component({
  selector: 'app-memo',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './memo.component.html',
  styleUrl: './memo.component.scss',
})
export class MemoComponent implements OnInit, OnDestroy {
  private readonly ngZone = inject(NgZone);

  readonly text  = signal('');
  readonly saved = signal(false);

  private readonly input$ = new Subject<string>();
  private sub!: Subscription;

  ngOnInit(): void {
    chrome.storage.local.get('memo', (result) => {
      this.ngZone.run(() => this.text.set((result['memo'] as string) ?? ''));
    });

    this.sub = this.input$.pipe(debounceTime(600)).subscribe((value) => {
      chrome.storage.local.set({ memo: value }, () => {
        this.ngZone.run(() => {
          this.saved.set(true);
          setTimeout(() => this.saved.set(false), 1500);
        });
      });
    });
  }

  onInput(value: string): void {
    this.text.set(value);
    this.input$.next(value);
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }
}
