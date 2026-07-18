import { AmbiguousServerNameError, ExarotonServerStatus, ServerNotFoundError, } from './types.js';
const REST_BASE_URL = 'https://api.exaroton.com/v1';
const SERVER_LIST_CACHE_TTL_MS = 30000;
const MIN_RAM_GB = 2;
const MAX_RAM_GB = 16;
export class ExarotonApiError extends Error {
    status;
    constructor(message, status) {
        super(message);
        this.status = status;
        this.name = 'ExarotonApiError';
    }
}
function getToken() {
    const token = process.env.EXAROTON_API_TOKEN;
    if (!token) {
        throw new Error('Missing authentication token: set the EXAROTON_API_TOKEN environment variable (Exaroton dashboard → Account → API Key)');
    }
    return token;
}
function encodePath(path) {
    return path
        .replace(/^\/+/, '')
        .split('/')
        .map((segment) => encodeURIComponent(segment))
        .join('/');
}
export class ExarotonClient {
    token;
    serverListCache;
    constructor(token = getToken()) {
        this.token = token;
    }
    // ---------------------------------------------------------------------
    // Account
    // ---------------------------------------------------------------------
    async getAccount() {
        return this.request('/account');
    }
    // ---------------------------------------------------------------------
    // Servers
    // ---------------------------------------------------------------------
    async listServers() {
        return this.request('/servers');
    }
    async getStatus(serverId) {
        return this.request(`/servers/${serverId}`);
    }
    /**
     * Resolves a server by its Exaroton `name` (the alias the user set in the dashboard),
     * using an in-memory cache of `listServers()` with a short TTL.
     */
    async resolveServer(name) {
        const servers = await this.getCachedServerList();
        const matches = servers.filter((server) => server.name === name);
        if (matches.length === 0) {
            throw new ServerNotFoundError(name);
        }
        if (matches.length > 1) {
            throw new AmbiguousServerNameError(name, matches.length);
        }
        const server = matches[0];
        return { id: server.id, name: server.name, status: server.status };
    }
    async getCachedServerList() {
        if (this.serverListCache && this.serverListCache.expiresAt > Date.now()) {
            return this.serverListCache.servers;
        }
        const servers = await this.listServers();
        this.serverListCache = { servers, expiresAt: Date.now() + SERVER_LIST_CACHE_TTL_MS };
        return servers;
    }
    async start(serverId, useOwnCredits = false) {
        await this.request(`/servers/${serverId}/start`, { method: 'POST', body: { useOwnCredits } });
    }
    async stop(serverId) {
        await this.request(`/servers/${serverId}/stop`);
    }
    async restart(serverId) {
        await this.request(`/servers/${serverId}/restart`);
    }
    async executeCommand(serverId, command) {
        const server = await this.getStatus(serverId);
        if (server.status !== ExarotonServerStatus.ONLINE) {
            throw new ExarotonApiError(`Server ${serverId} is not online (status=${ExarotonServerStatus[server.status]}); cannot execute command`);
        }
        await this.request(`/servers/${serverId}/command`, { method: 'POST', body: { command } });
    }
    async extendStopTime(serverId, seconds) {
        await this.request(`/servers/${serverId}/extend-time`, { method: 'POST', body: { time: seconds } });
    }
    async getRAM(serverId) {
        const result = await this.request(`/servers/${serverId}/options/ram`);
        return result.ram;
    }
    async setRAM(serverId, ramGb) {
        if (ramGb < MIN_RAM_GB || ramGb > MAX_RAM_GB) {
            throw new ExarotonApiError(`RAM must be between ${MIN_RAM_GB} and ${MAX_RAM_GB} GB (received: ${ramGb})`);
        }
        await this.request(`/servers/${serverId}/options/ram`, { method: 'POST', body: { ram: ramGb } });
    }
    async getMOTD(serverId) {
        const result = await this.request(`/servers/${serverId}/options/motd`);
        return result.motd;
    }
    async setMOTD(serverId, motd) {
        await this.request(`/servers/${serverId}/options/motd`, { method: 'POST', body: { motd } });
    }
    // ---------------------------------------------------------------------
    // Logs
    // ---------------------------------------------------------------------
    async getLogs(serverId) {
        const result = await this.request(`/servers/${serverId}/logs`);
        return result.content;
    }
    async shareLogs(serverId) {
        const result = await this.request(`/servers/${serverId}/logs/share`);
        return result.url;
    }
    // ---------------------------------------------------------------------
    // Files
    // ---------------------------------------------------------------------
    async getFileInfo(serverId, path) {
        return this.request(`/servers/${serverId}/files/info/${encodePath(path)}`);
    }
    async readFile(serverId, path) {
        return this.requestText(`/servers/${serverId}/files/data/${encodePath(path)}`);
    }
    async writeFile(serverId, path, content) {
        await this.requestRaw(`/servers/${serverId}/files/data/${encodePath(path)}`, {
            method: 'PUT',
            rawBody: content,
        });
    }
    async deleteFile(serverId, path) {
        await this.requestRaw(`/servers/${serverId}/files/data/${encodePath(path)}`, { method: 'DELETE' });
    }
    async createDirectory(serverId, path) {
        await this.requestRaw(`/servers/${serverId}/files/data/${encodePath(path)}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'inode/directory' },
        });
    }
    async listDirectory(serverId, path) {
        const info = await this.getFileInfo(serverId, path);
        if (!info.isDirectory) {
            throw new ExarotonApiError(`Path "${path}" is not a directory`);
        }
        return info.children ?? [];
    }
    // ---------------------------------------------------------------------
    // Structured configuration
    // ---------------------------------------------------------------------
    async getConfigOptions(serverId, path) {
        return this.request(`/servers/${serverId}/files/config/${encodePath(path)}`);
    }
    async setConfigOption(serverId, path, key, value) {
        await this.request(`/servers/${serverId}/files/config/${encodePath(path)}`, {
            method: 'POST',
            body: { [key]: value },
        });
    }
    // ---------------------------------------------------------------------
    // Player lists
    // ---------------------------------------------------------------------
    async listPlayerLists(serverId) {
        return this.request(`/servers/${serverId}/playerlists`);
    }
    async getPlayerListEntries(serverId, listName) {
        return this.request(`/servers/${serverId}/playerlists/${encodeURIComponent(listName)}`);
    }
    async addPlayerListEntries(serverId, listName, entries) {
        await this.request(`/servers/${serverId}/playerlists/${encodeURIComponent(listName)}`, {
            method: 'PUT',
            body: { entries },
        });
    }
    async removePlayerListEntries(serverId, listName, entries) {
        await this.request(`/servers/${serverId}/playerlists/${encodeURIComponent(listName)}`, {
            method: 'DELETE',
            body: { entries },
        });
    }
    // ---------------------------------------------------------------------
    // Credit pools
    // ---------------------------------------------------------------------
    async listPools() {
        return this.request('/billing/pools');
    }
    async getPool(poolId) {
        return this.request(`/billing/pools/${poolId}`);
    }
    async getPoolMembers(poolId) {
        return this.request(`/billing/pools/${poolId}/members`);
    }
    async getPoolServers(poolId) {
        return this.request(`/billing/pools/${poolId}/servers`);
    }
    // ---------------------------------------------------------------------
    // Internals
    // ---------------------------------------------------------------------
    async request(path, init) {
        const response = await fetch(`${REST_BASE_URL}${path}`, {
            method: init?.method ?? 'GET',
            headers: {
                Authorization: `Bearer ${this.token}`,
                ...(init?.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
                ...init?.headers,
            },
            body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
        });
        if (!response.ok) {
            throw new ExarotonApiError(`Exaroton API request failed: ${response.status} ${response.statusText}`, response.status);
        }
        const envelope = (await response.json());
        if (!envelope.success) {
            throw new ExarotonApiError(envelope.error ?? 'Unknown Exaroton API error');
        }
        return envelope.data;
    }
    /** Endpoints whose response body is plain text (no envelope), such as a file's content. */
    async requestText(path) {
        const response = await fetch(`${REST_BASE_URL}${path}`, {
            headers: { Authorization: `Bearer ${this.token}` },
        });
        if (!response.ok) {
            throw new ExarotonApiError(`Exaroton API request failed: ${response.status} ${response.statusText}`, response.status);
        }
        return response.text();
    }
    /** Endpoints that don't return a JSON envelope in the body (e.g. writing/deleting a file). */
    async requestRaw(path, init) {
        const response = await fetch(`${REST_BASE_URL}${path}`, {
            method: init.method,
            headers: {
                Authorization: `Bearer ${this.token}`,
                ...init.headers,
            },
            body: init.rawBody,
        });
        if (!response.ok) {
            throw new ExarotonApiError(`Exaroton API request failed: ${response.status} ${response.statusText}`, response.status);
        }
    }
}
//# sourceMappingURL=exarotonClient.js.map