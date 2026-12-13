window.__testFullMap = async function (assert, wait, capture) {
    const c = window.Alekrythae.getModule("joa.world-experience").controller;
    try {
        assert(await window.__alekOpenJoAMapPage(), "normal full JOA map opens through its production entry");
        await wait(() => c.renderer?.surface3d.active, "full JOA map did not publish 3D terrain");
        assert(
            c.renderer.surface3d.environment.atlas,
            "production map connects the saved adventure clock to local environment",
        );
        const slider = c.overlay.querySelector("[data-map-tilt]");
        slider.value = "90";
        slider.dispatchEvent(new Event("input", { bubbles: true }));
        c.renderer.orbit(61, 0);
        c.renderer.finishOrbit();
        assert(
            c.renderer.camera.pitchDeg === 90 && c.state.camera.headingDeg === c.renderer.camera.headingDeg,
            "normal full map retains vertical mouse yaw in its camera state",
        );
        const rect = c.overlay.getBoundingClientRect();
        assert(
            rect.width >= window.innerWidth - 1 && rect.height >= window.innerHeight - 1,
            "production JOA interface fills the WebView viewport",
        );
        await capture("engine-full-joa.png");
    } finally {
        window.__alekCloseJoAWorld({ save: false });
    }
    assert(
        !c.renderer && !document.querySelector(".joa-terrain-3d"),
        "normal map closes and releases its 3D environment",
    );
};
