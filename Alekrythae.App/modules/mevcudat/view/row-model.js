(function (root) {
    "use strict";

    function create(c, context, escapeHtml) {
        const {
            item,
            depth,
            targetMode,
            targetContext,
            targetCandidate,
            childCount,
            hasChildren,
            open,
        } = context;
        const partyStatus = item.isAdventureParty ? c.partyStatus() : null;
        const subtitle = String(item.isTravelGroup ? "Seyahat Grubu" : item.subtitle || "");
        const canTavern = !targetMode && !item.isTravelGroup && ["character", "location", "vehicle"].includes(item.entityType);
        const inTavern = canTavern && !!c.bridge.isJoAEntityInTavern?.(item.key);
        const source = String(item.avatar || item.image || "");
        const portrait = /^(https?:|data:|blob:)/i.test(source) ? source : source ? `https://alek-assets.local/${source.replace(/^\/+/, "")}` : "";
        const cropStyle = root.AlekrythaePawnCrop?.style(item.avatarCrop) || "";
        const [givenName, ...familyParts] = String(item.name || "").split(" ⟡ ");
        const familyName = familyParts.join(" ⟡ ");
        const html = [
            `<span class="joa-tree-caret">${hasChildren ? (open ? "▾" : "▸") : ""}</span>`,
            `<span class="joa-tree-glyph${hasChildren ? " has-children" : " leaf"}">`,
            portrait ? `<span class="joa-tree-portrait"><img src="${escapeHtml(portrait)}" style="${cropStyle}" alt="" ` +
                'loading="lazy" decoding="async" draggable="false"></span>' : '<i class="joa-entity-mark" aria-hidden="true"></i>',
            hasChildren ? `<b>${childCount}</b>` : "",
            "</span>",
            `<span class="joa-tree-copy"><strong aria-label="${escapeHtml(item.name)}">`,
            `<span class="joa-tree-given">${escapeHtml(givenName)}</span>`,
            familyName ? `<span class="joa-tree-name-mark" aria-hidden="true">⟡</span><span class="joa-tree-surname">${escapeHtml(familyName)}</span>` : "",
            "</strong>",
            subtitle ? `<small style="color:var(--node-accent)">${escapeHtml(subtitle)}</small>` : "",
            "</span>",
            targetCandidate ? '<span class="joa-item-transfer-pick">HEDEF SEÇ</span>' : "",
        ];
        if (canTavern) {
            const title = inTavern ? "Tavern katılımcısı · basınca sahneden çıkar" : "Tavern katılımcısı yap";
            const label = inTavern ? "Tavern katılımcısı · sahneden çıkar" : "Tavern katılımcısı yap";
            html.push(
                `<button type="button" class="joa-tree-tavern-speaker ${inTavern ? "active" : ""}"`,
                ` title="${title}" aria-label="${label}">`,
                '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M7 8h18v12H15l-6 5v-5H7Z"/>',
                '<path d="M12 13h8M12 17h5"/></svg>',
                `<span>${inTavern ? "TAVERNA'DA" : "TAVERN"}</span></button>`,
            );
        }
        let title;
        if (targetMode) {
            title = targetCandidate
                ? `${item.name} · eşya işlemi için hedef seç`
                : String(item.key) === String(targetContext.sourceKey || "")
                  ? "Kaynak mevcudat hedef seçilemez"
                  : "Yalnız Karakter, Mekân veya Taşıt kartları hedef seçilebilir";
        } else if (item.isAdventureParty) {
            title = partyStatus?.ready
                ? `Özel Macera Grubu · ${partyStatus.memberCount ?? partyStatus.characterCount ?? 0} üye · sol tık kağıda gir · sağ tık üyeleri aç/kapat`
                : "Özel Macera Grubu · Karakter/Karakter üyesi sürükle · sol tık kağıda gir · sağ tık üyeleri aç/kapat";
        } else if (item.isTravelGroup) {
            title = "Grup · sağ tık: alt kümeyi aç/kapat";
        } else {
            title =
                "Sol tık: kağıda gir · Sürükle: karakter/mekân içine taşı";
        }
        return {
            data: { container: String(item.isContainer !== false), entityType: String(item.entityType || "") },
            styles: {
                "--depth": String(depth),
                "--tree-indent": `${depth * 32}px`,
                "--node-accent": String(item.accent || "#71cde9"),
            },
            classes: {
                selected: c.inventorySelected.has(item.key),
                party: !!item.isAdventureParty,
                "item-transfer-target": targetCandidate,
                "item-transfer-unavailable": targetMode && !targetCandidate,
            },
            title,
            html: html.join(""),
        };
    }

    root.AlekrythaeInventoryRowModel = Object.freeze({ create });
})(window);
