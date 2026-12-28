import { useState } from 'react';
import { type useSystemManagement } from './useSystemManagement';

export function useSystemManagementView(model: ReturnType<typeof useSystemManagement>) {
  const [search, setSearch] = useState('');
  const {
    draft,
    selected,
    busy,
    error,
    warning,
    confirmReset,
    notice,
    system,
    dirty,
    select,
    add,
    changeSystem,
    discard,
    requestReset,
    cancelReset,
    save,
    reset
  } = model;

  function addSystem() {
    setSearch('');
    add();
  }
  return {
    search,
    setSearch,
    draft,
    selected,
    busy,
    error,
    warning,
    confirmReset,
    notice,
    system,
    dirty,
    select,
    changeSystem,
    discard,
    requestReset,
    cancelReset,
    save,
    reset,
    addSystem
  };
}
