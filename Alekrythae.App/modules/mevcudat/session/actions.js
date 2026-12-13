(function (root) {
    "use strict";

    const capture = (c) => root.AlekrythaeMevcudatSession.capture(c);
    const current = (c, owner) => root.AlekrythaeMevcudatSession.isCurrent(c, owner);
    function cancel(c) {
        for (const done of [...(c.pendingConfirmations || [])]) done(false);
    }
    function confirm(
        c,
        {
            title = "Yol Mührü",
            message = "Bu işlemi onaylıyor musun?",
            confirmText = "Mühürle",
            cancelText = "Vazgeç",
        } = {},
        escapeHtml,
    ) {
        const owner = capture(c);
        if (!c.overlay || !current(c, owner)) return Promise.resolve(false);
        return new Promise((resolve) => {
            const shade = root.document.createElement("div");
            shade.className = "joa-rune-confirm joa-global-modal";
            shade.innerHTML = `<section><i>✦</i><small>${escapeHtml(title)}</small><strong>${escapeHtml(message)}</strong>
                <div><button type="button" data-no>${escapeHtml(cancelText)}</button>
                <button type="button" data-yes>${escapeHtml(confirmText)}</button></div></section>`;
            let settled = false;
            const done = (value) => {
                if (settled) return;
                settled = true;
                c.pendingConfirmations.delete(done);
                shade.remove();
                resolve(value && current(c, owner));
            };
            c.pendingConfirmations ||= new Set();
            c.pendingConfirmations.add(done);
            shade.querySelector("[data-no]").onclick = () => done(false);
            shade.querySelector("[data-yes]").onclick = () => done(true);
            shade.onclick = (event) => {
                if (event.target === shade) done(false);
            };
            owner.overlay.appendChild(shade);
            root.requestAnimationFrame(() => {
                if (!settled && current(c, owner)) shade.querySelector("[data-yes]")?.focus();
            });
        });
    }
    async function deleteSelected(c, notice) {
        const owner = capture(c);
        if (!current(c, owner) || (c.inventoryDeleteInFlight && current(c, c.inventoryDeleteInFlight))) return false;
        const selected = c.inventoryRecords().filter((record) => c.inventorySelected.has(String(record.key))),
            groupIds = selected.filter((item) => item.isTravelGroup).map((item) => String(item.groupId)),
            entityKeys = selected.filter((item) => !item.isTravelGroup).map((item) => String(item.key));
        if (!c.inventorySelected.size) return false;
        if (!groupIds.length && !entityKeys.length) {
            notice("Silinecek geçerli bir Mevcudat seçilmedi.", 2200);
            return false;
        }
        const parts = [];
        if (entityKeys.length) parts.push(`${entityKeys.length} kart Mahzen'e taşınacak`);
        if (groupIds.length) parts.push(`${groupIds.length} seyahat grubu dağıtılacak`);
        c.inventoryDeleteInFlight = owner;
        try {
            const ok = await c.confirmRune({
                title: "Mevcudat Mührü",
                message: `${parts.join(" · ")}. Alt kümeler ve tarihî kayıtlar korunarak devam edilsin mi?`,
                confirmText: "Seçileni Kaldır",
                cancelText: "Vazgeç",
            });
            if (!ok || !current(c, owner)) return false;
            let changed = false;
            for (const groupId of groupIds) {
                changed = (await c.disbandTravelGroup({ groupId })) || changed;
                if (!current(c, owner)) return false;
            }
            if (entityKeys.length) {
                const archived = await c.bridge.archiveJoAEntities?.(entityKeys);
                if (!current(c, owner)) return false;
                changed = archived === true || archived?.ok === true || changed;
                if (!archived) notice("Seçili kartlar kaldırılamadı; silinemez bir kayıt seçilmiş olabilir.", 3200);
            }
            if (changed) {
                c.inventorySelected.clear();
                c.refreshAll();
                notice("Seçili mevcudat etkin dünyadan çıkarıldı; tarihî kayıtları korundu.");
            }
            return changed;
        } finally {
            if (c.inventoryDeleteInFlight === owner) c.inventoryDeleteInFlight = false;
        }
    }
    root.AlekrythaeMevcudatActions = Object.freeze({ cancel, confirm, deleteSelected });
})(window);
