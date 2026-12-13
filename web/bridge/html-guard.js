(function (root) {
    "use strict";
    // Defence in depth for screens the application builds with innerHTML (legacy-app.js has
    // well over a hundred such templates). The server already strips markup from players' text
    // (server/sync/access/markup.js) and the page CSP stops scripts and inline handlers. This
    // guard also keeps out markup that could leave the page or restyle it wholesale: meta
    // refresh, base, link, style, frames, forms, plus on…= handlers and javascript: addresses.
    // Ordinary templates only pay for one text test and are inserted unchanged. Chromium logs a
    // CSP report while an injected on…= attribute is parsed inertly here; nothing runs.
    const doc = root.document;
    if (!doc || root.JoaHtmlGuard) return;
    const RISK = new RegExp(
        "<\\s*\\/?\\s*(?:meta|base|link|style|script|iframe|frame|frameset|object|embed|portal|form|template|noscript)\\b" +
            "|\\bon[a-z]+\\s*=|script\\s*(?::|&)|data\\s*:\\s*text\\/html|srcdoc|formaction|http-equiv",
        "i",
    );
    const BLOCKED = new Set(["META", "BASE", "LINK", "STYLE", "SCRIPT", "IFRAME", "FRAME", "FRAMESET", "OBJECT", "EMBED", "PORTAL", "FORM", "TEMPLATE", "NOSCRIPT"]);
    const URL_ATTRIBUTES = new Set(["href", "src", "action", "formaction", "xlink:href", "data", "poster", "background", "ping", "srcset"]);
    const BAD_URL = /^(?:(?:java|vb)script:|data:text\/html)/i;
    const inner = Object.getOwnPropertyDescriptor(Element.prototype, "innerHTML");
    const outer = Object.getOwnPropertyDescriptor(Element.prototype, "outerHTML");
    const adjacent = Element.prototype.insertAdjacentHTML;
    const contextual = Range.prototype.createContextualFragment;
    const shadowInner = root.ShadowRoot && Object.getOwnPropertyDescriptor(ShadowRoot.prototype, "innerHTML");
    let cleaned = 0;
    const samples = [];

    function scrub(fragment) {
        const walker = doc.createTreeWalker(fragment, NodeFilter.SHOW_ELEMENT);
        const doomed = [];
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
            if (BLOCKED.has(node.tagName.toUpperCase())) {
                doomed.push(node);
                continue;
            }
            for (const attribute of [...node.attributes]) {
                const name = attribute.name.toLowerCase();
                // Browsers drop tabs, line breaks and control characters inside addresses.
                const address = URL_ATTRIBUTES.has(name) && BAD_URL.test(attribute.value.replace(/[\x00-\x20]/g, ""));
                if (name.startsWith("on") || name === "srcdoc" || name === "http-equiv" || address) node.removeAttribute(attribute.name);
            }
        }
        for (const node of doomed) node.remove();
    }

    // The template element parses without running or loading anything.
    function clean(html) {
        const template = doc.createElement("template");
        inner.set.call(template, html);
        scrub(template.content);
        cleaned++;
        if (samples.length < 8) samples.push(html.slice(0, 160));
        return inner.get.call(template);
    }

    const guard = (value) => {
        if (value === null || value === undefined) return value;
        const text = String(value);
        return RISK.test(text) ? clean(text) : text;
    };
    const wrapSetter = (proto, descriptor, name) =>
        Object.defineProperty(proto, name, { ...descriptor, set(value) { descriptor.set.call(this, guard(value)); } });

    wrapSetter(Element.prototype, inner, "innerHTML");
    wrapSetter(Element.prototype, outer, "outerHTML");
    if (shadowInner) wrapSetter(ShadowRoot.prototype, shadowInner, "innerHTML");
    Element.prototype.insertAdjacentHTML = function insertAdjacentHTML(position, html) {
        return adjacent.call(this, position, guard(html));
    };
    Range.prototype.createContextualFragment = function createContextualFragment(html) {
        return contextual.call(this, guard(html));
    };

    root.JoaHtmlGuard = Object.freeze({ clean, risky: (text) => RISK.test(String(text ?? "")), cleaned: () => cleaned, samples: () => samples.slice() });
})(window);
