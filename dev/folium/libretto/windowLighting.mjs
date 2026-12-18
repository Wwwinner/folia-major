// 「台本」剧场聚光束共用光学常数、配色解析与封面同源 2D 光照采样。
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const clamp01 = value => clamp(value, 0, 1);
const smoothstep = (edge0, edge1, x) => {
    const t = clamp01((x - edge0) / (edge1 - edge0 || 1e-6));
    return t * t * (3 - 2 * t);
};

// 墙面 WebGL2 着色器与封面 2D 受光层共用同一组剧场聚光束几何常数，确保光锥与丁达尔射线无缝对齐。
export const SPOTLIGHT_LIGHT = Object.freeze({
    originX: 1.06,
    originY: -0.06,
    baseAngleRad: 0.697, // ~40° UV 倾角：右上留白 -> 擦过封面左上缘 -> 柔和落入左中 50% 台词区
    swayRefTime: 4.2,    // 静止/预览参考时间戳，使冻结帧位于标准 0.697 rad 轴线
    swayFreqA: 0.241,    // 主摆动周期 ~26.1s
    swayAmpA: 0.028,     // ~1.60°
    swayFreqB: 0.110,    // 次非谐波周期 ~57.1s
    swayAmpB: 0.014,     // ~0.80°（总偏摆约 ±2.4°）
    coreBaseHalfWidth: 0.046,
    coreSpread: 0.175,
    outerBaseHalfWidth: 0.118,
    outerSpread: 0.325,
    audioIntensityBoost: 0.12, // 人声呼吸核心亮度上限 +12%
    audioWidthBoost: 0.04,     // 人声呼吸光锥宽度上限 +4%
    rayFreq1: 19.0,
    raySpeed1: 0.523,    // 射线丝 1 周期 ~12s
    rayFreq2: 33.0,
    raySpeed2: -0.349,   // 射线丝 2 周期 ~18s（反向缓漂）
    rayFreq3: 54.0,
    raySpeed3: 0.251,    // 射线丝 3 周期 ~25s
    rayFadeStart: 0.16,
    rayFadeEnd: 0.62,    // 进入 along > 0.55 台词区后融成柔光，杜绝字幕闪烁
    rayMaxContrast: 0.72,
});

const mixRgb = (a, b, t) => [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
];

const rgbToCss = (rgb, alpha = 1) => {
    const r = Math.round(clamp01(rgb[0]) * 255);
    const g = Math.round(clamp01(rgb[1]) * 255);
    const b = Math.round(clamp01(rgb[2]) * 255);
    return alpha >= 0.999 ? `rgb(${r} ${g} ${b})` : `rgb(${r} ${g} ${b} / ${alpha.toFixed(3)})`;
};

const luminance = rgb => 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];

const DEFAULT_DAYLIGHT_MIST = Object.freeze({
    mistA: [0.906, 0.884, 0.854],
    mistB: [0.896, 0.876, 0.848],
    mistC: [0.922, 0.902, 0.874],
});
const DEFAULT_DAYLIGHT_COVER_SHADOW_CSS = 'rgb(52 44 36 / .18)';
const PAPER_TINT_RGB = [236 / 255, 229 / 255, 219 / 255];
const CHARCOAL_INK_RGB = [38 / 255, 34 / 255, 38 / 255];

/** 由封面左右半区主色（归一化 RGB）推导日间柔雾三色、墨色点缀与方向投影色。 */
export function deriveCoverAtmosphere(leftRgb, rightRgb) {
    const left = [clamp01(leftRgb?.[0] ?? 0.5), clamp01(leftRgb?.[1] ?? 0.5), clamp01(leftRgb?.[2] ?? 0.5)];
    const right = [clamp01(rightRgb?.[0] ?? left[0]), clamp01(rightRgb?.[1] ?? left[1]), clamp01(rightRgb?.[2] ?? left[2])];
    const toPastel = (rgb, mixPaper) => mixRgb(rgb, PAPER_TINT_RGB, mixPaper);
    const toInkAccent = rgb => {
        const luma = 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2];
        const muted = mixRgb(rgb, [luma, luma, luma], 0.36);
        let ink = mixRgb(muted, CHARCOAL_INK_RGB, 0.52);
        const inkLuma = luminance(ink);
        if (inkLuma > 0.42) {
            const scale = 0.42 / inkLuma;
            ink = [clamp01(ink[0] * scale), clamp01(ink[1] * scale), clamp01(ink[2] * scale)];
        }
        return ink;
    };
    const mid = [(left[0] + right[0]) * 0.5, (left[1] + right[1]) * 0.5, (left[2] + right[2]) * 0.5];
    return {
        mistA: toPastel(left, 0.56),
        mistB: toPastel(right, 0.58),
        mistC: toPastel(mid, 0.70),
        inkAccent: toInkAccent(left),
        coverShadow: toInkAccent(right),
    };
}

/** 从 RGBA 像素缓冲区分别加权提取封面左右半区主色并生成日间氛围色组。 */
export function extractCoverToneFromPixels(pixels, width, height) {
    if (!pixels || width < 4 || height < 4 || pixels.length < width * height * 4) return null;
    const yStart = Math.floor(height * 0.09);
    const yEnd = Math.ceil(height * 0.88);
    const sampleRegion = (x0, x1) => {
        let rSum = 0;
        let gSum = 0;
        let bSum = 0;
        let wSum = 0;
        for (let y = yStart; y < yEnd; y++) {
            for (let x = x0; x < x1; x++) {
                const i = (y * width + x) * 4;
                const a = pixels[i + 3];
                if (a < 16) continue;
                const r = pixels[i] / 255;
                const g = pixels[i + 1] / 255;
                const b = pixels[i + 2] / 255;
                const max = Math.max(r, g, b);
                const min = Math.min(r, g, b);
                const sat = max > 0 ? (max - min) / max : 0;
                const luma = 0.299 * r + 0.587 * g + 0.114 * b;
                const lumaWeight = 1 - Math.abs(luma - 0.52) * 1.1;
                const w = (0.25 + sat * 1.8 + Math.max(0, lumaWeight) * 0.6) * (a / 255);
                rSum += r * w;
                gSum += g * w;
                bSum += b * w;
                wSum += w;
            }
        }
        return wSum > 0 ? [rSum / wSum, gSum / wSum, bSum / wSum] : null;
    };
    const leftTone = sampleRegion(Math.floor(width * 0.06), Math.floor(width * 0.47));
    const rightTone = sampleRegion(Math.ceil(width * 0.53), Math.ceil(width * 0.94));
    const resolvedLeft = leftTone ?? rightTone;
    const resolvedRight = rightTone ?? leftTone;
    if (!resolvedLeft || !resolvedRight) return null;
    return deriveCoverAtmosphere(resolvedLeft, resolvedRight);
}

const MAX_COVER_ATMOSPHERE_CACHE = 24;
const coverAtmosphereCache = new Map();
const pendingCoverAtmosphere = new Map();
let sampleCanvas = null;
let sampleCtx = null;

/** 同步读取封面氛围缓存（未命中返回 undefined，曾失败/跨域受限返回 null）。 */
export function getCachedCoverAtmosphere(url) {
    if (!url) return null;
    return coverAtmosphereCache.has(url) ? coverAtmosphereCache.get(url) : undefined;
}

/** 异步安全采样封面氛围色（跨域受限或加载失败静默返回 null 并缓存，避免重复探测）。 */
export function sampleCoverAtmosphere(url) {
    if (!url || typeof document === 'undefined' || typeof Image === 'undefined') return Promise.resolve(null);
    if (coverAtmosphereCache.has(url)) return Promise.resolve(coverAtmosphereCache.get(url));
    if (pendingCoverAtmosphere.has(url)) return pendingCoverAtmosphere.get(url);

    const task = new Promise(resolve => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.decoding = 'async';
        const finish = result => {
            img.onload = null;
            img.onerror = null;
            pendingCoverAtmosphere.delete(url);
            if (coverAtmosphereCache.size >= MAX_COVER_ATMOSPHERE_CACHE) {
                coverAtmosphereCache.delete(coverAtmosphereCache.keys().next().value);
            }
            coverAtmosphereCache.set(url, result);
            resolve(result);
        };
        img.onload = () => {
            let result = null;
            try {
                if (!sampleCanvas) {
                    sampleCanvas = document.createElement('canvas');
                    sampleCanvas.width = 32;
                    sampleCanvas.height = 32;
                    sampleCtx = sampleCanvas.getContext('2d', { willReadFrequently: true });
                }
                if (sampleCtx) {
                    sampleCtx.clearRect(0, 0, 32, 32);
                    sampleCtx.drawImage(img, 0, 0, 32, 32);
                    const pixels = sampleCtx.getImageData(0, 0, 32, 32).data;
                    result = extractCoverToneFromPixels(pixels, 32, 32);
                }
            } catch {
                result = null;
            }
            finish(result);
        };
        img.onerror = () => finish(null);
        img.src = url;
    });
    pendingCoverAtmosphere.set(url, task);
    return task;
}

/**
 * 按 Folia 浅色/深色模式生成「台本」日间白纱帘纸页或夜间深夜暖灯调色板。
 * @param {boolean} [isDaylight=false]
 * @param {{ mistA?: number[], mistB?: number[], mistC?: number[], inkAccent?: number[], coverShadow?: number[] } | null} [coverAtmosphere=null]
 */
export function resolveRoomPalette(isDaylight = false, coverAtmosphere = null) {
    if (!isDaylight) {
        const wallShadow = [0.052, 0.058, 0.072]; // 深暖炭灰卧室暗墙 #0d0f12
        const wallMid = [0.095, 0.102, 0.118];    // 过渡暗灰
        const beamWarm = [0.910, 0.655, 0.375];   // 房门漏进的暖钨丝琥珀光
        const beamCore = [0.992, 0.835, 0.610];   // 柔和暖光高光
        const inkRgb = [1.0, 0.957, 0.902];       // 暖象牙主字 #fff4e6
        const speakerRgb = [0.949, 0.761, 0.510]; // 说话人暖琥珀 rgb(242 194 130)
        const leadRgb = [0.949, 0.761, 0.510];    // 暖金细光丝
        return {
            isDaylight: false,
            wallShadow,
            wallMid,
            beamWarm,
            beamCore,
            mistA: DEFAULT_DAYLIGHT_MIST.mistA,
            mistB: DEFAULT_DAYLIGHT_MIST.mistB,
            mistC: DEFAULT_DAYLIGHT_MIST.mistC,
            coverShadowCss: DEFAULT_DAYLIGHT_COVER_SHADOW_CSS,
            inkCss: rgbToCss(inkRgb),
            secondaryCss: 'rgb(220 225 235 / .74)',
            metaCss: 'rgb(242 234 220 / .78)',
            speakerCss: rgbToCss(speakerRgb),
            accentCss: rgbToCss(speakerRgb),
            haloInnerCss: rgbToCss(speakerRgb, 0.42),
            haloOuterCss: rgbToCss(speakerRgb, 0.20),
            shadowCss: 'rgb(8 11 16 / .85)',
            waveCoreCss: rgbToCss(leadRgb, 0.90),
            waveGlowCss: rgbToCss(beamWarm, 0.52),
            waveRailCss: rgbToCss(leadRgb, 0.38),
            coverRimCss: rgbToCss(beamCore, 0.36),
            bgCss: rgbToCss(wallShadow),
            coverLightTint: beamWarm,
            coverShadowStrength: 0.18,
            coverLightStrength: 0.15,
        };
    }

    const wallShadow = [0.878, 0.858, 0.826];
    const wallMid = [0.916, 0.896, 0.866];
    const beamWarm = [0.976, 0.956, 0.922];
    const beamCore = [1.0, 0.992, 0.972];
    const inkRgb = [0.135, 0.125, 0.115];
    const hasCoverInk = Boolean(coverAtmosphere?.inkAccent);
    const speakerRgb = hasCoverInk ? coverAtmosphere.inkAccent : [0.37, 0.32, 0.28];
    const accentMuted = hasCoverInk ? coverAtmosphere.inkAccent : [0.44, 0.38, 0.33];
    const leadRgb = hasCoverInk ? coverAtmosphere.inkAccent : [0.35, 0.32, 0.30];
    return {
        isDaylight: true,
        wallShadow,
        wallMid,
        beamWarm,
        beamCore,
        mistA: coverAtmosphere?.mistA ?? DEFAULT_DAYLIGHT_MIST.mistA,
        mistB: coverAtmosphere?.mistB ?? DEFAULT_DAYLIGHT_MIST.mistB,
        mistC: coverAtmosphere?.mistC ?? DEFAULT_DAYLIGHT_MIST.mistC,
        coverShadowCss: coverAtmosphere?.coverShadow
            ? rgbToCss(coverAtmosphere.coverShadow, 0.22)
            : DEFAULT_DAYLIGHT_COVER_SHADOW_CSS,
        inkCss: rgbToCss(inkRgb),
        secondaryCss: rgbToCss(inkRgb, 0.58),
        metaCss: rgbToCss(inkRgb, 0.66),
        speakerCss: rgbToCss(speakerRgb),
        accentCss: rgbToCss(accentMuted),
        haloInnerCss: 'rgb(255 253 248 / 0)',
        haloOuterCss: 'rgb(255 253 248 / 0)',
        shadowCss: 'rgb(255 253 248 / 0)',
        waveCoreCss: rgbToCss(leadRgb, 0.78),
        waveGlowCss: 'transparent',
        waveRailCss: rgbToCss(leadRgb, 0.26),
        coverRimCss: 'rgb(255 253 248 / .72)',
        bgCss: rgbToCss(wallMid),
        coverLightTint: beamCore,
        coverShadowStrength: 0.08,
        coverLightStrength: 0.14,
    };
}

/**
 * 预计算单帧三角函数、非谐波慢摆、射线相位与呼吸系数，返回在归一化屏幕坐标 (u, v)（0..1，左上为 0,0）上
 * 计算剧场丁达尔聚光束强度 (0..1) 的采样函数，避免在像素循环内重复计算常量。
 */
export function createSpotlightSampler(time = 0, mirror = false, audioBreath = 0) {
    const dt = time - SPOTLIGHT_LIGHT.swayRefTime;
    const sway = Math.sin(dt * SPOTLIGHT_LIGHT.swayFreqA) * SPOTLIGHT_LIGHT.swayAmpA
        + Math.sin(dt * SPOTLIGHT_LIGHT.swayFreqB) * SPOTLIGHT_LIGHT.swayAmpB;
    const angle = SPOTLIGHT_LIGHT.baseAngleRad + sway;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    const breath = clamp01(audioBreath);
    const widthScale = 1 + breath * SPOTLIGHT_LIGHT.audioWidthBoost;
    const intensityScale = 1 + breath * SPOTLIGHT_LIGHT.audioIntensityBoost;
    const phase1 = time * SPOTLIGHT_LIGHT.raySpeed1 + 0.4;
    const phase2 = time * SPOTLIGHT_LIGHT.raySpeed2 + 2.1;
    const phase3 = time * SPOTLIGHT_LIGHT.raySpeed3 + 4.3;

    return (u, v) => {
        const px = mirror ? 1 - u : u;
        const py = v;

        const dx = SPOTLIGHT_LIGHT.originX - px;
        const dy = py - SPOTLIGHT_LIGHT.originY;

        const along = dx * cosA + dy * sinA;
        const across = -dx * sinA + dy * cosA;
        const posAlong = Math.max(0, along);

        const entryFade = smoothstep(-0.08, 0.05, along);
        const coreDepth = entryFade * Math.exp(-posAlong * 1.05) * (1 - smoothstep(0.88, 1.34, along));
        const outerDepth = entryFade * Math.exp(-posAlong * 0.82) * (1 - smoothstep(0.95, 1.42, along));

        const coreHalfW = (SPOTLIGHT_LIGHT.coreBaseHalfWidth + posAlong * SPOTLIGHT_LIGHT.coreSpread) * widthScale;
        const outerHalfW = (SPOTLIGHT_LIGHT.outerBaseHalfWidth + posAlong * SPOTLIGHT_LIGHT.outerSpread) * widthScale;
        const coreLateral = 1 - smoothstep(coreHalfW * 0.12, coreHalfW, Math.abs(across));
        const outerLateral = 1 - smoothstep(outerHalfW * 0.18, outerHalfW, Math.abs(across));

        const coreBeam = clamp01(coreLateral * coreDepth);
        const outerScatter = clamp01(outerLateral * outerDepth);

        const fanAngle = Math.atan2(across, Math.max(0.06, along));
        const r1 = 0.5 + 0.5 * Math.sin(fanAngle * SPOTLIGHT_LIGHT.rayFreq1 + phase1);
        const r2 = 0.5 + 0.5 * Math.sin(fanAngle * SPOTLIGHT_LIGHT.rayFreq2 + phase2);
        const r3 = 0.5 + 0.5 * Math.sin(fanAngle * SPOTLIGHT_LIGHT.rayFreq3 + phase3);
        const rays = smoothstep(0.18, 0.88, r1 * 0.48 + r2 * 0.34 + r3 * 0.18);
        const rayContrast = SPOTLIGHT_LIGHT.rayMaxContrast
            * (1 - smoothstep(SPOTLIGHT_LIGHT.rayFadeStart, SPOTLIGHT_LIGHT.rayFadeEnd, along));
        const rayFactor = (1 - rayContrast) + rayContrast * (0.34 + 1.08 * rays);

        return clamp01((outerScatter * 0.44 + coreBeam * 0.66) * rayFactor * intensityScale);
    };
}

/** 单点剧场聚光束采样包装，与 GLSL `computeSpotlight` 保持同源常数与分布。 */
export function sampleSpotlight2D(u, v, time = 0, mirror = false, audioBreath = 0) {
    return createSpotlightSampler(time, mirror, audioBreath)(u, v);
}

/** 52% 焦点的上文衰减曲线：保留最近 2–3 句清晰可读，自然隐入上方暗影。 */
export function windowHistory(distance, inactiveScale) {
    if (distance <= 0) return { scale: 1, opacity: 1, blur: 0 };
    const away = Math.max(distance - 1, 0);
    return {
        scale: clamp(Math.max(inactiveScale, 0.78) * 0.96 ** away, 0.70, 0.88),
        opacity: Number(Math.max(0.14, 0.46 - away * 0.15).toFixed(4)),
        blur: Number(Math.min(1.8, 0.35 + away * 0.52).toFixed(2)),
    };
}
