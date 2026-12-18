// 「台本」全屏 WebGL2 日夜背景、OBS 透明聚光束、空气薄雾、双景深浮尘及封面世界坐标同源受光覆盖层。
import { SPOTLIGHT_LIGHT, createSpotlightSampler, resolveRoomPalette } from './windowLighting.mjs';

const VERTEX_SHADER = `#version 300 es
precision highp float;
const vec2 POS[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
void main() {
    gl_Position = vec4(POS[gl_VertexID], 0.0, 1.0);
}
`;

const NOISE_COMMON_GLSL = `
float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
}

float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
`;

const FRAGMENT_SHADER = `#version 300 es
precision highp float;

uniform vec2 uResolution;
uniform float uTime;
uniform float uMirror;
uniform float uAudio;
uniform float uDaylight;
uniform float uTransparent;
uniform vec3 uWallShadow;
uniform vec3 uWallMid;
uniform vec3 uBeamWarm;
uniform vec3 uBeamCore;
uniform highp sampler2D uCurtainTex;
uniform float uCurtainAspect;
uniform highp sampler2D uNightTex;
uniform float uNightAspect;
uniform float uNightReady;
uniform vec3 uMistA;
uniform vec3 uMistB;
uniform vec3 uMistC;

out vec4 fragColor;

${NOISE_COMMON_GLSL}

// 以像素坐标生成静态 IGN 抖动，避免暗部噪点随时间闪烁。
float ign(vec2 p) {
    return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}

float tpdfDither(vec2 p) {
    float tri = ign(p) * 2.0 - 1.0;
    tri = sign(tri) * (1.0 - sqrt(max(0.0, 1.0 - abs(tri))));
    return tri / 255.0;
}

float spotlightAngle(float time) {
    float dt = time - ${SPOTLIGHT_LIGHT.swayRefTime.toFixed(4)};
    float sway = sin(dt * ${SPOTLIGHT_LIGHT.swayFreqA.toFixed(4)}) * ${SPOTLIGHT_LIGHT.swayAmpA.toFixed(4)}
        + sin(dt * ${SPOTLIGHT_LIGHT.swayFreqB.toFixed(4)}) * ${SPOTLIGHT_LIGHT.swayAmpB.toFixed(4)};
    return ${SPOTLIGHT_LIGHT.baseAngleRad.toFixed(4)} + sway;
}

// 与 windowLighting.mjs sampleSpotlight2D 同源的剧场聚光束与极坐标丁达尔射线丝计算。
vec4 computeSpotlight(vec2 uv, float time, float mirror, float audioBreath) {
    vec2 p = vec2(mix(uv.x, 1.0 - uv.x, mirror), uv.y);
    vec2 origin = vec2(${SPOTLIGHT_LIGHT.originX.toFixed(4)}, ${SPOTLIGHT_LIGHT.originY.toFixed(4)});
    float dx = origin.x - p.x;
    float dy = p.y - origin.y;
    float angle = spotlightAngle(time);
    float cosA = cos(angle);
    float sinA = sin(angle);

    float along = dx * cosA + dy * sinA;
    float across = -dx * sinA + dy * cosA;
    float posAlong = max(0.0, along);

    float breath = clamp(audioBreath, 0.0, 1.0);
    float widthScale = 1.0 + breath * ${SPOTLIGHT_LIGHT.audioWidthBoost.toFixed(4)};
    float intensityScale = 1.0 + breath * ${SPOTLIGHT_LIGHT.audioIntensityBoost.toFixed(4)};

    float entryFade = smoothstep(-0.08, 0.05, along);
    float coreDepth = entryFade * exp(-posAlong * 1.05) * (1.0 - smoothstep(0.88, 1.34, along));
    float outerDepth = entryFade * exp(-posAlong * 0.82) * (1.0 - smoothstep(0.95, 1.42, along));

    float coreHalfW = (${SPOTLIGHT_LIGHT.coreBaseHalfWidth.toFixed(4)} + posAlong * ${SPOTLIGHT_LIGHT.coreSpread.toFixed(4)}) * widthScale;
    float outerHalfW = (${SPOTLIGHT_LIGHT.outerBaseHalfWidth.toFixed(4)} + posAlong * ${SPOTLIGHT_LIGHT.outerSpread.toFixed(4)}) * widthScale;
    float coreLateral = 1.0 - smoothstep(coreHalfW * 0.12, coreHalfW, abs(across));
    float outerLateral = 1.0 - smoothstep(outerHalfW * 0.18, outerHalfW, abs(across));

    float coreBeam = clamp(coreLateral * coreDepth, 0.0, 1.0);
    float outerScatter = clamp(outerLateral * outerDepth, 0.0, 1.0);

    float fanAngle = atan(across, max(0.06, along));
    float r1 = 0.5 + 0.5 * sin(fanAngle * ${SPOTLIGHT_LIGHT.rayFreq1.toFixed(4)} + time * ${SPOTLIGHT_LIGHT.raySpeed1.toFixed(4)} + 0.4);
    float r2 = 0.5 + 0.5 * sin(fanAngle * ${SPOTLIGHT_LIGHT.rayFreq2.toFixed(4)} + time * ${SPOTLIGHT_LIGHT.raySpeed2.toFixed(4)} + 2.1);
    float r3 = 0.5 + 0.5 * sin(fanAngle * ${SPOTLIGHT_LIGHT.rayFreq3.toFixed(4)} + time * ${SPOTLIGHT_LIGHT.raySpeed3.toFixed(4)} + 4.3);
    float rays = smoothstep(0.18, 0.88, r1 * 0.48 + r2 * 0.34 + r3 * 0.18);
    float rayContrast = ${SPOTLIGHT_LIGHT.rayMaxContrast.toFixed(4)} * (1.0 - smoothstep(${SPOTLIGHT_LIGHT.rayFadeStart.toFixed(4)}, ${SPOTLIGHT_LIGHT.rayFadeEnd.toFixed(4)}, along));
    float rayFactor = (1.0 - rayContrast) + rayContrast * (0.34 + 1.08 * rays);

    float softPool = clamp((outerScatter * 0.44 + coreBeam * 0.66) * rayFactor * intensityScale, 0.0, 1.0);
    float coreShaft = clamp(coreBeam * rayFactor * intensityScale, 0.0, 1.0);
    return vec4(softPool, coreShaft, outerScatter, along);
}

// 严格裁剪在光锥内的暖空气薄雾：仅在 outerMask > 0.03 时执行 3 次轻量 2D vnoise，暗部零计算。
float beamMist(vec2 uv, float aspect, float time, float mirror, float outerMask, float along) {
    if (outerMask <= 0.03) return 0.0;
    vec2 p = vec2(mix(uv.x, 1.0 - uv.x, mirror) * aspect, uv.y);
    float n1 = vnoise(p * 2.8 + vec2(time * 0.036, time * 0.055));
    float n2 = vnoise(p * 5.6 + vec2(-time * 0.024, time * 0.082) + vec2(7.3, 4.1));
    float n3 = vnoise(p * 10.5 + vec2(time * 0.048, time * 0.042) + vec2(19.1, 11.7));
    float raw = n1 * 0.50 + n2 * 0.33 + n3 * 0.17;
    return smoothstep(0.28, 0.82, raw) * smoothstep(0.03, 0.42, outerMask) * (1.0 - 0.38 * smoothstep(0.35, 1.15, along));
}

// 双景深浮尘粒子：2 层远景细密微尘 + 1 层近景稀疏柔和虚焦光斑，严格由光束掩膜控制显隐。
float dustMotes(vec2 uv, float aspect, float time, float mirror, float beamMask) {
    if (beamMask <= 0.04) return 0.0;
    vec2 p = vec2(mix(uv.x, 1.0 - uv.x, mirror) * aspect, uv.y);
    float glow = 0.0;
    for (int layer = 0; layer < 3; layer++) {
        bool nearBokeh = layer == 2;
        float scale = layer == 0 ? 22.0 : (layer == 1 ? 36.0 : 7.5);
        vec2 drift = layer == 0
            ? vec2(-0.012, 0.010)
            : (layer == 1 ? vec2(-0.008, -0.006) : vec2(-0.024, -0.015));
        vec2 gp = p * scale + drift * time * 1.35 + float(layer) * 19.3;
        vec2 cell = floor(gp);
        vec2 f = fract(gp);
        float rnd = hash21(cell + float(layer) * 71.0);
        float threshold = nearBokeh ? 0.78 : 0.62;
        if (rnd > threshold) {
            vec2 center = vec2(
                0.24 + 0.52 * hash21(cell + 11.3),
                0.24 + 0.52 * hash21(cell + 27.9)
            );
            float swirlAmp = nearBokeh ? 0.11 : 0.08;
            center += swirlAmp * vec2(sin(time * 0.42 + rnd * 12.0), cos(time * 0.36 + rnd * 9.0));
            float dist = length(f - center);
            float radius = nearBokeh
                ? 0.14 + 0.09 * hash21(cell + 43.1)
                : (layer == 0 ? 0.048 : 0.042);
            float speck = 1.0 - smoothstep(0.0, radius, dist);
            if (nearBokeh) speck = pow(speck, 1.65);
            float twinkle = 0.58 + 0.42 * sin(time * (0.65 + rnd) + rnd * 24.0);
            float weight = nearBokeh ? 0.24 : (layer == 0 ? 0.46 : 0.30);
            glow += speck * twinkle * weight;
        }
    }
    return glow * smoothstep(0.04, 0.45, beamMask);
}

void main() {
    vec2 uv = vec2(gl_FragCoord.x / uResolution.x, 1.0 - gl_FragCoord.y / uResolution.y);
    float aspect = uResolution.x / max(1.0, uResolution.y);

    if (uTransparent > 0.5) {
        // OBS 透明导出模式：输出合法预乘色（rgb <= alpha），不画不透明墙体。
        vec4 lightInfo = computeSpotlight(uv, uTime, uMirror, uAudio);
        float softPool = lightInfo.x;
        float coreShaft = lightInfo.y;
        float outerMask = lightInfo.z;
        float along = lightInfo.w;
        float mist = beamMist(uv, aspect, uTime, uMirror, outerMask, along);
        float dust = dustMotes(uv, aspect, uTime, uMirror, outerMask);
        float alpha = clamp(softPool * 0.24 + coreShaft * 0.14 + mist * 0.12 + dust * 0.42, 0.0, 0.58);
        vec3 beamColor = clamp(mix(uBeamWarm, uBeamCore, clamp(coreShaft * 0.65 + mist * 0.35, 0.0, 1.0)), 0.0, 1.0);
        fragColor = vec4(beamColor * alpha, alpha);
        return;
    }

    if (uDaylight > 0.5) {
        // 午后白纱帘窗光 + 封面提取柔雾：跳过夜间丁达尔光束计算，保持纸页纯净通透。
        vec2 dp = vec2(mix(uv.x, 1.0 - uv.x, uMirror), uv.y);

        vec3 paperTop = mix(vec3(0.935, 0.916, 0.886), uBeamCore, 0.08);
        vec3 paperBot = mix(vec3(0.886, 0.861, 0.828), uWallMid, 0.16);
        vec3 paper = mix(paperTop, paperBot, clamp(dp.x * 0.42 + dp.y * 0.58, 0.0, 1.0));

        float wC = (1.0 - smoothstep(0.0, 0.74, length((dp - vec2(0.22, 0.24)) / vec2(0.54, 0.58)))) * 0.24;
        float wA = (1.0 - smoothstep(0.0, 0.72, length((dp - vec2(0.62, 0.76)) / vec2(0.52, 0.60)))) * 0.28;
        float wB = (1.0 - smoothstep(0.0, 0.72, length((dp - vec2(0.80, 0.34)) / vec2(0.56, 0.68)))) * 0.34;
        paper = mix(paper, uMistC, wC);
        paper = mix(paper, uMistA, wA);
        paper = mix(paper, uMistB, wB);

        vec2 cuv = dp;
        float texAspect = max(0.01, uCurtainAspect);
        if (aspect > texAspect) {
            cuv.y = (cuv.y - 0.5) * (texAspect / max(0.01, aspect)) + 0.5;
        } else {
            cuv.x = (cuv.x - 0.5) * (aspect / texAspect) + 0.5;
        }
        cuv = cuv * 0.976 + 0.012;
        float breezePhase = uTime - ${SPOTLIGHT_LIGHT.swayRefTime.toFixed(4)};
        vec2 breeze = vec2(
            sin(breezePhase * 0.24 + cuv.y * 2.2) * 0.006 + cos(breezePhase * 0.13) * 0.0022,
            cos(breezePhase * 0.18 + cuv.x * 1.6) * 0.0018
        ) * (0.35 + 0.65 * cuv.y);

        vec3 curtainRgb = texture(uCurtainTex, clamp(cuv + breeze, 0.004, 0.996)).rgb;
        vec3 gobo = clamp((curtainRgb - 0.5) * 1.04 + 0.5, 0.0, 1.0);
        float curtainStrength = 0.60;
        vec3 color = paper * mix(vec3(1.0), gobo, curtainStrength);

        float swDist = length((dp - vec2(0.46, 0.42)) / vec2(0.68, 0.64));
        float swAlpha = swDist < 0.56
            ? mix(0.15, 0.04, swDist / 0.56)
            : mix(0.04, 0.0, smoothstep(0.56, 1.0, swDist));
        color = mix(color, vec3(0.968, 0.948, 0.916), clamp(swAlpha, 0.0, 0.15));

        float dayVigDist = length((uv - 0.5) * vec2(1.18, 1.26));
        color *= 1.0 - smoothstep(0.42, 1.04, dayVigDist) * 0.065;

        float dayDither = tpdfDither(gl_FragCoord.xy);
        fragColor = vec4(clamp(color + dayDither, 0.0, 1.0), 1.0);
        return;
    }

    // 深夜室内半掩房门暖光：完全保留卧室暗墙与暖光楔形反差，去掉室外聚光射线、薄雾与浮尘。
    vec2 dp = vec2(mix(uv.x, 1.0 - uv.x, uMirror), uv.y);
    vec2 nuv = dp;
    float nightTexAspect = max(0.01, uNightAspect);
    if (aspect > nightTexAspect) {
        nuv.y = (nuv.y - 0.5) * (nightTexAspect / max(0.01, aspect)) + 0.5;
    } else {
        nuv.x = (nuv.x - 0.5) * (aspect / nightTexAspect) + 0.5;
    }
    nuv = nuv * 0.986 + 0.007;

    vec3 color;
    if (uNightReady > 0.5) {
        vec3 centerRgb = texture(uNightTex, clamp(nuv, 0.004, 0.996)).rgb;
        const vec3 luma = vec3(0.299, 0.587, 0.114);
        float baseLum = dot(centerRgb, luma);
        // 暗部扩大采样半径以平滑色带，亮部门缝收缩半径以保留轮廓。
        float darkFactor = 1.0 - smoothstep(0.06, 0.42, baseLum);
        float r = mix(0.0015, 0.0095, darkFactor);
        vec2 diagonal = vec2(r, r * nightTexAspect);
        vec2 oppositeDiagonal = vec2(diagonal.x, -diagonal.y);
        vec3 wallRgb = centerRgb * 0.28 + 0.18 * (
            texture(uNightTex, clamp(nuv + diagonal, 0.004, 0.996)).rgb
            + texture(uNightTex, clamp(nuv - diagonal, 0.004, 0.996)).rgb
            + texture(uNightTex, clamp(nuv + oppositeDiagonal, 0.004, 0.996)).rgb
            + texture(uNightTex, clamp(nuv - oppositeDiagonal, 0.004, 0.996)).rgb
        );
        float litMask = smoothstep(0.08, 0.55, dot(wallRgb, luma));
        float breath = clamp(uAudio, 0.0, 1.0);
        float warmPulse = 1.0 + sin((uTime - ${SPOTLIGHT_LIGHT.swayRefTime.toFixed(4)}) * 0.28) * 0.014 + (breath - 0.20) * 0.045;
        color = wallRgb * mix(1.0, warmPulse, litMask);
    } else {
        float wedge = smoothstep(0.18, 0.92, dp.x) * smoothstep(0.10, 0.95, dp.y + dp.x * 0.45);
        color = mix(uWallShadow, mix(uWallMid, uBeamWarm, 0.42), wedge * 0.55);
    }

    float vigDist = length((uv - 0.5) * vec2(1.18, 1.26));
    float rightProtect = smoothstep(0.55, 0.98, dp.x) * smoothstep(0.15, 0.85, dp.y);
    color *= 1.0 - smoothstep(0.46, 1.05, vigDist) * 0.18 * (1.0 - 0.65 * rightProtect);

    // 静态抖动减轻 8-bit 暗部色带。
    float dither = tpdfDither(gl_FragCoord.xy);
    color = clamp(color + dither, 0.0, 1.0);

    fragColor = vec4(color, 1.0);
}
`;

function compileShader(gl, type, source) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        console.warn('[Libretto:WindowBackdrop] Shader compile error:', gl.getShaderInfoLog(shader));
        gl.deleteShader(shader);
        return null;
    }
    return shader;
}

function createProgram(gl) {
    const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
    if (!vs || !fs) {
        if (vs) gl.deleteShader(vs);
        if (fs) gl.deleteShader(fs);
        return null;
    }
    const program = gl.createProgram();
    if (!program) {
        gl.deleteShader(vs);
        gl.deleteShader(fs);
        return null;
    }
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        console.warn('[Libretto:WindowBackdrop] Program link error:', gl.getProgramInfoLog(program));
        gl.deleteProgram(program);
        return null;
    }
    return program;
}

let cachedCurtainImage = null;
let curtainImagePromise = null;
let cachedNightImage = null;
let nightImagePromise = null;

function loadCachedAssetImage(assetRelPath, getCache, setCache, getPending, setPending) {
    const cached = getCache();
    if (cached) return Promise.resolve(cached);
    const pending = getPending();
    if (pending) return pending;
    if (typeof Image === 'undefined') return Promise.resolve(null);
    let url;
    try {
        url = new URL(assetRelPath, import.meta.url).href;
    } catch {
        return Promise.resolve(null);
    }
    const promise = new Promise(resolve => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.decoding = 'async';
        img.onload = () => {
            img.onload = null;
            img.onerror = null;
            setCache(img);
            resolve(img);
        };
        img.onerror = () => {
            img.onload = null;
            img.onerror = null;
            setPending(null);
            resolve(null);
        };
        img.src = url;
    });
    setPending(promise);
    return promise;
}

/** 懒加载并模块级缓存「台本」日间白纱帘窗光贴图，失败时静默降级为纯纸底。 */
function loadDaylightCurtainImage() {
    return loadCachedAssetImage(
        './assets/daylightCurtain.webp',
        () => cachedCurtainImage,
        img => { cachedCurtainImage = img; },
        () => curtainImagePromise,
        p => { curtainImagePromise = p; },
    );
}

/** 懒加载并模块级缓存「台本」夜间半掩房门暖光贴图，失败时静默降级为渐变暗墙。 */
function loadNightDoorlightImage() {
    return loadCachedAssetImage(
        './assets/nightDoorlight.webp',
        () => cachedNightImage,
        img => { cachedNightImage = img; },
        () => nightImagePromise,
        p => { nightImagePromise = p; },
    );
}

/** 挂载全屏 WebGL2「台本」剧场聚光背景画布（WebGL2 不可用或编译失败时替换新画布降级到 2D Canvas）。 */
export function mountWindowBackdrop(root, ctx) {
    let canvas = document.createElement('canvas');
    canvas.className = 'libretto-window-backdrop';
    canvas.setAttribute('aria-hidden', 'true');
    root.prepend(canvas);

    const controller = new AbortController();
    const { signal } = controller;

    // 保留绘图缓冲，确保样式选择器缩略图（frozenPicture）与暂停截图不会读到被清空的空白帧。
    let gl = canvas.getContext('webgl2', {
        alpha: true,
        antialias: false,
        depth: false,
        stencil: false,
        preserveDrawingBuffer: true,
        powerPreference: 'default',
    });
    let program = gl ? createProgram(gl) : null;
    let vao = gl && program ? gl.createVertexArray() : null;
    let uniforms = null;
    let curtainTex = null;
    let curtainAspect = 16 / 9;
    let curtainUploaded = false;
    let curtainRequested = false;
    let nightTex = null;
    let nightAspect = 16 / 9;
    let nightUploaded = false;
    let nightRequested = false;
    let ctx2d = null;
    let width = 0;
    let height = 0;
    let renderScale = 1;
    let mirror = false;
    let palette = resolveRoomPalette(false);
    let transparent = !ctx.isPreview && Boolean(ctx.getSurface?.().transparent);
    let animated = false;
    let stopFrame = null;
    let contextLost = false;
    let clock = SPOTLIGHT_LIGHT.swayRefTime;
    let lastNow = 0;
    let smoothAudio = 0.20;

    const bindUniforms = () => {
        if (!gl || !program) return;
        uniforms = {
            uResolution: gl.getUniformLocation(program, 'uResolution'),
            uTime: gl.getUniformLocation(program, 'uTime'),
            uMirror: gl.getUniformLocation(program, 'uMirror'),
            uAudio: gl.getUniformLocation(program, 'uAudio'),
            uDaylight: gl.getUniformLocation(program, 'uDaylight'),
            uTransparent: gl.getUniformLocation(program, 'uTransparent'),
            uWallShadow: gl.getUniformLocation(program, 'uWallShadow'),
            uWallMid: gl.getUniformLocation(program, 'uWallMid'),
            uBeamWarm: gl.getUniformLocation(program, 'uBeamWarm'),
            uBeamCore: gl.getUniformLocation(program, 'uBeamCore'),
            uCurtainTex: gl.getUniformLocation(program, 'uCurtainTex'),
            uCurtainAspect: gl.getUniformLocation(program, 'uCurtainAspect'),
            uNightTex: gl.getUniformLocation(program, 'uNightTex'),
            uNightAspect: gl.getUniformLocation(program, 'uNightAspect'),
            uNightReady: gl.getUniformLocation(program, 'uNightReady'),
            uMistA: gl.getUniformLocation(program, 'uMistA'),
            uMistB: gl.getUniformLocation(program, 'uMistB'),
            uMistC: gl.getUniformLocation(program, 'uMistC'),
        };
    };

    const uploadCurtainTexture = img => {
        if (!gl || !curtainTex || !img || contextLost || gl.isContextLost()) return;
        if (img.naturalWidth > 0 && img.naturalHeight > 0) {
            curtainAspect = img.naturalWidth / img.naturalHeight;
        }
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, curtainTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        curtainUploaded = true;
    };

    const createCurtainResources = () => {
        if (!gl || !program) return;
        curtainUploaded = false;
        curtainTex = gl.createTexture();
        if (!curtainTex) return;
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, curtainTex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        if (cachedCurtainImage) {
            uploadCurtainTexture(cachedCurtainImage);
        } else {
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
        }
    };

    const uploadNightTexture = img => {
        if (!gl || !nightTex || !img || contextLost || gl.isContextLost()) return;
        if (img.naturalWidth > 0 && img.naturalHeight > 0) {
            nightAspect = img.naturalWidth / img.naturalHeight;
        }
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, nightTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        nightUploaded = true;
    };

    const createNightResources = () => {
        if (!gl || !program) return;
        nightUploaded = false;
        nightTex = gl.createTexture();
        if (!nightTex) return;
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, nightTex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        if (cachedNightImage) {
            uploadNightTexture(cachedNightImage);
        } else {
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([13, 15, 19, 255]));
        }
    };

    if (gl && program) {
        bindUniforms();
        createCurtainResources();
        createNightResources();
    } else {
        // 若已拿到 webgl2 上下文但着色器失败，先释放 GPU 上下文并替换新 canvas，才能成功申请 2D 上下文。
        if (gl) {
            if (!gl.isContextLost()) gl.getExtension('WEBGL_lose_context')?.loseContext();
            const fallbackCanvas = document.createElement('canvas');
            fallbackCanvas.className = 'libretto-window-backdrop';
            fallbackCanvas.setAttribute('aria-hidden', 'true');
            canvas.replaceWith(fallbackCanvas);
            canvas = fallbackCanvas;
        }
        gl = null;
        program = null;
        vao = null;
        ctx2d = canvas.getContext('2d');
    }

    const resize = () => {
        // 使用布局尺寸 clientWidth/clientHeight，避免受预览舞台 transform: scale 或 4K zoom 倍率影响。
        const cssW = Math.round(root.clientWidth || 0);
        const cssH = Math.round(root.clientHeight || 0);
        if (cssW <= 1 || cssH <= 1) return false;
        // 墙面柔光场景将上限控制在 1.5 DPR，兼顾细腻度与 60fps 帧预算。
        const dpr = Math.min(1.5, Math.max(0.5, (window.devicePixelRatio || 1) * renderScale));
        const nextW = Math.max(1, Math.round(cssW * dpr));
        const nextH = Math.max(1, Math.round(cssH * dpr));
        if (width !== nextW || height !== nextH) {
            width = nextW;
            height = nextH;
            canvas.width = nextW;
            canvas.height = nextH;
        }
        return true;
    };

    const drawFallback2D = () => {
        if (!ctx2d || width <= 0 || height <= 0) return;
        ctx2d.clearRect(0, 0, width, height);
        if (transparent) return;
        if (palette.isDaylight) {
            const paperGrad = ctx2d.createLinearGradient(0, 0, width * 0.45, height);
            paperGrad.addColorStop(0, '#efeae1');
            paperGrad.addColorStop(1, '#e3dbd0');
            ctx2d.fillStyle = paperGrad;
            ctx2d.fillRect(0, 0, width, height);
            if (cachedCurtainImage) {
                const iw = cachedCurtainImage.naturalWidth || 1280;
                const ih = cachedCurtainImage.naturalHeight || 720;
                const scale = Math.max(width / iw, height / ih);
                const dw = iw * scale;
                const dh = ih * scale;
                const dx = (width - dw) * 0.5;
                const dy = (height - dh) * 0.5;
                ctx2d.save();
                ctx2d.globalCompositeOperation = 'multiply';
                ctx2d.globalAlpha = 0.60;
                if (mirror) {
                    ctx2d.translate(width, 0);
                    ctx2d.scale(-1, 1);
                }
                ctx2d.drawImage(cachedCurtainImage, dx, dy, dw, dh);
                ctx2d.restore();
            }
            return;
        }
        ctx2d.fillStyle = palette.bgCss;
        ctx2d.fillRect(0, 0, width, height);
        if (cachedNightImage) {
            const iw = cachedNightImage.naturalWidth || 1280;
            const ih = cachedNightImage.naturalHeight || 720;
            const scale = Math.max(width / iw, height / ih);
            const dw = iw * scale;
            const dh = ih * scale;
            const dx = (width - dw) * 0.5;
            const dy = (height - dh) * 0.5;
            ctx2d.save();
            if (mirror) {
                ctx2d.translate(width, 0);
                ctx2d.scale(-1, 1);
            }
            ctx2d.drawImage(cachedNightImage, dx, dy, dw, dh);
            ctx2d.restore();
            return;
        }

        const ox = (mirror ? 1 - SPOTLIGHT_LIGHT.originX : SPOTLIGHT_LIGHT.originX) * width;
        const oy = SPOTLIGHT_LIGHT.originY * height;
        const reach = Math.hypot(width, height) * 1.15;
        const beamAngle = mirror ? SPOTLIGHT_LIGHT.baseAngleRad : Math.PI - SPOTLIGHT_LIGHT.baseAngleRad;
        ctx2d.save();
        ctx2d.translate(ox, oy);
        ctx2d.rotate(beamAngle);
        ctx2d.scale(1.0, 0.42);
        const cone = ctx2d.createRadialGradient(0, 0, 0, 0, 0, reach);
        cone.addColorStop(0, palette.accentCss);
        cone.addColorStop(0.55, palette.haloInnerCss);
        cone.addColorStop(1, 'transparent');
        ctx2d.fillStyle = cone;
        ctx2d.fillRect(-reach, -reach, reach * 2, reach * 2);
        ctx2d.restore();
    };

    const drawGl = () => {
        if (!gl || !program || !uniforms || contextLost || width <= 0 || height <= 0) return;
        gl.viewport(0, 0, width, height);
        gl.useProgram(program);
        gl.bindVertexArray(vao);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, curtainTex);
        gl.uniform1i(uniforms.uCurtainTex, 0);
        gl.uniform1f(uniforms.uCurtainAspect, curtainAspect);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, nightTex);
        gl.uniform1i(uniforms.uNightTex, 1);
        gl.uniform1f(uniforms.uNightAspect, nightAspect);
        gl.uniform1f(uniforms.uNightReady, nightUploaded ? 1 : 0);
        gl.uniform2f(uniforms.uResolution, width, height);
        gl.uniform1f(uniforms.uTime, clock);
        gl.uniform1f(uniforms.uMirror, mirror ? 1 : 0);
        gl.uniform1f(uniforms.uAudio, smoothAudio);
        gl.uniform1f(uniforms.uDaylight, palette.isDaylight ? 1 : 0);
        gl.uniform1f(uniforms.uTransparent, transparent ? 1 : 0);
        gl.uniform3fv(uniforms.uWallShadow, palette.wallShadow);
        gl.uniform3fv(uniforms.uWallMid, palette.wallMid);
        gl.uniform3fv(uniforms.uBeamWarm, palette.beamWarm);
        gl.uniform3fv(uniforms.uBeamCore, palette.beamCore);
        gl.uniform3fv(uniforms.uMistA, palette.mistA);
        gl.uniform3fv(uniforms.uMistB, palette.mistB);
        gl.uniform3fv(uniforms.uMistC, palette.mistC);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    const paintOnce = () => {
        if (!resize()) return;
        if (gl) drawGl();
        else drawFallback2D();
    };

    const ensureCurtainLoaded = () => {
        if (!palette.isDaylight || transparent) return;
        if (cachedCurtainImage) {
            if (!curtainUploaded) uploadCurtainTexture(cachedCurtainImage);
            return;
        }
        if (curtainRequested) return;
        curtainRequested = true;
        void loadDaylightCurtainImage().then(img => {
            if (signal.aborted) return;
            if (!img) {
                curtainRequested = false;
                return;
            }
            uploadCurtainTexture(img);
            if (palette.isDaylight && !transparent) paintOnce();
        });
    };

    const ensureNightLoaded = () => {
        if (palette.isDaylight || transparent) return;
        if (cachedNightImage) {
            if (!nightUploaded) uploadNightTexture(cachedNightImage);
            return;
        }
        if (nightRequested) return;
        nightRequested = true;
        void loadNightDoorlightImage().then(img => {
            if (signal.aborted) return;
            if (!img) {
                nightRequested = false;
                return;
            }
            uploadNightTexture(img);
            if (!palette.isDaylight && !transparent) paintOnce();
        });
    };

    const tick = now => {
        if (!gl || !program || contextLost) {
            stopLoop();
            return;
        }
        const dt = lastNow ? Math.min(0.05, Math.max(0, (now - lastNow) / 1000)) : 0.016;
        lastNow = now;
        clock += dt;
        const targetAudio = ctx.staticMode || ctx.isPreview ? 0.20 : Math.min(1, Math.max(0, ctx.audio.getPower()));
        smoothAudio += (targetAudio - smoothAudio) * (1 - Math.exp(-dt * 2.6));
        drawGl();
    };

    const stopLoop = () => {
        stopFrame?.();
        stopFrame = null;
        lastNow = 0;
    };

    const startLoop = () => {
        // 2D 降级是静态渐变，不空转 60fps 帧循环。
        if (stopFrame || !animated || contextLost || !gl || !program) return;
        lastNow = 0;
        stopFrame = ctx.onFrame(tick);
    };

    if (gl) {
        canvas.addEventListener('webglcontextlost', event => {
            event.preventDefault();
            contextLost = true;
            stopLoop();
        }, { signal });

        canvas.addEventListener('webglcontextrestored', () => {
            contextLost = false;
            if (gl) {
                program = createProgram(gl);
                vao = program ? gl.createVertexArray() : null;
                uniforms = null;
                curtainTex = null;
                curtainUploaded = false;
                nightTex = null;
                nightUploaded = false;
                if (program) {
                    bindUniforms();
                    createCurtainResources();
                    createNightResources();
                }
            }
            if (program) {
                paintOnce();
                if (animated) startLoop();
            } else {
                stopLoop();
            }
        }, { signal });
    }

    return {
        node: canvas,
        sync(nextPalette, nextMirror, nextAnimated, nextRenderScale, nextTransparent) {
            palette = nextPalette;
            mirror = Boolean(nextMirror);
            renderScale = Number.isFinite(nextRenderScale) && nextRenderScale > 0 ? nextRenderScale : 1;
            transparent = Boolean(nextTransparent);
            ensureCurtainLoaded();
            ensureNightLoaded();
            animated = Boolean(nextAnimated) && !ctx.staticMode && !ctx.isPreview && Boolean(gl && program);
            if (!animated) {
                stopLoop();
                if (ctx.staticMode || ctx.isPreview) clock = SPOTLIGHT_LIGHT.swayRefTime;
                smoothAudio = 0.20;
                paintOnce();
                return;
            }
            paintOnce();
            startLoop();
        },
        resize: paintOnce,
        getClock: () => clock,
        getAudioBreath: () => smoothAudio,
        destroy() {
            stopLoop();
            controller.abort();
            if (gl) {
                if (!gl.isContextLost()) {
                    if (curtainTex) gl.deleteTexture(curtainTex);
                    if (nightTex) gl.deleteTexture(nightTex);
                    if (vao) gl.deleteVertexArray(vao);
                    if (program) gl.deleteProgram(program);
                    gl.getExtension('WEBGL_lose_context')?.loseContext();
                }
            }
            gl = null;
            program = null;
            curtainTex = null;
            nightTex = null;
            vao = null;
            ctx2d = null;
            canvas.remove();
        },
    };
}

/**
 * 封面世界坐标同源受光覆盖层：用与墙面一致的剧场聚光束数学模型在封面上投射平滑方向暖光晕与柔和暗影，
 * 零额外 WebGL 上下文，拖拽封面或缩放窗口时实时贴合墙面光影。
 */
export function mountCoverLightOverlay(frame, root) {
    const canvas = document.createElement('canvas');
    canvas.className = 'libretto-cover-light';
    canvas.setAttribute('aria-hidden', 'true');
    const GRID = 64;
    canvas.width = GRID;
    canvas.height = GRID;
    frame.append(canvas);

    const ctx2d = canvas.getContext('2d');
    const imageData = ctx2d ? ctx2d.createImageData(GRID, GRID) : null;

    let palette = resolveRoomPalette(false);
    let mirror = false;
    let bounds = null;

    const measure = () => {
        const rootRect = root.getBoundingClientRect();
        const frameRect = frame.getBoundingClientRect();
        if (rootRect.width <= 1 || rootRect.height <= 1 || frameRect.width <= 1 || frameRect.height <= 1) {
            return false;
        }
        bounds = {
            u0: (frameRect.left - rootRect.left) / rootRect.width,
            v0: (frameRect.top - rootRect.top) / rootRect.height,
            uSpan: frameRect.width / rootRect.width,
            vSpan: frameRect.height / rootRect.height,
        };
        return true;
    };

    const paint = (time = 4.2, audioBreath = 0.2) => {
        if (!ctx2d || !imageData) return;
        if (!bounds && !measure()) return;
        const { u0, v0, uSpan, vSpan } = bounds;

        const data = imageData.data;
        const tint = palette.coverLightTint;
        const tintR = Math.round(tint[0] * 255);
        const tintG = Math.round(tint[1] * 255);
        const tintB = Math.round(tint[2] * 255);
        const shadowStrength = palette.coverShadowStrength;
        const lightStrength = palette.coverLightStrength;

        const sample = createSpotlightSampler(time, mirror, audioBreath);
        const neutralPivot = 0.26;
        let idx = 0;
        for (let y = 0; y < GRID; y++) {
            const v = v0 + ((y + 0.5) / GRID) * vSpan;
            for (let x = 0; x < GRID; x++) {
                const u = u0 + ((x + 0.5) / GRID) * uSpan;
                const light = sample(u, v);
                // 背光区施加柔和冷暗影，受光区叠加平滑方向暖光晕。
                if (light < neutralPivot) {
                    const shade = (neutralPivot - light) / neutralPivot;
                    data[idx] = 10;
                    data[idx + 1] = 14;
                    data[idx + 2] = 22;
                    data[idx + 3] = Math.round(shade * shadowStrength * 255);
                } else {
                    const glow = Math.min(1, (light - neutralPivot) / 0.56);
                    data[idx] = tintR;
                    data[idx + 1] = tintG;
                    data[idx + 2] = tintB;
                    data[idx + 3] = Math.round(glow * lightStrength * 255);
                }
                idx += 4;
            }
        }
        ctx2d.putImageData(imageData, 0, 0);
    };

    return {
        node: canvas,
        measure,
        sync(nextPalette, nextMirror, time, audioBreath) {
            palette = nextPalette;
            mirror = Boolean(nextMirror);
            paint(time, audioBreath);
        },
        paint,
        destroy() {
            bounds = null;
            canvas.remove();
        },
    };
}
