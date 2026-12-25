import { useEffect, useState } from 'react';
import type { ExportPreferences } from '../../../contracts/settings';
import { desktopApi } from '../../api/desktop-api';
import { useControllerState } from '../../hooks/useControllerState';
import { useCapabilityPlugins } from '../plugins/useCapabilityPlugins';
import { useSystemCatalogue } from '../../utils/useSystemCatalogue';
import { ExportController } from './ExportController';
import { ExportConfigurationController } from './ExportConfigurationController';
import { mappingRows, validPreferences } from './export-model';

export interface ExportPanelProps {
  systemId: string | null;
  onClose(): void;
  preferences: ExportPreferences;
  onPreferencesChange(value: ExportPreferences): void;
}

export function useExport({ systemId, onClose, preferences, onPreferencesChange }: ExportPanelProps) {
  const catalogue = useSystemCatalogue();
  const discovery = useCapabilityPlugins(desktopApi().listExporters);
  const exporters = discovery.plugins;
  const [controller, state] = useControllerState(
    () =>
      new ExportController(
        {
          ...desktopApi(),
          listSystems: async () =>
            (await desktopApi().getLibraryStatistics()).systems.map((row) => ({
              systemId: row.systemId,
              count: row.romCount
            }))
        },
        systemId,
        preferences
      )
  );
  const {
    destination,
    includeArtwork,
    overrides,
    systems,
    review,
    collisionSelections,
    completed,
    busy,
    error,
    done
  } = state;
  useEffect(() => controller.dispose, [controller]);
  const exporter = exporters.find((plugin) => plugin.id === state.exporterId) ?? exporters[0];
  const exporterId = exporter?.id ?? '';
  const [configurationController, configuration] = useControllerState(
    () => new ExportConfigurationController(desktopApi())
  );
  const [configurationAttempt, setConfigurationAttempt] = useState(0);
  useEffect(() => {
    const request = new AbortController();
    void configurationController.load(exporterId, request.signal);
    return () => request.abort();
  }, [configurationController, exporterId, configurationAttempt]);
  const configurationMatches = configuration.exporterId === exporterId;
  const configurationReady =
    !!exporterId &&
    exporterId === state.exporterId &&
    configurationMatches &&
    configuration.status === 'ready';
  const configurationLoading = !!exporterId && (!configurationMatches || configuration.status === 'loading');
  useEffect(() => {
    if (!busy && exporterId && exporterId !== state.exporterId) {
      controller.selectExporter(exporterId);
    }
  }, [controller, exporterId, state.exporterId, busy]);

  useEffect(
    function loadSystems() {
      const request = new AbortController();
      void controller.loadSystems(systemId, request.signal);
      return () => request.abort();
    },
    [controller, systemId]
  );

  useEffect(
    function persistOptions() {
      const value = validPreferences({ destination, includeArtwork, overrides, exporterId });
      if (value && exporterId && exporterId === state.exporterId) {
        onPreferencesChange(value);
      }
    },
    [destination, includeArtwork, overrides, exporterId, state.exporterId, onPreferencesChange]
  );

  return {
    systemId,
    onClose: () => {
      if (!controller.getSnapshot().busy) {
        controller.discardPreparation();
        onClose();
      }
    },
    exporters,
    exporterId,
    discovery,
    selectExporter: controller.selectExporter,
    destination,
    includeArtwork,
    configurationReady,
    canExport: controller.canExport(configurationReady),
    configurationLoading,
    configurationError: configurationMatches ? configuration.error : '',
    configurationWarning: configurationMatches ? configuration.warning : null,
    retryConfiguration: () => setConfigurationAttempt((attempt) => attempt + 1),
    mappings: configurationReady ? mappingRows(systems, overrides, catalogue, configuration.mappings) : [],
    review,
    collisionSelections,
    selectCollisionRom: controller.selectCollisionRom,
    completed,
    busy,
    error,
    done,
    changeArtwork: controller.changeArtwork,
    changeMapping: controller.changeMapping,
    choose: controller.choose,
    run: () => (configurationReady ? controller.run(systemId, exporterId) : undefined)
  };
}

export type ExportViewModel = ReturnType<typeof useExport>;
