import { useMemo } from 'preact/hooks';
import type { Playback } from '../../core/simulation/playback.ts';
import { isTooClose } from '../../core/simulation/sequence.ts';
import * as actions from '../actions.ts';
import { clock } from '../format.ts';
import { Cell, Choices, type Choice } from '../parts/buttons.tsx';
import { useUpdates } from '../parts/updates.ts';
import { player } from '../player.ts';
import { cantPlay, playback } from '../traffic/playing.ts';

const RATES: readonly Choice[] = [
  ['1', 'As fast as in reality', { text: '×1' }],
  ...[5, 20, 60].map((n): Choice => [String(n), `${n} times as fast`, { text: `×${n}` }]),
];

/** Plays the scenario on the map, and goes to any moment of it. */
export function TimeBar() {
  useUpdates((update) => player.onTick(update));
  const why = cantPlay();
  if (why) {
    return (
      <div class="time-bar">
        <Play off={why} />
        <span class="why">{why}</span>
      </div>
    );
  }
  const time = player.time ?? 0;
  const played = playback();
  return (
    <div class="time-bar" role="group" aria-label="Playing the scenario">
      <Play />
      <output>{clock(time)}</output>
      <div class="times">
        <Marks played={played} />
        <input type="range" aria-label="Moment" aria-valuetext={clock(time)} min={0} max={Math.ceil(played.end)} step={1} value={time} onInput={(e) => player.goTo(Number(e.currentTarget.value))} />
      </div>
      <span>{clock(played.end)}</span>
      <Choices label="Speed of the clock" value={String(player.rate)} options={RATES} onChange={(rate) => player.setRate(Number(rate))} />
      {player.time !== null && <Cell icon="close" name="Back to editing" hotkey="Esc" onClick={() => player.close()} />}
    </div>
  );
}

const Play = ({ off }: { off?: string }) =>
  player.running ? (
    <Cell icon="pause" name="Stop" hotkey="P" onClick={actions.play} />
  ) : (
    <Cell icon="play" name="Play the scenario" more="As it goes if nobody gives an instruction" hotkey="P" off={off} onClick={actions.play} />
  );

/** When someone lands, above the line, and takes off, below it. */
const Marks = ({ played }: { played: Playback }) =>
  // The clock draws the bar many times a second, and these stay the same.
  useMemo(() => {
    const { arrivals, takeOffs, end } = played;
    const mark = (kind: string, seconds: number, key: string) => <i key={key} class={kind} style={{ '--at': seconds / end }} />;
    return (
      <div class="marks" aria-hidden="true">
        {[...arrivals.values()].flat().map(({ plane, at, gap }) => mark(isTooClose(gap) ? 'arrival close' : 'arrival', at, `a${plane.id}`))}
        {[...takeOffs].map(([id, at]) => mark('departure', at, `d${id}`))}
      </div>
    );
  }, [played]);
