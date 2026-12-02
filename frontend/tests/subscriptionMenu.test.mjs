import test, { after, afterEach, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { createServer } from 'vite';
import { positionSubscriptionMenu } from '../src/subscriptions/actionMenuPosition.ts';
import { parseSubscriptions } from '../src/subscriptions/model.ts';

const rect = (left, top, width, height) => ({ left, top, right: left + width, bottom: top + height, width, height });
const desktop = { left: 0, top: 0, width: 1024, height: 768 };
const menuSize = { width: 192, height: 156 };

test('menu opens below the trigger with aligned right edges when there is room', () => {
  const anchor = rect(700, 100, 44, 44);
  const result = positionSubscriptionMenu(anchor, menuSize, desktop);
  assert.equal(result.placement, 'bottom');
  assert.equal(result.top, anchor.bottom + 4);
  assert.equal(result.left + menuSize.width, anchor.right);
});

test('last-row menu flips above the trigger when it cannot fit below', () => {
  const anchor = rect(700, 700, 44, 44);
  const result = positionSubscriptionMenu(anchor, menuSize, desktop);
  assert.equal(result.placement, 'top');
  assert.equal(result.top + menuSize.height, anchor.top - 4);
  assert.ok(result.top >= 8);
});

test('menu stays within both horizontal edges of narrow viewports', () => {
  for (const width of [320, 160]) for (const left of [0, width - 44]) {
    const result = positionSubscriptionMenu(rect(left, 100, 44, 44), menuSize, { ...desktop, width });
    const actualWidth = Math.min(menuSize.width, result.maxWidth);
    assert.ok(result.left >= 8);
    assert.ok(result.left + actualWidth <= width - 8);
  }
});

test('short viewports limit menu height on the side with more space', () => {
  const result = positionSubscriptionMenu(rect(200, 120, 44, 44), menuSize, { ...desktop, height: 250 });
  assert.equal(result.placement, 'top');
  assert.equal(result.maxHeight, 108);
  assert.equal(result.top, 8);
});

test('visual viewport offsets keep the menu visible during mobile zoom or keyboard changes', () => {
  const viewport = { left: 40, top: 120, width: 320, height: 500 };
  const result = positionSubscriptionMenu(rect(100, 500, 44, 44), menuSize, viewport);
  assert.equal(result.placement, 'top');
  assert.ok(result.left >= viewport.left + 8);
  assert.ok(result.top >= viewport.top + 8);
  assert.ok(result.left + menuSize.width <= viewport.left + viewport.width - 8);
  assert.ok(result.top + menuSize.height <= viewport.top + viewport.height - 8);
});

const compiler = await createServer({
  configFile: false,
  cacheDir: 'node_modules/.vite-menu-tests',
  server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  optimizeDeps: { noDiscovery: true, include: [] },
  esbuild: { jsx: 'automatic' },
});
after(() => compiler.close());
const { AuthProvider } = await compiler.ssrLoadModule('/src/auth/AuthProvider.tsx');
const { ToastProvider } = await compiler.ssrLoadModule('/src/notifications/ToastProvider.tsx');
const { default: SubscriptionsTable } = await compiler.ssrLoadModule('/src/components/SubscriptionsTable.tsx');
const rows = parseSubscriptions([1, 2, 3].map(id => ({ id, name: `Подписка ${id}`, amount: 299.99, currency: 'RUB',
  categoryId: 1, period: 'MONTHLY', periodDays: null, nextPaymentDate: '2099-01-01', status: 'ACTIVE' })));

describe('subscription action popover interactions', () => {
  let dom, root, container, anchors, edits, deletions;
  const globals = ['window', 'document', 'Node', 'HTMLElement', 'IS_REACT_ACT_ENVIRONMENT'];
  const saved = new Map(globals.map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));

  beforeEach(() => {
    dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost', pretendToBeVisual: true });
    Object.assign(globalThis, { window: dom.window, document: dom.window.document, Node: dom.window.Node,
      HTMLElement: dom.window.HTMLElement, IS_REACT_ACT_ENVIRONMENT: true });
    Object.defineProperties(window, { innerWidth: { configurable: true, value: 1024 }, innerHeight: { configurable: true, value: 768 } });
    anchors = new Map(rows.map(row => [`subscription-actions-${row.id}`, rect(700, 100 + Number(row.id) * 90, 44, 44)]));
    dom.window.HTMLElement.prototype.getBoundingClientRect = function () {
      if (anchors.has(this.id)) return anchors.get(this.id);
      if (this.getAttribute('role') === 'menu') return rect(0, 0, Math.min(192, window.innerWidth - 16), 156);
      if (this.getAttribute('role') === 'region') return rect(0, 0, window.innerWidth, window.innerHeight);
      return rect(0, 0, 100, 44);
    };
    Object.defineProperties(dom.window.HTMLElement.prototype, {
      scrollHeight: { configurable: true, get() { return this.getAttribute('role') === 'menu' ? 154 : 0; } },
      clientHeight: { configurable: true, get() { return this.getAttribute('role') === 'menu' ? 154 : 0; } },
      offsetHeight: { configurable: true, get() { return this.getAttribute('role') === 'menu' ? 156 : 0; } },
    });
    dom.window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
    dom.window.HTMLDialogElement.prototype.close = function () { this.open = false; };
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    edits = []; deletions = [];
  });

  afterEach(async () => {
    await act(() => root.unmount());
    dom.window.close();
    for (const key of globals) {
      const descriptor = saved.get(key);
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  });

  const render = async (props = {}) => {
    await act(() => root.render(createElement(AuthProvider, null, createElement(ToastProvider, null,
      createElement(SubscriptionsTable, { rows, onEdit: row => edits.push(row), onDelete: async row => { deletions.push(row); }, ...props })))));
  };
  const trigger = (id = 1) => document.getElementById(`subscription-actions-${id}`);
  const menu = () => document.querySelector('[role="menu"]');
  const item = label => [...menu().querySelectorAll('[role="menuitem"]')].find(button => button.textContent.includes(label));
  const click = async element => {
    await act(() => {
      element.dispatchEvent(new window.Event('pointerdown', { bubbles: true }));
      element.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    });
  };
  const key = async (element, value) => {
    await act(() => { element.dispatchEvent(new window.KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true })); });
  };

  test('opening a menu adds a body portal without adding content to any table row or cell', async () => {
    await render();
    const table = container.querySelector('table');
    const cells = table.querySelectorAll('td').length;
    const rowTexts = [...table.rows].map(row => row.textContent);
    await click(trigger());
    assert.equal(menu().parentElement, document.body);
    assert.equal(menu().style.visibility, '');
    assert.equal(table.querySelector('[role="menu"]'), null);
    assert.equal(table.querySelectorAll('td').length, cells);
    assert.deepEqual([...table.rows].map(row => row.textContent), rowTexts);
    assert.equal(trigger().getAttribute('aria-expanded'), 'true');
    assert.equal(trigger().getAttribute('aria-haspopup'), 'menu');
    assert.equal(document.activeElement, item('Изменить'));
  });

  test('the last row opens upward on a narrow horizontally scrolled table', async () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 320 });
    anchors.set('subscription-actions-3', rect(266, 700, 44, 44));
    await render();
    await click(trigger(3));
    assert.equal(menu().dataset.placement, 'top');
    assert.equal(menu().style.left, '118px');
    assert.equal(menu().style.top, '540px');
    assert.equal(menu().parentElement, document.body);
  });

  test('scroll and resize keep the menu attached; scrolling its trigger out of view closes it', async () => {
    await render();
    await click(trigger());
    const firstTop = menu().style.top;
    anchors.set('subscription-actions-1', rect(600, 80, 44, 44));
    await act(() => { container.querySelector('[role="region"]').dispatchEvent(new window.Event('scroll')); });
    assert.notEqual(menu().style.top, firstTop);
    assert.equal(menu().style.left, '452px');
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 200 });
    await act(() => { window.dispatchEvent(new window.Event('resize')); });
    assert.equal(menu().dataset.placement, 'top');
    assert.ok(Number.parseFloat(menu().style.maxHeight) <= 68);
    anchors.set('subscription-actions-1', rect(-100, 80, 44, 44));
    await act(() => { window.dispatchEvent(new window.Event('scroll')); });
    assert.equal(menu(), null);
    assert.equal(trigger().getAttribute('aria-expanded'), 'false');
  });

  test('outside pointer clicks close the menu, while clicks inside do not', async () => {
    await render();
    await click(trigger());
    await click(menu().querySelector('p'));
    assert.ok(menu());
    await click(container.querySelector('caption'));
    assert.equal(menu(), null);
  });

  test('Escape restores focus to the trigger and removes document keyboard listeners', async () => {
    await render();
    await click(trigger());
    await key(document.activeElement, 'Escape');
    assert.equal(menu(), null);
    assert.equal(document.activeElement, trigger());
    const event = new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    document.dispatchEvent(event);
    assert.equal(event.defaultPrevented, false);
  });

  test('arrow keys navigate actions; Tab dismisses the menu from the trigger tab order', async () => {
    await render();
    await click(trigger());
    await key(document.activeElement, 'ArrowDown');
    assert.equal(document.activeElement, item('Удалить'));
    await key(document.activeElement, 'ArrowDown');
    assert.equal(document.activeElement, item('Изменить'));
    await key(document.activeElement, 'End');
    assert.equal(document.activeElement, item('Удалить'));
    await key(document.activeElement, 'Home');
    assert.equal(document.activeElement, item('Изменить'));
    await key(document.activeElement, 'Tab');
    assert.equal(menu(), null);
    assert.equal(document.activeElement, trigger());
  });

  test('focus leaving both the menu and its trigger closes it', async () => {
    await render();
    await click(trigger());
    const outside = document.createElement('button'); document.body.append(outside);
    await act(() => outside.focus());
    assert.equal(menu(), null);
    assert.equal(document.activeElement, outside);
  });

  test('only one row menu can be open, and pressing the same trigger toggles it closed', async () => {
    await render();
    await click(trigger());
    await click(trigger(2));
    assert.equal(document.querySelectorAll('[role="menu"]').length, 1);
    assert.equal(menu().id, 'subscription-menu-2');
    assert.equal(trigger().getAttribute('aria-expanded'), 'false');
    await click(trigger(2));
    assert.equal(menu(), null);
  });

  test('Edit closes the menu and passes the same subscription to the existing callback', async () => {
    await render();
    await click(trigger(2));
    await click(item('Изменить'));
    assert.equal(menu(), null);
    assert.deepEqual(edits, [rows[1]]);
    assert.equal(deletions.length, 0);
  });

  test('Delete closes the menu and opens the existing confirmation without deleting immediately', async () => {
    await render();
    await click(trigger(3));
    await click(item('Удалить'));
    assert.equal(menu(), null);
    assert.ok(document.querySelector('dialog[open]'));
    assert.match(document.getElementById('delete-subscription-description').textContent, /Подписка 3/);
    assert.equal(deletions.length, 0);
  });

  test('missing edit callback stays disabled and keyboard focus skips it', async () => {
    await render({ onEdit: undefined });
    await click(trigger());
    assert.equal(item('Изменить').disabled, true);
    assert.equal(document.activeElement, item('Удалить'));
    await key(document.activeElement, 'ArrowUp');
    assert.equal(document.activeElement, item('Удалить'));
  });

  test('loading or removing the selected row dismisses its menu', async () => {
    await render();
    await click(trigger());
    await render({ loading: true });
    assert.equal(menu(), null);
    await render();
    assert.equal(trigger().getAttribute('aria-expanded'), 'false');
    await click(trigger());
    await render({ rows: [] });
    assert.equal(menu(), null);
  });
});
