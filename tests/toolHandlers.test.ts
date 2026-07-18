import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer } from '../src/index.js';
import { ExarotonApiError } from '../src/exaroton/exarotonClient.js';
import { AmbiguousServerNameError, ExarotonServerStatus, ServerNotFoundError } from '../src/exaroton/types.js';
import type { ExarotonClient } from '../src/exaroton/exarotonClient.js';

type ToolTextContent = { type: 'text'; text: string };

async function connectedClient(exaroton: Partial<ExarotonClient>): Promise<Client> {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const server = createServer(exaroton as ExarotonClient);
  await server.connect(serverTransport);

  const client = new Client({ name: 'test-client', version: '1.0.0' }, { capabilities: {} });
  await client.connect(clientTransport);
  return client;
}

test('list_servers returns the formatted servers', async () => {
  const client = await connectedClient({
    listServers: async () => [
      {
        id: '1',
        name: 'survival',
        address: 'survival.exaroton.me',
        motd: '',
        status: ExarotonServerStatus.ONLINE,
        host: null,
        port: null,
        players: { max: 20, count: 0, list: [] },
        software: { name: 'Paper', version: '1.21' },
        shared: false,
      },
    ],
  });

  const result = (await client.callTool({ name: 'list_servers', arguments: {} })) as {
    content: ToolTextContent[];
    isError?: boolean;
  };

  assert.equal(result.isError, undefined);
  const parsed = JSON.parse(result.content[0]!.text);
  assert.deepEqual(parsed, [{ name: 'survival', id: '1', status: 'ONLINE', software: { name: 'Paper', version: '1.21' } }]);
});

test('get_server_status maps ServerNotFoundError to isError:true', async () => {
  const client = await connectedClient({
    resolveServer: async (name: string) => {
      throw new ServerNotFoundError(name);
    },
  });

  const result = (await client.callTool({ name: 'get_server_status', arguments: { server: 'missing' } })) as {
    content: ToolTextContent[];
    isError?: boolean;
  };

  assert.equal(result.isError, true);
  assert.match(result.content[0]!.text, /missing/);
});

test('control_server maps AmbiguousServerNameError to isError:true', async () => {
  const client = await connectedClient({
    resolveServer: async () => {
      throw new AmbiguousServerNameError('survival', 2);
    },
  });

  const result = (await client.callTool({
    name: 'control_server',
    arguments: { server: 'survival', action: 'start' },
  })) as { content: ToolTextContent[]; isError?: boolean };

  assert.equal(result.isError, true);
  assert.match(result.content[0]!.text, /survival/);
});

test('execute_command maps ExarotonApiError (server offline) to isError:true', async () => {
  const client = await connectedClient({
    resolveServer: async (name: string) => ({ id: '1', name, status: ExarotonServerStatus.OFFLINE }),
    executeCommand: async () => {
      throw new ExarotonApiError('Server 1 is not online');
    },
  });

  const result = (await client.callTool({
    name: 'execute_command',
    arguments: { server: 'survival', command: 'say hi' },
  })) as { content: ToolTextContent[]; isError?: boolean };

  assert.equal(result.isError, true);
  assert.match(result.content[0]!.text, /not online/);
});

test('unknown tool returns isError:true', async () => {
  const client = await connectedClient({});

  const result = (await client.callTool({ name: 'unknown_tool', arguments: {} })) as {
    content: ToolTextContent[];
    isError?: boolean;
  };

  assert.equal(result.isError, true);
  assert.match(result.content[0]!.text, /Unknown tool/);
});
