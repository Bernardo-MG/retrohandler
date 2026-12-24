import { useCallback, useEffect, useRef, useState } from 'react';
import type { SettingsSnapshot, AppSettings } from '../../contracts/settings';
import type { LibraryBrowseQuery, LibraryEntry, GameGroup } from '../../contracts/library-browse';
import type { DatCatalogueReceipt } from '../../contracts/identification';
import type {
  RomMetadataDetails,
  ReferenceCatalogues,
  ArtworkType,
  ArtworkCandidate
} from '../../contracts/rom-metadata';
import type { RomEnrichmentRequest } from '../../contracts/library-api';
import type { MetadataField } from '../../contracts/rom-metadata';
import { desktopApi } from '../api/desktop-api';
import { watchTheme } from './theme';
import { LibraryJob } from './library-job';
import { LibrarySelection } from './library-selection';

export function useLibraryApp(initial: SettingsSnapshot) {
  const api = desktopApi();
  const [settings, setSettings] = useState(initial.settings);
  const [query, setQuery] = useState<LibraryBrowseQuery>({
    search: '',
    systemId: null,
    sort: 'title',
    descending: false,
    offset: 0,
    limit: 50
  });
  const [rows, setRows] = useState<LibraryEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [systems, setSystems] = useState<readonly { id: string; name: string }[]>([]);
  const [groups, setGroups] = useState<GameGroup[]>([]);
  const [dats, setDats] = useState<DatCatalogueReceipt[]>([]);
  const [groupTitle, setGroupTitle] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [detailState, setDetailState] = useState(LibrarySelection.emptyDetail);
  const { detail, files, identity, artworks, candidates } = detailState;
  function setDetail(value: RomMetadataDetails | null) {
    setDetailState((old) =>
      value ? LibrarySelection.withMetadata(old, value) : LibrarySelection.emptyDetail()
    );
  }
  const [references, setReferences] = useState<ReferenceCatalogues | null>(null);
  const [error, setError] = useState(initial.warning ?? '');
  const [notice, setNotice] = useState('');
  const [progress, setProgress] = useState('');
  const [canCancel, setCanCancel] = useState(false);
  const [job] = useState(() => new LibraryJob());
  const [busy, setBusy] = useState(false);
  const [panel, setPanel] = useState<'settings' | 'export' | null>(null);
  const active = useRef(false);
  const executeJob = useCallback(
    async <T>(id: string, cancel: () => Promise<boolean>, action: () => Promise<T>) => {
      setCanCancel(true);
      try {
        return await job.execute(id, cancel, action);
      } finally {
        setCanCancel(false);
        setProgress('');
      }
    },
    [job]
  );
  useEffect(() => {
    const subscriptions = [
      api.onRomScanProgress(({ jobId: id, progress: p }) => {
        if (job.matches(id)) {
          setProgress(`${p.filesVisited} files visited; ${p.romsFound} releases; ${p.warnings} warnings`);
        }
      }),
      api.onInspectionProgress(({ jobId: id, progress: p }) => {
        if (job.matches(id)) {
          setProgress(`Inspected ${p.processed} / ${p.total} files`);
        }
      }),
      api.onRomEnrichmentProgress(({ jobId: id, progress: p }) => {
        if (job.matches(id)) {
          setProgress(
            `${p.processed} / ${p.total} releases; ${p.metadataUpdated} metadata updates; ${p.artworksAdded} artworks; ${p.errors} errors`
          );
        }
      })
    ];
    return () => subscriptions.forEach((unsubscribe) => unsubscribe());
  }, [api, job]);
  useEffect(() => watchTheme(settings.appearance.theme), [settings.appearance.theme]);
  const refresh = useCallback(
    async (next: LibraryBrowseQuery) => {
      const id = crypto.randomUUID();
      const page = await executeJob(
        id,
        () => api.cancelLibraryQuery(id),
        () => api.queryLibrary(next, id)
      );
      setRows(page.items);
      setTotal(page.total);
      setQuery(next);
      setSelected([]);
      const [configuration, games, catalogues, refs] = await Promise.all([
        api.getSystemConfiguration(),
        api.listGameGroups(),
        api.listDatCatalogues(),
        api.getReferenceCatalogues()
      ]);
      setSystems(configuration.catalogue.systems);
      setGroups(games);
      setDats(catalogues);
      setReferences(refs);
    },
    [api, executeJob]
  );
  const run = useCallback(async (action: () => Promise<void>) => {
    if (active.current) {
      return;
    }
    active.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
    } catch (reason) {
      setError(String(reason));
    } finally {
      setCanCancel(false);
      setProgress('');
      active.current = false;
      setBusy(false);
    }
  }, []);
  const initialQuery = useRef(query);
  useEffect(() => {
    void run(() => refresh(initialQuery.current));
  }, [run, refresh]);
  async function open(id: string) {
    const [metadata, physical, identification, images] = await Promise.all([
      api.getRomMetadata(id),
      api.getRomFiles(id),
      api.getRomIdentification(id),
      api.listRomArtworks(id)
    ]);
    setDetailState({
      detail: metadata,
      files: physical,
      identity: identification,
      artworks: images,
      candidates: []
    });
  }
  function closeDetail() {
    setDetailState(LibrarySelection.emptyDetail());
  }
  function mutate(action: () => Promise<unknown>) {
    return run(async () => {
      await action();
      await refresh({ ...query, offset: 0 });
    });
  }
  function updateDetail(action: () => Promise<unknown>) {
    return run(async () => {
      if (detail) {
        await action();
        await open(detail.romId);
        await refresh(query);
      }
    });
  }
  return {
    settings,
    query,
    rows,
    total,
    systems,
    groups,
    dats,
    selected,
    detail,
    files,
    identity,
    artworks,
    references,
    candidates,
    error,
    notice,
    busy,
    progress,
    canCancel,
    panel,
    setPanel,
    setQuery,
    setDetail,
    setError,
    groupTitle,
    setGroupTitle,
    saveSettings: (value: AppSettings) => {
      setSettings(value);
      setPanel(null);
      void run(() => refresh(query));
    },
    rememberExport: (value: AppSettings['export']) => {
      void run(async () => setSettings(await api.saveSettings({ export: value })));
    },
    search: () => void run(() => refresh({ ...query, offset: 0 })),
    page: (offset: number) => void run(() => refresh({ ...query, offset })),
    toggle: (id: string) =>
      setSelected((old) => (old.includes(id) ? old.filter((x) => x !== id) : [...old, id])),
    cancel: () => {
      void job.cancel().catch((reason) => setError(String(reason)));
    },
    scan: (system: string) =>
      void run(async () => {
        const folder = await api.chooseRomFolder();
        if (folder) {
          const id = crypto.randomUUID();
          const receipt = await executeJob(
            id,
            () => api.cancelRomScan(id),
            () => api.scanRoms(folder, system, id)
          );
          setNotice(`${receipt.roms.length} releases registered; ${receipt.warnings.length} warnings.`);
          await refresh({ ...query, systemId: system, offset: 0 });
        }
      }),
    inspect: (id: string) =>
      void updateDetail(async () => {
        const job = crypto.randomUUID();
        await executeJob(
          job,
          () => api.cancelInspection(job),
          () => api.inspectRom(id, job)
        );
      }),
    inspectSystem: (system: string) =>
      void mutate(async () => {
        const job = crypto.randomUUID();
        await executeJob(
          job,
          () => api.cancelInspection(job),
          () => api.inspectSystem(system, job)
        );
      }),
    applyMetadata: (provider: string, candidate: string, fields: readonly MetadataField[]) =>
      void updateDetail(() => api.applyRomMetadata(provider, detail!.romId, candidate, fields)),
    enrich: (request: RomEnrichmentRequest) =>
      void run(async () => {
        const id = crypto.randomUUID();
        const result = await executeJob(
          id,
          () => api.cancelRomEnrichment(id),
          () => api.enrichRomMetadata(request, id)
        );
        setNotice(
          `${result.cancelled ? 'Cancelled' : 'Finished'}: ${result.processed} releases; ${result.metadataUpdated} metadata updates; ${result.artworksAdded} artworks; ${result.unresolved} unresolved; ${result.errors} errors.`
        );
        if (detail) {
          await open(detail.romId);
        }
        await refresh(query);
      }),
    importDat: () => void mutate(() => api.importDatCatalogue()),
    removeDat: (id: number) => void mutate(() => api.removeDatCatalogue(id)),
    remove: () =>
      void mutate(async () => {
        await api.removeRoms(selected);
        setDetailState((old) => LibrarySelection.afterRemoval(old, selected));
      }),
    closeDetail,
    assignSystem: (id: string) => void mutate(() => api.assignRomSystem(id, selected)),
    createGroup: (title: string) => void mutate(() => api.createGameGroup(title, selected)),
    assignGroup: (id: number | null) => void mutate(() => api.setGameGroup(id, selected)),
    renameGroup: (id: number, title: string) => void mutate(() => api.renameGameGroup(id, title)),
    removeGroup: (id: number) => void mutate(() => api.removeGameGroup(id)),
    open: (id: string) => void run(() => open(id)),
    saveMetadata: () =>
      void updateDetail(() =>
        detail
          ? api.updateRomMetadata(detail.romId, {
              title: detail.title,
              version: detail.version,
              description: detail.description,
              releaseDate: detail.releaseDate,
              maxPlayers: detail.maxPlayers,
              genres: detail.genres,
              regions: detail.regions,
              languages: detail.languages,
              developers: detail.developers,
              publishers: detail.publishers
            })
          : Promise.resolve()
      ),
    relocate: (id: string, entry: string) =>
      void updateDetail(async () => {
        const folder = await api.chooseRomFolder();
        if (folder) {
          await api.relocateRom(id, folder, entry);
        }
      }),
    findArtwork: (type: ArtworkType) =>
      void run(async () => {
        if (detail) {
          const providers = await api.listArtworkProviders();
          const provider = providers.find((p) => p.artworkTypes.includes(type));
          if (!provider) {
            throw new Error('No provider supports this artwork type.');
          }
          const found = await api.searchRomArtwork(provider.id, {
            type,
            system: detail.systemId,
            query: detail.title
          });
          setDetailState((old) => LibrarySelection.withCandidates(old, detail, found));
        }
      }),
    assignArtwork: (candidate: ArtworkCandidate) =>
      void updateDetail(async () => {
        if (
          detail &&
          candidates.some((c) => c.type === candidate.type && c.filename === candidate.filename)
        ) {
          await api.assignRomArtwork(detail.romId, candidate.type, candidate.filename);
        }
      }),
    removeArtwork: (type: ArtworkType) => void updateDetail(() => api.removeRomArtwork(detail!.romId, type))
  };
}
