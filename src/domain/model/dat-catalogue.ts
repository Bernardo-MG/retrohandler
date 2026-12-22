import type { DatGameDefinition } from './dat-game';

export interface CollectionDat {
  name: string;
  games: readonly DatGameDefinition[];
}

export interface DatCatalogue {
  id: number;
  name: string;
}

export interface DatCatalogueReceipt extends DatCatalogue {
  games: number;
  entries: number;
}
