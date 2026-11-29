import { useEffect, useState } from 'react';
import type { SystemConfigurationSnapshot } from '../../shared';
import { desktopApi } from '../api/desktop-api';

export function useSystemCatalogue() {
  const [catalogue, setCatalogue] = useState<SystemConfigurationSnapshot['catalogue'] | null>(null);
  useEffect(() => {
    let active = true;
    void desktopApi()
      .getSystemConfiguration()
      .then(
        (snapshot) => {
          if (active) {
            setCatalogue(snapshot.catalogue);
          }
        },
        () => undefined
      );
    return () => {
      active = false;
    };
  }, []);
  return catalogue;
}

export function suggestedSystems(
  catalogue: SystemConfigurationSnapshot['catalogue'] | null
): string[] {
  return [...new Set(catalogue?.systems.map((system) => system.name) ?? [])];
}

export function useSuggestedSystems(): string[] {
  return suggestedSystems(useSystemCatalogue());
}
