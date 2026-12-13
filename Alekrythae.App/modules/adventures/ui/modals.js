(function (root) {
    "use strict";
    function create({ document, session, mount, frame, notice, report }) {
        function lifetime(shade) {
            const owner = session.capture();
            let closed = false,
                unwatch = () => {};
            const close = () => {
                closed = true;
                unwatch();
                shade.remove();
            };
            return {
                close,
                current: () => !closed && shade.isConnected && session.isSameVisit(owner),
                watch(cancel) {
                    unwatch = session.onInvalidate(() => {
                        try {
                            cancel();
                        } finally {
                            close();
                        }
                    }, owner);
                },
            };
        }
        function show({ title, body, onSave, onInvalidate, saveText = "Kaydet", wide = false, dangerText = "" }) {
            const shade = document.createElement("div"),
                box = document.createElement("div");
            shade.className = "alek-v2-modal-shade";
            box.className = "alek-v2-modal" + (wide ? " wide" : "");
            const titleEl = document.createElement("h3"),
                bodyEl = document.createElement("div");
            titleEl.textContent = title;
            bodyEl.className = "alek-v2-modal-body";
            if (typeof body === "string") bodyEl.textContent = body;
            else bodyEl.appendChild(body);
            const actions = document.createElement("div"),
                cancel = document.createElement("button");
            actions.className = "alek-v2-modal-actions";
            cancel.textContent = "İptal";
            if (dangerText) {
                const danger = document.createElement("button");
                danger.textContent = dangerText;
                danger.className = "danger";
                actions.appendChild(danger);
                bodyEl.__dangerButton = danger;
            }
            const save = document.createElement("button");
            save.textContent = saveText;
            save.className = "primary";
            actions.append(cancel, save);
            box.append(titleEl, bodyEl, actions);
            shade.appendChild(box);
            mount().appendChild(shade);
            const life = lifetime(shade);
            let busy = false;
            cancel.onclick = life.close;
            shade.onclick = (event) => {
                if (event.target === shade) cancel.click();
            };
            shade.tabIndex = -1;
            shade.__alekClose = life.close;
            shade.addEventListener(
                "keydown",
                (event) => {
                    if (event.key !== "Escape") return;
                    event.preventDefault();
                    event.stopPropagation();
                    event.stopImmediatePropagation?.();
                    cancel.click();
                },
                true,
            );
            save.onclick = async () => {
                if (busy || !life.current()) return false;
                busy = true;
                save.disabled = true;
                try {
                    const result = await onSave?.(bodyEl, shade);
                    if (!life.current()) return false;
                    if (result !== false) life.close();
                    return result;
                } catch (error) {
                    if (life.current()) {
                        report(error);
                        notice("Kayıt tamamlanamadı.");
                    }
                    return false;
                } finally {
                    busy = false;
                    save.disabled = false;
                }
            };
            life.watch(() => onInvalidate?.());
            frame(() => {
                if (life.current() && !shade.contains(document.activeElement)) shade.focus({ preventScroll: true });
            });
            return { shade, box, body: bodyEl, save, danger: bodyEl.__dangerButton };
        }
        function seal({
            title = "Kozmik Mühür",
            message = "Kelimeyi yaz.",
            hint = "",
            keyword = "24",
            confirmText = "Mührü Aç",
            accent = "#ff4c4c",
            placeholder = "••",
            onSuccess,
        } = {}) {
            const overlay = document.createElement("div");
            overlay.className = "seal-modal-overlay";
            overlay.innerHTML = `<div class="seal-modal" style="--seal-accent:${accent};"><h3>${title}</h3><p>${message}</p>
                ${hint ? `<p class="seal-hint">${hint}</p>` : ""}<input type="password" autocomplete="off" placeholder="${placeholder}">
                <div class="seal-modal-actions"><button type="button" class="cancel">İptal</button>
                <button type="button" class="confirm">${confirmText}</button></div></div>`;
            mount().appendChild(overlay);
            const box = overlay.querySelector(".seal-modal"),
                input = overlay.querySelector("input"),
                cancel = overlay.querySelector(".cancel"),
                confirm = overlay.querySelector(".confirm"),
                life = lifetime(overlay);
            let busy = false;
            confirm.onclick = async () => {
                if (busy || !life.current()) return false;
                if (
                    String(input.value ?? "")
                        .trim()
                        .normalize("NFC") !== String(keyword).normalize("NFC")
                ) {
                    notice("🛑 Hatalı kelime!");
                    input.focus();
                    input.select?.();
                    return false;
                }
                busy = true;
                confirm.disabled = true;
                try {
                    const result = await onSuccess?.();
                    if (!life.current() || result === false) return false;
                    life.close();
                    return true;
                } catch (error) {
                    if (life.current()) {
                        report(error);
                        notice("🛑 Mühür açılamadı.");
                    }
                    return false;
                } finally {
                    busy = false;
                    confirm.disabled = false;
                }
            };
            cancel.onclick = life.close;
            overlay.onclick = (event) => {
                if (event.target === overlay) life.close();
            };
            input.onkeydown = (event) => {
                event.stopPropagation();
                if (event.key === "Enter") {
                    event.preventDefault();
                    confirm.click();
                } else if (event.key === "Escape") {
                    event.preventDefault();
                    life.close();
                }
            };
            overlay.tabIndex = -1;
            overlay.addEventListener("keydown", (event) => {
                if (event.key === "Escape") {
                    event.stopPropagation();
                    event.preventDefault();
                    life.close();
                }
            });
            life.watch(life.close);
            frame(() => {
                if (life.current()) input.focus();
            });
            return { overlay, box, input };
        }
        return Object.freeze({ show, seal });
    }
    root.AlekrythaeAdventureModals = Object.freeze({ create });
})(typeof window === "undefined" ? globalThis : window);
