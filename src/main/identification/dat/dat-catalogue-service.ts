import type { DatCatalogueSummary } from '../../../domain/model/dat-catalogue';
import type { DatCatalogueRepository } from '../../../domain/repositories/dat-catalogue';
import type { IdentificationReader } from '../identification-reader';
import { throwIfCancelled } from '../../components/cancellation';
import { DatCatalogueReader } from './dat-catalogue-reader';

import type {
  DatGameQuery,
  DatGameRecord,
  DatDefinitionDetails,
  DatCoverage
} from '../../../contracts/dat-browse';
import type { LibraryPage } from '../../../contracts/library/library-browse';

/** Manage DAT catalogues and expose reference definitions and coverage counts. */
export class DatCatalogueService {

  constructor(
    private readonly reader: IdentificationReader,
    private readonly catalogues: DatCatalogueRepository,
    private readonly datReader = new DatCatalogueReader()
  ) {}

  // Public methods

  public assignDatSystem(id: number, systemId: string): boolean {
    return this.catalogues.assignSystem(id, systemId);
  }

  public renameDat(id: number, name: string): boolean {
    return this.catalogues.renameDat(id, name);
  }

  public getDatGame(id: number): DatDefinitionDetails | null {
    return this.reader.getDatGame(id);
  }

  public getDatCoverage(datId: number): DatCoverage {
    return this.reader.getDatCoverage(datId);
  }

  public queryDatGames(query: DatGameQuery): LibraryPage<DatGameRecord> {
    return this.reader.queryDatGames(query);
  }

  public async importDat(
    filename: string,
    systemId: string,
    signal?: AbortSignal
  ): Promise<DatCatalogueSummary> {
    const dat = await this.datReader.read(filename, signal);
    throwIfCancelled(signal);
    return this.catalogues.importDat(dat, systemId);
  }

  public listDats(): DatCatalogueSummary[] {
    return this.catalogues.listDats();
  }

  public removeDat(id: number): boolean {
    return this.catalogues.removeDat(id);
  }

}
