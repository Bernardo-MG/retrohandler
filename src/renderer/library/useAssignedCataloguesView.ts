import { useEffect, useState } from 'react';
import type { DatCoverage } from '../../contracts/dat-browse';
import { desktopApi } from '../api/desktop-api';

export function useAssignedCataloguesView(
  catalogues: readonly { id: number; name: string; games: number }[],
  coverageRevision: number
) {
  const idsKey = catalogues
    .map(({ id }) => id)
    .sort((a, b) => a - b)
    .join(',');
  const [expanded, setExpanded] = useState(false);
  const [coverage, setCoverage] = useState<Record<number, DatCoverage>>({});
  const [error, setError] = useState('');

  useEffect(() => {
    if (!expanded) {
      return;
    }
    let active = true;
    setCoverage({});
    setError('');
    const ids = idsKey ? idsKey.split(',').map(Number) : [];
    void Promise.all(ids.map(async (id) => [id, await desktopApi().getDatCoverage(id)] as const))
      .then((entries) => {
        if (active) {
          setCoverage(Object.fromEntries(entries));
        }
      })
      .catch((reason: unknown) => {
        if (active) {
          setError(String(reason));
        }
      });
    return () => {
      active = false;
    };
  }, [idsKey, expanded, coverageRevision]);

  return { setExpanded, coverage, error };
}
