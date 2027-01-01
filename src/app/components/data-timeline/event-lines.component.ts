import { Component } from '@angular/core';
import { EVENTS } from '../../core/constants/events';
import { timeFraction } from './time-scale';

/** The planet-encircling storms as thin lines down the rows of the introduction's chart (named in the lane above). */
@Component({
  selector: 'app-event-lines',
  standalone: true,
  template: `
    @for (e of storms; track e.id) {
      <i [style.left.%]="e.at"></i>
    }
  `,
  styles: `
    i { position: absolute; top: 0; bottom: 0; width: 1px; margin-left: -0.5px; background: rgba(214, 180, 255, 0.55); }
  `
})
export class EventLinesComponent {
  readonly storms = EVENTS.filter(e => e.global).map(e => ({ id: e.id, at: timeFraction(e.start) * 100 }));
}
