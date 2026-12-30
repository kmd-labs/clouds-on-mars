import { Component, computed, inject } from '@angular/core';
import { BreakpointService } from '@kmd/design-system';
import { AcsService } from '../../core/services/acs.service';
import { SideWindowsService } from '../../core/services/side-windows.service';
import { VmcService } from '../../core/services/vmc.service';
import { AcsCardComponent } from '../acs/acs-card.component';
import { VmcCardComponent } from '../vmc/vmc-card.component';

/** The column right of the globe: IMAGE above, PROFILE below (compact: two strips on phones). */
@Component({
  selector: 'app-side-windows',
  standalone: true,
  imports: [VmcCardComponent, AcsCardComponent],
  host: {
    '[class.two]': 'vmc.on() && acs.on()',
    '[class.pair]': 'column.pair()'
  },
  template: `
    @if (vmc.on()) {
      <app-vmc-card [class.compact]="compact()"></app-vmc-card>
    }
    @if (acs.on()) {
      <app-acs-card [class.compact]="compact()"></app-acs-card>
    }
  `,
  styleUrl: './side-windows.component.scss'
})
export class SideWindowsComponent {
  readonly vmc = inject(VmcService);
  readonly acs = inject(AcsService);
  readonly column = inject(SideWindowsService);
  private readonly bp = inject(BreakpointService);
  readonly compact = computed(() => this.bp.mobile() || this.bp.mobileLandscape());
}
