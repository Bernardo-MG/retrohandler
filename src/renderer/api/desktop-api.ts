import type { CollectionDesktopApi } from '../../desktop-api';

/** The renderer's only entry point to the preload bridge. Resolve lazily for tests. */
export function desktopApi(): CollectionDesktopApi {
  return window.retrohandler;
}

export function collectionApi(): import('../../desktop-api').CollectionDesktopApi {
  return window.retrohandler;
}
