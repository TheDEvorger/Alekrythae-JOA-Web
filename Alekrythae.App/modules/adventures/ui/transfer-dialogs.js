(function (root) {
    "use strict";
    function openExport(port) {
        const owner = port.capture(), body = document.createElement("div");
        body.className = "basic-transfer-panel";
        const title = document.createElement("p");
        title.textContent = `${port.count()} macera; karakterler, konuşmalar, tam kronoloji ve görsellerle birlikte tek .alekdata yedeğine yazılır.`;
        const help = document.createElement("p");
        help.textContent = "Bu dosya başka bir kurulumda İçeri aktar ile açılır. Okunacak hikâye için Mevcudat başlığındaki MD düğmesini kullan.";
        const status = document.createElement("p"); status.setAttribute("role", "status");
        body.append(title, help, status);
        port.modal({ title: "Maceraları Yedekle · Dışarı Aktar", body, wide: true, saveText: ".alekdata yedeğini kaydet",
            onSave: async () => {
                if (!port.current(owner)) return false;
                status.textContent = "Açık kayıtlar tamamlanıyor; ardından dosyanın yerini seç…";
                const result = await port.export(owner);
                if (!result && body.isConnected) status.textContent = "Yedek kaydedilemedi. Bildirimdeki hatayı giderip yeniden deneyebilirsin.";
                return result;
            } });
    }
    root.AlekrythaeTransferDialogs = Object.freeze({ openExport });
})(typeof window === "undefined" ? globalThis : window);
