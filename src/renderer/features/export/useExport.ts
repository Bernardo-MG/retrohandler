import { useEffect, useState } from 'react';
import type { ExportPreferences } from '../../../shared';
import { desktopApi } from '../../api/desktop-api';
import { useControllerState } from '../../hooks/useControllerState';
import { useCapabilityPlugins } from '../plugins/useCapabilityPlugins';
import { useSystemCatalogue } from '../../utils/suggested-systems';
import { ExportController } from './ExportController';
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
  const [mappingSnapshot, setMappingSnapshot] = useState<{
    id: string;
    mappings: Readonly<Record<string, string>>;
  } | null>(null);
  useEffect(() => {
    let active = true;
    if (exporterId && configurable) {
      void desktopApi()
        .getPluginConfiguration(exporterId)
        .then(
          (snapshot) => {
            if (active) {
              const mappings = Object.fromEntries(
                Object.entries(snapshot.mappings).filter(
                  (entry): entry is [string, string] => typeof entry[1] === 'string'
                )
              );
              setMappingSnapshot({ id: exporterId, mappings });
            }
          },
          () => {
            if (active) {
              setMappingSnapshot(null);
            }
          }
        );
    }
    return () => {
      active = false;
    };
  }, [exporterId, configurable]);
  const defaultMappings = mappingSnapshot?.id === exporterId ? mappingSnapshot.mappings : {};
  useEffect(() => {
    if (exporterId && exporterId !== state.exporterId) {
      controller.selectExporter(exporterId);
    }
  }, [controller, exporterId, state.exporterId]);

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
    mappings: mappingRows(systems, overrides, catalogue, defaultMappings),
    preview: plan && exporterId === state.exporterId ? { plan, summary: summarizePlan(plan) } : null,
    completed: completed ? { ...completed, summary: summarizePlan(completed.plan) } : null,
    busy,
    error,
    done,
    changeArtwork: controller.changeArtwork,
    changeMapping: controller.changeMapping,
    choose: controller.choose,
    requestPreview: () => controller.requestPreview(source, exporterId),
    run: () => controller.run(source, exporterId)
  };
}

export type ExportViewModel = ReturnType<typeof useExport>;
