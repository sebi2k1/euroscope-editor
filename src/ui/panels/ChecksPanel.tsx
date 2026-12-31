import { RULES, type Finding, type RuleName, type Severity } from '../../core/findings.ts';
import * as actions from '../actions.ts';
import { app } from '../app.ts';
import { Icon } from '../icons.tsx';
import { FirstOf, lights } from '../parts/lists.tsx';
import { tip } from '../parts/tip.tsx';

const MOST_ROWS = 100;
/** Notes, and lists longer than this, begin folded away. */
const LONG = 30;

/** The worst comes first. */
const SEVERITIES: Record<Severity, string> = { error: 'Error', warning: 'Warning', info: 'Note' };
const placeOf = (rule: RuleName): number => Object.keys(SEVERITIES).indexOf(RULES[rule].severity);

export function ChecksPanel() {
  const found = Map.groupBy(app.checks.findings, (f) => f.rule);
  if (found.size === 0) {
    return (
      <p class="empty good">
        <Icon name="checks" /> Nothing found
      </p>
    );
  }
  return [...found].sort(([a], [b]) => placeOf(a) - placeOf(b)).map(([rule, findings]) => <RuleGroup key={rule} rule={rule} findings={findings} />);
}

function RuleGroup({ rule, findings }: { rule: RuleName; findings: readonly Finding[] }) {
  const { severity, title, why } = RULES[rule];
  const fixable = findings.filter((f) => f.fix).length;
  return (
    <details class={`section rule ${severity}`} open={severity !== 'info' && findings.length < LONG}>
      <summary>
        <span class="mark" {...tip(SEVERITIES[severity])}>
          <Icon name={severity} />
          <span class="sr">{SEVERITIES[severity]}: </span>
        </span>
        <span class="name">{title}</span>
        <span class="count">{findings.length}</span>
      </summary>
      <p class="hint">{why}</p>
      <ul class="findings">
        <FirstOf items={findings} most={MOST_ROWS} row={(f) => <FindingRow key={`${f.line} ${f.text}`} finding={f} />} />
      </ul>
      {fixable > 1 && (
        <button type="button" class="fix all" onClick={() => actions.fixAll(rule)}>
          <Icon name="fix" /> Fix all {fixable}
        </button>
      )}
    </details>
  );
}

function FindingRow({ finding }: { finding: Finding }) {
  const { text, at, fix } = finding;
  return (
    <li>
      <button type="button" class="finding" onClick={() => actions.showFinding(finding)} {...(at && lights(() => [[at]]))}>
        {text}
      </button>
      {fix && (
        <button type="button" class="fix" onClick={() => app.edit(fix.label, fix.run)}>
          <Icon name="fix" /> {fix.label}
        </button>
      )}
    </li>
  );
}
