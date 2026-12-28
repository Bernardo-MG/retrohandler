import { useEffect, useMemo, useState } from 'react';
import type { DatCoverage } from '../../contracts/dat-browse';
import { desktopApi } from '../api/desktop-api';
import { DatBrowserController } from '../dats/DatBrowserController';

export function useAssignedCataloguesView(
  catalogues: readonly { id: number; name: string; games: number }[],
  busy: boolean
) {
  const controller = useMemo(() => new DatBrowserController(desktopApi()), []);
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
    void controller
      .assignedCoverage(catalogues)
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
  }, [controller, catalogues, expanded, busy]);

  return { setExpanded, coverage, error };
}
