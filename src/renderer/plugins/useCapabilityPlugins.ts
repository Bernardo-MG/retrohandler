import { useEffect, useState } from 'react';

/** Load one capability from its dedicated discovery endpoint. */
export function useCapabilityPlugins<T>(load: () => Promise<T[]>) {
  const [plugins, setPlugins] = useState<T[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setPlugins([]);
    setError('');
    setLoading(true);
    void load().then(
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
  }, [load]);

  return { plugins, error, loading };
}
