import { useEffect, useState } from 'react';
import type { DatCoverage } from '../../contracts/dat-browse';
import { desktopApi } from '../api/desktop-api';

export function useAssignedCataloguesView(
  catalogues: readonly { id: number; name: string; games: number }[],
  busy: boolean
) {
  const [expanded, setExpanded] = useState(false);
  const [coverage, setCoverage] = useState<Record<number, DatCoverage>>({});
  const [error, setError] = useState('');

  useEffect(() => {
    if (!expanded || busy) {
      return;
    }
    let active = true;
    setCoverage({});
    setError('');
    void Promise.all(catalogues.map(async ({ id }) => [id, await desktopApi().getDatCoverage(id)] as const))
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
  }, [catalogues, expanded, busy]);

  return { setExpanded, coverage, error };
}
