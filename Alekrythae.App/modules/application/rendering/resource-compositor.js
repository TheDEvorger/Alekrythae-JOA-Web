(function (root) {
    "use strict";
    let live = 0;
    const vertex = `#version 300 es
        void main(){vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));gl_Position=vec4(p*2.0-1.0,0.0,1.0);}`;
    const fragment = `#version 300 es
        precision highp float;precision highp sampler2DArray;
        uniform sampler2DArray images;uniform ivec2 size;uniform vec2 origin;uniform vec2 cut;
        uniform vec4 rounded;uniform float radius;uniform int count;uniform bool vertical;
        uniform int shifts[32];uniform float opacity[32];uniform mat3 ops[4];uniform vec3 offsets[4];uniform int opCount;out vec4 color;
        void main(){vec2 position=gl_FragCoord.xy-origin;position.y=float(size.y)-position.y;
            float coverage=clamp(position.y-cut.x+0.5,0.0,1.0)*clamp(cut.y-position.y+0.5,0.0,1.0);
            if(radius>0.0){vec2 center=(rounded.xy+rounded.zw)*0.5,halfSize=(rounded.zw-rounded.xy)*0.5;
                vec2 q=abs(position-center)-halfSize+radius;float d=length(max(q,0.0))+min(max(q.x,q.y),0.0)-radius;
                coverage*=clamp(0.5-d,0.0,1.0);}if(coverage<=0.0)discard;
            ivec2 p=ivec2(gl_FragCoord.xy-origin);p.y=size.y-1-p.y;vec4 result=vec4(0.0);
            for(int layer=0;layer<32;layer++){if(layer>=count)break;ivec2 q=p;
                if(vertical)q.y=(q.y-shifts[layer]+size.y)%size.y;else q.x=(q.x-shifts[layer]+size.x)%size.x;
                vec4 source=texelFetch(images,ivec3(q,layer),0)*opacity[layer];result=source+result*(1.0-source.a);
            }result*=coverage;
            // The CSS filter used to read the 8-bit premultiplied surface; quantize first so rounding matches it.
            if(opCount>0){result=floor(result*255.0+0.5)/255.0;if(result.a>0.0){vec3 c=result.rgb/result.a;
                for(int op=0;op<4;op++){if(op>=opCount)break;c=clamp(ops[op]*c+offsets[op],0.0,1.0);}result.rgb=c*result.a;}}
            color=result;}`;
    // The CSS colour chain the bars used, as Chromium builds it: unpremultiplied sRGB matrices, clamped after each
    // function. Evaluating it here removes the filter render pass the compositor otherwise repeats every frame.
    const luma = [0.213, 0.715];
    const matrices = {
        saturate: s => [0, 1, 2].map(row => [0, 1].map(col => row === col ? luma[col] + (1 - luma[col]) * s : luma[col] - luma[col] * s))
            .map(([a, b]) => [a, b, 1 - (a + b)]).flat().concat([0, 0, 0]),
        contrast: c => [c, 0, 0, 0, c, 0, 0, 0, c, .5 - .5 * c, .5 - .5 * c, .5 - .5 * c],
        brightness: b => [b, 0, 0, 0, b, 0, 0, 0, b, 0, 0, 0],
    };
    function colorOps(filter) {
        const text = String(filter || "none").trim();
        if (text === "none") return [];
        const tokens = text.match(/[a-z-]+\(\s*[\d.]+%?\s*\)/g) || [];
        if (tokens.join(" ") !== text.replace(/\s+/g, " ") || tokens.length > 4) return null;
        const ops = tokens.map(token => {
            const [, name, value, percent] = token.match(/([a-z-]+)\(\s*([\d.]+)(%?)/), amount = Number(value) / (percent ? 100 : 1);
            if (!matrices[name] || !Number.isFinite(amount)) return null;
            const m = matrices[name](amount);
            // Row-major rows to the column-major layout of a GLSL mat3.
            return { matrix: [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]], offset: m.slice(9) };
        });
        return ops.includes(null) ? null : ops;
    }
    function create() {
        if (live >= 6) return null;
        const canvas = document.createElement("canvas");
        canvas.className = "alek-resource-compositor";
        canvas.setAttribute("aria-hidden", "true");
        let gl;
        try { gl = canvas.getContext("webgl2", { alpha: true, antialias: false, depth: false, stencil: false,
            premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: "low-power" }); } catch (_) { return null; }
        if (!gl?.texStorage3D) return null;
        live++;
        let program = null, locations = null, disposed = false, lost = false, failed = false;
        const shaders = [], slots = new Map();
        function initialize() {
            const compile = (type, source) => {
                const shader = gl.createShader(type); shaders.push(shader); gl.shaderSource(shader, source); gl.compileShader(shader);
                if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
                return shader;
            };
            program = gl.createProgram();
            gl.attachShader(program, compile(gl.VERTEX_SHADER, vertex)); gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragment));
            gl.linkProgram(program);
            if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
            locations = Object.fromEntries(["images", "size", "origin", "cut", "rounded", "radius", "count", "vertical", "shifts", "opacity",
                "ops", "offsets", "opCount"]
                .map(name => [name, gl.getUniformLocation(program, name)]));
            shaders.splice(0).forEach(shader => gl.deleteShader(shader));
        }
        const onLost = event => { event.preventDefault(); lost = true; };
        const onRestored = () => { lost = false; program = null; slots.clear(); };
        canvas.addEventListener("webglcontextlost", onLost);
        canvas.addEventListener("webglcontextrestored", onRestored);
        function begin(width, height) {
            if (disposed || failed || lost || gl.isContextLost()) return false;
            if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
            gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
            return true;
        }
        function removeSlot(key) {
            const slot = slots.get(key); if (slot) gl.deleteTexture(slot.texture);
            slots.delete(key);
        }
        function draw(tiles, width, height, shifts, opacities, vertical, target = null) {
            if (disposed || failed || lost || gl.isContextLost() || !tiles.length || tiles.length > 32) return false;
            try {
                if (!program) initialize();
                if (!target && !begin(width, height)) return false;
                gl.useProgram(program); gl.activeTexture(gl.TEXTURE0);
                const key = target?.slot || "single";
                let slot = slots.get(key);
                if (!slot || slot.width !== width || slot.height !== height || tiles.length !== slot.tiles.length ||
                    tiles.some((tile, index) => slot.tiles[index] !== tile)) {
                    removeSlot(key);
                    slot = { texture: gl.createTexture(), width, height, tiles: tiles.slice() }; slots.set(key, slot);
                    gl.bindTexture(gl.TEXTURE_2D_ARRAY, slot.texture);
                    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, width, height, tiles.length);
                    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
                    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
                    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
                    tiles.forEach((tile, index) => gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, index, width, height, 1, gl.RGBA, gl.UNSIGNED_BYTE, tile));
                } else gl.bindTexture(gl.TEXTURE_2D_ARRAY, slot.texture);
                const x = target?.x || 0, y = target?.y || 0;
                gl.viewport(x, y, width, height);
                gl.uniform1i(locations.images, 0); gl.uniform2i(locations.size, width, height); gl.uniform2f(locations.origin, x, y);
                gl.uniform2f(locations.cut, target?.top ?? 0, target?.bottom ?? height);
                gl.uniform4fv(locations.rounded, target?.rounded || [0, 0, width, height]); gl.uniform1f(locations.radius, target?.radius || 0);
                gl.uniform1i(locations.count, tiles.length); gl.uniform1i(locations.vertical, vertical ? 1 : 0);
                gl.uniform1iv(locations.shifts, shifts); gl.uniform1fv(locations.opacity, opacities);
                const ops = target?.ops || [];
                gl.uniform1i(locations.opCount, ops.length);
                if (ops.length) {
                    gl.uniformMatrix3fv(locations.ops, false, ops.flatMap(op => op.matrix));
                    gl.uniform3fv(locations.offsets, ops.flatMap(op => op.offset));
                }
                gl.drawArrays(gl.TRIANGLES, 0, 3);
                return true;
            } catch (error) {
                failed = true; console.warn("Kaynak katmanları Canvas çizimine döndü:", error?.message || error); return false;
            }
        }
        function dispose() {
            if (disposed) return;
            disposed = true; live--;
            canvas.removeEventListener("webglcontextlost", onLost); canvas.removeEventListener("webglcontextrestored", onRestored);
            for (const key of slots.keys()) removeSlot(key);
            if (program) gl.deleteProgram(program);
            shaders.splice(0).forEach(shader => gl.deleteShader(shader));
            gl.getExtension("WEBGL_lose_context")?.loseContext(); canvas.width = canvas.height = 1; canvas.remove();
        }
        return Object.freeze({ canvas, draw, begin, removeSlot, dispose });
    }
    root.AlekrythaeResourceCompositor = Object.freeze({ create, colorOps });
})(window);
