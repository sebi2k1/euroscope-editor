export type Tone = 'info' | 'error';

interface Question {
  title: string;
  text: string;
  options: string[];
  answer: (index: number) => void;
}

/** What the app tells the person, one line at a time, and what it asks. */
export class Messages {
  current: { text: string; tone: Tone; time: string } | null = null;
  question: Question | null = null;
  #timer: ReturnType<typeof setTimeout> | undefined;
  readonly #changed: () => void;

  constructor(changed: () => void) {
    this.#changed = changed;
  }

  say(text: string, tone: Tone = 'info'): void {
    // EuroScope's clock and chat run on UTC as well.
    this.current = { text, tone, time: new Date().toISOString().slice(11, 19) };
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.dismiss(), Math.max(tone === 'error' ? 9000 : 5000, text.length * 70));
    this.#changed();
  }

  dismiss(): void {
    this.clear();
    this.#changed();
  }

  /** Takes the message away without an update of the windows, for a change that leads to one anyway. */
  clear(): void {
    clearTimeout(this.#timer);
    this.current = null;
  }

  /** The same for a message that starts like this, because it is no longer true. */
  takeBack(start: string): void {
    if (this.current?.text.startsWith(start)) this.clear();
  }

  /** Resolves to the number of the chosen answer. The first answer is the safe one. */
  ask(title: string, text: string, options: string[]): Promise<number> {
    return new Promise((resolve) => {
      const answer = (index: number) => {
        this.question = null;
        this.#changed();
        resolve(index);
      };
      this.question = { title, text, options, answer };
      this.#changed();
    });
  }
}
