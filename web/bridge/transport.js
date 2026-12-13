(function (root) {
    "use strict";
    // HTTP transport to this table. Core processed bridge requests in one FIFO so file
    // operations and reloads could never overtake saves; storage calls keep that order
    // here. Presence and chat ("mp.*") travel outside the queue.
    const config = root.__JOA_WEB__;
    const clientId = root.crypto?.randomUUID?.() || `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
    const url = (path) => `${config.base}${path}`;
    const headers = (extra = {}) => ({ "X-JOA": "1", "X-JOA-Client": clientId, ...extra });
    let queue = Promise.resolve();
    let sessionLost = false;
    let reachable = true;
    const inflight = new Map();
    let sequence = 0;

    function lost() {
        if (sessionLost) return;
        sessionLost = true;
        root.dispatchEvent(new CustomEvent("joa:session-lost"));
    }

    // A failed fetch (host closed, network gone) or a gateway error from the tunnel
    // (502–504, Cloudflare 520–530) means the host cannot be reached; changes are announced.
    const gateway = (status) => (status >= 502 && status <= 504) || (status >= 520 && status <= 530);
    function reach(ok) {
        if (ok === reachable) return;
        reachable = ok;
        root.dispatchEvent(new CustomEvent(ok ? "joa:host-reachable" : "joa:host-unreachable"));
    }

    async function send(path, init, label = path) {
        // An ended session cannot come back in this page (sign-in happens in the lobby), so the
        // locked page stops sending requests the host would only refuse.
        if (sessionLost) return { ok: false, error: "session_required" };
        const id = ++sequence;
        inflight.set(id, { label, at: Date.now() });
        try {
            const response = await fetch(url(path), { credentials: "same-origin", ...init });
            reach(!gateway(response.status));
            if (response.status === 401) lost();
            const body = await response.json().catch(() => null);
            return body && typeof body === "object" ? body : { ok: false, error: `http_${response.status}` };
        } catch (error) {
            reach(false);
            return { ok: false, error: "network_error", message: String(error?.message || error) };
        } finally {
            inflight.delete(id);
        }
    }

    function ordered(task) {
        const run = queue.then(task, task);
        queue = run.then(() => undefined, () => undefined);
        return run;
    }

    function rpc(op, payload = {}) {
        const request = () =>
            send("rpc", { method: "POST", headers: headers({ "Content-Type": "application/json" }), body: JSON.stringify({ op, payload }) }, op);
        return String(op).startsWith("mp.") ? request() : ordered(request);
    }

    function upload(path, bytes) {
        return ordered(() =>
            send(`upload?path=${encodeURIComponent(path)}`, {
                method: "POST",
                headers: headers({ "Content-Type": "application/octet-stream" }),
                body: bytes,
            }),
        );
    }

    const debug = () => [...inflight.values()].map((entry) => `${entry.label} ${Date.now() - entry.at}ms`);
    root.JoaTransport = Object.freeze({ clientId, config, url, headers, rpc, upload, ordered, debug, reachable: () => reachable });
})(window);
