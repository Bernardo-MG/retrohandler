import defaults from './default-systems.json';
import { SystemCatalogue } from './system-catalogue';

/** Bundled data is validated by the same contract as future user configuration. */
export function createDefaultSystemCatalogue(): SystemCatalogue {
  return new SystemCatalogue(defaults);
}

/** Runtime consumers read the current immutable configuration at operation boundaries. */
const bundledCatalogue = createDefaultSystemCatalogue();
let runtimeCatalogue: (() => SystemCatalogue) | undefined;

export function setRuntimeSystemCatalogue(source: () => SystemCatalogue): void {
  runtimeCatalogue = source;
}

export function currentSystemCatalogue(): SystemCatalogue {
  return runtimeCatalogue?.() ?? bundledCatalogue;
}
