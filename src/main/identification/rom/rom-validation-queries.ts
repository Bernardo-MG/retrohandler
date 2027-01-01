import type { RomValidationRepository } from '../../../domain/repositories/rom-validation';
import type { RomValidationData } from '../../../domain/model/rom-validation';
import type { ValidationStatus, ValidationSummary } from '../../../contracts/rom-validation';
import type { IdentificationReader } from '../identification-reader';
import { throwIfCancelled } from '../../components/cancellation';

/** Read recorded validation results without inspecting files or loading reference fingerprints for browsing. */
export class RomValidationQueries {

  constructor(
    private readonly reader: Pick<IdentificationReader, 'definitionsForGames'>,
    private readonly validations: Pick<RomValidationRepository, 'findForRom'>
  ) {}

  public async statusesForRoms(ids: readonly string[], signal?: AbortSignal): Promise<ValidationStatus[]> {
    throwIfCancelled(signal);
    return ids.map((id) => this.status(this.validations.findForRom(id)));
  }

  public summary(romId: string, eligible: boolean): ValidationSummary {
    const records = this.validations.findForRom(romId);
    const ids = [
      ...new Set(records.flatMap((record) => (record.datGameId === null ? [] : [record.datGameId])))
    ];
    const names = new Map(this.reader.definitionsForGames(ids).map((game) => [game.id, game.name]));
    return {
      status: this.status(records),
      eligible,
      records: records.map((record) => ({
        ...record,
        datGameName: record.datGameId === null ? null : (names.get(record.datGameId) ?? null)
      }))
    };
  }

  private status(records: readonly RomValidationData[]): ValidationStatus {
    if (!records.length) {
      return 'not-validated';
    }
    const matched = new Set<number>();
    for (const record of records) {
      if (record.datGameId !== null) {
        if (matched.has(record.datId)) {
          return 'ambiguous';
        }
        matched.add(record.datId);
      }
    }
    return matched.size ? 'verified' : 'no-match';
  }

}
