import { localDateKey, type DashboardData } from './model';

// DEV-only fixture. Goes through the same normalization as the real API data.
export const demoBreakdownSubscriptions = [
  { id: 1, name: 'Месячная', amount: 1000, period: 'MONTHLY', periodDays: null },
  { id: 2, name: 'Недельная', amount: 120, period: 'WEEKLY', periodDays: null },
  { id: 3, name: 'Квартальная', amount: 1500, period: 'QUARTERLY', periodDays: null },
  { id: 4, name: 'Годовая', amount: 7200, period: 'YEARLY', periodDays: null },
  { id: 5, name: 'Произвольная', amount: 190, period: 'CUSTOM', periodDays: 15 },
  { id: 6, name: 'Полугодовая', amount: 1200, period: 'SEMI_ANNUALLY', periodDays: null },
].map(row => ({ ...row, currency: 'RUB', categoryId: 1, status: 'ACTIVE', nextPaymentDate: '2099-01-01' }));

export function createDemoDashboard(now = new Date()): DashboardData {
  const nextDate = (offset: number) => {
    const date = new Date(now);
    date.setDate(date.getDate() + offset);
    return localDateKey(date);
  };
  return {
    month: localDateKey(now).slice(0, 7), currency: 'RUB', subscriptionCount: 6, totalMinor: 320000,
    categories: [
      { id: 'movie', name: 'Кино', amountMinor: 64000 },
      { id: 'music', name: 'Музыка', amountMinor: 96000 },
      { id: 'study', name: 'Учёба', amountMinor: 160000 },
    ],
    upcoming: [
      { id: '6', name: 'Stepik', categoryName: 'Учёба', date: nextDate(10), amountMinor: 60100 },
      { id: '1', name: 'Кинопоиск', categoryName: 'Кино', date: nextDate(1), amountMinor: 29900 },
      { id: '4', name: 'Spotify', categoryName: 'Музыка', date: nextDate(6), amountMinor: 56100 },
      { id: '3', name: 'ChatGPT', categoryName: 'Учёба', date: nextDate(4), amountMinor: 99900 },
      { id: '5', name: 'Иви', categoryName: 'Кино', date: nextDate(8), amountMinor: 34100 },
      { id: '2', name: 'Яндекс.Музыка', categoryName: 'Музыка', date: nextDate(2), amountMinor: 39900 },
    ],
  };
}
