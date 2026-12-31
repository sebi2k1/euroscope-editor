import { RULES, type Finding, type Severity } from '../../../core/findings.ts';
import { app } from '../../app.ts';
import { circle, stroke, trace, type Ctx, type Point } from './canvas.ts';

const SEVERITY_COLORS: Record<Severity, string> = { error: '#ff7a70', warning: '#ffd24d', info: '#8cc8ff' };

/** The worst go last, so that a note at the same place doesn't cover them. */
const ORDER: readonly Severity[] = ['info', 'warning', 'error'];

const severityOf = ({ rule }: Finding): Severity => RULES[rule].severity;

/** Marks what the checks have found with the same signs as in their list, because not everyone can tell the colours apart. */
export function drawFindings(ctx: Ctx): void {
  const { findings } = app.checks;
  for (const severity of ORDER) for (const f of findings) if (f.at && severityOf(f) === severity) drawSign(ctx, app.view.toScreen(f.at), severity);
}

function drawSign(ctx: Ctx, [x, y]: Point, severity: Severity): void {
  if (x < -20 || y < -20 || x > app.view.width + 20 || y > app.view.height + 20) return;
  if (severity === 'warning') trace(ctx, [[x, y - 12], [x + 12, y + 8], [x - 12, y + 8]], true);
  else circle(ctx, [x, y], 9);
  if (severity === 'error') {
    ctx.moveTo(x - 6, y - 6);
    ctx.lineTo(x + 6, y + 6);
    ctx.moveTo(x - 6, y + 6);
    ctx.lineTo(x + 6, y - 6);
  }
  stroke(ctx, 'rgba(8,10,13,.7)', 4);
  stroke(ctx, SEVERITY_COLORS[severity], 2);
}
