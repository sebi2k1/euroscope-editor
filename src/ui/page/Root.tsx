import { useState } from 'preact/hooks';
import * as actions from '../actions.ts';
import { app } from '../app.ts';
import { fromDrop } from '../disk/choose.ts';
import { LayersPanel } from '../panels/layers/LayersPanel.tsx';
import { Tip } from '../parts/tip.tsx';
import { useUpdates } from '../parts/updates.ts';
import { Bar } from './Bar.tsx';
import { Details } from './Details.tsx';
import { Keys } from './Keys.tsx';
import { MapView } from './MapView.tsx';
import { Message, Question } from './messages.tsx';
import { Start } from './Start.tsx';
import { Status } from './Status.tsx';
import { TimeBar } from './TimeBar.tsx';

/** The whole page. It is drawn anew after every change of the app. */
export function Root() {
  useUpdates((update) => app.onChange(update));
  const { isOver, ...drop } = useDrop();
  const { ready } = app.files;
  const { left, right } = app.rolled;
  return (
    <div class={ready ? `app${left ? ' no-left' : ''}${right ? ' no-right' : ''}` : 'app bare'} {...drop}>
      {ready && <Bar />}
      {ready && <LayersPanel />}
      <main class="stage">
        <MapView />
        {!ready && <Start />}
        {app.scenarios.current && <TimeBar />}
        {app.osm.shown.length > 0 && <Credit />}
        {app.messages.current && <Message {...app.messages.current} />}
      </main>
      {ready && <Details />}
      {ready && <Status />}
      {app.messages.question && <Question {...app.messages.question} />}
      {app.help && <Keys />}
      {isOver && <div class="drop">Drop to open</div>}
      <Tip />
    </div>
  );
}

/** The licence of the data asks for it. */
const Credit = () => (
  <a class="credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer noopener">
    © OpenStreetMap contributors
  </a>
);

/** Opens files and folders that are dropped on the page. `isOver` tells that some are above it. */
function useDrop() {
  const [isOver, setOver] = useState(false);
  const onDragOver = (e: DragEvent) => {
    if (!e.dataTransfer?.types.includes('Files')) return;
    e.preventDefault();
    setOver(true);
  };
  const onDragLeave = (e: DragEvent) => e.relatedTarget === null && setOver(false);
  const onDrop = (e: DragEvent) => {
    const { dataTransfer } = e;
    e.preventDefault();
    setOver(false);
    if (dataTransfer) void actions.openWith(() => fromDrop(dataTransfer));
  };
  return { isOver, onDragOver, onDragLeave, onDrop };
}
