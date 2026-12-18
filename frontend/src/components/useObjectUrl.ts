import { useEffect, useState } from 'react';

/** Keeps one object URL alive for the currently displayed blob. */
export function useObjectUrl(blob: Blob | null): string {
  const [resource, setResource] = useState<{ blob: Blob; url: string } | null>(null);
  useEffect(() => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    setResource({ blob, url });
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  return resource && resource.blob === blob ? resource.url : '';
}
