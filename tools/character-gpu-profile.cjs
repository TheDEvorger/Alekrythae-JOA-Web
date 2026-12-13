"use strict";
const fs = require("node:fs"), path = require("node:path");
module.exports = async function profile({ evaluate, call, fixture, hostPid }, { onlyOriginal = false } = {}) {
    await evaluate("new Promise(resolve=>setTimeout(resolve,900))");
    await call("Performance.enable");
    const inventory = await evaluate(`(()=>{
        const area=n=>{const r=n.getBoundingClientRect();return Math.round(r.width*r.height);};
        const nodes=[...document.querySelectorAll('body *')].filter(n=>area(n)>0);
        return {viewport:{width:innerWidth,height:innerHeight,dpr:devicePixelRatio},renderer:window.__ALEK_RENDERER__.stats(),
            animations:document.getAnimations().filter(a=>a.playState==='running').map(a=>({name:a.animationName,
                target:a.effect?.target?.className,area:area(a.effect?.target)})),
            filters:nodes.map(n=>({selector:n.id?'#'+n.id:n.className,area:area(n),filter:getComputedStyle(n).filter,
                backdrop:getComputedStyle(n).backdropFilter,blend:getComputedStyle(n).mixBlendMode}))
                .filter(n=>n.filter!=='none'||n.backdrop!=='none'||n.blend!=='normal').sort((a,b)=>b.area-a.area).slice(0,35),
            canvases:[...document.querySelectorAll('canvas')].map(n=>({class:n.className,width:n.width,height:n.height,area:area(n)}))};})()`);
    await evaluate(`window.__gpuProfile={draw2d:CanvasRenderingContext2D.prototype.drawImage,drawGL:WebGL2RenderingContext.prototype.drawArrays,
        counts:{},reset(){this.counts={};}};
        CanvasRenderingContext2D.prototype.drawImage=function(...args){const key=this.canvas.className||'buffer';
            window.__gpuProfile.counts[key]=(window.__gpuProfile.counts[key]||0)+1;return window.__gpuProfile.draw2d.apply(this,args);};
        WebGL2RenderingContext.prototype.drawArrays=function(...args){const key='gl:'+this.canvas.className;
            window.__gpuProfile.counts[key]=(window.__gpuProfile.counts[key]||0)+1;return window.__gpuProfile.drawGL.apply(this,args);};`);
    const allVariants = [
        ["original", ""],
        ["canvas-paused", ""],
        ["css-paused", "* ,*::before,*::after{animation-play-state:paused!important}"],
        ["filters-disabled", "*,*::before,*::after{filter:none!important;backdrop-filter:none!important;mix-blend-mode:normal!important}"],
        ["static", "*,*::before,*::after{animation-play-state:paused!important;filter:none!important;backdrop-filter:none!important;mix-blend-mode:normal!important}"],
    ], variants = onlyOriginal ? allVariants.slice(0, 1) : allVariants, results = [];
    try {
        for (const [name, css] of variants) {
            await evaluate(`(()=>{document.getElementById('gpu-profile-style')?.remove();const style=document.createElement('style');
                style.id='gpu-profile-style';style.textContent=${JSON.stringify(css)};document.head.append(style);
                window.__ALEK_RENDERER__.setAppActive(${!['canvas-paused','static'].includes(name)});})()`);
            await evaluate("new Promise(resolve=>setTimeout(resolve,500))");
            const before = Object.fromEntries((await call("Performance.getMetrics")).metrics.map(m => [m.name, m.value]));
            await evaluate("window.__gpuProfile.reset()");
            const started = Date.now();
            const [counts, gpu] = await Promise.all([
                evaluate("new Promise(resolve=>{const start=performance.now();setTimeout(()=>resolve({counts:window.__gpuProfile.counts,elapsed:performance.now()-start}),4000);})"),
                require("./private-gpu-sample.cjs")(hostPid,{samples:3}),
            ]);
            const after = Object.fromEntries((await call("Performance.getMetrics")).metrics.map(m => [m.name, m.value]));
            const durationMs = Date.now() - started;
            const result = { name, durationMs, drawDurationMs:counts.elapsed, counts:counts.counts, gpu, taskMs: (after.TaskDuration-before.TaskDuration)*1000,
                layoutMs: (after.LayoutDuration-before.LayoutDuration)*1000, styleMs: (after.RecalcStyleDuration-before.RecalcStyleDuration)*1000 };
            results.push(result); console.log("CHARACTER PROFILE " + JSON.stringify(result));
        }
    } finally {
        await evaluate(`document.getElementById('gpu-profile-style')?.remove();CanvasRenderingContext2D.prototype.drawImage=window.__gpuProfile.draw2d;
            WebGL2RenderingContext.prototype.drawArrays=window.__gpuProfile.drawGL;window.__ALEK_RENDERER__.setAppActive(true);`);
    }
    await call("Page.captureScreenshot", { format: "png" }).then(r=>fs.writeFileSync(path.join(fixture,"character-profile.png"),Buffer.from(r.data,"base64")));
    const report={inventory,results,limitation:"Private desktop. GPU engine counters may not reflect visible desktop composition; compare same-scene draw work and timings as well."};
    fs.writeFileSync(path.join(fixture,"character-gpu-profile.json"),JSON.stringify(report,null,2));
};
