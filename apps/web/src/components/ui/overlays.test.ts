import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement as h } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { Dialog } from './Dialog';
import { Drawer } from './Drawer';

function mountOverlay(Component: typeof Dialog | typeof Drawer) {
  const doc = Object.assign(new EventTarget(), { activeElement: null as object | null });
  Object.assign(globalThis, { document: doc });
  const control = () => ({ disabled: false, focus() { doc.activeElement = this; } });
  const close = control();
  const field = control();
  const controls = [close, field];
  const panel = {
    querySelectorAll(selector: string) {
      return controls.filter((item) => !item.disabled || !selector.includes(':not(:disabled)'));
    },
  };
  const render = (onClose: () => void) => h(Component, { open: true, title: 'Test', onClose, children: h('input') });
  let root: ReactTestRenderer;
  act(() => { root = create(render(() => assert.fail('stale callback')), { createNodeMock: () => panel }); });
  assert.equal(doc.activeElement, close);
  return {
    doc, close, field, controls, control,
    update: (onClose: () => void) => act(() => root.update(render(onClose))),
    key: (key: string, shiftKey = false) => doc.dispatchEvent(Object.assign(new Event('keydown'), { key, shiftKey })),
    unmount: () => act(() => root.unmount()),
  };
}

test('Dialog traps Tab against the current enabled controls in both directions', () => {
  const overlay = mountOverlay(Dialog);
  const extra = overlay.control();
  overlay.controls.push(extra);
  overlay.key('Tab', true);
  assert.equal(overlay.doc.activeElement, extra);
  overlay.key('Tab');
  assert.equal(overlay.doc.activeElement, overlay.close);
  extra.disabled = true;
  overlay.key('Tab', true);
  assert.equal(overlay.doc.activeElement, overlay.field);
  overlay.unmount();
});

test('Drawer retains input focus on rerender and Escape calls the latest callback', () => {
  const overlay = mountOverlay(Drawer);
  overlay.field.focus();
  let closed = false;
  overlay.update(() => { closed = true; });
  assert.equal(overlay.doc.activeElement, overlay.field);
  overlay.key('Escape');
  assert.equal(closed, true);
  overlay.unmount();
});
