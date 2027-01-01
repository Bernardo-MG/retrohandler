import type { useLibraryApp } from './useLibraryApp';

/** Show each compatible catalogue independently; a no-match result is not a missing file. */
export function DatValidationView({
  model: m,
  romId,
  systemId
}: {
  model: ReturnType<typeof useLibraryApp>;
  romId: string;
  systemId: string;
}) {
  const catalogues = m.dats.filter((dat) => dat.systemId === systemId);
  const eligible =
    m.systems.some((system) => system.id === systemId && system.autoSelectEntryPoint === true) &&
    m.entryPoints.length === 1 &&
    m.disks.length === 0;
  return (
    <>
      <div className="inspector-section-heading">
        <h3>DAT validation</h3>
      </div>
      {!eligible && (
        <p>Cartridge validation requires a cartridge-enabled system, one entry point and no disks.</p>
      )}
      {!catalogues.length && (
        <p>No DAT catalogues assigned to this system. Import a DAT in the DAT workspace.</p>
      )}
      <div className="inspector-matches">
        {catalogues.map((dat) => {
          const records = m.validations.filter((record) => record.datId === dat.id);
          const matches = records.filter((record) => record.datGameId !== null);
          const status =
            matches.length > 1
              ? 'Multiple matches'
              : matches.length === 1
                ? 'Verified'
                : records.length
                  ? 'No match'
                  : 'Not validated';
          return (
            <article className="inspector-match" key={dat.id}>
              <strong className="inspector-match-title">{dat.name}</strong>
              <span
                className="release-status"
                data-status={matches.length > 1 ? 'ambiguous' : matches.length ? 'complete' : 'unknown'}
              >
                {status}
              </span>
              {matches.map((record) => (
                <div className="inspector-match-release" key={record.id}>
                  {m.identity?.comparisons.find(
                    (comparison) => comparison.datId === dat.id && comparison.gameId === record.datGameId
                  )?.name ?? `DAT release ${record.datGameId}`}
                </div>
              ))}
              <button disabled={!eligible || m.busy} onClick={() => void m.validateCartridge(romId, dat.id)}>
                {records.length ? 'Validate again' : 'Validate'}
              </button>
            </article>
          );
        })}
      </div>
    </>
  );
}
