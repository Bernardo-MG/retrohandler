import { useEffect, useState } from 'react';
import type { ExportPreferences } from '../../../shared';
import { desktopApi } from '../../api/desktop-api';
import { useControllerState } from '../../hooks/useControllerState';
import { useCapabilityPlugins } from '../plugins/useCapabilityPlugins';
import { useSystemCatalogue } from '../../utils/suggested-systems';
import { ExportController } from './ExportController';
import { ExportConfigurationController } from './ExportConfigurationController';
import { mappingRows, summarizePlan, validPreferences } from './export-model';

export interface ExportPanelProps {
  source: string | null;
  onClose(): void;
  preferences: ExportPreferences;
  onPreferencesChange(value: ExportPreferences): void;
}

export function useExport({ source, onClose, preferences, onPreferencesChange }: ExportPanelProps) {
  const catalogue = useSystemCatalogue();
  const discovery = useCapabilityPlugins();
  const exporters = discovery.plugins.filter((plugin) => plugin.capabilities.includes('export'));
  const [controller, state] = useControllerState(
    () => new ExportController(desktopApi(), source, preferences)
  );
  const { destination, includeArtwork, overrides, systems, plan, completed, busy, error, done } = state;
  const exporter = exporters.find((plugin) => plugin.id === state.exporterId) ?? exporters[0];
  const exporterId = exporter?.id ?? '';
  const configurable = exporter?.configurable ?? false;
  const [configurationController, configuration] = useControllerState(
    () => new ExportConfigurationController(desktopApi())
  );
  const [configurationAttempt, setConfigurationAttempt] = useState(0);
  useEffect(() => {
    const request = new AbortController();
    void configurationController.load(exporterId, configurable, request.signal);
    return () => request.abort();
  }, [configurationController, exporterId, configurable, configurationAttempt]);
  const configurationMatches = configuration.exporterId === exporterId;
  const configurationReady =
    !!exporterId &&
    exporterId === state.exporterId &&
    configurationMatches &&
    configuration.status === 'ready';
  const configurationLoading =
    !!exporterId && (!configurationMatches || configuration.status === 'loading');
  useEffect(() => {
    if (!busy && exporterId && exporterId !== state.exporterId) {
      controller.selectExporter(exporterId);
    }
  }, [controller, exporterId, state.exporterId, busy]);

  useEffect(
    function loadSystems() {
      const request = new AbortController();
      void controller.loadSystems(source, request.signal);
      return () => request.abort();
    },
    [controller, source]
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
    source,
    onClose,
    exporters,
    exporterId,
    discovery,
    selectExporter: controller.selectExporter,
    destination,
    includeArtwork,
    configurationReady,
    configurationLoading,
    configurationError: configurationMatches ? configuration.error : '',
    configurationWarning: configurationMatches ? configuration.warning : null,
    retryConfiguration: () => setConfigurationAttempt((attempt) => attempt + 1),
    mappings: configurationReady ? mappingRows(systems, overrides, catalogue, configuration.mappings) : [],
    preview: plan && configurationReady ? { plan, summary: summarizePlan(plan) } : null,
    completed: completed ? { ...completed, summary: summarizePlan(completed.plan) } : null,
    busy,
    error,
    done,
    changeArtwork: controller.changeArtwork,
    changeMapping: controller.changeMapping,
    choose: controller.choose,
    requestPreview: () =>
      configurationReady ? controller.requestPreview(source, exporterId) : Promise.resolve(),
    run: () => (configurationReady ? controller.run(source, exporterId) : undefined)
  };
}

export type ExportViewModel = ReturnType<typeof useExport>;
