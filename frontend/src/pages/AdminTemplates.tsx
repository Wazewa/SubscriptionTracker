import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { readSession, TOKEN_KEY } from '../auth/session';
import { createSubscriptionsApi } from '../subscriptions/api';
import type { Category } from '../subscriptions/model';
import { createTemplatesApi, type Template, type TemplateInput, type TemplatePage } from '../templates/api';
import SubscriptionIcon from '../components/SubscriptionIcon';
import { useSearchParams } from 'react-router-dom';
import './AdminTemplates.css';

const api = createTemplatesApi(import.meta.env.VITE_API_BASE_URL || '/api');
const initial: TemplateInput = { name: '', description: '', categoryId: null, period: null, amount: null, currency: null };
const statuses = { DRAFT: 'Черновик', PUBLISHED: 'Опубликован', ARCHIVED: 'В архиве' };
const periods = { DAILY: 'Ежедневно', WEEKLY: 'Еженедельно', MONTHLY: 'Ежемесячно', QUARTERLY: 'Каждые 3 месяца', SEMI_ANNUALLY: 'Каждые 6 месяцев', YEARLY: 'Ежегодно' };
const field = 'w-full rounded-xl border border-[#cbd2c8] bg-white px-3 py-2';

export default function AdminTemplates() {
  const [params, setParams] = useSearchParams();
  const [page, setPage] = useState<TemplatePage | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('');
  const [sort, setSort] = useState('id,desc');
  const [number, setNumber] = useState(0);
  const [editing, setEditing] = useState<Template | 'new' | null>(null);
  const [input, setInput] = useState<TemplateInput>(initial);
  const [file, setFile] = useState<File | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [listLoading, setListLoading] = useState(false);
  const [access, setAccess] = useState<'loading' | 'allowed' | 'denied'>('loading');
  const token = readSession(TOKEN_KEY);
  const [localIcon, setLocalIcon] = useState('');
  useEffect(() => {
    if (!file) { setLocalIcon(''); return; }
    const url = URL.createObjectURL(file); setLocalIcon(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  useEffect(() => {
    const id = params.get('edit');
    if (!id) { setEditing(null); return; }
    if (id === 'new') { setEditing('new'); setInput(initial); return; }
    if (token) api.preview(token, Number(id)).then(item => {
      setEditing(item); setInput({ name: item.name, description: item.description || '', categoryId: item.categoryId, period: item.period, amount: item.amount, currency: item.currency });
    }).catch(error => setMessage(error.message));
  }, [params, token]);
  const reload = useCallback(async () => {
    if (!token) return;
    setListLoading(true);
    const params = new URLSearchParams({ page: String(number), size: '10', sort, name });
    if (category) params.set('categoryId', category);
    if (status) params.set('status', status);
    try { setPage(await api.list(token, params)); setAccess('allowed'); }
    catch (error) { if (error && typeof error === 'object' && 'status' in error && error.status === 403) setAccess('denied'); setMessage(error instanceof Error ? error.message : 'Не удалось загрузить шаблоны.'); }
    finally { setListLoading(false); }
  }, [token, number, sort, name, category, status]);
  useEffect(() => { void reload(); }, [reload]);
  useEffect(() => { if (token) createSubscriptionsApi(import.meta.env.VITE_API_BASE_URL || '/api').categories(token).then(setCategories).catch(() => setMessage('Не удалось загрузить категории.')); }, [token]);

  function open(template: Template | 'new') {
    setParams({ edit: template === 'new' ? 'new' : String(template.id) });
    setEditing(template); setFile(null); setMessage('');
    setInput(template === 'new' ? initial : { name: template.name, description: template.description || '', categoryId: template.categoryId,
      period: template.period, amount: template.amount, currency: template.currency });
  }
  async function act(action: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true); setMessage('');
    try { await action(); await reload(); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Не удалось выполнить действие.'); }
    finally { setBusy(false); }
  }
  async function save(event?: FormEvent, publish = false) {
    event?.preventDefault();
    if (!token || !editing || busy) return;
    if (!input.name.trim()) { setMessage('Укажите название шаблона.'); return; }
    if ((publish || (editing !== 'new' && editing.status === 'PUBLISHED')) && (!input.categoryId || !input.period)) { setMessage('Для публикации выберите категорию и период оплаты.'); return; }
    if (input.amount != null && (!Number.isFinite(input.amount) || input.amount < 0)) { setMessage('Стоимость не может быть отрицательной.'); return; }
    await act(async () => {
      const saved = editing === 'new' ? await api.create(token, input) : await api.update(token, editing.id, input);
      setEditing(saved);
      if (file) await api.uploadIcon(token, saved.id, file);
      if (publish) await api.status(token, saved.id, 'PUBLISHED');
      setEditing(null); setParams({}); setFile(null);
      setMessage(saved.duplicateName ? 'Шаблон сохранён. Название совпадает с другим шаблоном.' : 'Шаблон сохранён.');
    });
  }
  if (access === 'denied') return <p role="alert">Управление шаблонами доступно только администратору.</p>;
  if (access === 'loading') return <div role="status">{message || 'Проверяем доступ…'}{message && <button className="ml-3 underline" onClick={() => void reload()}>Повторить</button>}</div>;
  return <section className={`template-admin space-y-5 ${editing ? 'template-editing' : ''}`}>
    {message && <p role="status" className="rounded-xl bg-white p-3">{message}</p>}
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
      {item.status !== 'PUBLISHED' && <button className="underline" disabled={busy} onClick={() => token && void act(() => api.status(token, item.id, 'PUBLISHED'))}>Опубликовать</button>}
      {item.status === 'PUBLISHED' && <button className="underline" disabled={busy} onClick={() => token && void act(() => api.status(token, item.id, 'ARCHIVED'))}>Архивировать</button>}
      {item.status === 'DRAFT' && <button className="text-red-700 underline" disabled={busy} onClick={() => { if (token && window.confirm(`Удалить черновик «${item.name}»?`)) void act(() => api.remove(token, item.id)); }}>Удалить</button>}</div></details></td>
    </tr>)}</tbody></table></div>
    {page && <div className="flex items-center gap-3"><button disabled={number === 0} onClick={() => setNumber(n => n - 1)}>Назад</button><span>Страница {number + 1} из {Math.max(page.totalPages, 1)}</span><button disabled={number + 1 >= page.totalPages} onClick={() => setNumber(n => n + 1)}>Далее</button></div>}
    </>}
    {editing && <form onSubmit={save} className="template-editor" aria-busy={busy}>
      <aside className="template-preview"><div className="template-panel"><strong>Предпросмотр шаблона</strong><p className="text-xs text-gray-500">Так будет выглядеть шаблон в каталоге</p><div className="template-preview-card"><div className="flex items-center gap-3">{localIcon ? <img src={localIcon} alt="" className="h-14 w-14 rounded-xl object-contain" /> : <SubscriptionIcon name={input.name || 'Шаблон'} iconUrl={editing === 'new' ? undefined : editing.iconUrl || undefined} />}<span><b>{input.name || 'Название шаблона'}</b><span className="block text-sm">{input.description || 'Описание сервиса'}</span></span></div><p className="template-price">{input.amount == null ? 'Стоимость не указана' : `${input.amount} ₽`} <span> / {input.period ? periods[input.period] : 'Период не указан'}</span></p></div></div><p className="template-warning">Иконка и описание обновятся во всех связанных подписках.<br /><br />Название — только у пользователей, которые не меняли его самостоятельно.<br /><br />Финансовые условия и личные настройки сохранятся.</p></aside>
      <fieldset disabled={busy} className="template-panel template-fields">
      <label className="block">Название шаблона<input required maxLength={100} className={field} value={input.name} onChange={e => setInput({ ...input, name: e.target.value })} /></label>
      <label className="block">Описание<textarea className={field} value={input.description} onChange={e => setInput({ ...input, description: e.target.value })} /></label>
      <label className="block">Категория<select className={field} value={input.categoryId || ''} onChange={e => setInput({ ...input, categoryId: e.target.value ? Number(e.target.value) : null })}><option value="">Выберите категорию</option>{categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <label className="block">Период<select className={field} value={input.period || ''} onChange={e => setInput({ ...input, period: e.target.value as Template['period'] || null })}><option value="">Не выбран</option>{Object.entries(periods).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      <label className="block">Стоимость, ₽<input className={field} type="number" min="0" step="0.01" value={input.amount ?? ''} onChange={e => setInput({ ...input, amount: e.target.value ? Number(e.target.value) : null, currency: e.target.value ? 'RUB' : null })} /></label>
      <label className="template-upload block" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); const dropped = e.dataTransfer.files[0]; if (dropped && ['image/png', 'image/webp'].includes(dropped.type) && dropped.size <= 1024 * 1024) setFile(dropped); else setMessage('Выберите PNG или WebP размером до 1 МБ.'); }}>Иконка<span className="template-drop">↑ Загрузите новую иконку<small>Перетащите файл сюда или выберите на компьютере</small><small>PNG или WebP, до 1 МБ</small>{file && <small>{file.name}</small>}<input type="file" accept="image/png,image/webp" onChange={e => {
        const selected = e.target.files?.[0] || null;
        if (selected && (!['image/png', 'image/webp'].includes(selected.type) || selected.size > 1024 * 1024)) { setMessage('Выберите PNG или WebP размером до 1 МБ.'); setFile(null); e.target.value = ''; }
        else setFile(selected);
      }} /></span></label>
      <div><strong>Статус шаблона</strong><div className="mt-2 flex flex-wrap gap-2">{Object.entries(statuses).map(([key, label]) => <span key={key} className={`template-status ${key} ${(editing === 'new' ? 'DRAFT' : editing.status) !== key ? 'template-status-inactive' : ''}`}>{label}</span>)}</div></div>
      </fieldset>
      <div className="template-footer"><button type="button" disabled={busy} onClick={() => setParams({})}>К списку</button><button disabled={busy}>{editing === 'new' || editing.status === 'DRAFT' ? 'Сохранить черновик' : 'Сохранить изменения'}</button><button type="button" className="template-publish" disabled={busy} onClick={() => void save(undefined, true)}>Опубликовать</button><button type="button" disabled={busy || editing === 'new' || editing.status !== 'PUBLISHED'} onClick={() => token && editing !== 'new' && void act(async () => { await api.status(token, editing.id, 'ARCHIVED'); setParams({}); })}>Архивировать</button></div>
    </form>}
  </section>;
}
