import type { ReferenceCatalogueReader } from '../../../domain/repositories/reference-catalogues';
import type { ReferenceCatalogues } from '../../../domain/model/reference-catalogues';
import type { Genre } from '../../../domain/model/genre';
import type { Region } from '../../../domain/model/region';
import type { Language } from '../../../domain/model/language';
import type { QueryExecutor } from '../../components/sqlite';

export class SqliteReferenceCatalogueReader implements ReferenceCatalogueReader {

  constructor(private readonly executor: QueryExecutor) {}

  // Public methods

  public referenceCatalogues(): ReferenceCatalogues {
    return {
      genres: this.executor.findAll<Genre>('reference-catalogues.listGenres'),
      regions: this.executor.findAll<Region>('reference-catalogues.listRegions'),
      languages: this.executor.findAll<Language>('reference-catalogues.listLanguages')
    };
  }

}
