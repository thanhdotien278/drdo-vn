import assert from 'node:assert/strict';
import { test } from 'node:test';
import { apiRequest, apiUpload, getAuthToken, onAuthSessionLost, setAuthToken } from './client';

Object.assign(globalThis, { window: { location: { origin: 'http://localhost' } } });
const expired = () => Response.json({ error: { code: 'INVALID_TOKEN' } }, { status: 401 });
const refreshed = () => Response.json({ data: { token: 'new', user: { id: 'a' } } });

test('FE-03 password retries INVALID_TOKEN once but never retries wrong password', async () => {
  setAuthToken('old');
  const replies = [expired(), refreshed(), Response.json({ data: true })];
  globalThis.fetch = async () => replies.shift()!;
  assert.equal((await apiRequest('PATCH', '/auth/password')).data, true);
  for (const [status, code] of [[400, 'INVALID_CURRENT_PASSWORD'], [401, 'ACCOUNT_BLOCKED']] as const) {
    let calls = 0;
    globalThis.fetch = async () => {
      calls++;
      return Response.json({ error: { code } }, { status });
    };
    await assert.rejects(apiRequest('PATCH', '/auth/password'), { code });
    assert.equal(calls, 1);
  }
});

test('FE-05 only definitive refresh rejection ends a session', async (t) => {
  let lost = 0;
  t.after(onAuthSessionLost(() => lost++));
  for (const status of [0, 503, 204, 401, 403]) {
    setAuthToken('old');
    lost = 0;
    globalThis.fetch = async (url) => {
      if (!String(url).endsWith('/refresh')) return expired();
      if (!status) throw new TypeError('offline');
      return new Response(null, { status });
    };
    await assert.rejects(apiRequest('GET', '/cart'));
    const rejected = status === 204 || status === 401 || status === 403;
    assert.equal(getAuthToken(), rejected ? null : 'old');
    assert.equal(lost, Number(rejected));
  }
});

test('FE-05 late upload 401 uses the rotated token without another refresh', async () => {
  setAuthToken('old');
  let calls = 0;
  let resolve!: (response: Response) => void;
  const late = new Promise<Response>((done) => { resolve = done; });
  globalThis.fetch = async (url, init) => {
    if (String(url).endsWith('/refresh')) {
      calls++;
      return refreshed();
    }
    if (new Headers(init?.headers).get('Authorization') === 'Bearer new') return Response.json({ data: true });
    return String(url).endsWith('/upload') ? late : expired();
  };
  const pending = apiUpload('POST', '/upload', new FormData());
  await apiRequest('GET', '/cart');
  resolve(expired());
  assert.equal((await pending).data, true);
  assert.equal(calls, 1);
});
