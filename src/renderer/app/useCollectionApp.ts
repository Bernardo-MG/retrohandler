import { useCallback, useEffect, useRef, useState } from 'react';
import type { SettingsSnapshot, AppSettings } from '../../shared';
import type {
  CollectionBrowseQuery,
  CollectionLibraryEntry,
  GameGroup
} from '../../contracts/collection-library';
import type { DatCatalogueReceipt } from '../../contracts/collection-identification';
import type {
  CollectionMetadata,
  ReferenceCatalogues,
  ArtworkType,
  ArtworkCandidate
} from '../../contracts/collection-metadata';
import type { CollectionEnrichmentRequest } from '../../contracts/collection-api';
import type { MetadataField } from '../../contracts/collection-metadata';
import { collectionApi } from '../api/desktop-api';
import { watchTheme } from './theme';
import { CollectionSelection } from './collection-selection';

export function useCollectionApp(initial: SettingsSnapshot) {
  const api = collectionApi();
  const [settings, setSettings] = useState(initial.settings);
  const [query, setQuery] = useState<CollectionBrowseQuery>({
    search: '',
    systemId: null,
    sort: 'title',
    descending: false,
    offset: 0,
    limit: 50
  });
  const [rows, setRows] = useState<CollectionLibraryEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [systems, setSystems] = useState<readonly { id: string; name: string }[]>([]);
  const [groups, setGroups] = useState<GameGroup[]>([]);
  const [dats, setDats] = useState<DatCatalogueReceipt[]>([]);
  const [groupTitle, setGroupTitle] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [detailState, setDetailState] = useState(CollectionSelection.emptyDetail);
  const { detail, files, identity, artworks, candidates } = detailState;
  function setDetail(value: CollectionMetadata | null) {
    setDetailState((old) => (value ? { ...old, detail: value } : CollectionSelection.emptyDetail()));
  }
  const [references, setReferences] = useState<ReferenceCatalogues | null>(null);
  const [error, setError] = useState(initial.warning ?? '');
  const [notice, setNotice] = useState('');
  const [progress, setProgress] = useState('');
  const [canCancel, setCanCancel] = useState(false);
  const jobId = useRef<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [panel, setPanel] = useState<'settings' | 'export' | null>(null);
  const active = useRef(false);
  const cancellation = useRef<(() => Promise<boolean>) | null>(null);
  useEffect(() => {
    const subscriptions = [
      api.onCollectionScanProgress(({ jobId: id, progress: p }) => {
        if (jobId.current === id) {
          setProgress(`${p.filesVisited} files visited; ${p.gamesFound} releases; ${p.warnings} warnings`);
        }
      }),
      api.onCollectionInspectionProgress(({ jobId: id, progress: p }) => {
        if (jobId.current === id) {
          setProgress(`Inspected ${p.processed} / ${p.total} files`);
        }
      }),
      api.onCollectionEnrichmentProgress(({ jobId: id, progress: p }) => {
        if (jobId.current === id) {
          setProgress(
            `${p.processed} / ${p.total} releases; ${p.metadataUpdated} metadata updates; ${p.artworksAdded} artworks; ${p.errors} errors`
          );
        }
      })
    ];
    return () => subscriptions.forEach((unsubscribe) => unsubscribe());
  }, [api]);
  useEffect(() => watchTheme(settings.appearance.theme), [settings.appearance.theme]);
  const refresh = useCallback(
    async (next: CollectionBrowseQuery) => {
      const id = crypto.randomUUID();
      cancellation.current = () => api.cancelCollectionQuery(id);
      setCanCancel(true);
      const page = await api.queryCollection(next, id);
      cancellation.current = null;
      setCanCancel(false);
      setRows(page.items);
      setTotal(page.total);
      setQuery(next);
      setSelected([]);
      const [configuration, games, catalogues, refs] = await Promise.all([
        api.getSystemConfiguration(),
        api.listGameGroups(),
        api.listCollectionDats(),
        api.getReferenceCatalogues()
      ]);
      setSystems(configuration.catalogue.systems);
      setGroups(games);
      setDats(catalogues);
      setReferences(refs);
    },
    [api]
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
      cancellation.current = null;
      jobId.current = null;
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
      api.getCollectionMetadata(id),
      api.getCollectionFiles(id),
      api.getCollectionIdentification(id),
      api.listCollectionArtworks(id)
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
    setDetailState(CollectionSelection.emptyDetail());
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
      void cancellation.current?.().catch((reason) => setError(String(reason)));
    },
    scan: (system: string) =>
      void run(async () => {
        const folder = await api.chooseCollectionFolder();
        if (folder) {
          const id = crypto.randomUUID();
          jobId.current = id;
          setCanCancel(true);
          cancellation.current = () => api.cancelCollectionScan(id);
          const receipt = await api.scanCollection(folder, system, id);
          setNotice(`${receipt.roms.length} releases registered; ${receipt.warnings.length} warnings.`);
          await refresh({ ...query, systemId: system, offset: 0 });
        }
      }),
    inspect: (id: string) =>
      void updateDetail(async () => {
        const job = crypto.randomUUID();
        jobId.current = job;
        setCanCancel(true);
        cancellation.current = () => api.cancelCollectionInspection(job);
        await api.inspectCollectionRom(id, job);
      }),
    inspectSystem: (system: string) =>
      void mutate(async () => {
        const job = crypto.randomUUID();
        jobId.current = job;
        setCanCancel(true);
        cancellation.current = () => api.cancelCollectionInspection(job);
        await api.inspectCollectionSystem(system, job);
      }),
    applyMetadata: (provider: string, candidate: string, fields: readonly MetadataField[]) =>
      void updateDetail(() => api.applyCollectionMetadata(provider, detail!.romId, candidate, fields)),
    enrich: (request: CollectionEnrichmentRequest) =>
      void run(async () => {
        const id = crypto.randomUUID();
        jobId.current = id;
        setCanCancel(true);
        cancellation.current = () => api.cancelCollectionEnrichment(id);
        const result = await api.enrichCollectionMetadata(request, id);
        setNotice(
          `${result.cancelled ? 'Cancelled' : 'Finished'}: ${result.processed} releases; ${result.metadataUpdated} metadata updates; ${result.artworksAdded} artworks; ${result.unresolved} unresolved; ${result.errors} errors.`
        );
        if (detail) {
          await open(detail.romId);
        }
        await refresh(query);
      }),
    importDat: () => void mutate(() => api.importCollectionDat()),
    removeDat: (id: number) => void mutate(() => api.removeCollectionDat(id)),
    remove: () =>
      void mutate(async () => {
        await api.removeCollectionRoms(selected);
        setDetailState((old) => CollectionSelection.afterRemoval(old, selected));
      }),
    closeDetail,
    assignSystem: (id: string) => void mutate(() => api.setCollectionSystem(id, selected)),
    createGroup: (title: string) => void mutate(() => api.createGameGroup(title, selected)),
    assignGroup: (id: number | null) => void mutate(() => api.setGameGroup(id, selected)),
    renameGroup: (id: number, title: string) => void mutate(() => api.renameGameGroup(id, title)),
    removeGroup: (id: number) => void mutate(() => api.removeGameGroup(id)),
    open: (id: string) => void run(() => open(id)),
    saveMetadata: () =>
      void updateDetail(() =>
        detail
          ? api.updateCollectionMetadata(detail.romId, {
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
        const folder = await api.chooseCollectionFolder();
        if (folder) {
          await api.relocateCollectionRom(id, folder, entry);
        }
      }),
    findArtwork: (type: ArtworkType) =>
      void run(async () => {
        if (detail) {
          const providers = await api.listCollectionArtworkProviders();
          const provider = providers.find((p) => p.artworkTypes.includes(type));
          if (!provider) {
            throw new Error('No provider supports this artwork type.');
          }
          const found = await api.searchCollectionArtwork(provider.id, {
            type,
            system: detail.systemId,
            query: detail.title
          });
          setDetailState((old) => (old.detail?.romId === detail.romId ? { ...old, candidates: found } : old));
        }
      }),
    assignArtwork: (candidate: ArtworkCandidate) =>
      void updateDetail(() => api.assignCollectionArtwork(detail!.romId, candidate.type, candidate.filename)),
    removeArtwork: (type: ArtworkType) =>
      void updateDetail(() => api.removeCollectionArtwork(detail!.romId, type))
  };
}
