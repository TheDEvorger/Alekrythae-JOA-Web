(function (root) {
    "use strict";
    function open(file, port) {
        return new Promise((resolve) => {
            let settled = false,
                shade,
                unwatch = () => {};
            const reader = new port.FileReader();
            const current = () => !settled && port.current();
            const finish = (value = "") => {
                if (settled) return;
                settled = true;
                unwatch();
                reader.onload = reader.onerror = reader.onabort = null;
                if (reader.readyState === 1) reader.abort();
                if (shade) port.close(shade);
                resolve(value);
            };
            unwatch = port.watch(() => finish());
            if (!current()) {
                finish();
                return;
            }
            reader.onload = () => {
                if (!current()) {
                    finish();
                    return;
                }
                shade = port.modal(
                    "Kare Görsel Mührü",
                    `<div class="alek-crop-stage">
                    <div class="alek-crop-viewport"><img data-crop-img alt=""></div>
                    <label>Yakınlık <input data-crop-scale type="range" min="100" max="400" value="100"></label>
                    <div class="alek-crop-actions"><button data-cancel>Vazgeç</button>
                    <button class="primary" data-ok>Kareyi Kullan</button></div></div>`,
                    true,
                );
                const img = shade.querySelector("[data-crop-img]"),
                    viewport = shade.querySelector(".alek-crop-viewport");
                const range = shade.querySelector("[data-crop-scale]");
                let x = 0,
                    y = 0,
                    scale = 1,
                    naturalScale = 1,
                    drag = null;
                const apply = () => {
                    if (current())
                        img.style.transform = `translate(calc(-50% + ${x}px),calc(-50% + ${y}px)) scale(${naturalScale * scale})`;
                };
                img.onload = () => {
                    if (!current()) return;
                    const size = viewport.clientWidth || 420;
                    naturalScale = Math.max(size / img.naturalWidth, size / img.naturalHeight);
                    apply();
                };
                img.onerror = () => finish();
                img.src = String(reader.result || "");
                range.oninput = () => {
                    scale = Math.max(1, Number(range.value) / 100);
                    apply();
                };
                viewport.onpointerdown = (e) => {
                    if (!current()) return;
                    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, ox: x, oy: y };
                    viewport.setPointerCapture?.(e.pointerId);
                };
                viewport.onpointermove = (e) => {
                    if (!current() || !drag || drag.id !== e.pointerId) return;
                    x = drag.ox + e.clientX - drag.x;
                    y = drag.oy + e.clientY - drag.y;
                    apply();
                };
                viewport.onpointerup = (e) => {
                    if (drag?.id === e.pointerId) drag = null;
                };
                const cancel = () => finish();
                const confirm = () => {
                    if (!current() || !shade.isConnected) {
                        finish();
                        return;
                    }
                    if (!img.complete || !img.naturalWidth) {
                        port.notice("Görsel henüz hazırlanıyor.");
                        return;
                    }
                    try {
                        const out = port.document.createElement("canvas");
                        out.width = 512;
                        out.height = 512;
                        const vr = viewport.getBoundingClientRect(),
                            ir = img.getBoundingClientRect();
                        const sx = ((vr.left - ir.left) / ir.width) * img.naturalWidth;
                        const sy = ((vr.top - ir.top) / ir.height) * img.naturalHeight;
                        const sw = (vr.width / ir.width) * img.naturalWidth,
                            sh = (vr.height / ir.height) * img.naturalHeight;
                        out.getContext("2d").drawImage(img, sx, sy, sw, sh, 0, 0, 512, 512);
                        finish(out.toDataURL("image/png"));
                    } catch (error) {
                        if (current()) port.notice(`Görsel hazırlanamadı: ${error?.message || error}`);
                        finish();
                    }
                };
                shade.__alekCancel = cancel;
                shade.querySelector("[data-cancel]").onclick = cancel;
                shade.querySelector("[data-ok]").onclick = confirm;
                port.bindKeys(shade, confirm, cancel);
            };
            reader.onerror = reader.onabort = () => finish();
            try {
                reader.readAsDataURL(file);
            } catch (_) {
                finish();
            }
        });
    }
    root.AlekrythaeInventoryCropper = Object.freeze({ open });
})(typeof window === "undefined" ? globalThis : window);
