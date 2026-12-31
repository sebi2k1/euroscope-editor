import { app } from '../app.ts';
import { Icon } from '../icons.tsx';
import { Dialog } from '../parts/windows.tsx';
import type { Messages } from '../state/messages.ts';

/** One line like in EuroScope's chat. */
export const Message = ({ text, tone, time }: NonNullable<Messages['current']>) => (
  <div class={`toast ${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
    {tone === 'error' && <Icon name="error" />}
    <time>[{time}]</time>
    <p>{text}</p>
    <button type="button" aria-label="Close" onClick={() => app.messages.dismiss()}>
      <Icon name="close" />
    </button>
  </div>
);

/** The safe answer comes first and has the keyboard. */
export const Question = ({ title, text, options, answer }: NonNullable<Messages['question']>) => (
  <Dialog title={title} onClose={() => answer(0)}>
    <p>{text}</p>
    <div class="answers">
      {options.map((option, i) => (
        <button key={option} type="button" class={i === options.length - 1 ? 'danger' : undefined} autofocus={i === 0} onClick={() => answer(i)}>
          {option}
        </button>
      ))}
    </div>
  </Dialog>
);
