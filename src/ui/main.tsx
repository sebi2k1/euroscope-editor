import { render } from 'preact';
import { app } from './app.ts';
import { Root } from './page/Root.tsx';

window.addEventListener('beforeunload', (e) => {
  if (app.files.unsaved.length > 0) e.preventDefault();
});

render(<Root />, document.getElementById('root')!);
