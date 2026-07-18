import { type ExarotonAccount, type ExarotonConfigOption, type ExarotonFile, type ExarotonPool, type ExarotonPoolMember, type ExarotonServer, type ExarotonServerId, type ResolvedServer } from './types.js';
export declare class ExarotonApiError extends Error {
    readonly status?: number | undefined;
    constructor(message: string, status?: number | undefined);
}
export declare class ExarotonClient {
    private readonly token;
    private serverListCache;
    constructor(token?: string);
    getAccount(): Promise<ExarotonAccount>;
    listServers(): Promise<ExarotonServer[]>;
    getStatus(serverId: ExarotonServerId): Promise<ExarotonServer>;
    /**
     * Resolves a server by its Exaroton `name` (the alias the user set in the dashboard),
     * using an in-memory cache of `listServers()` with a short TTL.
     */
    resolveServer(name: string): Promise<ResolvedServer>;
    private getCachedServerList;
    start(serverId: ExarotonServerId, useOwnCredits?: boolean): Promise<void>;
    stop(serverId: ExarotonServerId): Promise<void>;
    restart(serverId: ExarotonServerId): Promise<void>;
    executeCommand(serverId: ExarotonServerId, command: string): Promise<void>;
    extendStopTime(serverId: ExarotonServerId, seconds: number): Promise<void>;
    getRAM(serverId: ExarotonServerId): Promise<number>;
    setRAM(serverId: ExarotonServerId, ramGb: number): Promise<void>;
    getMOTD(serverId: ExarotonServerId): Promise<string>;
    setMOTD(serverId: ExarotonServerId, motd: string): Promise<void>;
    getLogs(serverId: ExarotonServerId): Promise<string>;
    shareLogs(serverId: ExarotonServerId): Promise<string>;
    getFileInfo(serverId: ExarotonServerId, path: string): Promise<ExarotonFile>;
    readFile(serverId: ExarotonServerId, path: string): Promise<string>;
    writeFile(serverId: ExarotonServerId, path: string, content: string): Promise<void>;
    deleteFile(serverId: ExarotonServerId, path: string): Promise<void>;
    createDirectory(serverId: ExarotonServerId, path: string): Promise<void>;
    listDirectory(serverId: ExarotonServerId, path: string): Promise<ExarotonFile[]>;
    getConfigOptions(serverId: ExarotonServerId, path: string): Promise<ExarotonConfigOption[]>;
    setConfigOption(serverId: ExarotonServerId, path: string, key: string, value: string | number | boolean | string[]): Promise<void>;
    listPlayerLists(serverId: ExarotonServerId): Promise<string[]>;
    getPlayerListEntries(serverId: ExarotonServerId, listName: string): Promise<string[]>;
    addPlayerListEntries(serverId: ExarotonServerId, listName: string, entries: string[]): Promise<void>;
    removePlayerListEntries(serverId: ExarotonServerId, listName: string, entries: string[]): Promise<void>;
    listPools(): Promise<ExarotonPool[]>;
    getPool(poolId: string): Promise<ExarotonPool>;
    getPoolMembers(poolId: string): Promise<ExarotonPoolMember[]>;
    getPoolServers(poolId: string): Promise<ExarotonServer[]>;
    private request;
    /** Endpoints whose response body is plain text (no envelope), such as a file's content. */
    private requestText;
    /** Endpoints that don't return a JSON envelope in the body (e.g. writing/deleting a file). */
    private requestRaw;
}
//# sourceMappingURL=exarotonClient.d.ts.map