import { useEffect, useState } from 'react';
import type { SystemConfigurationSnapshot } from '../../contracts/systems';
import { desktopApi } from '../api/desktop-api';

export function useSystemCatalogue(settingsOpen = false) {
  const [catalogue, setCatalogue] = useState<SystemConfigurationSnapshot['catalogue'] | null>(null);

  useEffect(() => {
    if (settingsOpen) {
      return;
    }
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
  }, [settingsOpen]);

  return catalogue;
}
