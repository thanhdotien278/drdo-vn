import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement as h } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { useAsync, type AsyncState } from './useAsync';

test('useAsync keeps the same record on silent failure but clears it on navigation and error', async () => {
  let current!: AsyncState<string>;
  let root!: ReactTestRenderer;
  let reject!: (error: Error) => void;
  let load = async () => 'first';
  function Probe({ slug }: { slug: string }) {
    current = useAsync(load, [slug]);
    return null;
  }
  await act(async () => { root = create(h(Probe, { slug: 'a' })); });
  assert.equal(current.data, 'first');
  load = async () => { throw new Error('offline'); };
  await act(async () => current.silentReload());
  assert.equal(current.data, 'first');
  load = () => new Promise<string>((_, fail) => { reject = fail; });
  act(() => root.update(h(Probe, { slug: 'b' })));
  assert.equal(current.status, 'loading');
  assert.equal(current.data, null);
  await act(async () => reject(new Error('404')));
  assert.equal(current.status, 'error');
  assert.equal(current.data, null);
  root.unmount();
});
