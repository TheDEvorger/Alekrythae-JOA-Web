(function (root) {
    "use strict";
    // data.export / data.import over HTTP. Core showed native save/open dialogs; the web
    // table downloads a Core-compatible .alekdata and uploads one chosen by the master.
    const T = root.JoaTransport;

    function filename(response) {
        const header = response.headers.get("Content-Disposition") || "";
        return /filename="([^"]+)"/.exec(header)?.[1] || "Alekrythae-Meggy-Veri.alekdata";
    }

    async function failure(response) {
        const body = await response.json().catch(() => null);
        return { ok: false, error: body?.message || body?.error || `http_${response.status}` };
    }

    async function exportData() {
        let response;
        try {
            response = await fetch(T.url("export"), { credentials: "same-origin", headers: T.headers() });
        } catch (error) {
            return { ok: false, error: String(error?.message || error) };
        }
        if (!response.ok) return failure(response);
        const blob = await response.blob();
        const link = document.createElement("a");
        link.href = URL.createObjectURL(blob);
        link.download = filename(response);
        link.style.display = "none";
        document.body.appendChild(link);
        link.click();
        setTimeout(() => {
            URL.revokeObjectURL(link.href);
            link.remove();
        }, 30000);
        return { ok: true, games: Number(response.headers.get("X-JOA-Games")) || 0, files: Number(response.headers.get("X-JOA-Files")) || 0 };
    }

    async function importData() {
        const [file] = await root.JoaMediaPicker.chooseFiles({ accept: ".alekdata,.zip" });
        if (!file) return { ok: true, cancelled: true };
        return T.ordered(async () => {
            try {
                const response = await fetch(T.url("import"), {
                    method: "POST",
                    credentials: "same-origin",
                    headers: T.headers({ "Content-Type": "application/octet-stream" }),
                    body: file,
                });
                const body = await response.json().catch(() => null);
                if (!response.ok || !body?.ok) return { ok: false, error: body?.message || body?.error || `http_${response.status}` };
                return body;
            } catch (error) {
                return { ok: false, error: String(error?.message || error) };
            }
        });
    }

    root.JoaTransfers = Object.freeze({ exportData, importData });
})(window);
