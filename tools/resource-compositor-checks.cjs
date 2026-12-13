"use strict";
const fs = require("node:fs"), path = require("node:path");
module.exports = async function verify({ evaluate, call, wait, fixture }) {
    await wait("!!document.querySelector('.energy-flow-canvas')", "resource bars rendered");
    const folder = path.join(__dirname, "../Assets/resource-bars/mana");
    const files = fs.readdirSync(folder).filter(name => /\.png$/i.test(name)).sort().map(name => ({
        url: "https://alek-assets.local/Assets/resource-bars/mana/" + name,
        opacity: Number(name.match(/-(\d+)-/)?.[1] || 100) / 100,
    }));
    const result = await evaluate(`(async()=>{
        const sources=${JSON.stringify(files)},images=await Promise.all(sources.map(async layer=>
            createImageBitmap(await (await fetch(layer.url)).blob())));
        const compositor=window.AlekrythaeResourceCompositor.create();if(!compositor)throw Error('GPU compositor unavailable');
        const cases=[],colorFilter=getComputedStyle(document.querySelector('.energy-flow-canvas')).filter;
        try{
            for(const vertical of [false,true])for(const phase of [0,.137,.719]){
                const w=vertical?32:160,h=vertical?220:28;
                const tiles=images.map(image=>{const c=document.createElement('canvas');c.width=w;c.height=h;
                    const ctx=c.getContext('2d');ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
                    if(vertical){ctx.translate(w,0);ctx.rotate(Math.PI/2);ctx.drawImage(image,0,0,h,w);}
                    else ctx.drawImage(image,0,0,w,h);return c;});
                const shifts=tiles.map((_,i)=>Math.round(((phase+i*.071)%1)*(vertical?h:w))),opacity=sources.map(layer=>layer.opacity);
                const reference=document.createElement('canvas');reference.width=w;reference.height=h;
                const a=reference.getContext('2d');a.imageSmoothingEnabled=false;
                tiles.forEach((tile,i)=>{a.globalAlpha=opacity[i];const shift=shifts[i];
                    if(vertical){a.drawImage(tile,0,shift-h);a.drawImage(tile,0,shift);}
                    else{a.drawImage(tile,shift-w,0);a.drawImage(tile,shift,0);}});
                if(!compositor.draw(tiles,w,h,shifts,opacity,vertical))throw Error('GPU draw failed');
                const sample=document.createElement('canvas');sample.width=w;sample.height=h;const b=sample.getContext('2d');
                const over=(ctx,source,filter=colorFilter)=>{ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';ctx.filter='none';
                    ctx.fillStyle='#061017';ctx.fillRect(0,0,w,h);ctx.filter=filter;ctx.drawImage(source,0,0);};
                const flat=document.createElement('canvas');flat.width=w;flat.height=h;const f=flat.getContext('2d');
                const difference=()=>{const left=f.getImageData(0,0,w,h).data,right=b.getImageData(0,0,w,h).data;
                    let max=0,sum=0,squares=0;for(let i=0;i<left.length;i++){const d=Math.abs(left[i]-right[i]);max=Math.max(max,d);sum+=d;squares+=d*d;}
                    return {max,mean:sum/left.length,psnr:squares?10*Math.log10(255*255/(squares/left.length)):null};};
                over(f,reference,'none');over(b,compositor.canvas,'none');const raw=difference();
                over(f,reference);over(b,compositor.canvas);const filtered=difference();
                // Keep this frame unfiltered and with the shader colour chain; both are compared on screen below.
                const ops=window.AlekrythaeResourceCompositor.colorOps?.(colorFilter),copy=()=>{const c=document.createElement('canvas');
                    c.width=w;c.height=h;c.getContext('2d').drawImage(compositor.canvas,0,0);return c;};
                if(ops){const plain=copy();compositor.begin(w,h);
                    if(!compositor.draw(tiles,w,h,shifts,opacity,vertical,{slot:'baked',x:0,y:0,top:0,bottom:h,rounded:[0,0,w,h],radius:0,ops}))
                        throw Error('Baked colour draw failed');
                    (window.__alekBakedCases||=[]).push({plain,baked:copy(),w,h});compositor.removeSlot('baked');}
                cases.push({vertical,phase,width:w,height:h,raw,filtered});
                // Float source-over accumulation can differ by one 8-bit level; the original CSS
                // contrast/saturation chain can amplify it. Bound both the raw and filtered error.
                if(raw.max>2||raw.mean>.2||filtered.max>6||filtered.mean>.2||filtered.psnr!==null&&filtered.psnr<55)
                    throw Error('Resource pixels differ: '+JSON.stringify(cases.at(-1)));
                if(vertical&&phase===.719){
                    compositor.begin(w,h);
                    const target={slot:'cut-check',x:0,y:0,top:100,bottom:h,rounded:[0,0,w,h],radius:16};
                    if(!compositor.draw(tiles,w,h,shifts,opacity,vertical,target))throw Error('Clipped GPU draw failed');
                    over(b,compositor.canvas);const cut=b.getImageData(0,0,w,99).data;
                    for(let i=0;i<cut.length;i+=4)if(cut[i]!==6||cut[i+1]!==16||cut[i+2]!==23||cut[i+3]!==255)throw Error('Depleted fill is still drawn');
                    const gl=compositor.canvas.getContext('webgl2'),extension=gl.getExtension('WEBGL_lose_context');
                    if(extension){
                        await new Promise(resolve=>{compositor.canvas.addEventListener('webglcontextlost',resolve,{once:true});extension.loseContext();});
                        if(compositor.draw(tiles,w,h,shifts,opacity,vertical)!==false)throw Error('Lost context did not select fallback');
                        await new Promise(resolve=>setTimeout(resolve,200));
                        await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error('GPU context not restored')),3500);
                            compositor.canvas.addEventListener('webglcontextrestored',()=>{clearTimeout(timeout);resolve();},{once:true});extension.restoreContext();});
                        if(!compositor.draw(tiles,w,h,shifts,opacity,vertical))throw Error('Restored compositor failed');
                    }else throw Error('Context loss extension unavailable');
                }
            }
        }finally{images.forEach(image=>image.close());compositor.dispose();}
        return {ok:true,pngLayers:sources.length,colorFilter,cases,depletedFillCut:true,contextLossFallback:true,contextRestored:true};
    })()`);
    // The CSS filter as the compositor really applies it (not Canvas2D's ctx.filter, which rounds differently): the old
    // unfiltered surface under the CSS filter on screen must equal the shader's colour chain.
    result.bakedOnScreen = [];
    for (let index = 0; await evaluate(`!!window.__alekBakedCases?.[${index}]`); index++) {
        const clip = await evaluate(`(()=>{const item=window.__alekBakedCases[${index}],dpr=devicePixelRatio,stage=document.createElement('div');
            stage.style.cssText='position:fixed;left:0;top:0;z-index:2147483647;background:#061017;width:'+item.w/dpr+'px;height:'+item.h/dpr+'px';
            item.plain.style.cssText='display:block;width:100%;height:100%;filter:'+getComputedStyle(document.querySelector('.energy-flow-canvas')).filter;
            stage.append(item.plain);document.body.append(stage);item.stage=stage;return {x:0,y:0,width:item.w/dpr,height:item.h/dpr,scale:1};})()`);
        await evaluate("new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))");
        const shot = (await call("Page.captureScreenshot", { format: "png", clip })).data;
        const difference = await evaluate(`(async()=>{const item=window.__alekBakedCases[${index}];item.stage.remove();
            const image=await createImageBitmap(await (await fetch('data:image/png;base64,${shot}')).blob());
            if(image.width!==item.w||image.height!==item.h)throw Error('Screen sample size '+image.width+'x'+image.height);
            const read=(source,fill)=>{const c=document.createElement('canvas');c.width=item.w;c.height=item.h;const x=c.getContext('2d');
                if(fill){x.fillStyle=fill;x.fillRect(0,0,item.w,item.h);}x.drawImage(source,0,0);return x.getImageData(0,0,item.w,item.h).data;};
            const screen=read(image),baked=read(item.baked,'#061017');let max=0,sum=0;
            for(let i=0;i<screen.length;i++){const d=Math.abs(screen[i]-baked[i]);max=Math.max(max,d);sum+=d;}
            return {width:item.w,height:item.h,max,mean:sum/screen.length};})()`);
        result.bakedOnScreen.push(difference);
        if (difference.max > 2 || difference.mean > .1) throw Error("Shader colour chain differs from the CSS filter: " + JSON.stringify(difference));
    }
    await evaluate("delete window.__alekBakedCases");
    if (await evaluate("!!window.AlekrythaeResourceCompositor.colorOps") && result.bakedOnScreen.length !== result.cases.length)
        throw Error("Shader colour chain was not compared for every case");
    fs.writeFileSync(path.join(fixture, "resource-compositor-pixels.json"), JSON.stringify(result, null, 2));
    console.log("RESOURCE PIXELS " + JSON.stringify(result));
};
