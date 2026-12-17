export async function resolveAdmin(token: string, base = '/api', signal?: AbortSignal, request: typeof fetch = fetch): Promise<boolean> {
  const response = await request(`${base.replace(/\/$/, '')}/admin/templates?page=0&size=1`, {
    headers: { Authorization: `Bearer ${token}` }, signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(10000)]) : AbortSignal.timeout(10000),
  });
  if (response.status === 403) return false;
  if (response.ok) return true;
  throw new Error('Не удалось проверить права доступа. Повторите вход.');
}
