import { useEffect, useState } from 'react';
import type { SystemConfigurationSnapshot } from '../../shared';
import { desktopApi } from '../api/desktop-api';

export function useSystemCatalogue() {
  const [catalogue, setCatalogue] = useState<SystemConfigurationSnapshot['catalogue'] | null>(null);
  useEffect(() => {
    let active = true;
    void desktopApi().getSystemConfiguration().then(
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

export function useSuggestedSystems(): string[] {
  const catalogue = useSystemCatalogue();
  return [...new Set(catalogue?.systems.filter((system) => system.enabled).map((system) => system.name) ?? [])];
}
