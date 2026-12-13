(function () {
    "use strict";
    // The table page runs under a nonce-based Content-Security-Policy: shared documents are
    // written by other players, so injected markup (onerror=…, javascript:) must never run.
    // The application loads its own modules as script elements; they receive this page's
    // nonce here. Markup inserted through innerHTML cannot execute scripts either way.
    const nonce = document.currentScript?.nonce || "";
    if (!nonce) return;
    const create = Document.prototype.createElement;
    Document.prototype.createElement = function createElement(name, options) {
        const element = create.call(this, name, options);
        if (String(name).toLowerCase() === "script") element.nonce = nonce;
        return element;
    };
})();
