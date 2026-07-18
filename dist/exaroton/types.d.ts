export type ExarotonServerId = string;
export declare enum ExarotonServerStatus {
    OFFLINE = 0,
    ONLINE = 1,
    STARTING = 2,
    STOPPING = 3,
    RESTARTING = 4,
    SAVING = 5,
    LOADING = 6,
    CRASHED = 7,
    PENDING = 8,
    PREPARING = 9
}
export interface ExarotonServerPlayers {
    max: number;
    count: number;
    list: string[];
}
export interface ExarotonServer {
    id: string;
    name: string;
    address: string;
    motd: string;
    status: ExarotonServerStatus;
    host: string | null;
    port: number | null;
    players: ExarotonServerPlayers;
    software: {
        name: string;
        version: string;
    };
    shared: boolean;
}
export interface ExarotonApiEnvelope<T> {
    success: boolean;
    error: string | null;
    data: T;
}
export interface ResolvedServer {
    id: string;
    name: string;
    status: ExarotonServerStatus;
}
export declare class ServerNotFoundError extends Error {
    constructor(name: string);
}
export declare class AmbiguousServerNameError extends Error {
    constructor(name: string, count: number);
}
export interface ExarotonAccount {
    name: string;
    email: string;
    verified: boolean;
    credits: number;
}
export interface ExarotonPool {
    id: string;
    name: string;
    credits: number;
}
export interface ExarotonPoolMember {
    name: string;
    credits: number;
    humanCredits: number;
}
export interface ExarotonFile {
    path: string;
    name: string;
    isTextFile: boolean;
    isConfigFile: boolean;
    isDirectory: boolean;
    isLog: boolean;
    isReadable: boolean;
    isWritable: boolean;
    size: number;
    children: ExarotonFile[] | null;
}
export interface ExarotonConfigOption {
    key: string;
    label: string;
    type: string;
    value: unknown;
    options: unknown[] | null;
}
//# sourceMappingURL=types.d.ts.map