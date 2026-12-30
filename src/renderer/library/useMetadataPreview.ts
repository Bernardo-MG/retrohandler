import { useEffect, useState } from 'react';
import { desktopApi } from '../api/desktop-api';
import type { MetadataPatch } from '../../contracts/metadata/rom-metadata';

export function useMetadataPreview(romId: string | undefined, provider: string, candidate: string) {
  const previewKey = JSON.stringify([romId, provider, candidate]);
  const [preview, setPreview] = useState<{ key: string; patch?: MetadataPatch; error?: string } | null>(null);
  useEffect(() => {
    setPreview(null);
    if (!romId || !provider || !candidate) {
      return;
    }
    let active = true;
    void desktopApi()
      .previewRomMetadata(provider, romId, candidate)
      .then(
        (patch) => {
          if (active) {
            setPreview({ key: previewKey, patch });
          }
        },
        (reason: unknown) => {
          if (active) {
            setPreview({ key: previewKey, error: String(reason) });
          }
        }
      );
    return () => {
      active = false;
    };
  }, [romId, provider, candidate, previewKey]);
  return { preview, previewKey };
}
