import { createApiClient } from '../api/client.ts';
import { validId } from '../subscriptions/model.ts';

export type Template = {
  id: number; name: string; description: string; categoryId: number | null;
  period: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'QUARTERLY' | 'SEMI_ANNUALLY' | 'YEARLY' | null;
  amount: number | null; currency: 'RUB' | null; status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
  iconUrl: string | null; updatedAt: string; duplicateName: boolean;
};
export type TemplateInput = Pick<Template, 'name' | 'description' | 'categoryId' | 'period' | 'amount' | 'currency'>;
export type TemplatePage = { content: Template[]; totalPages: number; totalElements: number; number: number };

function parseTemplate(value: unknown): Template {
  const row = value as Record<string, unknown> | null;
  if (!row || !validId(row.id) || typeof row.name !== 'string' || !row.name.trim()
    || !['DRAFT', 'PUBLISHED', 'ARCHIVED'].includes(String(row.status))) throw new Error('Сервер вернул некорректный шаблон.');
  return row as Template;
}
const idPath = (id: number) => {
  if (!validId(id)) throw new Error('Некорректный идентификатор шаблона.');
  return `/admin/templates/${id}`;
};
export function createTemplatesApi(base = '/api', request: typeof fetch = fetch) {
  const send = createApiClient(base, request);
  return {
    async catalog(token: string, name = '', signal?: AbortSignal): Promise<Template[]> {
      const result = await send(`/templates?name=${encodeURIComponent(name)}`, token, {}, signal);
      if (!Array.isArray(result)) throw new Error('Сервер вернул некорректный каталог.');
      return result.map(parseTemplate);
    },
    async list(token: string, params: URLSearchParams, signal?: AbortSignal): Promise<TemplatePage> {
      const result = await send(`/admin/templates?${params}`, token, {}, signal) as TemplatePage;
      if (!result || !Array.isArray(result.content) || !Number.isInteger(result.totalPages)) throw new Error('Сервер вернул некорректный список шаблонов.');
      return { ...result, content: result.content.map(parseTemplate) };
    },
    async preview(token: string, id: number) { return parseTemplate(await send(idPath(id), token)); },
    async create(token: string, input: TemplateInput) { return parseTemplate(await send('/admin/templates', token, { method: 'POST', body: JSON.stringify(input) })); },
    async update(token: string, id: number, input: TemplateInput) { return parseTemplate(await send(idPath(id), token, { method: 'PUT', body: JSON.stringify(input) })); },
    async status(token: string, id: number, status: 'PUBLISHED' | 'ARCHIVED') { return parseTemplate(await send(`${idPath(id)}/status`, token, { method: 'PATCH', body: JSON.stringify({ status }) })); },
    async remove(token: string, id: number) { await send(idPath(id), token, { method: 'DELETE' }); },
    async uploadIcon(token: string, id: number, file: File) {
      const data = new FormData(); data.append('file', file);
      const response = await request(`${base.replace(/\/$/, '')}${idPath(id)}/icon`, { method: 'PUT', headers: { Authorization: `Bearer ${token}` }, body: data });
      if (!response.ok) throw new Error(response.status === 413 ? 'Иконка слишком большая.' : 'Не удалось загрузить иконку.');
      return parseTemplate(await response.json());
    },
  };
}
