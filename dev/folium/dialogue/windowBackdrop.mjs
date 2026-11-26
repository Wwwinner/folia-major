// 「台本」剧场聚光全屏 WebGL2 灰泥墙面与丁达尔聚光束、空气薄雾、双景深浮尘及封面世界坐标同源受光覆盖层。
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

// 静态灰泥高度场与凹凸法线预烘焙着色器（仅在尺寸或上下文恢复时执行一次，热路径帧循环零噪声计算）。
const BAKE_FRAGMENT_SHADER = `#version 300 es
precision highp float;

uniform vec2 uBakeResolution;
out vec4 fragColor;

${NOISE_COMMON_GLSL}

float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
    for (int i = 0; i < 4; i++) {
        v += a * vnoise(p);
        p = rot * p * 2.04 + vec2(13.7, 9.2);
        a *= 0.5;
    }
    return v;
}

// 三尺度灰泥/矿石墙面高度场：大面积抹灰起伏 + 中频矿石肌理 + 高频细砂颗粒。
float plasterHeight(vec2 uv, float aspect) {
    vec2 q = vec2(uv.x * aspect, uv.y);
    float broad = fbm(q * 3.4);
    float stucco = fbm(q * 19.0 + vec2(4.1, 2.3));
    float fine = vnoise(q * 145.0) * 0.55 + vnoise(q * 310.0) * 0.45;
    return broad * 0.48 + stucco * 0.34 + fine * 0.18;
}

void main() {
    vec2 uv = vec2(gl_FragCoord.x / uBakeResolution.x, 1.0 - gl_FragCoord.y / uBakeResolution.y);
    float aspect = uBakeResolution.x / max(1.0, uBakeResolution.y);
    float eps = 1.6 / max(uBakeResolution.x, uBakeResolution.y);
    float hC = plasterHeight(uv, aspect);
    float hX = plasterHeight(uv + vec2(eps, 0.0), aspect);
    float hY = plasterHeight(uv + vec2(0.0, eps), aspect);
    vec3 normal = normalize(vec3((hC - hX) * 5.2, (hC - hY) * 5.2, 1.0));
    fragColor = vec4(hC, normal.x * 0.5 + 0.5, normal.y * 0.5 + 0.5, 1.0);
}
`;

const FRAGMENT_SHADER = `#version 300 es
precision highp float;

uniform vec2 uResolution;
uniform float uTime;
uniform float uMirror;
uniform float uAudio;
uniform float uFoliage;
uniform float uDaylight;
uniform float uTransparent;
uniform vec3 uWallShadow;
uniform vec3 uWallMid;
uniform vec3 uBeamWarm;
uniform vec3 uBeamCore;
uniform sampler2D uPlasterTex;

out vec4 fragColor;

${NOISE_COMMON_GLSL}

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

// 有机尖叶距离场：两端收尖，避免离散椭圆感。
float pointedLeaf(vec2 p, vec2 center, float angle, float len, float halfW) {
    float ca = cos(angle);
    float sa = sin(angle);
    vec2 d = p - center;
    vec2 rd = vec2(d.x * ca - d.y * sa, d.x * sa + d.y * ca);
    float nx = rd.x / len;
    float profile = max(0.18, 1.0 - 0.72 * nx * nx);
    float ny = rd.y / (halfW * profile);
    return length(vec2(nx, ny));
}

float sdSegment(vec2 p, vec2 a, vec2 b) {
    vec2 pa = p - a;
    vec2 ba = b - a;
    float h = clamp(dot(pa, ba) / max(1e-5, dot(ba, ba)), 0.0, 1.0);
    return length(pa - ba * h);
}

// 左下角柔和虚焦植物枝叶暗影（极慢风晃，镜像时自动切至右下角）。
float foliageSilhouette(vec2 uv, float aspect, float time, float mirror) {
    vec2 p = vec2(mix(uv.x, 1.0 - uv.x, mirror), uv.y);
    vec2 q = vec2(p.x * aspect, p.y - 1.02);
    if (q.x > 0.45 || p.y < 0.50) return 0.0;
    float sway = sin(time * 0.38) * 0.010 + cos(time * 0.24) * 0.006;
    float shadow = 0.0;

    // 两条柔和弯曲主枝干从左下角自然探出
    vec2 rootA = vec2(-0.02, 0.04);
    vec2 tipA = vec2(0.19 + sway, -0.26 + sway * 0.4);
    vec2 tipB = vec2(0.11 + sway * 0.8, -0.35 + sway * 0.3);
    shadow = max(shadow, (1.0 - smoothstep(0.004, 0.024, sdSegment(q, rootA, tipA))) * 0.85);
    shadow = max(shadow, (1.0 - smoothstep(0.004, 0.020, sdSegment(q, vec2(-0.01, -0.04), tipB))) * 0.80);

    // 沿枝干交错伸展的 8 片柔焦尖叶
    vec4 leaves[8] = vec4[8](
        vec4(0.05, -0.10, 0.082, 0.028),
        vec4(0.11, -0.16, 0.095, 0.032),
        vec4(0.18, -0.22, 0.085, 0.028),
        vec4(0.24, -0.16, 0.078, 0.025),
        vec4(0.04, -0.22, 0.088, 0.030),
        vec4(0.10, -0.30, 0.082, 0.028),
        vec4(0.16, -0.34, 0.072, 0.024),
        vec4(0.14, -0.06, 0.092, 0.031)
    );
    float angles[8] = float[8](-0.68, -0.45, -0.32, -0.88, -0.22, -0.52, -0.28, -1.05);
    for (int i = 0; i < 8; i++) {
        vec2 center = leaves[i].xy + vec2(sway * (0.55 + float(i) * 0.10), sway * 0.25);
        float d = pointedLeaf(q, center, angles[i] + sway * 1.1, leaves[i].z, leaves[i].w);
        shadow = max(shadow, 1.0 - smoothstep(0.28, 1.58, d));
    }
    return clamp(shadow, 0.0, 1.0);
}

void main() {
    vec2 uv = vec2(gl_FragCoord.x / uResolution.x, 1.0 - gl_FragCoord.y / uResolution.y);
    float aspect = uResolution.x / max(1.0, uResolution.y);

    float angle = spotlightAngle(uTime);
    vec4 lightInfo = computeSpotlight(uv, uTime, uMirror, uAudio);
    float softPool = lightInfo.x;
    float coreShaft = lightInfo.y;
    float outerMask = lightInfo.z;
    float along = lightInfo.w;
    float mist = beamMist(uv, aspect, uTime, uMirror, outerMask, along);
    float dust = dustMotes(uv, aspect, uTime, uMirror, outerMask);

    if (uTransparent > 0.5) {
        // OBS 透明导出模式：输出合法预乘色（rgb <= alpha），不画不透明墙体。
        float alpha = clamp(softPool * 0.24 + coreShaft * 0.14 + mist * 0.12 + dust * 0.42, 0.0, 0.58);
        vec3 beamColor = clamp(mix(uBeamWarm, uBeamCore, clamp(coreShaft * 0.65 + mist * 0.35, 0.0, 1.0)), 0.0, 1.0);
        fragColor = vec4(beamColor * alpha, alpha);
        return;
    }

    // 从预烘焙灰泥纹理单次采样高度与凹凸法线（掠射暖光激发受光带的微浮雕凹凸肌理）
    vec3 plasterSample = texture(uPlasterTex, gl_FragCoord.xy / uResolution).rgb;
    float hC = plasterSample.r;
    vec2 nXY = plasterSample.gb * 2.0 - 1.0;
    vec3 normal = normalize(vec3(nXY, sqrt(max(0.05, 1.0 - dot(nXY, nXY)))));
    float dirSign = mix(1.0, -1.0, uMirror);
    vec3 lightDir = normalize(vec3(cos(angle) * dirSign, -sin(angle), 0.44));
    float ndotl = clamp(dot(normal, lightDir), 0.0, 1.0);
    float microRelief = (ndotl - 0.46) * (0.24 + 0.76 * softPool);

    // 墙面暗部渐变与空间暗角
    float roomGrad = smoothstep(0.0, 1.0, 1.0 - length((uv - vec2(mix(0.66, 0.34, uMirror), 0.36)) * vec2(0.88, 1.12)));
    vec3 baseWall = mix(uWallShadow, uWallMid, roomGrad * 0.72 + hC * 0.22);
    float sourceProximity = 1.0 - smoothstep(0.04, 1.12, length(vec2(mix(uv.x, 1.0 - uv.x, uMirror) - 1.04, uv.y + 0.04)));

    vec3 color;
    if (uDaylight > 0.5) {
        // 日间暖白灰泥墙：暗影略偏凉灰，聚光带明亮温润。
        vec3 litWall = mix(uWallMid, uBeamCore, 0.56) + vec3(microRelief * 0.08);
        color = mix(baseWall * 0.86, litWall, clamp(softPool * 0.92, 0.0, 1.0));
        color += uBeamCore * (coreShaft * 0.16 + mist * 0.08 + dust * 0.18);
    } else {
        // 深夜剧场聚光墙面：冷靛灰暗墙 + 琥珀核心光柱与丁达尔薄雾（压住高光漂白）。
        vec3 warmTone = mix(uBeamWarm, uBeamCore, clamp(coreShaft * 0.58 + sourceProximity * 0.38, 0.0, 1.0));
        vec3 litPlaster = baseWall * 0.38 + warmTone * (0.28 + 0.38 * sourceProximity) + warmTone * microRelief * 0.26;
        color = mix(baseWall + vec3(microRelief * 0.025), litPlaster, clamp(softPool * 0.95, 0.0, 1.0));
        color += warmTone * (coreShaft * 0.14 * (0.50 + 0.50 * sourceProximity) + mist * 0.095 + dust * 0.46);
    }

    // 柔和四周剧场暗角（保护灯口处聚光高光不被压暗，强化其余暗角立体反差）
    float vigDist = length((uv - 0.5) * vec2(1.18, 1.26));
    float vigStrength = (uDaylight > 0.5 ? 0.14 : 0.48) * (1.0 - 0.62 * outerMask * sourceProximity);
    float vignette = 1.0 - smoothstep(0.42, 1.02, vigDist) * vigStrength;
    color *= vignette;

    // 左下虚焦植物前景暗影
    if (uFoliage > 0.5) {
        float leaf = foliageSilhouette(uv, aspect, uTime, uMirror);
        float leafStrength = uDaylight > 0.5 ? 0.22 : 0.62;
        color *= 1.0 - leaf * leafStrength;
    }

    // 极轻胶片抖动防止 8-bit 暗部色带（banding）
    float dither = (hash21(gl_FragCoord.xy + fract(uTime) * 17.0) - 0.5) / 255.0;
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
        console.warn('[Dialogue:WindowBackdrop] Shader compile error:', gl.getShaderInfoLog(shader));
        gl.deleteShader(shader);
        return null;
    }
    return shader;
}

function createProgram(gl, fragmentSource = FRAGMENT_SHADER) {
    const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, fragmentSource);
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
        console.warn('[Dialogue:WindowBackdrop] Program link error:', gl.getProgramInfoLog(program));
        gl.deleteProgram(program);
        return null;
    }
    return program;
}

/** 挂载全屏 WebGL2「台本」剧场聚光背景画布（WebGL2 不可用或编译失败时替换新画布降级到 2D Canvas）。 */
export function mountWindowBackdrop(root, ctx) {
    let canvas = document.createElement('canvas');
    canvas.className = 'dialogue-window-backdrop';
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
    let program = gl ? createProgram(gl, FRAGMENT_SHADER) : null;
    let vao = gl && program ? gl.createVertexArray() : null;
    let uniforms = null;
    let bakeProgram = null;
    let bakeResolutionLoc = null;
    let plasterTex = null;
    let plasterFbo = null;
    let bakedW = 0;
    let bakedH = 0;
    let ctx2d = null;

    const bindUniforms = () => {
        if (!gl || !program) return;
        uniforms = {
            uResolution: gl.getUniformLocation(program, 'uResolution'),
            uTime: gl.getUniformLocation(program, 'uTime'),
            uMirror: gl.getUniformLocation(program, 'uMirror'),
            uAudio: gl.getUniformLocation(program, 'uAudio'),
            uFoliage: gl.getUniformLocation(program, 'uFoliage'),
            uDaylight: gl.getUniformLocation(program, 'uDaylight'),
            uTransparent: gl.getUniformLocation(program, 'uTransparent'),
            uWallShadow: gl.getUniformLocation(program, 'uWallShadow'),
            uWallMid: gl.getUniformLocation(program, 'uWallMid'),
            uBeamWarm: gl.getUniformLocation(program, 'uBeamWarm'),
            uBeamCore: gl.getUniformLocation(program, 'uBeamCore'),
            uPlasterTex: gl.getUniformLocation(program, 'uPlasterTex'),
        };
    };

    const createPlasterResources = () => {
        if (!gl || !program) return;
        bakedW = 0;
        bakedH = 0;
        plasterTex = gl.createTexture();
        if (!plasterTex) return;
        gl.bindTexture(gl.TEXTURE_2D, plasterTex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        // 先放入 1×1 中性平法线纹理，确保即便 FBO 在异常驱动下失败也能安全采样。
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([128, 128, 128, 255]));
        bakeProgram = createProgram(gl, BAKE_FRAGMENT_SHADER);
        bakeResolutionLoc = bakeProgram ? gl.getUniformLocation(bakeProgram, 'uBakeResolution') : null;
        plasterFbo = bakeProgram ? gl.createFramebuffer() : null;
    };

    const ensurePlasterBaked = () => {
        if (!gl || !bakeProgram || !plasterTex || !plasterFbo || width <= 0 || height <= 0) return;
        const targetW = Math.max(1, Math.min(width, 1024));
        const targetH = Math.max(1, Math.round(targetW * (height / Math.max(1, width))));
        if (bakedW === targetW && bakedH === targetH) return;
        bakedW = targetW;
        bakedH = targetH;

        gl.bindTexture(gl.TEXTURE_2D, plasterTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, targetW, targetH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, plasterFbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, plasterTex, 0);
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            gl.deleteFramebuffer(plasterFbo);
            plasterFbo = null;
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([128, 128, 128, 255]));
            return;
        }
        gl.viewport(0, 0, targetW, targetH);
        gl.useProgram(bakeProgram);
        gl.bindVertexArray(vao);
        gl.uniform2f(bakeResolutionLoc, targetW, targetH);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    };

    if (gl && program) {
        bindUniforms();
        createPlasterResources();
    } else {
        // 若已拿到 webgl2 上下文但着色器失败，先释放 GPU 上下文并替换新 canvas，才能成功申请 2D 上下文。
        if (gl) {
            if (!gl.isContextLost()) gl.getExtension('WEBGL_lose_context')?.loseContext();
            const fallbackCanvas = document.createElement('canvas');
            fallbackCanvas.className = 'dialogue-window-backdrop';
            fallbackCanvas.setAttribute('aria-hidden', 'true');
            canvas.replaceWith(fallbackCanvas);
            canvas = fallbackCanvas;
        }
        gl = null;
        program = null;
        vao = null;
        ctx2d = canvas.getContext('2d');
    }

    let width = 0;
    let height = 0;
    let renderScale = 1;
    let mirror = false;
    let foliage = false;
    let palette = resolveRoomPalette('warmRoom', {});
    let transparent = !ctx.isPreview && Boolean(ctx.getSurface?.().transparent);
    let animated = false;
    let stopFrame = null;
    let contextLost = false;
    let clock = SPOTLIGHT_LIGHT.swayRefTime;
    let lastNow = 0;
    let smoothAudio = 0.20;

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
        ctx2d.fillStyle = palette.bgCss;
        ctx2d.fillRect(0, 0, width, height);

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
        ensurePlasterBaked();
        gl.viewport(0, 0, width, height);
        gl.useProgram(program);
        gl.bindVertexArray(vao);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, plasterTex);
        gl.uniform1i(uniforms.uPlasterTex, 0);
        gl.uniform2f(uniforms.uResolution, width, height);
        gl.uniform1f(uniforms.uTime, clock);
        gl.uniform1f(uniforms.uMirror, mirror ? 1 : 0);
        gl.uniform1f(uniforms.uAudio, smoothAudio);
        gl.uniform1f(uniforms.uFoliage, foliage ? 1 : 0);
        gl.uniform1f(uniforms.uDaylight, palette.isDaylight ? 1 : 0);
        gl.uniform1f(uniforms.uTransparent, transparent ? 1 : 0);
        gl.uniform3fv(uniforms.uWallShadow, palette.wallShadow);
        gl.uniform3fv(uniforms.uWallMid, palette.wallMid);
        gl.uniform3fv(uniforms.uBeamWarm, palette.beamWarm);
        gl.uniform3fv(uniforms.uBeamCore, palette.beamCore);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    const paintOnce = () => {
        if (!resize()) return;
        if (gl) drawGl();
        else drawFallback2D();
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
                program = createProgram(gl, FRAGMENT_SHADER);
                vao = program ? gl.createVertexArray() : null;
                uniforms = null;
                bakeProgram = null;
                bakeResolutionLoc = null;
                plasterTex = null;
                plasterFbo = null;
                if (program) {
                    bindUniforms();
                    createPlasterResources();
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
        sync(nextPalette, nextMirror, nextFoliage, nextAnimated, nextRenderScale, nextTransparent) {
            palette = nextPalette;
            mirror = Boolean(nextMirror);
            foliage = Boolean(nextFoliage);
            renderScale = Number.isFinite(nextRenderScale) && nextRenderScale > 0 ? nextRenderScale : 1;
            transparent = Boolean(nextTransparent);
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
                    if (plasterFbo) gl.deleteFramebuffer(plasterFbo);
                    if (plasterTex) gl.deleteTexture(plasterTex);
                    if (bakeProgram) gl.deleteProgram(bakeProgram);
                    if (vao) gl.deleteVertexArray(vao);
                    if (program) gl.deleteProgram(program);
                    gl.getExtension('WEBGL_lose_context')?.loseContext();
                }
            }
            gl = null;
            program = null;
            bakeProgram = null;
            bakeResolutionLoc = null;
            plasterTex = null;
            plasterFbo = null;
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
    canvas.className = 'dialogue-cover-light';
    canvas.setAttribute('aria-hidden', 'true');
    const GRID = 64;
    canvas.width = GRID;
    canvas.height = GRID;
    frame.append(canvas);

    const ctx2d = canvas.getContext('2d');
    const imageData = ctx2d ? ctx2d.createImageData(GRID, GRID) : null;

    let palette = resolveRoomPalette('warmRoom', {});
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
