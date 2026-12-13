import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement as h } from 'react';
import { act, create } from 'react-test-renderer';
import { QuantityStepper } from './QuantityStepper';

test('quantity drafts allow deletion, commit once on blur or Enter and follow step buttons', () => {
  const changes: number[] = [];
  const render = (qty: number) => h(QuantityStepper, {
    qty, maxQty: 12, disabled: false, onChange: (value) => changes.push(value),
  });
  const root = create(render(3));
  const input = root.root.findByType('input');
  const type = (value: string) => act(() => input.props.onChange({ target: { value } }));
  type('');
  assert.equal(input.props.value, '');
  type('1');
  type('19');
  assert.deepEqual(changes, []);
  act(() => input.props.onKeyDown({ key: 'Enter', preventDefault() {}, currentTarget: { blur: input.props.onBlur } }));
  act(() => root.update(render(12)));
  assert.equal(input.props.value, '12');
  act(() => input.props.onBlur());
  assert.deepEqual(changes, [12]);
  type('-3');
  act(() => input.props.onBlur());
  act(() => root.update(render(1)));
  const [minus, plus] = root.root.findAllByType('button');
  act(() => plus.props.onClick());
  act(() => root.update(render(2)));
  assert.equal(input.props.value, '2');
  act(() => minus.props.onClick());
  act(() => root.update(render(1)));
  assert.equal(input.props.value, '1');
  assert.deepEqual(changes, [12, 1, 2, 1]);
  root.unmount();
});
