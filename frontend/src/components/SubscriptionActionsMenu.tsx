import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import type { Subscription } from '../subscriptions/model';
import { positionSubscriptionMenu } from '../subscriptions/actionMenuPosition';
import editIcon from '../assets/icons/edit.svg';
import deleteIcon from '../assets/icons/delete.svg';

type Props = {
  subscription: Subscription;
  anchor: HTMLButtonElement;
  onClose: () => void;
  onEdit?: (subscription: Subscription) => void;
  onDelete: (subscription: Subscription) => void;
};

export default function SubscriptionActionsMenu({ subscription, anchor, onClose, onEdit, onDelete }: Props) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<ReturnType<typeof positionSubscriptionMenu> | null>(null);
  const positioned = position !== null;

  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!menu) return;
    const update = () => {
      if (!anchor.isConnected) { onClose(); return; }
      const visual = window.visualViewport;
      const viewport = visual
        ? { left: visual.offsetLeft, top: visual.offsetTop, width: visual.width, height: visual.height }
        : { left: 0, top: 0, width: document.documentElement.clientWidth || window.innerWidth,
          height: document.documentElement.clientHeight || window.innerHeight };
      const rect = anchor.getBoundingClientRect();
      const clip = anchor.closest('[role="region"]')?.getBoundingClientRect();
      if (rect.bottom <= Math.max(viewport.top, clip?.top ?? viewport.top)
        || rect.top >= Math.min(viewport.top + viewport.height, clip?.bottom ?? Infinity)
        || rect.right <= Math.max(viewport.left, clip?.left ?? viewport.left)
        || rect.left >= Math.min(viewport.left + viewport.width, clip?.right ?? Infinity)) {
        onClose(); return;
      }
      const bounds = menu.getBoundingClientRect();
      const height = Math.max(bounds.height, menu.scrollHeight + menu.offsetHeight - menu.clientHeight);
      const next = positionSubscriptionMenu(rect, { width: bounds.width, height }, viewport);
      setPosition(current => current && current.left === next.left && current.top === next.top
        && current.maxWidth === next.maxWidth && current.maxHeight === next.maxHeight && current.placement === next.placement
        ? current : next);
    };
    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    window.visualViewport?.addEventListener('resize', update);
    window.visualViewport?.addEventListener('scroll', update);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    observer?.observe(menu);
    observer?.observe(anchor);
    const region = anchor.closest('[role="region"]');
    if (region) observer?.observe(region);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
      window.visualViewport?.removeEventListener('resize', update);
      window.visualViewport?.removeEventListener('scroll', update);
      observer?.disconnect();
    };
  }, [anchor, onClose]);

  useLayoutEffect(() => {
    if (positioned) menuRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({ preventScroll: true });
  }, [positioned]);

  useEffect(() => {
    const outside = (event: Event) => {
      if (event.target instanceof Node && !menuRef.current?.contains(event.target) && !anchor.contains(event.target)) onClose();
    };
    const keydown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault(); event.stopPropagation();
        onClose(); anchor.focus({ preventScroll: true });
      } else if (event.key === 'Tab' && event.target instanceof Node && menuRef.current?.contains(event.target)) {
        // Continue the normal tab order from the trigger, rather than the body portal.
        anchor.focus({ preventScroll: true }); onClose();
      }
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside);
    document.addEventListener('keydown', keydown, true);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside);
      document.removeEventListener('keydown', keydown, true);
    };
  }, [anchor, onClose]);

  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    const index = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
      : (current + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
    items[index]?.focus({ preventScroll: true });
  }

  return createPortal(
    <div ref={menuRef} id={`subscription-menu-${subscription.id}`} role="menu"
      aria-label={`Управление подпиской ${subscription.name}`} aria-labelledby={`subscription-menu-title-${subscription.id}`}
      onKeyDown={navigate} data-placement={position?.placement}
      className="fixed z-50 w-48 overflow-y-auto rounded-xl border border-[#e1e5dc] bg-white p-2 shadow-lg"
      style={{ left: position?.left, top: position?.top, maxWidth: position?.maxWidth ?? 'calc(100vw - 1rem)',
        maxHeight: position?.maxHeight, visibility: position ? undefined : 'hidden' }}>
      <p id={`subscription-menu-title-${subscription.id}`} className="border-b border-[#edf0e8] px-3 py-2 text-xs font-semibold text-[#687468]">
        Управление подпиской<span className="sr-only"> {subscription.name}</span>
      </p>
      <button type="button" role="menuitem" tabIndex={-1} disabled={!onEdit}
        onClick={() => { onClose(); onEdit?.(subscription); }}
        className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 py-3 text-left text-sm text-[#315c35] hover:bg-[#eef4e9] focus-visible:outline-2 focus-visible:outline-green-700 disabled:cursor-not-allowed disabled:opacity-50">
        <img src={editIcon} alt="" aria-hidden="true" className="h-4 w-4 object-contain" />
        Изменить
      </button>
      <button type="button" role="menuitem" tabIndex={-1}
        onClick={() => { onClose(); onDelete(subscription); }}
        className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 py-3 text-left text-sm text-red-600 hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-green-700">
        <img src={deleteIcon} alt="" aria-hidden="true" className="h-4 w-4 object-contain" />
        Удалить
      </button>
    </div>, document.body,
  );
}
