import type { DesktopApi } from '../../desktop-api';

/** The renderer's only entry point to the preload bridge. Resolve lazily for tests. */
export function desktopApi(): DesktopApi {
  return window.retrohandler;
}
