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
  const { offset } = state;
  useEffect(() => {
    void controller.loadCoverage(catalogue.id);
    void controller.loadPage(catalogue.id);
    return () => controller.dispose();
  }, [controller, catalogue.id]);
  return {
    ...state,
    setSelected: controller.setSelected,
    match: async () => {
      if (await onMatch()) {
        await controller.refreshAfterMatch(catalogue.id);
      }
    },
    changeSearch: (event: ChangeEvent<HTMLInputElement>) =>
      controller.changeQuery(catalogue.id, { search: event.target.value }),
    changeFilter: (event: ChangeEvent<HTMLSelectElement>) =>
      controller.changeQuery(catalogue.id, {
        filter: DAT_COVERAGE_STATUSES.find((status) => status === event.target.value)
      }),
    previousPage: () => controller.changeQuery(catalogue.id, { offset: Math.max(0, offset - pageSize) }),
    nextPage: () => controller.changeQuery(catalogue.id, { offset: offset + pageSize })
  };
}
