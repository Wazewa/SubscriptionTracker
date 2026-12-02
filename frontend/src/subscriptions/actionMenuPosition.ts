type AnchorRect = { top: number; right: number; bottom: number; left: number };
type MenuSize = { width: number; height: number };
type Viewport = { left: number; top: number; width: number; height: number };

export function positionSubscriptionMenu(anchor: AnchorRect, menu: MenuSize, viewport: Viewport) {
  const padding = 8;
  const gap = 4;
  const maxWidth = Math.max(0, viewport.width - padding * 2);
  const width = Math.min(menu.width, maxWidth);
  const below = Math.max(0, viewport.top + viewport.height - padding - anchor.bottom - gap);
  const above = Math.max(0, anchor.top - gap - viewport.top - padding);
  const placement = below >= menu.height || below >= above ? 'bottom' : 'top';
  const maxHeight = placement === 'bottom' ? below : above;
  const height = Math.min(menu.height, maxHeight);
  const left = Math.max(viewport.left + padding,
    Math.min(anchor.right - width, viewport.left + viewport.width - padding - width));
  const top = placement === 'bottom' ? anchor.bottom + gap : anchor.top - gap - height;
  return { left, top, maxWidth, maxHeight, placement };
}
