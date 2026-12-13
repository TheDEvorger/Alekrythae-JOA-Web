(function (root) {
    "use strict";
    function create(port) {
        let timer = null,
            revision = 0;
        function cancel() {
            const pending = timer !== null;
            revision++;
            if (timer !== null) port.clear(timer);
            timer = null;
            return pending;
        }
        function schedule(value, delay) {
            cancel();
            const owner = port.capture(),
                current = revision;
            if (!port.isCurrent(owner)) return;
            function run() {
                if (current !== revision || !port.isCurrent(owner)) return;
                timer = null;
                if (port.busy()) timer = port.set(run, delay);
                else port.save(value, owner);
            }
            timer = port.set(run, delay);
        }
        return Object.freeze({ schedule, cancel });
    }
    root.AlekrythaeDeferredSave = Object.freeze({ create });
})(typeof window === "undefined" ? globalThis : window);
