import { useEffect, useState } from 'react';
import { readSession, TOKEN_KEY } from '../auth/session';
import { createRequestScope } from '../api/requestScope';
import { useObjectUrl } from './useObjectUrl';

export default function SubscriptionIcon({ iconUrl }: { name: string; iconUrl?: string }) {
  const token = readSession(TOKEN_KEY);
  const [image, setImage] = useState<{ path: string; token: string; blob: Blob } | null>(null);
  const safePath = iconUrl && /^\/api\/templates\/[1-9]\d*\/icon$/.test(iconUrl) ? iconUrl : undefined;
  const imageUrl = useObjectUrl(image && image.path === safePath && image.token === token ? image.blob : null);

  useEffect(() => {
    if (!safePath || !token) return;
    const { controller, dispose } = createRequestScope();
    const apiBase = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '');
    const url = `${apiBase}${safePath.slice('/api'.length)}`;

    void fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error('Не удалось загрузить иконку подписки.');
        return response.blob();
      })
      .then(blob => {
        if (controller.signal.aborted || !['image/png', 'image/webp'].includes(blob.type)) return;
        setImage({ path: safePath, token, blob });
      })
      .catch(() => { /* Keep the fallback icon when an image is unavailable. */ })
      .finally(dispose);

    return () => {
      controller.abort();
      dispose();
    };
  }, [safePath, token]);

  return <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#e2f2e6] text-xs font-bold text-[#195637]">
    {imageUrl
      ? <img src={imageUrl} alt="" className="h-full w-full object-contain" onError={() => setImage(null)} />
      : <span className="text-xl" aria-hidden="true">◈</span>}
  </span>;
}
