import { useEffect } from 'react';
import type { DatCatalogueSummary } from '../../domain/model/dat-catalogue';
import { desktopApi } from '../api/desktop-api';
import type { ChangeEvent } from 'react';
import { DatBrowserController, pageSize } from './DatBrowserController';
import { useControllerState } from '../hooks/useControllerState';

export function useDatBrowserView(catalogue: DatCatalogueSummary) {
  const [controller, state] = useControllerState(() => new DatBrowserController(desktopApi()));
  const { offset } = state;
  useEffect(() => {
    void controller.loadPage(catalogue.id);
    return () => controller.dispose();
  }, [controller, catalogue.id]);
  return {
    ...state,
    setSelected: controller.setSelected,
    changeSearch: (event: ChangeEvent<HTMLInputElement>) =>
      controller.changeQuery(catalogue.id, { search: event.target.value }),
    previousPage: () => controller.changeQuery(catalogue.id, { offset: Math.max(0, offset - pageSize) }),
    nextPage: () => controller.changeQuery(catalogue.id, { offset: offset + pageSize })
  };
}
