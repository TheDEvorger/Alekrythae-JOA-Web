(function (root) {
    "use strict";
    root.Alekrythae.registerModule({
        id: "application.voice-lifecycle", order: 18,
        start({ eventBus }) {
            const stop = () => root.__ALEK_VOICE__?.stop();
            const subscriptions = ["joa:opened", "joa:inventory-opened", "app:suspended"]
                .map(name => eventBus.on(name, stop));
            this.dispose = () => {
                for (const unsubscribe of subscriptions) unsubscribe?.();
                root.__ALEK_VOICE__?.dispose();
                delete root.__ALEK_VOICE__;
            };
        },
        stop() { this.dispose?.(); this.dispose = null; }
    });
})(window);
