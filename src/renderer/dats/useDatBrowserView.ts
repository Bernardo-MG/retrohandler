import { useEffect } from 'react';
import { DAT_COVERAGE_STATUSES } from '../../contracts/dat-browse';
import type { DatCatalogueSummary } from '../../domain/model/dat-catalogue';
import { desktopApi } from '../api/desktop-api';
import type { ChangeEvent } from 'react';
import { DatBrowserController, pageSize } from './DatBrowserController';
import { useControllerState } from '../hooks/useControllerState';

export function useDatBrowserView(
  catalogue: DatCatalogueSummary,
  onMatch: () => Promise<boolean | undefined>
) {
  const [controller, state] = useControllerState(() => new DatBrowserController(desktopApi()));
  const { search, filter, offset } = state;
  useEffect(() => {
    void controller.loadCoverage(catalogue.id);
    return () => controller.dispose();
  }, [controller, catalogue.id]);
  useEffect(() => {
    void controller.loadPage(catalogue.id);
  }, [controller, catalogue.id, search, filter, offset]);
  return {
    ...state,
    setSelected: controller.setSelected,
    match: async () => {
      if (await onMatch()) {
        controller.changeQuery({ offset: 0 });
        await Promise.all([controller.loadCoverage(catalogue.id), controller.loadPage(catalogue.id)]);
      }
    },
    changeSearch: (event: ChangeEvent<HTMLInputElement>) =>
      controller.changeQuery({ search: event.target.value }),
    changeFilter: (event: ChangeEvent<HTMLSelectElement>) =>
      controller.changeQuery({
        filter: DAT_COVERAGE_STATUSES.find((status) => status === event.target.value)
      }),
    previousPage: () => controller.changeQuery({ offset: Math.max(0, offset - pageSize) }),
    nextPage: () => controller.changeQuery({ offset: offset + pageSize })
  };
}
