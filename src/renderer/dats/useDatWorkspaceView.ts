import { useState } from 'react';
import type { DatCatalogueSummary } from '../../domain/model/dat-catalogue';
export interface DatWorkspaceProps {
  readonly catalogues: readonly DatCatalogueSummary[];
  readonly systems: readonly { id: string; name: string }[];
  readonly busy: boolean;
  readonly browseId: number | null;
  onBrowse(id: number | null): void;
  onBack(): void;
  onOpenRom(id: string): void;
  onImport(systemId: string, confirmReplacement: () => boolean): void;
  onAssign(id: number, systemId: string): void;
  onRemove(id: number): void;
  onRename(id: number, name: string): Promise<boolean | undefined>;
  onMatch(id: number): Promise<boolean | undefined>;
}

export function useDatWorkspaceView(
  props: Pick<DatWorkspaceProps, 'catalogues' | 'browseId' | 'onImport' | 'onRemove'>
) {
  const { catalogues, browseId, onImport, onRemove } = props;
  const [search, setSearch] = useState('');
  const [systemFilter, setSystemFilter] = useState('');
  const [selected, setSelected] = useState<number | null>(null);
  const [importSystem, setImportSystem] = useState('');
  const [assignment, setAssignment] = useState('');
  const [name, setName] = useState('');
  const [importOpen, setImportOpen] = useState(false);
  const catalogue = catalogues.find((dat) => dat.id === selected);
  const browsing = catalogues.find((dat) => dat.id === browseId);
  const filtered = catalogues.filter(
    (dat) =>
      (!systemFilter || dat.systemId === systemFilter) &&
      dat.name.toLowerCase().includes(search.toLowerCase())
  );

  function chooseDat() {
    setImportOpen(false);
    onImport(importSystem, () =>
      window.confirm('Replace the existing DAT catalogue? ROM files and metadata will not change.')
    );
  }

  function selectCatalogue(dat: DatCatalogueSummary) {
    setSelected(dat.id);
    setAssignment(dat.systemId);
    setName(dat.name);
  }

  function removeCatalogue() {
    if (
      catalogue &&
      window.confirm('Remove this catalogue? Local ROM files and metadata will not be deleted.')
    ) {
      onRemove(catalogue.id);
    }
  }
  return {
    search,
    setSearch,
    systemFilter,
    setSystemFilter,
    selected,
    setSelected,
    importSystem,
    setImportSystem,
    assignment,
    setAssignment,
    name,
    setName,
    importOpen,
    setImportOpen,
    catalogue,
    browsing,
    filtered,
    chooseDat,
    selectCatalogue,
    removeCatalogue
  };
}
