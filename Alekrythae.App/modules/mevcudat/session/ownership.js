(function (root) {
    "use strict";
    const same = (a, b) => root.AlekrythaeAdventureSession.same(a, b);
    function capture(c) {
        return {
            overlay: c.overlay,
            adventureId: String(c.state?.adventureId || ""),
            session: c.state?.adventureSession,
        };
    }
    function isCurrent(c, owner) {
        return !!owner && c.overlay === owner.overlay && isSameVisit(c, owner);
    }
    function isSameVisit(c, owner) {
        if (!owner || String(c.state?.adventureId || "") !== owner.adventureId) return false;
        if (!c.bridge.getAdventureSession) return true; // Older test/host adapters have no session API.
        const live = c.bridge.getAdventureSession();
        return (
            owner.session?.adventureId === owner.adventureId &&
            !!live?.ready &&
            !!owner.session?.ready &&
            same(owner.session, live) &&
            same(owner.session, c.state?.adventureSession)
        );
    }
    function accepts(c, event, owner) {
        if (!isCurrent(c, owner)) return false;
        const detail = event?.detail;
        if (detail?.adventureId !== undefined && String(detail.adventureId) !== owner.adventureId) return false;
        if (owner.session)
            return detail?.adventureSession?.ready === true && same(owner.session, detail.adventureSession);
        return true;
    }
    function bind(c, handler) {
        const owner = capture(c);
        return (event) => {
            if (accepts(c, event, owner)) return handler(event);
        };
    }
    root.AlekrythaeMevcudatSession = Object.freeze({ capture, isCurrent, isSameVisit, accepts, bind });
})(window);
