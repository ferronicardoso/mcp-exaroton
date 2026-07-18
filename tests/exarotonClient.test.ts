import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ExarotonClient, ExarotonApiError } from '../src/exaroton/exarotonClient.js';
import { AmbiguousServerNameError, ExarotonServerStatus, ServerNotFoundError } from '../src/exaroton/types.js';

type FakeResponse = {
  ok: boolean;
  status: number;
  statusText: string;
  json: () => Promise<unknown>;
  text: () => Promise<string>;
};

function fakeJsonResponse(status: number, body: unknown): FakeResponse {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: 'status',
    json: async () => body,
    text: async () => JSON.stringify(body),
  };
}

function withFetch<T>(impl: (url: string, init?: RequestInit) => Promise<FakeResponse>, run: () => Promise<T>): Promise<T> {
  const originalFetch = global.fetch;
  global.fetch = impl as unknown as typeof fetch;
  return run().finally(() => {
    global.fetch = originalFetch;
  });
}

test('getAccount returns data when the API responds successfully', async () => {
  const client = new ExarotonClient('test-token');

  const account = await withFetch(
    async (url) => {
      assert.match(url, /\/account$/);
      return fakeJsonResponse(200, { success: true, error: null, data: { name: 'raphael', credits: 100 } });
    },
    () => client.getAccount()
  );

  assert.deepEqual(account, { name: 'raphael', credits: 100 });
});

test('request throws ExarotonApiError when the envelope reports success=false', async () => {
  const client = new ExarotonClient('test-token');

  await assert.rejects(
    withFetch(
      async () => fakeJsonResponse(200, { success: false, error: 'invalid token', data: null }),
      () => client.getAccount()
    ),
    (error: unknown) => {
      assert.ok(error instanceof ExarotonApiError);
      assert.match(error.message, /invalid token/);
      return true;
    }
  );
});

test('request throws ExarotonApiError when the HTTP response is not ok', async () => {
  const client = new ExarotonClient('test-token');

  await assert.rejects(
    withFetch(
      async () => ({ ...fakeJsonResponse(401, {}), ok: false, statusText: 'Unauthorized' }),
      () => client.getAccount()
    ),
    (error: unknown) => {
      assert.ok(error instanceof ExarotonApiError);
      assert.equal(error.status, 401);
      return true;
    }
  );
});

test('resolveServer resolves when exactly one server matches the name', async () => {
  const client = new ExarotonClient('test-token');
  const servers = [
    { id: '1', name: 'survival', status: ExarotonServerStatus.ONLINE },
    { id: '2', name: 'creative', status: ExarotonServerStatus.OFFLINE },
  ];

  const resolved = await withFetch(
    async () => fakeJsonResponse(200, { success: true, error: null, data: servers }),
    () => client.resolveServer('survival')
  );

  assert.deepEqual(resolved, { id: '1', name: 'survival', status: ExarotonServerStatus.ONLINE });
});

test('resolveServer throws ServerNotFoundError when no server matches', async () => {
  const client = new ExarotonClient('test-token');

  await assert.rejects(
    withFetch(
      async () => fakeJsonResponse(200, { success: true, error: null, data: [] }),
      () => client.resolveServer('missing')
    ),
    ServerNotFoundError
  );
});

test('resolveServer throws AmbiguousServerNameError when more than one server shares the name', async () => {
  const client = new ExarotonClient('test-token');
  const servers = [
    { id: '1', name: 'survival', status: ExarotonServerStatus.ONLINE },
    { id: '2', name: 'survival', status: ExarotonServerStatus.OFFLINE },
  ];

  await assert.rejects(
    withFetch(
      async () => fakeJsonResponse(200, { success: true, error: null, data: servers }),
      () => client.resolveServer('survival')
    ),
    AmbiguousServerNameError
  );
});

test('resolveServer uses the cache within the TTL, without repeating the listServers call', async () => {
  const client = new ExarotonClient('test-token');
  let callCount = 0;
  const servers = [{ id: '1', name: 'survival', status: ExarotonServerStatus.ONLINE }];

  await withFetch(
    async () => {
      callCount++;
      return fakeJsonResponse(200, { success: true, error: null, data: servers });
    },
    async () => {
      await client.resolveServer('survival');
      await client.resolveServer('survival');
    }
  );

  assert.equal(callCount, 1);
});

test('executeCommand throws when the server is not online', async () => {
  const client = new ExarotonClient('test-token');

  await assert.rejects(
    withFetch(
      async () =>
        fakeJsonResponse(200, {
          success: true,
          error: null,
          data: { id: '1', name: 'survival', status: ExarotonServerStatus.OFFLINE },
        }),
      () => client.executeCommand('1', 'say hi')
    ),
    ExarotonApiError
  );
});

test('setRAM validates the allowed range (2-16 GB) without calling the API', async () => {
  const client = new ExarotonClient('test-token');
  let called = false;

  await assert.rejects(
    withFetch(
      async () => {
        called = true;
        return fakeJsonResponse(200, { success: true, error: null, data: null });
      },
      () => client.setRAM('1', 32)
    ),
    ExarotonApiError
  );
  assert.equal(called, false);
});
