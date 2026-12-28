import { useEffect, useMemo, useState } from 'react';
import type { DatCoverage, DatGameDetails, DatGameRecord } from '../../contracts/dat-browse';
import { COMPLETENESS_STATUSES, type CompletenessStatus } from '../../contracts/identification';
import type { DatCatalogueSummary } from '../../domain/model/dat-catalogue';
import { desktopApi } from '../api/desktop-api';
import type { ChangeEvent } from 'react';
import { DatBrowserController } from './DatBrowserController';
const pageSize = 50;

export function useDatBrowserView(catalogue: DatCatalogueSummary) {
  const controller = useMemo(() => new DatBrowserController(desktopApi()), []);
  const [coverage, setCoverage] = useState<DatCoverage | null>(null);
  const [filter, setFilter] = useState<CompletenessStatus | undefined>();
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const [page, setPage] = useState<{ items: DatGameRecord[]; total: number } | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [detail, setDetail] = useState<DatGameDetails | null>(null);
  const [error, setError] = useState('');
  const [detailError, setDetailError] = useState('');
  const [coverageError, setCoverageError] = useState('');

  useEffect(() => {
    let active = true;
    void controller
      .coverage(catalogue.id)
      .then((value) => {
        if (active) {
          setCoverage(value);
        }
      })
      .catch((reason: unknown) => {
        if (active) {
          setCoverageError(String(reason));
        }
      });
    return () => {
      active = false;
    };
  }, [controller, catalogue.id]);

  useEffect(() => {
    let active = true;
    setPage(null);
    setError('');
    void controller
      .page({ datId: catalogue.id, search, coverage: filter, offset, limit: pageSize })
      .then((value) => {
        if (active) {
          setPage(value);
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
  }, [controller, catalogue.id, search, filter, offset]);

  useEffect(() => {
    let active = true;
    setDetail(null);
    setDetailError('');
    if (selected !== null) {
      void controller
        .detail(selected)
        .then((value) => {
          if (active) {
            setDetail(value.detail);
            setDetailError(value.error);
          }
        })
        .catch((reason: unknown) => {
          if (active) {
            setDetailError(String(reason));
          }
        });
    }
    return () => {
      active = false;
    };
  }, [controller, selected]);

  function changeSearch(event: ChangeEvent<HTMLInputElement>) {
    setSearch(event.target.value);
    setOffset(0);
    setSelected(null);
  }

  function changeFilter(event: ChangeEvent<HTMLSelectElement>) {
    setFilter(COMPLETENESS_STATUSES.find((status) => status === event.target.value));
    setOffset(0);
    setSelected(null);
  }

  function previousPage() {
    setOffset(Math.max(0, offset - pageSize));
    setSelected(null);
  }

  function nextPage() {
    setOffset(offset + pageSize);
    setSelected(null);
  }
  return {
    coverage,
    filter,
    search,
    offset,
    page,
    selected,
    detail,
    error,
    detailError,
    coverageError,
    setSelected,
    changeSearch,
    changeFilter,
    previousPage,
    nextPage
  };
}
