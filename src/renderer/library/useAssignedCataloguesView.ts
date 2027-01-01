import { useEffect, useMemo, useState } from 'react';
import type { DatCoverage } from '../../contracts/dat-browse';
import { desktopApi } from '../api/desktop-api';
import { DatBrowserController } from '../dats/DatBrowserController';

export function useAssignedCataloguesView(
  catalogues: readonly { id: number; name: string; games: number }[],
  coverageRevision: number
) {
  const controller = useMemo(() => new DatBrowserController(desktopApi()), []);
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
    const ids = idsKey ? idsKey.split(',').map((id) => ({ id: Number(id) })) : [];
    void controller
      .assignedCoverage(ids)
      .then((entries) => {
        if (active) {
          setCoverage(entries);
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
  }, [controller, idsKey, expanded, coverageRevision]);

  return { setExpanded, coverage, error };
}
