import { createRequestScope } from '../api/requestScope.ts';

export async function resolveAdmin(token: string, base = '/api', signal?: AbortSignal, request: typeof fetch = fetch): Promise<boolean> {
  const { controller, dispose } = createRequestScope(signal);
  try {
    if (controller.signal.aborted) throw new DOMException('Отменено', 'AbortError');
    const response = await request(`${base.replace(/\/$/, '')}/admin/templates?page=0&size=1`, {
      headers: { Authorization: `Bearer ${token}` }, signal: controller.signal,
    });
    if (response.status === 403) return false;
    if (response.ok) return true;
    throw new Error('Не удалось проверить права доступа. Повторите вход.');
  } finally { dispose(); }
}
