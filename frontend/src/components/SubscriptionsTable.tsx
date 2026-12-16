
import { useCallback, useEffect, useState } from 'react';
import { formatPaymentDate } from '../dashboard/model';
import { formatSubscriptionMoney, periodLabels, type Subscription } from '../subscriptions/model';
import SubscriptionActionsMenu from './SubscriptionActionsMenu';
import DeleteConfirmModal from './DeleteConfirmModal';
import SubscriptionStatusDialog from './SubscriptionStatusDialog';
import { subscriptionStatusLabels } from '../subscriptions/model';
import SubscriptionIcon from './SubscriptionIcon';

type Props = {
  rows: Subscription[];
  initialDeleteId?: string;
  onDeleteOpened?: () => void;
  loading?: boolean;
  filtered?: boolean;
  onEdit?: (subscription: Subscription) => void;
  isDemo?: boolean;
  onDelete: (subscription: Subscription, token: string, signal: AbortSignal) => Promise<void>;
};

const headings = [
  'Название',
  'Цена/мес',
  'Категория',
  'Дата списания',
  'Статус',
  'Период',
  '',
];

export default function SubscriptionsTable({
  rows,
  initialDeleteId,
  onDeleteOpened,
  loading = false,
  filtered = false,
  onEdit,
  onDelete,
  isDemo = false,
}: Props) {
  const [openMenu, setOpenMenu] = useState<{ id: string; anchor: HTMLButtonElement } | null>(null);
  const closeMenu = useCallback(() => setOpenMenu(null), []);
  const menuRow = !loading && rows.find(row => row.id === openMenu?.id);
  const [deleteTarget, setDeleteTarget] = useState<Subscription | null>(null);
  const [statusTarget, setStatusTarget] = useState<Subscription | null>(null);
  useEffect(() => {
    if (!initialDeleteId || loading) return;
    const target = rows.find(row => row.id === initialDeleteId);
    if (target) setDeleteTarget(target);
    onDeleteOpened?.();
  }, [initialDeleteId, loading, rows, onDeleteOpened]);
  useEffect(() => {
    if (openMenu && !menuRow) closeMenu();
  }, [openMenu, menuRow, closeMenu]);

  return (
    <>
      <section
        aria-label="Список подписок"
        aria-busy={loading}
        className="overflow-hidden rounded-3xl border border-[#e1e5dc] bg-white"
      >
        {loading && (
          <p role="status" className="sr-only">
            Загрузка подписок…
          </p>
        )}

        <div
          className="relative overflow-x-auto rounded-3xl focus-visible:outline-2 focus-visible:outline-green-700"
          tabIndex={0}
          role="region"
          aria-label="Таблица подписок, доступна горизонтальная прокрутка"
        >
          <table className="w-full min-w-[800px] text-left text-sm">
            <caption className="sr-only">
              Ваши подписки, стоимость за месяц и ближайшие списания
            </caption>

            <thead className="bg-[#eef4e9] text-[#45643b]">
              <tr>
                {headings.map((title, index) => (
                  <th
                    key={`${title}-${index}`}
                    scope="col"
                    className="px-5 py-4"
                  >
                    {title || <span className="sr-only">Действия</span>}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody className="divide-y divide-[#edf0e8]">
              {loading
                ? Array.from({ length: 5 }, (_, index) => (
                    <tr key={index} aria-hidden="true">
                      {headings.map((title, columnIndex) => (
                        <td
                          key={`${title}-${columnIndex}`}
                          className="px-5 py-5"
                        >
                          <div className="skeleton h-5 w-full max-w-32" />
                        </td>
                      ))}
                    </tr>
                  ))
                : rows.map((row) => (
                    <tr key={row.id} className="hover:bg-[#f8faf5]">
                      <th
                        scope="row"
                        className="max-w-64 break-words px-5 py-5"
                      >
                        <span className="flex min-w-0 items-center gap-3">
                          <SubscriptionIcon name={row.name} iconUrl={row.iconUrl} />
                          <span className="min-w-0">
                            <span className="block">{row.name}</span>
                            {row.serviceDescription && <span className="mt-1 block text-xs font-normal text-[#687468]">{row.serviceDescription}</span>}
                            <span className="mt-1 block text-xs font-normal text-[#687468]">
                              {periodLabels[row.period]}{row.period === 'custom' ? `: ${row.periodDays} дн.` : ''}
                            </span>
                          </span>
                        </span>
                      </th>

                      <td className="whitespace-nowrap px-5 py-5">
                        {row.monthlyPriceMinor === null ? '—' : formatSubscriptionMoney(row.monthlyPriceMinor)}
                        {row.period !== 'monthly' && <span className="mt-1 block text-xs text-[#687468]">{formatSubscriptionMoney(row.amountMinor)} за период</span>}
                      </td>

                      <td className="max-w-48 break-words px-5 py-5">
                        {row.category}
                      </td>

                      <td className="whitespace-nowrap px-5 py-5">
                        <time dateTime={row.nextPaymentDate}>
                          {formatPaymentDate(row.nextPaymentDate)}
                        </time>
                      </td>

                      <td className="px-5 py-5">
                        <button type="button" aria-label={`Изменить статус подписки ${row.name}: ${subscriptionStatusLabels[row.status]}`} onClick={() => setStatusTarget(row)}
                          className={`min-h-11 inline-flex items-center focus-visible:outline-2 focus-visible:outline-green-700 whitespace-nowrap rounded-full px-3 py-1 text-xs ${
                            row.active
                              ? 'bg-[#e7f3e9] text-[#236337]'
                              : row.status === 'UNPAID' ? 'bg-[#fce8f5] text-[#962465]' : 'bg-[#f0f1ee] text-[#606960]'
                          }`}
                        >
                          {subscriptionStatusLabels[row.status]}
                        </button>
                      </td>

                      <td className="px-5 py-5">{periodLabels[row.period]}{row.period === 'custom' ? `: ${row.periodDays} дн.` : ''}</td>
                      <td className="px-3 py-5">
                        <div className="flex flex-col items-end">
                          <button
                            id={`subscription-actions-${row.id}`}
                            type="button"
                            aria-label={`Действия для подписки ${row.name}`}
                            aria-controls={openMenu?.id === row.id ? `subscription-menu-${row.id}` : undefined}
                            aria-expanded={openMenu?.id === row.id}
                            aria-haspopup="menu"
                            onClick={(event) => {
                              const anchor = event.currentTarget;
                              setOpenMenu(current => current?.id === row.id ? null : { id: row.id, anchor });
                            }}
                            className="flex h-11 w-11 items-center justify-center rounded-full text-2xl leading-none text-[#315c35] hover:bg-[#eef4e9] focus-visible:outline-2 focus-visible:outline-green-700"
                          >
                            ⋮
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}

              {!loading && rows.length === 0 && (
                <tr>
                  <td
                    colSpan={headings.length}
                    className="px-5 py-12 text-center"
                  >
                    <p role="status" className="font-unbounded text-lg">
                      {filtered ? 'Ничего не найдено' : 'Подписок нет'}
                    </p>
                    <p className="mt-3 text-sm text-[#687468]">
                      {filtered
                        ? 'Измените условия поиска или сбросьте фильтры.'
                        : 'Добавьте первую подписку с помощью кнопки выше.'}
                    </p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {openMenu && menuRow && <SubscriptionActionsMenu key={menuRow.id} subscription={menuRow} anchor={openMenu.anchor}
        onClose={closeMenu} onEdit={onEdit} onDelete={setDeleteTarget} />}
      {statusTarget && <SubscriptionStatusDialog key={statusTarget.id} isDemo={isDemo} subscription={statusTarget} onClose={() => setStatusTarget(null)} />}
      {deleteTarget && <DeleteConfirmModal subscription={deleteTarget} isDemo={isDemo} onDelete={onDelete} onClose={() => {
        const buttonId = `subscription-actions-${deleteTarget.id}`;
        setDeleteTarget(null);
        window.requestAnimationFrame(() => (document.getElementById(buttonId) || document.querySelector<HTMLElement>('[aria-label="Таблица подписок, доступна горизонтальная прокрутка"]'))?.focus());
      }} />}
    </>
  );
}
