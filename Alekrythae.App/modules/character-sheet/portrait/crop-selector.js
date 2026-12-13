(function (root) {
    "use strict";
    const crop = root.AlekrythaePawnCrop;
    function open({ url, value, location = false, isCurrent, apply }) {
        const document = root.document, modal = document.createElement("div");
        let draft = crop.normalize(value), drag = null, busy = false, closed = false;
        modal.className = "alek-pawn-crop-modal";
        modal.innerHTML = `<section class="alek-pawn-crop-card" role="dialog" aria-modal="true" aria-label="Piyon kadrajı">
            <header class="alek-pawn-crop-head"><div><strong>◉ Piyon Dairesini Seç</strong>
            <small>${location ? "Mekân" : "Karakter"} kartı için dairesel portre · resmi sürükle, tekerlekle yakınlaştır.</small></div>
            <button type="button" data-crop-close aria-label="Kapat">×</button></header>
            <div class="alek-pawn-crop-stage"><div class="alek-pawn-crop-view"><img alt=""></div>
            <aside class="alek-pawn-crop-side"><div class="alek-pawn-crop-preview"><img alt=""></div>
            <label>Yakınlık <input data-crop-scale type="range" min="1" max="4" step="0.01"></label>
            <small data-crop-readout></small></aside></div><p role="alert" hidden></p>
            <footer class="alek-pawn-crop-actions"><button type="button" data-crop-reset>Sıfırla</button>
            <button type="button" data-crop-cancel>Vazgeç</button>
            <button type="button" class="primary" data-crop-apply>Uygula</button></footer></section>`;
        document.body.appendChild(modal);
        const view = modal.querySelector(".alek-pawn-crop-view"), images = [...modal.querySelectorAll("img")];
        const slider = modal.querySelector("input"), readout = modal.querySelector("[data-crop-readout]");
        for (const image of images) { image.src = url; image.draggable = false; }
        const paint = () => {
            for (const image of images) image.style.cssText = crop.style(draft);
            slider.value = String(draft.scale);
            readout.textContent = `Merkez ${Math.round(draft.x)} / ${Math.round(draft.y)} · ×${draft.scale.toFixed(2)}`;
        };
        paint();
        view.onpointerdown = event => {
            if (event.button !== 0) return;
            drag = { id: event.pointerId, x: event.clientX, y: event.clientY, crop: { ...draft } };
            view.classList.add("dragging");
            view.setPointerCapture?.(event.pointerId);
            event.preventDefault();
        };
        view.onpointermove = event => {
            if (!drag || drag.id !== event.pointerId) return;
            draft = crop.drag(drag.crop, event.clientX - drag.x, event.clientY - drag.y,
                view.getBoundingClientRect(), { width: images[0].naturalWidth, height: images[0].naturalHeight });
            paint(); event.preventDefault();
        };
        const end = event => {
            if (!drag || event.pointerId !== drag.id) return;
            drag = null; view.classList.remove("dragging");
            try { view.releasePointerCapture?.(event.pointerId); } catch (_) {}
        };
        view.onpointerup = end; view.onpointercancel = end;
        view.onwheel = event => {
            event.preventDefault(); draft = crop.normalize({ ...draft, scale: draft.scale * (event.deltaY < 0 ? 1.08 : 1 / 1.08) }); paint();
        };
        slider.oninput = () => { draft = crop.normalize({ ...draft, scale: slider.value }); paint(); };
        const previousFocus = document.activeElement;
        const close = () => {
            if (closed) return;
            closed = true; document.removeEventListener("keydown", onKey, true); modal.remove();
            if (previousFocus?.isConnected) previousFocus.focus?.();
        };
        const onKey = event => {
            if (event.key === "Escape") { event.preventDefault(); event.stopImmediatePropagation(); close(); }
        };
        document.addEventListener("keydown", onKey, true);
        for (const selector of ["[data-crop-close]", "[data-crop-cancel]"]) modal.querySelector(selector).onclick = close;
        modal.onpointerdown = event => { if (event.target === modal) close(); };
        modal.querySelector("[data-crop-reset]").onclick = () => { draft = crop.normalize(); paint(); };
        const button = modal.querySelector("[data-crop-apply]");
        button.onclick = async () => {
            if (busy || closed || !isCurrent()) return;
            busy = true; button.disabled = true;
            try {
                const rounded = Object.fromEntries(Object.entries(draft).map(([key, number]) => [key, Number(number.toFixed(3))]));
                if (await apply(rounded) !== false) close();
            } catch (error) {
                const alert = modal.querySelector('[role="alert"]');
                alert.hidden = false; alert.textContent = error?.message || "Kadraj kaydedilemedi.";
            } finally { busy = false; button.disabled = false; }
        };
        modal.querySelector("[data-crop-close]").focus();
        return { close };
    }
    root.AlekrythaePawnCropSelector = Object.freeze({ open });
})(window);
