(function (root) {
    "use strict";
    // Invite links must work for the people who receive them. The host usually plays on
    // http://localhost, which only exists on the host's own computer, so links prefer the
    // public (Cloudflare tunnel) address, then this computer's local-network address.
    const LOCAL = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);
    const trim = (value) => String(value).replace(/\/+$/, "");
    const browsingLocally = () => LOCAL.has(root.location.hostname);

    function origin(addresses) {
        if (addresses?.publicUrl) return trim(addresses.publicUrl);
        if (browsingLocally() && addresses?.lanUrls?.length) return trim(addresses.lanUrls[0]);
        return root.location.origin;
    }

    const link = (addresses, id, invite) => `${origin(addresses)}/?masa=${encodeURIComponent(id)}&davet=${encodeURIComponent(invite)}`;

    // Which audience the link reaches, for a short hint next to it.
    function reach(addresses) {
        if (addresses?.publicUrl) return "internet";
        if (browsingLocally()) return addresses?.lanUrls?.length ? "lan" : "here";
        return "internet";
    }

    root.JoaInvite = Object.freeze({ origin, link, reach });
})(window);
