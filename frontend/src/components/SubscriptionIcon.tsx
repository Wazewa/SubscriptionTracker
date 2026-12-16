import { useEffect, useState } from 'react';
import { readSession, TOKEN_KEY } from '../auth/session';

export default function SubscriptionIcon({ iconUrl }: { name: string; iconUrl?: string }) {
  const token = readSession(TOKEN_KEY);
  const [image, setImage] = useState<{ path: string; url: string } | null>(null);

  useEffect(() => {
    if (!iconUrl || !token) return;
    const controller = new AbortController();
    let objectUrl: string | null = null;
    const apiBase = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '');
    const url = `${apiBase}${iconUrl.slice('/api'.length)}`;

    void fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error('Не удалось загрузить иконку подписки.');
        return response.blob();
      })
      .then(blob => {
        if (controller.signal.aborted || !['image/png', 'image/webp'].includes(blob.type)) return;
        objectUrl = URL.createObjectURL(blob);
        setImage({ path: iconUrl, url: objectUrl });
      })
      .catch(() => { /* Keep the fallback icon when an image is unavailable. */ });

    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [iconUrl, token]);

  return <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#e2f2e6] text-xs font-bold text-[#195637]">
    {image && image.path === iconUrl
      ? <img src={image.url} alt="" className="h-full w-full object-contain" onError={() => setImage(null)} />
      : <span className="text-xl" aria-hidden="true">◈</span>}
  </span>;
}
