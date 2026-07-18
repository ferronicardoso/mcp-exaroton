export var ExarotonServerStatus;
(function (ExarotonServerStatus) {
    ExarotonServerStatus[ExarotonServerStatus["OFFLINE"] = 0] = "OFFLINE";
    ExarotonServerStatus[ExarotonServerStatus["ONLINE"] = 1] = "ONLINE";
    ExarotonServerStatus[ExarotonServerStatus["STARTING"] = 2] = "STARTING";
    ExarotonServerStatus[ExarotonServerStatus["STOPPING"] = 3] = "STOPPING";
    ExarotonServerStatus[ExarotonServerStatus["RESTARTING"] = 4] = "RESTARTING";
    ExarotonServerStatus[ExarotonServerStatus["SAVING"] = 5] = "SAVING";
    ExarotonServerStatus[ExarotonServerStatus["LOADING"] = 6] = "LOADING";
    ExarotonServerStatus[ExarotonServerStatus["CRASHED"] = 7] = "CRASHED";
    ExarotonServerStatus[ExarotonServerStatus["PENDING"] = 8] = "PENDING";
    ExarotonServerStatus[ExarotonServerStatus["PREPARING"] = 9] = "PREPARING";
})(ExarotonServerStatus || (ExarotonServerStatus = {}));
export class ServerNotFoundError extends Error {
    constructor(name) {
        super(`No server named "${name}" was found in this Exaroton account`);
        this.name = 'ServerNotFoundError';
    }
}
export class AmbiguousServerNameError extends Error {
    constructor(name, count) {
        super(`${count} servers named "${name}" were found in this Exaroton account; names must be unique to resolve`);
        this.name = 'AmbiguousServerNameError';
    }
}
//# sourceMappingURL=types.js.map