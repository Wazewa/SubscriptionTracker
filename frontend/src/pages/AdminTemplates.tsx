import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { readSession, TOKEN_KEY } from '../auth/session';
import { createSubscriptionsApi } from '../subscriptions/api';
import type { Category } from '../subscriptions/model';
import { createTemplatesApi, type Template, type TemplateInput, type TemplatePage } from '../templates/api';
import SubscriptionIcon from '../components/SubscriptionIcon';
import { useSearchParams } from 'react-router-dom';
import './AdminTemplates.css';
import { templateInput, templateStatusLabels as statuses, templatePeriodLabels as periods } from '../templates/model';
import { HttpError } from '../api/client';
import { useSessionExpiry } from '../auth/useSessionExpiry';
import { useApiAction } from '../api/useApiAction';
import TemplatePreview from '../templates/TemplatePreview';
import TemplateIconUpload from '../templates/TemplateIconUpload';

const field = 'w-full rounded-xl border border-[#cbd2c8] bg-white px-3 py-2';

export default function AdminTemplates() {
  const api = useMemo(() => createTemplatesApi(import.meta.env.VITE_API_BASE_URL || '/api'), []);
  const [params, setParams] = useSearchParams();
  const [page, setPage] = useState<TemplatePage | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('');
  const [sort, setSort] = useState('id,desc');
  const [number, setNumber] = useState(0);
  const [editing, setEditing] = useState<Template | 'new' | null>(null);
  const [input, setInput] = useState<TemplateInput>(() => templateInput());
  const [file, setFile] = useState<File | null>(null);
  const [message, setMessage] = useState('');
  const { pending: busy, run } = useApiAction(setMessage);
  const expireSession = useSessionExpiry();
  const listRequest = useRef<AbortController | null>(null);
  const [editorLoading, setEditorLoading] = useState(false);
  const [editorAttempt, setEditorAttempt] = useState(0);
  const [listLoading, setListLoading] = useState(false);
  const [access, setAccess] = useState<'loading' | 'allowed' | 'denied'>('loading');
  const token = readSession(TOKEN_KEY);
  useEffect(() => {
    const controller = new AbortController();
    const id = params.get('edit');
    setFile(null); setEditing(null); setEditorLoading(false);
    if (!id) return;
    setMessage('');
    if (id === 'new') { setEditing('new'); setInput(templateInput()); return; }
    if (!token) return;
    setEditorLoading(true);
    api.preview(token, Number(id), controller.signal).then(item => {
      if (!controller.signal.aborted) { setEditing(item); setInput(templateInput(item)); }
    }).catch(error => {
      if (controller.signal.aborted) return;
      if (error instanceof HttpError && error.status === 401) expireSession();
      else setMessage(error instanceof Error ? error.message : 'Не удалось загрузить шаблон.');
    }).finally(() => { if (!controller.signal.aborted) setEditorLoading(false); });
    return () => controller.abort();
  }, [params, token, editorAttempt, expireSession, api]);
  const reload = useCallback(async () => {
    if (!token) return;
    listRequest.current?.abort();
    const controller = new AbortController();
    listRequest.current = controller;
    setListLoading(true);
    const params = new URLSearchParams({ page: String(number), size: '10', sort, name });
    if (category) params.set('categoryId', category);
    if (status) params.set('status', status);
    try { const result = await api.list(token, params, controller.signal); if (!controller.signal.aborted) { setPage(result); setAccess('allowed'); } }
    catch (error) {
      if (controller.signal.aborted) return;
      if (error instanceof HttpError && error.status === 401) { expireSession(); return; }
      if (error instanceof HttpError && error.status === 403) setAccess('denied');
      setMessage(error instanceof Error ? error.message : 'Не удалось загрузить шаблоны.');
    }
    finally { if (!controller.signal.aborted) setListLoading(false); }
  }, [token, number, sort, name, category, status, expireSession, api]);
  useEffect(() => { void reload(); return () => listRequest.current?.abort(); }, [reload]);
  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    createSubscriptionsApi(import.meta.env.VITE_API_BASE_URL || '/api').categories(token, controller.signal)
      .then(items => { if (!controller.signal.aborted) setCategories(items); })
      .catch(error => {
        if (controller.signal.aborted) return;
        if (error instanceof HttpError && error.status === 401) expireSession();
        else setMessage('Не удалось загрузить категории.');
      });
    return () => controller.abort();
  }, [token, expireSession]);

  function open(template: Template | 'new') {
    setParams({ edit: template === 'new' ? 'new' : String(template.id) });
  }
  async function act(action: (signal: AbortSignal) => Promise<unknown>) {
    setMessage('');
    const result = await run((_token, signal) => action(signal));
    if (result) await reload();
  }
  async function save(event?: FormEvent, publish = false) {
    event?.preventDefault();
    if (!token || !editing || busy) return;
    if (!input.name.trim()) { setMessage('Укажите название шаблона.'); return; }
    if ((publish || (editing !== 'new' && editing.status === 'PUBLISHED')) && (!input.categoryId || !input.period)) { setMessage('Для публикации выберите категорию и период оплаты.'); return; }
    if (input.amount != null && (!Number.isFinite(input.amount) || input.amount < 0)) { setMessage('Стоимость не может быть отрицательной.'); return; }
    await act(async signal => {
      const saved = editing === 'new' ? await api.create(token, input, signal) : await api.update(token, editing.id, input, signal);
      if (signal.aborted) return;
      setEditing(saved);
      if (file) await api.uploadIcon(token, saved.id, file, signal);
      if (publish) await api.status(token, saved.id, 'PUBLISHED', signal);
      if (signal.aborted) return;
      setEditing(null); setParams({}); setFile(null);
      setMessage(saved.duplicateName ? 'Шаблон сохранён. Название совпадает с другим шаблоном.' : 'Шаблон сохранён.');
    });
  }
  if (access === 'denied') return <p role="alert">Управление шаблонами доступно только администратору.</p>;
  if (access === 'loading') return <div role="status">{message || 'Проверяем доступ…'}{message && <button className="ml-3 underline" onClick={() => void reload()}>Повторить</button>}</div>;
  return <section className={`template-admin space-y-5 ${editing ? 'template-editing' : ''}`}>
    {message && <p role="status" className="rounded-xl bg-white p-3">{message}</p>}
    {editorLoading && <p role="status">Загружаем шаблон…</p>}
    {params.has('edit') && !editorLoading && !editing && message && <button className="underline" onClick={() => setEditorAttempt(value => value + 1)}>Повторить загрузку шаблона</button>}
    {!params.has('edit') && <><div className="template-toolbar flex flex-wrap gap-3"><input aria-label="Поиск по названию" className={field} style={{ maxWidth: 240 }} value={name} onChange={event => { setNumber(0); setName(event.target.value); }} placeholder="Поиск по названию" />
      <select aria-label="Категория" className={field} style={{ maxWidth: 200 }} value={category} onChange={event => { setNumber(0); setCategory(event.target.value); }}><option value="">Все категории</option>{categories.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
      <select aria-label="Статус" className={field} style={{ maxWidth: 180 }} value={status} onChange={event => { setNumber(0); setStatus(event.target.value); }}><option value="">Все статусы</option>{Object.entries(statuses).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>
      <select aria-label="Сортировка" className={field} style={{ maxWidth: 190 }} value={sort} onChange={event => setSort(event.target.value)}><option value="id,desc">Новые сначала</option><option value="name,asc">По названию</option><option value="updatedAt,desc">Недавно обновлены</option></select>
      <button className="rounded-xl bg-green-700 px-4 py-2 text-white" onClick={() => open('new')}>Создать шаблон</button></div>
    {listLoading && <p role="status">Загружаем шаблоны…</p>}
    {!listLoading && page?.content.length === 0 && <p role="status">Ничего не найдено</p>}
    <div aria-busy={listLoading} className="overflow-x-auto rounded-2xl bg-white"><table className="w-full min-w-[850px] text-left text-sm"><thead className="bg-[#eef4e9]"><tr>{['Название', 'Категория', 'Стоимость', 'Период', 'Дата изменения', 'Статус', 'Действия'].map(label => <th key={label} scope="col" className="px-4 py-3">{label}</th>)}</tr></thead><tbody className="divide-y">{!listLoading && page?.content.map(item => <tr key={item.id}>
      <th scope="row" className="px-4 py-3"><span className="flex items-center gap-2"><SubscriptionIcon name={item.name} iconUrl={item.iconUrl || undefined} />{item.name}</span></th>
      <td className="px-4 py-3">{categories.find(c => c.id === String(item.categoryId))?.name || '—'}</td>
      <td className="px-4 py-3">{item.amount == null ? '—' : `${item.amount.toLocaleString('ru-RU')} ₽`}</td>
      <td className="px-4 py-3">{item.period ? periods[item.period] : '—'}</td>
      <td className="px-4 py-3">{item.updatedAt ? new Date(item.updatedAt).toLocaleDateString('ru-RU') : '—'}</td>
      <td className="px-4 py-3"><span className={`template-status ${item.status}`}>{statuses[item.status]}</span></td>
      <td className="px-4 py-3"><details><summary className="cursor-pointer" aria-label={`Действия: ${item.name}`}>⋮</summary><div className="template-menu flex flex-col items-start gap-2 py-2"><button className="underline" onClick={() => open(item)}>Изменить</button>
      {item.status !== 'PUBLISHED' && <button className="underline" disabled={busy} onClick={() => token && void act(signal => api.status(token, item.id, 'PUBLISHED', signal))}>Опубликовать</button>}
      {item.status === 'PUBLISHED' && <button className="underline" disabled={busy} onClick={() => token && void act(signal => api.status(token, item.id, 'ARCHIVED', signal))}>Архивировать</button>}
      {item.status === 'DRAFT' && <button className="text-red-700 underline" disabled={busy} onClick={() => { if (token && window.confirm(`Удалить черновик «${item.name}»?`)) void act(signal => api.remove(token, item.id, signal)); }}>Удалить</button>}</div></details></td>
    </tr>)}</tbody></table></div>
    {page && <div className="flex items-center gap-3"><button disabled={number === 0} onClick={() => setNumber(n => n - 1)}>Назад</button><span>Страница {number + 1} из {Math.max(page.totalPages, 1)}</span><button disabled={number + 1 >= page.totalPages} onClick={() => setNumber(n => n + 1)}>Далее</button></div>}
    </>}
    {editing && <form onSubmit={save} className="template-editor" aria-busy={busy}>
      <TemplatePreview input={input} file={file} iconUrl={editing === 'new' ? undefined : editing.iconUrl || undefined} />
      <fieldset disabled={busy} className="template-panel template-fields">
      <label className="block">Название шаблона<input required maxLength={100} className={field} value={input.name} onChange={e => setInput({ ...input, name: e.target.value })} /></label>
      <label className="block">Описание<textarea className={field} value={input.description} onChange={e => setInput({ ...input, description: e.target.value })} /></label>
      <label className="block">Категория<select className={field} value={input.categoryId || ''} onChange={e => setInput({ ...input, categoryId: e.target.value ? Number(e.target.value) : null })}><option value="">Выберите категорию</option>{categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <label className="block">Период<select className={field} value={input.period || ''} onChange={e => setInput({ ...input, period: e.target.value as Template['period'] || null })}><option value="">Не выбран</option>{Object.entries(periods).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      <label className="block">Стоимость, ₽<input className={field} type="number" min="0" step="0.01" value={input.amount ?? ''} onChange={e => setInput({ ...input, amount: e.target.value ? Number(e.target.value) : null, currency: e.target.value ? 'RUB' : null })} /></label>
      <TemplateIconUpload file={file} onChange={setFile} onError={setMessage} />
      <div><strong>Статус шаблона</strong><div className="mt-2 flex flex-wrap gap-2">{Object.entries(statuses).map(([key, label]) => <span key={key} className={`template-status ${key} ${(editing === 'new' ? 'DRAFT' : editing.status) !== key ? 'template-status-inactive' : ''}`}>{label}</span>)}</div></div>
      </fieldset>
      <div className="template-footer"><button type="button" disabled={busy} onClick={() => setParams({})}>К списку</button><button disabled={busy}>{editing === 'new' || editing.status === 'DRAFT' ? 'Сохранить черновик' : 'Сохранить изменения'}</button><button type="button" className="template-publish" disabled={busy} onClick={() => void save(undefined, true)}>Опубликовать</button><button type="button" disabled={busy || editing === 'new' || editing.status !== 'PUBLISHED'} onClick={() => token && editing !== 'new' && void act(async signal => { await api.status(token, editing.id, 'ARCHIVED', signal); if (!signal.aborted) setParams({}); })}>Архивировать</button></div>
    </form>}
  </section>;
}
