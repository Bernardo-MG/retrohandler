import type { DatCatalogueSummary } from '../../domain/model/dat-catalogue';
import type { ValidationSummary } from '../../contracts/rom-validation';

/** Show each compatible catalogue independently; a no-match result is not a missing file. */
export function DatValidationView({
  catalogues,
  validation,
  busy,
  onValidate
}: {
  catalogues: readonly DatCatalogueSummary[];
  validation: ValidationSummary | null;
  busy: boolean;
  onValidate(datId: number): void;
}) {
  return (
    <>
      <div className="inspector-section-heading">
        <h3>DAT validation</h3>
      </div>
      {validation && !validation.eligible && (
        <p>Cartridge validation requires a cartridge-enabled system, one entry point and no disks.</p>
      )}
      {!catalogues.length && (
        <p>No DAT catalogues assigned to this system. Import a DAT in the DAT workspace.</p>
      )}
      <div className="inspector-matches">
        {catalogues.map((dat) => {
          const records = validation?.records.filter((record) => record.datId === dat.id) ?? [];
          const matches = records.filter((record) => record.datGameId !== null);
          const status =
            matches.length > 1
              ? 'ambiguous'
              : matches.length
                ? 'verified'
                : records.length
                  ? 'no-match'
                  : 'not-validated';
          const label =
            matches.length > 1
              ? 'Multiple matches'
              : matches.length
                ? 'Verified'
                : records.length
                  ? 'No match'
                  : 'Not validated';
          return (
            <article className="inspector-match" key={dat.id}>
              <strong className="inspector-match-title">{dat.name}</strong>
              <span className="release-status" data-status={status}>
                {label}
              </span>
              {matches.map((record) => (
                <div className="inspector-match-release" key={record.id}>
                  {record.datGameName ?? `DAT release ${record.datGameId}`}
                </div>
              ))}
              <button disabled={!validation?.eligible || busy} onClick={() => onValidate(dat.id)}>
                {records.length ? 'Validate again' : 'Validate'}
              </button>
            </article>
          );
        })}
      </div>
    </>
  );
}
