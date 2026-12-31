import { app } from '../app.ts';

/** For fields that hold a number: what is typed is taken over, or a message says what is wanted. */

const NUMBER = /^-?\d+([.,]\d+)?$/;

export const asNumber = (use: (n: number) => void, least = -Infinity, most = Infinity) => (text: string): void => {
  const n = NUMBER.test(text.trim()) ? Number(text.replace(',', '.')) : NaN;
  if (n >= least && n <= most) use(n);
  else app.say(most < Infinity ? `Give a number from ${least} to ${most}.` : 'Give a number.', 'error');
};

/** A whole number from 0 on, or null for an empty field. */
export const asWholeOrNull = (use: (n: number | null) => void) => (text: string): void => {
  const typed = text.trim();
  if (/^\d*$/.test(typed)) use(typed === '' ? null : Number(typed));
  else app.say('Give a whole number.', 'error');
};
