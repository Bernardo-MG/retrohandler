import { useEffect, useState } from 'react';
import type { PluginInfo } from '../../../contracts/plugins/contracts';
import { desktopApi } from '../../api/desktop-api';

/** Discover installed capabilities without maintaining a second registry in the renderer. */
export function useCapabilityPlugins() {
  const [plugins, setPlugins] = useState<PluginInfo[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    void desktopApi()
      .listPlugins()
      .then(
        (entries) => {
          if (active) {
            setPlugins(entries);
            setLoading(false);
          }
        },
        (reason: unknown) => {
          if (active) {
            setError(String(reason));
            setLoading(false);
          }
        }
      );
    return () => {
      active = false;
    };
  }, []);
  return { plugins, error, loading };
}
