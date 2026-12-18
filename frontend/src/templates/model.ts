import { validId } from '../subscriptions/model.ts';

export const templateStatusLabels = { DRAFT: 'Черновик', PUBLISHED: 'Опубликован', ARCHIVED: 'В архиве' };
export const templatePeriodLabels = {
  DAILY: 'Ежедневно', WEEKLY: 'Еженедельно', MONTHLY: 'Ежемесячно',
  QUARTERLY: 'Каждые 3 месяца', SEMI_ANNUALLY: 'Каждые 6 месяцев', YEARLY: 'Ежегодно',
};
export type Template = {
  id: number; name: string; description: string; categoryId: number | null;
  period: keyof typeof templatePeriodLabels | null; amount: number | null; currency: 'RUB' | null;
  status: keyof typeof templateStatusLabels; iconUrl: string | null; updatedAt: string; duplicateName: boolean;
};
export type TemplateInput = Pick<Template, 'name' | 'description' | 'categoryId' | 'period' | 'amount' | 'currency'>;
export type TemplatePage = { content: Template[]; totalPages: number; totalElements: number; number: number };

export function parseTemplate(value: unknown): Template {
  const row = value as Record<string, unknown> | null;
  if (!row || !validId(row.id) || typeof row.name !== 'string' || !row.name.trim()
    || typeof row.status !== 'string' || !Object.hasOwn(templateStatusLabels, row.status)
    || (row.description != null && typeof row.description !== 'string')
    || (row.categoryId != null && !validId(row.categoryId))
    || (row.period != null && (typeof row.period !== 'string' || !Object.hasOwn(templatePeriodLabels, row.period)))
    || (row.amount != null && (typeof row.amount !== 'number' || !Number.isFinite(row.amount) || row.amount < 0 || row.currency !== 'RUB'))
    || (row.currency != null && row.currency !== 'RUB')
    || (row.updatedAt != null && (typeof row.updatedAt !== 'string' || !Number.isFinite(Date.parse(row.updatedAt))))) {
    throw new Error('Сервер вернул некорректный шаблон.');
  }
  return {
    id: row.id, name: row.name, description: (row.description as string | null) ?? '',
    categoryId: (row.categoryId as number | null) ?? null,
    period: (row.period as Template['period']) ?? null, amount: (row.amount as number | null) ?? null,
    currency: (row.currency as Template['currency']) ?? null, status: row.status as Template['status'],
    iconUrl: row.iconUrl === `/api/templates/${row.id}/icon` ? row.iconUrl : null,
    updatedAt: (row.updatedAt as string | null) ?? '', duplicateName: row.duplicateName === true,
  };
}

export function templateInput(template?: Template): TemplateInput {
  return template ? {
    name: template.name, description: template.description, categoryId: template.categoryId,
    period: template.period, amount: template.amount, currency: template.currency,
  } : { name: '', description: '', categoryId: null, period: null, amount: null, currency: null };
}

export function validateTemplateIcon(file: File): string | undefined {
  if (!['image/png', 'image/webp'].includes(file.type) || file.size > 1024 * 1024) return 'Выберите PNG или WebP размером до 1 МБ.';
}
