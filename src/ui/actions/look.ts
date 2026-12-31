import { app } from '../app.ts';
import type { OpenFile } from '../state/files.ts';

export function useProfile(file: OpenFile): void {
  app.look.profile = file;
  useProfileFiles();
  app.groundRadar.showUsual();
  app.changed();
}

/** Takes the colours and the plugin maps that the profile names. */
export function useProfileFiles(): void {
  app.look.useOwnSymbology();
  app.groundRadar.useOwn();
  app.topsky.folders.useOwn();
}

export function useSymbology(file: OpenFile | null): void {
  app.look.useSymbology(file);
  app.changed();
}

export function useGroundRadar(file: OpenFile): void {
  app.files.radarMaps = file;
  app.groundRadar.showUsual();
  app.changed();
}
