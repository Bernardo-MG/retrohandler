import { useEffect, useRef, useState } from 'react';
import type { AppSettings, ScanReceipt, SettingsSnapshot } from '../../shared';
import { desktopApi } from '../api/desktop-api';
import { useControllerState } from '../hooks/useControllerState';
import { EnrichmentController } from '../features/metadata/EnrichmentController';
import { useIdentification } from '../features/identification/useIdentification';
import { useLibrary } from '../features/library/useLibrary';
import { useScan } from '../features/scanner/useScan';
import { usePreferences } from '../features/settings/usePreferences';

export function useApp(initial: SettingsSnapshot) {
  const [error, setError] = useState(initial.warning ?? '');
  const [showSettings, setShowSettings] = useState(false);
  const [showExport, setShowExport] = useState(false);
  const settingsButton = useRef<HTMLButtonElement>(null);
  const library = useLibrary(initial.settings.library, setError);
  const preferences = usePreferences(initial.settings, library.preferences, library.ready, setError);
  const scanner = useScan(library.preferences.systemId, scanCompleted, setError, showSettings);
  const identification = useIdentification(library.preferences.systemId, library.refresh, setError);
  const [enrichmentController, enrichment] = useControllerState(() => new EnrichmentController(desktopApi()));
  useEffect(() => enrichmentController.connect(), [enrichmentController]);
  const workspaceBlocked =
    !library.ready ||
    scanner.busy ||
    identification.identifying ||
    identification.importing ||
    enrichment.busy ||
    library.mutating ||
    showSettings ||
    showExport ||
    !!library.details;

  async function scanCompleted(receipt: ScanReceipt) {
    await library.reloadSources();
    library.selectSystem(receipt.systemId);
  }
  function openSettings() {
    if (!workspaceBlocked) {
      setShowSettings(true);
    }
  }
  function closeSettings() {
    setShowSettings(false);
    requestAnimationFrame(() => settingsButton.current?.focus());
  }
  function saveSettings(next: AppSettings) {
    preferences.applyPreferences(next);
    library.applyPreferences(next.library);
    closeSettings();
  }
  function openExport() {
    if (!workspaceBlocked) {
      setShowExport(true);
    }
  }
  function closeExport() {
    setShowExport(false);
  }
  function dismissError() {
    setError('');
  }

  return {
    library,
    preferences,
    scanner,
    identification,
    enrichment: {
      ...enrichment,
      run: () =>
        enrichmentController.run(
          library.preferences.systemId,
          preferences.settings.metadata,
          library.refresh,
          setError
        ),
      cancel: () => enrichmentController.cancel(setError)
    },
    workspaceBlocked,
    error,
    dismissError,
    settingsButton,
    showSettings,
    openSettings,
    closeSettings,
    saveSettings,
    showExport,
    openExport,
    closeExport
  };
}

export type AppViewModel = ReturnType<typeof useApp>;
