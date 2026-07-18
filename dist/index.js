#!/usr/bin/env node
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { createMcpExpressApp } from '@modelcontextprotocol/sdk/server/express.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { inspect } from 'node:util';
import { fileURLToPath } from 'node:url';
import { ExarotonClient, ExarotonApiError } from './exaroton/exarotonClient.js';
import { AmbiguousServerNameError, ExarotonServerStatus, ServerNotFoundError } from './exaroton/types.js';
import { toError, toText } from './toolResult.js';
const SERVER_DESCRIPTION = 'Server name on the Exaroton account (the alias set in the dashboard). Use the list_servers tool to discover the available names.';
function statusLabel(status) {
    return ExarotonServerStatus[status] ?? String(status);
}
// ---------------------------------------------------------------------------
// MCP server
// ---------------------------------------------------------------------------
export function createServer(exaroton) {
    const server = new Server({ name: 'mcp-exaroton', version: '1.0.0' }, { capabilities: { tools: {} } });
    server.setRequestHandler(ListToolsRequestSchema, async () => ({
        tools: [
            // -- Account and credit pools ---------------------------------------
            {
                name: 'get_account',
                description: 'Returns the authenticated Exaroton account data (name, email, verification and available credits).',
                inputSchema: { type: 'object', properties: {}, required: [] },
            },
            {
                name: 'list_credit_pools',
                description: 'Lists the shared credit pools associated with the account.',
                inputSchema: { type: 'object', properties: {}, required: [] },
            },
            {
                name: 'get_credit_pool',
                description: 'Returns details of a specific credit pool, including its members and linked servers.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        pool: { type: 'string', description: 'Credit pool id' },
                    },
                    required: ['pool'],
                },
            },
            // -- Server management ------------------------------------------------
            {
                name: 'list_servers',
                description: 'Lists all servers in the Exaroton account, with name, id, status and edition/software. Call this tool first to discover which names to use in the other tools.',
                inputSchema: { type: 'object', properties: {}, required: [] },
            },
            {
                name: 'get_server_status',
                description: 'Queries the current status (online, offline, starting, etc.), MOTD and connected players of a server.',
                inputSchema: {
                    type: 'object',
                    properties: { server: { type: 'string', description: SERVER_DESCRIPTION } },
                    required: ['server'],
                },
            },
            {
                name: 'control_server',
                description: 'Starts, stops or restarts a server. Starting an already-online server, or stopping an already-offline one, returns success without any action (idempotent).',
                inputSchema: {
                    type: 'object',
                    properties: {
                        server: { type: 'string', description: SERVER_DESCRIPTION },
                        action: { type: 'string', enum: ['start', 'stop', 'restart'], description: 'Action to perform' },
                    },
                    required: ['server', 'action'],
                },
            },
            {
                name: 'execute_command',
                description: 'Sends a text command to a server console. The server must be online.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        server: { type: 'string', description: SERVER_DESCRIPTION },
                        command: { type: 'string', description: "Command to execute, without the leading slash (e.g. 'say Hello')" },
                    },
                    required: ['server', 'command'],
                },
            },
            {
                name: 'get_ram',
                description: 'Queries the amount of RAM (in GB) allocated to a server.',
                inputSchema: {
                    type: 'object',
                    properties: { server: { type: 'string', description: SERVER_DESCRIPTION } },
                    required: ['server'],
                },
            },
            {
                name: 'set_ram',
                description: 'Changes the amount of RAM allocated to a server. Value must be between 2 and 16 GB.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        server: { type: 'string', description: SERVER_DESCRIPTION },
                        ram: { type: 'number', description: 'Amount of RAM in GB (2 to 16)' },
                    },
                    required: ['server', 'ram'],
                },
            },
            {
                name: 'get_motd',
                description: 'Queries the message of the day (MOTD) of a server.',
                inputSchema: {
                    type: 'object',
                    properties: { server: { type: 'string', description: SERVER_DESCRIPTION } },
                    required: ['server'],
                },
            },
            {
                name: 'set_motd',
                description: 'Changes the message of the day (MOTD) of a server.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        server: { type: 'string', description: SERVER_DESCRIPTION },
                        motd: { type: 'string', description: 'New message of the day text' },
                    },
                    required: ['server', 'motd'],
                },
            },
            {
                name: 'extend_stop_time',
                description: "Extends a server's automatic shutdown (auto-stop) timer by a number of seconds.",
                inputSchema: {
                    type: 'object',
                    properties: {
                        server: { type: 'string', description: SERVER_DESCRIPTION },
                        seconds: { type: 'number', description: 'Number of seconds to extend' },
                    },
                    required: ['server', 'seconds'],
                },
            },
            // -- Files, configuration and player lists --------------------------
            {
                name: 'list_directory',
                description: 'Lists the contents (files and subdirectories) of a server directory path.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        server: { type: 'string', description: SERVER_DESCRIPTION },
                        path: { type: 'string', description: 'Directory path relative to the server root (e.g. "plugins")' },
                    },
                    required: ['server', 'path'],
                },
            },
            {
                name: 'read_file',
                description: "Reads a server file's textual content by path.",
                inputSchema: {
                    type: 'object',
                    properties: {
                        server: { type: 'string', description: SERVER_DESCRIPTION },
                        path: { type: 'string', description: 'File path relative to the server root' },
                    },
                    required: ['server', 'path'],
                },
            },
            {
                name: 'write_file',
                description: "Writes (creates or overwrites) a server file's textual content.",
                inputSchema: {
                    type: 'object',
                    properties: {
                        server: { type: 'string', description: SERVER_DESCRIPTION },
                        path: { type: 'string', description: 'File path relative to the server root' },
                        content: { type: 'string', description: 'Text content to write to the file' },
                    },
                    required: ['server', 'path', 'content'],
                },
            },
            {
                name: 'delete_file',
                description: 'Deletes a server file or directory by path.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        server: { type: 'string', description: SERVER_DESCRIPTION },
                        path: { type: 'string', description: 'Path of the file or directory to delete' },
                    },
                    required: ['server', 'path'],
                },
            },
            {
                name: 'create_directory',
                description: 'Creates a new directory at a server path.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        server: { type: 'string', description: SERVER_DESCRIPTION },
                        path: { type: 'string', description: 'Path of the new directory' },
                    },
                    required: ['server', 'path'],
                },
            },
            {
                name: 'get_config_options',
                description: 'Reads the options of a structured server configuration file (e.g. server.properties).',
                inputSchema: {
                    type: 'object',
                    properties: {
                        server: { type: 'string', description: SERVER_DESCRIPTION },
                        path: { type: 'string', description: 'Configuration file path (e.g. "server.properties")' },
                    },
                    required: ['server', 'path'],
                },
            },
            {
                name: 'set_config_option',
                description: 'Changes the value of a specific option in a structured configuration file and saves the change.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        server: { type: 'string', description: SERVER_DESCRIPTION },
                        path: { type: 'string', description: 'Configuration file path (e.g. "server.properties")' },
                        key: { type: 'string', description: 'Key of the option to change (e.g. "difficulty")' },
                        value: {
                            type: ['string', 'number', 'boolean'],
                            description: 'New value of the option',
                        },
                    },
                    required: ['server', 'path', 'key', 'value'],
                },
            },
            {
                name: 'list_player_lists',
                description: 'Lists the player lists available on a server (e.g. whitelist, ops, banned players).',
                inputSchema: {
                    type: 'object',
                    properties: { server: { type: 'string', description: SERVER_DESCRIPTION } },
                    required: ['server'],
                },
            },
            {
                name: 'get_player_list_entries',
                description: 'Returns the current entries of a specific player list on a server.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        server: { type: 'string', description: SERVER_DESCRIPTION },
                        list: { type: 'string', description: 'Player list name (e.g. "whitelist", "ops", "banned-players")' },
                    },
                    required: ['server', 'list'],
                },
            },
            {
                name: 'add_player_list_entries',
                description: 'Adds one or more players to a server player list.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        server: { type: 'string', description: SERVER_DESCRIPTION },
                        list: { type: 'string', description: 'Player list name (e.g. "whitelist", "ops", "banned-players")' },
                        players: { type: 'array', items: { type: 'string' }, description: 'Names/entries to add' },
                    },
                    required: ['server', 'list', 'players'],
                },
            },
            {
                name: 'remove_player_list_entries',
                description: 'Removes one or more players from a server player list.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        server: { type: 'string', description: SERVER_DESCRIPTION },
                        list: { type: 'string', description: 'Player list name (e.g. "whitelist", "ops", "banned-players")' },
                        players: { type: 'array', items: { type: 'string' }, description: 'Names/entries to remove' },
                    },
                    required: ['server', 'list', 'players'],
                },
            },
            // -- Logs ---------------------------------------------------------------
            {
                name: 'get_logs',
                description: "Retrieves a server's most recent log content.",
                inputSchema: {
                    type: 'object',
                    properties: { server: { type: 'string', description: SERVER_DESCRIPTION } },
                    required: ['server'],
                },
            },
            {
                name: 'share_logs',
                description: "Shares a server's current log via mclo.gs and returns the public URL.",
                inputSchema: {
                    type: 'object',
                    properties: { server: { type: 'string', description: SERVER_DESCRIPTION } },
                    required: ['server'],
                },
            },
        ],
    }));
    // -------------------------------------------------------------------------
    // Tool implementation
    // -------------------------------------------------------------------------
    function formatError(error) {
        if (error instanceof ExarotonApiError || error instanceof ServerNotFoundError || error instanceof AmbiguousServerNameError) {
            return error.message;
        }
        if (error instanceof Error) {
            return error.message;
        }
        if (typeof error === 'string') {
            return error;
        }
        try {
            return JSON.stringify(error, null, 2);
        }
        catch {
            return inspect(error, { depth: 6, breakLength: 120 });
        }
    }
    server.setRequestHandler(CallToolRequestSchema, async (request) => {
        const { name, arguments: args } = (request.params ?? {});
        const params = args ?? {};
        try {
            switch (name) {
                case 'get_account': {
                    return toText(await exaroton.getAccount());
                }
                case 'list_credit_pools': {
                    return toText(await exaroton.listPools());
                }
                case 'get_credit_pool': {
                    const { pool } = params;
                    const [details, members, servers] = await Promise.all([
                        exaroton.getPool(pool),
                        exaroton.getPoolMembers(pool),
                        exaroton.getPoolServers(pool),
                    ]);
                    return toText({ ...details, members, servers });
                }
                case 'list_servers': {
                    const servers = await exaroton.listServers();
                    return toText(servers.map((s) => ({ name: s.name, id: s.id, status: statusLabel(s.status), software: s.software })));
                }
                case 'get_server_status': {
                    const { server: serverName } = params;
                    const resolved = await exaroton.resolveServer(serverName);
                    const server = await exaroton.getStatus(resolved.id);
                    return toText({
                        server: serverName,
                        status: statusLabel(server.status),
                        motd: server.motd,
                        players: server.players,
                        software: server.software,
                    });
                }
                case 'control_server': {
                    const { server: serverName, action } = params;
                    const resolved = await exaroton.resolveServer(serverName);
                    if (action === 'start') {
                        const server = await exaroton.getStatus(resolved.id);
                        if (server.status === ExarotonServerStatus.ONLINE) {
                            return toText(`${serverName} is already online`);
                        }
                        await exaroton.start(resolved.id);
                        return toText(`Start triggered for ${serverName}`);
                    }
                    if (action === 'stop') {
                        const server = await exaroton.getStatus(resolved.id);
                        if (server.status === ExarotonServerStatus.OFFLINE) {
                            return toText(`${serverName} is already offline`);
                        }
                        await exaroton.stop(resolved.id);
                        return toText(`Stop triggered for ${serverName}`);
                    }
                    await exaroton.restart(resolved.id);
                    return toText(`Restart triggered for ${serverName}`);
                }
                case 'execute_command': {
                    const { server: serverName, command } = params;
                    const resolved = await exaroton.resolveServer(serverName);
                    await exaroton.executeCommand(resolved.id, command);
                    return toText(`Command sent to ${serverName}: ${command}`);
                }
                case 'get_ram': {
                    const { server: serverName } = params;
                    const resolved = await exaroton.resolveServer(serverName);
                    return toText({ server: serverName, ramGb: await exaroton.getRAM(resolved.id) });
                }
                case 'set_ram': {
                    const { server: serverName, ram } = params;
                    const resolved = await exaroton.resolveServer(serverName);
                    await exaroton.setRAM(resolved.id, ram);
                    return toText(`RAM for ${serverName} set to ${ram} GB`);
                }
                case 'get_motd': {
                    const { server: serverName } = params;
                    const resolved = await exaroton.resolveServer(serverName);
                    return toText({ server: serverName, motd: await exaroton.getMOTD(resolved.id) });
                }
                case 'set_motd': {
                    const { server: serverName, motd } = params;
                    const resolved = await exaroton.resolveServer(serverName);
                    await exaroton.setMOTD(resolved.id, motd);
                    return toText(`MOTD for ${serverName} updated`);
                }
                case 'extend_stop_time': {
                    const { server: serverName, seconds } = params;
                    const resolved = await exaroton.resolveServer(serverName);
                    await exaroton.extendStopTime(resolved.id, seconds);
                    return toText(`Stop timer for ${serverName} extended by ${seconds}s`);
                }
                case 'list_directory': {
                    const { server: serverName, path } = params;
                    const resolved = await exaroton.resolveServer(serverName);
                    const entries = await exaroton.listDirectory(resolved.id, path);
                    return toText(entries.map((e) => ({ name: e.name, path: e.path, directory: e.isDirectory, size: e.size })));
                }
                case 'read_file': {
                    const { server: serverName, path } = params;
                    const resolved = await exaroton.resolveServer(serverName);
                    return toText(await exaroton.readFile(resolved.id, path));
                }
                case 'write_file': {
                    const { server: serverName, path, content } = params;
                    const resolved = await exaroton.resolveServer(serverName);
                    await exaroton.writeFile(resolved.id, path, content);
                    return toText(`File ${path} written on ${serverName}`);
                }
                case 'delete_file': {
                    const { server: serverName, path } = params;
                    const resolved = await exaroton.resolveServer(serverName);
                    await exaroton.deleteFile(resolved.id, path);
                    return toText(`File ${path} deleted from ${serverName}`);
                }
                case 'create_directory': {
                    const { server: serverName, path } = params;
                    const resolved = await exaroton.resolveServer(serverName);
                    await exaroton.createDirectory(resolved.id, path);
                    return toText(`Directory ${path} created on ${serverName}`);
                }
                case 'get_config_options': {
                    const { server: serverName, path } = params;
                    const resolved = await exaroton.resolveServer(serverName);
                    return toText(await exaroton.getConfigOptions(resolved.id, path));
                }
                case 'set_config_option': {
                    const { server: serverName, path, key, value } = params;
                    const resolved = await exaroton.resolveServer(serverName);
                    await exaroton.setConfigOption(resolved.id, path, key, value);
                    return toText(`Option "${key}" of ${path} updated on ${serverName}`);
                }
                case 'list_player_lists': {
                    const { server: serverName } = params;
                    const resolved = await exaroton.resolveServer(serverName);
                    return toText(await exaroton.listPlayerLists(resolved.id));
                }
                case 'get_player_list_entries': {
                    const { server: serverName, list } = params;
                    const resolved = await exaroton.resolveServer(serverName);
                    return toText(await exaroton.getPlayerListEntries(resolved.id, list));
                }
                case 'add_player_list_entries': {
                    const { server: serverName, list, players } = params;
                    const resolved = await exaroton.resolveServer(serverName);
                    await exaroton.addPlayerListEntries(resolved.id, list, players);
                    return toText(`Entries added to "${list}" on ${serverName}: ${players.join(', ')}`);
                }
                case 'remove_player_list_entries': {
                    const { server: serverName, list, players } = params;
                    const resolved = await exaroton.resolveServer(serverName);
                    await exaroton.removePlayerListEntries(resolved.id, list, players);
                    return toText(`Entries removed from "${list}" on ${serverName}: ${players.join(', ')}`);
                }
                case 'get_logs': {
                    const { server: serverName } = params;
                    const resolved = await exaroton.resolveServer(serverName);
                    return toText(await exaroton.getLogs(resolved.id));
                }
                case 'share_logs': {
                    const { server: serverName } = params;
                    const resolved = await exaroton.resolveServer(serverName);
                    return toText({ url: await exaroton.shareLogs(resolved.id) });
                }
                default:
                    return toError(`Unknown tool: ${name}`);
            }
        }
        catch (error) {
            console.error('Tool execution error:', inspect(error, { depth: 8, breakLength: 120 }));
            return toError(formatError(error));
        }
    });
    return server;
}
// ---------------------------------------------------------------------------
// Startup
// ---------------------------------------------------------------------------
const MCP_TRANSPORT = (process.env.MCP_TRANSPORT ?? 'stdio').toLowerCase();
async function startHttpServer(exaroton) {
    const port = Number.parseInt(process.env.MCP_HTTP_PORT ?? '3004', 10);
    const host = process.env.MCP_HTTP_HOST ?? '0.0.0.0';
    const app = createMcpExpressApp({ host });
    app.post('/mcp', async (req, res) => {
        const server = createServer(exaroton);
        try {
            const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
            await server.connect(transport);
            await transport.handleRequest(req, res, req.body);
            res.on('close', () => {
                transport.close();
                server.close();
            });
        }
        catch (error) {
            console.error('Error handling MCP request:', error);
            if (!res.headersSent) {
                res.status(500).json({
                    jsonrpc: '2.0',
                    error: { code: -32603, message: 'Internal server error' },
                    id: null,
                });
            }
        }
    });
    const methodNotAllowedBody = JSON.stringify({
        jsonrpc: '2.0',
        error: { code: -32000, message: 'Method not allowed.' },
        id: null,
    });
    app.get('/mcp', (_req, res) => {
        res.writeHead(405).end(methodNotAllowedBody);
    });
    app.delete('/mcp', (_req, res) => {
        res.writeHead(405).end(methodNotAllowedBody);
    });
    app.listen(port, host, () => {
        console.error(`mcp-exaroton: MCP HTTP server listening on http://${host}:${port}/mcp`);
    });
}
async function main() {
    const exaroton = new ExarotonClient();
    if (MCP_TRANSPORT === 'http') {
        await startHttpServer(exaroton);
        return;
    }
    const transport = new StdioServerTransport();
    await createServer(exaroton).connect(transport);
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
    main().catch((err) => {
        console.error('Fatal error:', err);
        process.exit(1);
    });
}
//# sourceMappingURL=index.js.map