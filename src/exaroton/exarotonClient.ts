import {
  type ExarotonAccount,
  type ExarotonApiEnvelope,
  type ExarotonConfigOption,
  type ExarotonFile,
  type ExarotonPool,
  type ExarotonPoolMember,
  type ExarotonServer,
  type ExarotonServerId,
  type ResolvedServer,
  AmbiguousServerNameError,
  ExarotonServerStatus,
  ServerNotFoundError,
} from './types.js';

const REST_BASE_URL = 'https://api.exaroton.com/v1';
const SERVER_LIST_CACHE_TTL_MS = 30000;
const MIN_RAM_GB = 2;
const MAX_RAM_GB = 16;

export class ExarotonApiError extends Error {
  constructor(
    message: string,
    public readonly status?: number
  ) {
    super(message);
    this.name = 'ExarotonApiError';
  }
}

function getToken(): string {
  const token = process.env.EXAROTON_API_TOKEN;

  if (!token) {
    throw new Error(
      'Missing authentication token: set the EXAROTON_API_TOKEN environment variable (Exaroton dashboard → Account → API Key)'
    );
  }

  return token;
}

function encodePath(path: string): string {
  return path
    .replace(/^\/+/, '')
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

export class ExarotonClient {
  private readonly token: string;
  private serverListCache: { servers: ExarotonServer[]; expiresAt: number } | undefined;

  constructor(token: string = getToken()) {
    this.token = token;
  }

  // ---------------------------------------------------------------------
  // Account
  // ---------------------------------------------------------------------

  async getAccount(): Promise<ExarotonAccount> {
    return this.request<ExarotonAccount>('/account');
  }

  // ---------------------------------------------------------------------
  // Servers
  // ---------------------------------------------------------------------

  async listServers(): Promise<ExarotonServer[]> {
    return this.request<ExarotonServer[]>('/servers');
  }

  async getStatus(serverId: ExarotonServerId): Promise<ExarotonServer> {
    return this.request<ExarotonServer>(`/servers/${serverId}`);
  }

  /**
   * Resolves a server by its Exaroton `name` (the alias the user set in the dashboard),
   * using an in-memory cache of `listServers()` with a short TTL.
   */
  async resolveServer(name: string): Promise<ResolvedServer> {
    const servers = await this.getCachedServerList();
    const matches = servers.filter((server) => server.name === name);

    if (matches.length === 0) {
      throw new ServerNotFoundError(name);
    }
    if (matches.length > 1) {
      throw new AmbiguousServerNameError(name, matches.length);
    }

    const server = matches[0]!;
    return { id: server.id, name: server.name, status: server.status };
  }

  private async getCachedServerList(): Promise<ExarotonServer[]> {
    if (this.serverListCache && this.serverListCache.expiresAt > Date.now()) {
      return this.serverListCache.servers;
    }
    const servers = await this.listServers();
    this.serverListCache = { servers, expiresAt: Date.now() + SERVER_LIST_CACHE_TTL_MS };
    return servers;
  }

  async start(serverId: ExarotonServerId, useOwnCredits = false): Promise<void> {
    await this.request(`/servers/${serverId}/start`, { method: 'POST', body: { useOwnCredits } });
  }

  async stop(serverId: ExarotonServerId): Promise<void> {
    await this.request(`/servers/${serverId}/stop`);
  }

  async restart(serverId: ExarotonServerId): Promise<void> {
    await this.request(`/servers/${serverId}/restart`);
  }

  async executeCommand(serverId: ExarotonServerId, command: string): Promise<void> {
    const server = await this.getStatus(serverId);
    if (server.status !== ExarotonServerStatus.ONLINE) {
      throw new ExarotonApiError(
        `Server ${serverId} is not online (status=${ExarotonServerStatus[server.status]}); cannot execute command`
      );
    }

    await this.request(`/servers/${serverId}/command`, { method: 'POST', body: { command } });
  }

  async extendStopTime(serverId: ExarotonServerId, seconds: number): Promise<void> {
    await this.request(`/servers/${serverId}/extend-time`, { method: 'POST', body: { time: seconds } });
  }

  async getRAM(serverId: ExarotonServerId): Promise<number> {
    const result = await this.request<{ ram: number }>(`/servers/${serverId}/options/ram`);
    return result.ram;
  }

  async setRAM(serverId: ExarotonServerId, ramGb: number): Promise<void> {
    if (ramGb < MIN_RAM_GB || ramGb > MAX_RAM_GB) {
      throw new ExarotonApiError(`RAM must be between ${MIN_RAM_GB} and ${MAX_RAM_GB} GB (received: ${ramGb})`);
    }
    await this.request(`/servers/${serverId}/options/ram`, { method: 'POST', body: { ram: ramGb } });
  }

  async getMOTD(serverId: ExarotonServerId): Promise<string> {
    const result = await this.request<{ motd: string }>(`/servers/${serverId}/options/motd`);
    return result.motd;
  }

  async setMOTD(serverId: ExarotonServerId, motd: string): Promise<void> {
    await this.request(`/servers/${serverId}/options/motd`, { method: 'POST', body: { motd } });
  }

  // ---------------------------------------------------------------------
  // Logs
  // ---------------------------------------------------------------------

  async getLogs(serverId: ExarotonServerId): Promise<string> {
    const result = await this.request<{ content: string }>(`/servers/${serverId}/logs`);
    return result.content;
  }

  async shareLogs(serverId: ExarotonServerId): Promise<string> {
    const result = await this.request<{ url: string }>(`/servers/${serverId}/logs/share`);
    return result.url;
  }

  // ---------------------------------------------------------------------
  // Files
  // ---------------------------------------------------------------------

  async getFileInfo(serverId: ExarotonServerId, path: string): Promise<ExarotonFile> {
    return this.request<ExarotonFile>(`/servers/${serverId}/files/info/${encodePath(path)}`);
  }

  async readFile(serverId: ExarotonServerId, path: string): Promise<string> {
    return this.requestText(`/servers/${serverId}/files/data/${encodePath(path)}`);
  }

  async writeFile(serverId: ExarotonServerId, path: string, content: string): Promise<void> {
    await this.requestRaw(`/servers/${serverId}/files/data/${encodePath(path)}`, {
      method: 'PUT',
      rawBody: content,
    });
  }

  async deleteFile(serverId: ExarotonServerId, path: string): Promise<void> {
    await this.requestRaw(`/servers/${serverId}/files/data/${encodePath(path)}`, { method: 'DELETE' });
  }

  async createDirectory(serverId: ExarotonServerId, path: string): Promise<void> {
    await this.requestRaw(`/servers/${serverId}/files/data/${encodePath(path)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'inode/directory' },
    });
  }

  async listDirectory(serverId: ExarotonServerId, path: string): Promise<ExarotonFile[]> {
    const info = await this.getFileInfo(serverId, path);
    if (!info.isDirectory) {
      throw new ExarotonApiError(`Path "${path}" is not a directory`);
    }
    return info.children ?? [];
  }

  // ---------------------------------------------------------------------
  // Structured configuration
  // ---------------------------------------------------------------------

  async getConfigOptions(serverId: ExarotonServerId, path: string): Promise<ExarotonConfigOption[]> {
    return this.request<ExarotonConfigOption[]>(`/servers/${serverId}/files/config/${encodePath(path)}`);
  }

  async setConfigOption(
    serverId: ExarotonServerId,
    path: string,
    key: string,
    value: string | number | boolean | string[]
  ): Promise<void> {
    await this.request(`/servers/${serverId}/files/config/${encodePath(path)}`, {
      method: 'POST',
      body: { [key]: value },
    });
  }

  // ---------------------------------------------------------------------
  // Player lists
  // ---------------------------------------------------------------------

  async listPlayerLists(serverId: ExarotonServerId): Promise<string[]> {
    return this.request<string[]>(`/servers/${serverId}/playerlists`);
  }

  async getPlayerListEntries(serverId: ExarotonServerId, listName: string): Promise<string[]> {
    return this.request<string[]>(`/servers/${serverId}/playerlists/${encodeURIComponent(listName)}`);
  }

  async addPlayerListEntries(serverId: ExarotonServerId, listName: string, entries: string[]): Promise<void> {
    await this.request(`/servers/${serverId}/playerlists/${encodeURIComponent(listName)}`, {
      method: 'PUT',
      body: { entries },
    });
  }

  async removePlayerListEntries(serverId: ExarotonServerId, listName: string, entries: string[]): Promise<void> {
    await this.request(`/servers/${serverId}/playerlists/${encodeURIComponent(listName)}`, {
      method: 'DELETE',
      body: { entries },
    });
  }

  // ---------------------------------------------------------------------
  // Credit pools
  // ---------------------------------------------------------------------

  async listPools(): Promise<ExarotonPool[]> {
    return this.request<ExarotonPool[]>('/billing/pools');
  }

  async getPool(poolId: string): Promise<ExarotonPool> {
    return this.request<ExarotonPool>(`/billing/pools/${poolId}`);
  }

  async getPoolMembers(poolId: string): Promise<ExarotonPoolMember[]> {
    return this.request<ExarotonPoolMember[]>(`/billing/pools/${poolId}/members`);
  }

  async getPoolServers(poolId: string): Promise<ExarotonServer[]> {
    return this.request<ExarotonServer[]>(`/billing/pools/${poolId}/servers`);
  }

  // ---------------------------------------------------------------------
  // Internals
  // ---------------------------------------------------------------------

  private async request<T = unknown>(
    path: string,
    init?: { method?: string; body?: unknown; headers?: Record<string, string> }
  ): Promise<T> {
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
      throw new ExarotonApiError(
        `Exaroton API request failed: ${response.status} ${response.statusText}`,
        response.status
      );
    }

    const envelope = (await response.json()) as ExarotonApiEnvelope<T>;
    if (!envelope.success) {
      throw new ExarotonApiError(envelope.error ?? 'Unknown Exaroton API error');
    }

    return envelope.data;
  }

  /** Endpoints whose response body is plain text (no envelope), such as a file's content. */
  private async requestText(path: string): Promise<string> {
    const response = await fetch(`${REST_BASE_URL}${path}`, {
      headers: { Authorization: `Bearer ${this.token}` },
    });

    if (!response.ok) {
      throw new ExarotonApiError(
        `Exaroton API request failed: ${response.status} ${response.statusText}`,
        response.status
      );
    }

    return response.text();
  }

  /** Endpoints that don't return a JSON envelope in the body (e.g. writing/deleting a file). */
  private async requestRaw(
    path: string,
    init: { method: string; rawBody?: string; headers?: Record<string, string> }
  ): Promise<void> {
    const response = await fetch(`${REST_BASE_URL}${path}`, {
      method: init.method,
      headers: {
        Authorization: `Bearer ${this.token}`,
        ...init.headers,
      },
      body: init.rawBody,
    });

    if (!response.ok) {
      throw new ExarotonApiError(
        `Exaroton API request failed: ${response.status} ${response.statusText}`,
        response.status
      );
    }
  }
}
