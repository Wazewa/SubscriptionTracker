
import { useEffect, useState, type FormEvent } from 'react';
import { useUnsavedChanges } from './UnsavedChanges';
import SubscriptionStatusDialog from './SubscriptionStatusDialog';
import { subscriptionStatusLabels } from '../subscriptions/model';
import { localDateKey, periodLabels, type Category, type Subscription } from '../subscriptions/model';
import { initialFormValues, validateSubscriptionForm, type FormValues, type FormErrors } from '../subscriptions/formModel';
import { createTemplatesApi, type Template } from '../templates/api';
import { readSession, TOKEN_KEY } from '../auth/session';
import SubscriptionIcon from './SubscriptionIcon';
import { HttpError } from '../api/client';
import { useSessionExpiry } from '../auth/useSessionExpiry';

type Props = {
  initialSubscription?: Subscription;
  mode: 'create' | 'edit';
  onCancel: () => void;
  onSubmit?: (values: FormValues, templateId?: number) => void;
  notice?: string;
  categories: Category[];
  pending?: boolean;
  isDemo?: boolean;
  draftOnly?: boolean;
};

const inputClass =
  'mt-2 w-full rounded-xl border border-[#cbd2c8] bg-white px-4 py-3 text-sm text-[#263526] outline-none transition focus:border-[#389f6b] focus:ring-2 focus:ring-[#389f6b]/20';

export default function SubscriptionForm({
  initialSubscription,
  mode,
  onCancel,
  onSubmit,
  notice,
  categories,
  pending = false,
  isDemo = false,
  draftOnly = false,
}: Props) {
  const [initial] = useState(() => initialFormValues(initialSubscription));
  const [values, setValues] = useState<FormValues>(initial);
  const [categoryLabel, setCategoryLabel] = useState(() =>
    categories.find(category => category.id === initial.category)?.name ?? initialSubscription?.category ?? '');
  useUnsavedChanges((Object.keys(initial) as (keyof FormValues)[]).some(field =>
    (field !== 'periodDays' || values.period === 'custom') && values[field] !== initial[field]), true);

  const [errors, setErrors] = useState<FormErrors>({});
  const [message, setMessage] = useState('');
  const [showStatus, setShowStatus] = useState(false);
  const [savedSubscription, setSavedSubscription] = useState<Subscription | undefined>();
  useEffect(() => setSavedSubscription(undefined), [initialSubscription]);
  const statusSubscription = savedSubscription ?? initialSubscription;
  const [daily, setDaily] = useState(initialSubscription?.period === 'custom' && initialSubscription.periodDays === 1);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [templateQuery, setTemplateQuery] = useState('');
  const [selectedTemplate, setSelectedTemplate] = useState<Template | null>(null);
  const [catalogError, setCatalogError] = useState('');
  const [catalogLoading, setCatalogLoading] = useState(false);
  const expireSession = useSessionExpiry();
  useEffect(() => {
    if (mode !== 'create' || draftOnly || isDemo) return;
    const token = readSession(TOKEN_KEY);
    if (!token) return;
    const controller = new AbortController();
    setCatalogLoading(true); setCatalogError('');
    createTemplatesApi(import.meta.env.VITE_API_BASE_URL || '/api').catalog(token, '', controller.signal)
      .then(items => { if (!controller.signal.aborted) setTemplates(items); }).catch(error => {
        if (controller.signal.aborted) return;
        if (error instanceof HttpError && error.status === 401) expireSession();
        else setCatalogError('Не удалось загрузить шаблоны. Можно создать подписку вручную.');
      }).finally(() => { if (!controller.signal.aborted) setCatalogLoading(false); });
    return () => controller.abort();
  }, [mode, draftOnly, isDemo, expireSession]);

  function chooseTemplate(template: Template) {
    setSelectedTemplate(template);
    const period = template.period === 'DAILY' ? 'custom' : template.period?.toLowerCase() as FormValues['period'] | undefined;
    setValues(current => ({ ...current, name: template.name, category: template.categoryId ? String(template.categoryId) : current.category,
      period: period || current.period, periodDays: template.period === 'DAILY' ? '1' : current.periodDays,
      price: template.amount != null ? String(template.amount) : current.price }));
    setDaily(template.period === 'DAILY');
    setErrors({}); setMessage('');
  }

  function update<K extends keyof FormValues>(
    field: K,
    value: FormValues[K],
  ) {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
    setMessage('');
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || draftOnly || !onSubmit) return;

    const validationErrors = validateSubscriptionForm(values, categories, undefined, initialSubscription?.nextPaymentDate);
    setErrors(validationErrors);

    if (Object.keys(validationErrors).length > 0) {
      setMessage('Проверьте правильность заполнения полей.');
      return;
    }

    onSubmit(values, selectedTemplate?.id);
  }

  return (
    <section className="w-full min-w-0">

      {!draftOnly && showStatus && statusSubscription && <SubscriptionStatusDialog key={statusSubscription.id} isDemo={isDemo} subscription={statusSubscription} onSaved={setSavedSubscription} onClose={() => setShowStatus(false)} />}
      <div className="w-full max-w-[680px] rounded-3xl border border-[#e3e7df] bg-white p-5 shadow-sm sm:p-8">
        {isDemo && <p className="mb-5 rounded-xl bg-[#eef4e9] p-3 text-sm text-[#285d25]">Демо-режим: изменения не сохраняются на сервере.</p>}
        {!draftOnly && !categories.length && <p role="status" className="mb-5 text-sm">В справочнике нет категорий. Сохранение недоступно, пока backend не заполнит справочник.</p>}
        {mode === 'create' && !draftOnly && !isDemo && <div className="mb-6 rounded-2xl bg-[#f3f8f2] p-4">
          <h2 className="font-semibold">Выберите шаблон или заполните форму вручную</h2>
          <input className={inputClass} aria-label="Поиск шаблона" placeholder="Поиск шаблона" value={templateQuery} onChange={event => setTemplateQuery(event.target.value)} />
          {catalogLoading && <p role="status" className="mt-3 text-sm">Загружаем шаблоны…</p>}
          {!catalogLoading && !catalogError && templates.length === 0 && <p role="status" className="mt-3 text-sm">Ничего не найдено</p>}
          {catalogError && <p role="status" className="mt-2 text-sm text-red-700">{catalogError}</p>}
          <div className="mt-3 grid max-h-56 gap-2 overflow-auto sm:grid-cols-2">
            {templates.filter(item => item.name.toLocaleLowerCase('ru-RU').includes(templateQuery.toLocaleLowerCase('ru-RU'))).map(item =>
              <button type="button" key={item.id} onClick={() => chooseTemplate(item)} className={`flex items-center gap-3 rounded-xl border bg-white p-3 text-left ${selectedTemplate?.id === item.id ? 'border-green-600' : 'border-gray-200'}`}>
                <SubscriptionIcon name={item.name} iconUrl={item.iconUrl || undefined} /><span><strong className="block">{item.name}</strong><small>{categories.find(category => category.id === String(item.categoryId))?.name || 'Без категории'} · {item.period === 'DAILY' ? 'Ежедневно' : item.period ? periodLabels[item.period.toLowerCase() as keyof typeof periodLabels] : 'Период не указан'}</small></span>
              </button>)}
          </div>
          {templates.length > 0 && !templates.some(item => item.name.toLocaleLowerCase('ru-RU').includes(templateQuery.toLocaleLowerCase('ru-RU'))) && <p className="mt-3 text-sm">Ничего не найдено</p>}
          {selectedTemplate && <div className="mt-3 text-sm"><p>{selectedTemplate.description}</p><p className="mt-2">Проверьте стоимость и дату следующего списания — они могут отличаться от условий вашего тарифа.</p></div>}
          <button type="button" className="mt-3 text-sm underline" onClick={() => { setSelectedTemplate(null); document.getElementById('subscription-name')?.focus(); }}>{selectedTemplate ? 'Создать вручную без связи с шаблоном' : 'Создать вручную'}</button>
        </div>}
        {mode === 'edit' && initialSubscription?.templateId && <div className="mb-5 flex items-center gap-3"><SubscriptionIcon name={initialSubscription.name} iconUrl={initialSubscription.iconUrl} /><p className="text-sm">{initialSubscription.serviceDescription}</p></div>}
        <form className="space-y-5" onSubmit={handleSubmit} noValidate aria-busy={pending}>
          <fieldset disabled={pending} className="min-w-0 space-y-5">
          <div>
            <label htmlFor="subscription-name" className="block text-sm font-semibold text-[#285d25]">
              Название
            </label>
            <input
              id="subscription-name"
              className={inputClass}
              placeholder="Например: Spotify"
              maxLength={100}
              value={values.name}
              onChange={(event) => update('name', event.target.value)}
              aria-invalid={Boolean(errors.name)}
              aria-describedby={errors.name ? 'name-error' : undefined}
            />
            {errors.name && <p id="name-error" role="alert" className="mt-1 text-sm text-red-600">{errors.name}</p>}
          </div>

          <div>
            <label htmlFor="subscription-price" className="block text-sm font-semibold text-[#285d25]">
              Стоимость за период, ₽
            </label>
            <input
              id="subscription-price"
              type="text"
              inputMode="decimal"
              className={inputClass}
              placeholder="Введите сумму"
              value={values.price}
              onChange={(event) => update('price', event.target.value)}
              aria-invalid={Boolean(errors.price)}
              aria-describedby={errors.price ? 'price-error' : undefined}
            />
            {errors.price && <p id="price-error" role="alert" className="mt-1 text-sm text-red-600">{errors.price}</p>}
          </div>

          <div>
            <label htmlFor="subscription-period" className="block text-sm font-semibold text-[#285d25]">
              Период списания
            </label>
            <select
              id="subscription-period"
              className={inputClass}
              value={daily ? 'daily' : values.period}
              onChange={(event) => {
                const isDaily = event.target.value === 'daily';
                setDaily(isDaily);
                update('period', isDaily ? 'custom' : event.target.value as FormValues['period']);
                if (isDaily) update('periodDays', '1');
              }}
              aria-invalid={Boolean(errors.period)}
              aria-describedby={errors.period ? 'period-error' : undefined}
            >
              <option value="daily">Ежедневно</option>
              {Object.entries(periodLabels).map(([period, label]) => <option key={period} value={period}>{label}</option>)}
            </select>
            {errors.period && <p id="period-error" role="alert" className="mt-1 text-sm text-red-600">{errors.period}</p>}
          </div>

          {values.period === 'custom' && !daily && <label className="block text-sm font-semibold text-[#285d25]">Количество дней
            <input inputMode="numeric" value={values.periodDays} onChange={(event) => update('periodDays', event.target.value)} className={inputClass} aria-invalid={Boolean(errors.periodDays)} aria-describedby={errors.periodDays ? 'days-error' : undefined} />
            {errors.periodDays && <span id="days-error" role="alert" className="mt-1 block text-sm text-red-600">{errors.periodDays}</span>}
          </label>}

          <div>
            <label htmlFor="subscription-date" className="block text-sm font-semibold text-[#285d25]">
              Дата списания
            </label>
            <input
              id="subscription-date"
              type="date"
              min={initialSubscription?.nextPaymentDate && initialSubscription.nextPaymentDate < localDateKey() ? initialSubscription.nextPaymentDate : localDateKey()}
              className={inputClass}
              value={values.nextPaymentDate}
              onChange={(event) => update('nextPaymentDate', event.target.value)}
              aria-invalid={Boolean(errors.nextPaymentDate)}
              aria-describedby={errors.nextPaymentDate ? 'date-error' : undefined}
            />
            {errors.nextPaymentDate && <p id="date-error" role="alert" className="mt-1 text-sm text-red-600">{errors.nextPaymentDate}</p>}
          </div>

          <div>
            <label htmlFor="subscription-category" className="block text-sm font-semibold text-[#285d25]">
              Категория
            </label>
            <select
              id="subscription-category"
              className={inputClass}
              value={values.category}
              disabled={draftOnly}
              onChange={(event) => {
                const id = event.target.value;
                setCategoryLabel(categories.find(category => category.id === id)?.name ?? '');
                update('category', id);
              }}
              aria-invalid={Boolean(errors.category)}
              aria-describedby={errors.category ? 'category-error' : undefined}
            >
              <option value="">Выберите категорию</option>
              {draftOnly && values.category && <option value={values.category}>{categoryLabel}</option>}
              {initialSubscription && !categories.some((item) => item.id === values.category) && values.category && <option value={values.category} disabled>{initialSubscription.category} — недоступна</option>}
              {categories.map((category) => (
                <option key={category.id} value={category.id}>{category.name}</option>
              ))}
            </select>
            {errors.category && <p id="category-error" role="alert" className="mt-1 text-sm text-red-600">{errors.category}</p>}
          </div>

          {!draftOnly && statusSubscription && <div><span className="block text-sm font-semibold text-[#285d25]">Статус</span><button type="button" className="inbox-read-button mt-2" onClick={() => setShowStatus(true)}>{subscriptionStatusLabels[statusSubscription.status]} · Изменить</button><p className="mt-2 text-xs text-[#687468]">Статус сохраняется отдельно. Изменения остальных полей сохраняются кнопкой «Сохранить изменения».</p></div>}
          {message && (
            <p role="status" className="text-sm text-red-600">{message}</p>
          )}
          {notice && <p className="text-sm text-red-700">{notice}</p>}

          <div className="flex flex-col gap-3 pt-2 sm:flex-row">
            <button
              type="submit"
              disabled={pending || draftOnly || !categories.length}
              className="w-full rounded-full bg-[#389f6b] px-6 py-3 font-semibold text-white transition hover:bg-[#2e8c5c] focus:outline-none focus:ring-2 focus:ring-[#389f6b] focus:ring-offset-2 sm:flex-1"
            >
              {pending ? 'Сохраняем…' : mode === 'create' ? 'Сохранить' : 'Сохранить изменения'}
            </button>
            <button
              type="button"
              onClick={onCancel}
              className="w-full rounded-full border-2 border-[#389f6b] px-6 py-3 font-semibold text-[#389f6b] transition hover:bg-[#f0faf4] focus:outline-none focus:ring-2 focus:ring-[#389f6b] focus:ring-offset-2 sm:flex-1"
            >
              Отменить
            </button>
          </div>
          </fieldset>
        </form>
        {mode === 'create' && !draftOnly && <button type="button" className="mt-5 text-sm text-[#285d25] underline" onClick={onCancel}>На предыдущую страницу</button>}
      </div>
    </section>
  );
}
