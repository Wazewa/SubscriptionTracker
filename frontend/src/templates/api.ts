import { createApiClient, HttpError } from '../api/client.ts';
import { validId } from '../subscriptions/model.ts';
import { parseTemplate, type Template, type TemplateInput, type TemplatePage } from './model.ts';
export type { Template, TemplateInput, TemplatePage } from './model.ts';
const idPath = (id: number) => {
  if (!validId(id)) throw new Error('Некорректный идентификатор шаблона.');
  return `/admin/templates/${id}`;
};
export function createTemplatesApi(base = '/api', request: typeof fetch = fetch) {
  const client = createApiClient(base, request);
  async function send(path: string, token: string, options: RequestInit = {}, signal?: AbortSignal) {
    try { return await client(path, token, options, signal); }
    catch (error) {
      if (error instanceof HttpError && error.status === 400) throw new HttpError('Проверьте название, категорию, период и стоимость шаблона.', 400);
      if (error instanceof HttpError && error.status === 404) throw new HttpError('Шаблон не найден. Обновите список.', 404);
      throw error;
    }
  }
  return {
    async catalog(token: string, name = '', signal?: AbortSignal): Promise<Template[]> {
      const result = await send(`/templates?name=${encodeURIComponent(name)}`, token, {}, signal);
      if (!Array.isArray(result)) throw new Error('Сервер вернул некорректный каталог.');
      return result.map(parseTemplate);
    },
    async list(token: string, params: URLSearchParams, signal?: AbortSignal): Promise<TemplatePage> {
      const result = await send(`/admin/templates?${params}`, token, {}, signal) as TemplatePage;
      if (!result || !Array.isArray(result.content) || ![result.totalPages, result.totalElements, result.number].every(value => Number.isSafeInteger(value) && value >= 0)) throw new Error('Сервер вернул некорректный список шаблонов.');
      return { ...result, content: result.content.map(parseTemplate) };
    },
    async preview(token: string, id: number, signal?: AbortSignal) { return parseTemplate(await send(idPath(id), token, {}, signal)); },
    async create(token: string, input: TemplateInput, signal?: AbortSignal) { return parseTemplate(await send('/admin/templates', token, { method: 'POST', body: JSON.stringify(input) }, signal)); },
    async update(token: string, id: number, input: TemplateInput, signal?: AbortSignal) { return parseTemplate(await send(idPath(id), token, { method: 'PUT', body: JSON.stringify(input) }, signal)); },
    async status(token: string, id: number, status: 'PUBLISHED' | 'ARCHIVED', signal?: AbortSignal) { return parseTemplate(await send(`${idPath(id)}/status`, token, { method: 'PATCH', body: JSON.stringify({ status }) }, signal)); },
    async remove(token: string, id: number, signal?: AbortSignal) { await send(idPath(id), token, { method: 'DELETE' }, signal); },
    async uploadIcon(token: string, id: number, file: File, signal?: AbortSignal) {
      const data = new FormData(); data.append('file', file);
      return parseTemplate(await send(`${idPath(id)}/icon`, token, { method: 'PUT', body: data }, signal));
    },
  };
}
