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

function hslToRgb(h, s, l) {
    const hue = ((h % 360) + 360) % 360;
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
    const m = l - c / 2;
    let r;
    let g;
    let b;
    if (hue < 60) [r, g, b] = [c, x, 0];
    else if (hue < 120) [r, g, b] = [x, c, 0];
    else if (hue < 180) [r, g, b] = [0, c, x];
    else if (hue < 240) [r, g, b] = [0, x, c];
    else if (hue < 300) [r, g, b] = [x, 0, c];
    else [r, g, b] = [c, 0, x];
    return [clamp01(r + m), clamp01(g + m), clamp01(b + m)];
}

/** 将常见 CSS 颜色（#hex / rgb / rgba / hsl / hsla）解析为归一化 [r, g, b] 数组。 */
export function parseColorRgb(color, fallback = [0.1, 0.12, 0.16]) {
    if (typeof color !== 'string') return [...fallback];
    const trimmed = color.trim();
    if (!trimmed) return [...fallback];

    if (trimmed.startsWith('#')) {
        const hex = trimmed.slice(1);
        if (/^[0-9a-f]{3,4}$/i.test(hex)) {
            return [
                parseInt(hex[0] + hex[0], 16) / 255,
                parseInt(hex[1] + hex[1], 16) / 255,
                parseInt(hex[2] + hex[2], 16) / 255,
            ];
        }
        if (/^[0-9a-f]{6}(?:[0-9a-f]{2})?$/i.test(hex)) {
            return [
                parseInt(hex.slice(0, 2), 16) / 255,
                parseInt(hex.slice(2, 4), 16) / 255,
                parseInt(hex.slice(4, 6), 16) / 255,
            ];
        }
        return [...fallback];
    }

    const rgbMatch = trimmed.match(/^rgba?\(\s*([\d.]+%?)\s*[,\s]\s*([\d.]+%?)\s*[,\s]\s*([\d.]+%?)/i);
    if (rgbMatch) {
        return [1, 2, 3].map(index => {
            const token = rgbMatch[index];
            const numeric = parseFloat(token);
            if (!Number.isFinite(numeric)) return fallback[index - 1];
            return clamp01(token.endsWith('%') ? numeric / 100 : numeric / 255);
        });
    }

    const hslMatch = trimmed.match(/^hsla?\(\s*([-\d.]+)(?:deg)?\s*[,\s]\s*([\d.]+)%\s*[,\s]\s*([\d.]+)%/i);
    if (hslMatch) {
        const h = parseFloat(hslMatch[1]);
        const s = clamp01(parseFloat(hslMatch[2]) / 100);
        const l = clamp01(parseFloat(hslMatch[3]) / 100);
        if (Number.isFinite(h)) return hslToRgb(h, s, l);
    }

    return [...fallback];
}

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

/** 根据色温模式与宿主主题生成墙面、光束、排印与声波的完整调色板。 */
export function resolveRoomPalette(colorMode, theme = {}) {
    const isWarmRoom = colorMode !== 'theme';
    if (isWarmRoom) {
        const wallShadow = [0.056, 0.074, 0.106]; // 深靛灰暗场墙面，衬托剧场光束反差
        const wallMid = [0.102, 0.128, 0.172];    // 冷蓝灰中间调
        const beamWarm = [0.885, 0.568, 0.285];   // 浓郁琥珀暖路灯光 #e29149
        const beamCore = [0.992, 0.798, 0.555];   // 温润暖金高光
        const inkRgb = [1.0, 0.955, 0.882];       // 暖象牙主字 #fff3e1
        const speakerRgb = [0.955, 0.725, 0.440]; // 琥珀说话人 #f4b970
        const waveRgb = [0.985, 0.818, 0.562];    // 暖金声波 #fbd18f
        return {
            isDaylight: false,
            wallShadow,
            wallMid,
            beamWarm,
            beamCore,
            inkCss: rgbToCss(inkRgb),
            secondaryCss: 'rgb(220 225 235 / .74)',
            metaCss: 'rgb(242 234 220 / .78)',
            speakerCss: rgbToCss(speakerRgb),
            accentCss: rgbToCss(beamWarm),
            haloInnerCss: rgbToCss(beamWarm, 0.54),
            haloOuterCss: rgbToCss(beamWarm, 0.28),
            shadowCss: 'rgb(8 11 16 / .85)',
            waveCoreCss: rgbToCss(waveRgb),
            waveGlowCss: rgbToCss(beamWarm, 0.74),
            waveRailCss: rgbToCss(waveRgb, 0.48),
            coverRimCss: rgbToCss(beamCore, 0.36),
            bgCss: rgbToCss(wallShadow),
            coverLightTint: beamWarm,
            coverShadowStrength: 0.21,
            coverLightStrength: 0.22,
        };
    }

    const isDaylight = Boolean(theme.isDaylight);
    const rawBg = parseColorRgb(theme.backgroundColor, isDaylight ? [0.94, 0.92, 0.88] : [0.09, 0.11, 0.14]);
    const rawPrimary = parseColorRgb(theme.primaryColor, isDaylight ? [0.14, 0.13, 0.12] : [0.96, 0.94, 0.91]);
    const rawAccent = parseColorRgb(theme.accentColor, isDaylight ? [0.76, 0.56, 0.34] : [0.90, 0.66, 0.40]);

    if (isDaylight) {
        const wallShadow = mixRgb(rawBg, [0.76, 0.74, 0.70], 0.38);
        const wallMid = mixRgb(rawBg, [0.89, 0.87, 0.83], 0.45);
        const beamWarm = mixRgb(rawAccent, [1.0, 0.96, 0.88], 0.62);
        const beamCore = [1.0, 0.985, 0.94];
        const inkRgb = luminance(rawPrimary) > 0.35 ? [0.14, 0.13, 0.11] : rawPrimary;
        const speakerRgb = mixRgb(rawAccent, inkRgb, 0.34);
        const waveRgb = mixRgb(rawAccent, inkRgb, 0.26);
        return {
            isDaylight: true,
            wallShadow,
            wallMid,
            beamWarm,
            beamCore,
            inkCss: rgbToCss(inkRgb),
            secondaryCss: rgbToCss(inkRgb, 0.62),
            metaCss: rgbToCss(inkRgb, 0.68),
            speakerCss: rgbToCss(speakerRgb),
            accentCss: rgbToCss(rawAccent),
            haloInnerCss: rgbToCss(beamCore, 0.68),
            haloOuterCss: rgbToCss(rawAccent, 0.22),
            shadowCss: 'rgb(255 252 246 / .72)',
            waveCoreCss: rgbToCss(waveRgb),
            waveGlowCss: rgbToCss(rawAccent, 0.36),
            waveRailCss: rgbToCss(waveRgb, 0.34),
            coverRimCss: 'rgb(255 255 255 / .52)',
            bgCss: rgbToCss(wallMid),
            coverLightTint: beamCore,
            coverShadowStrength: 0.20,
            coverLightStrength: 0.18,
        };
    }

    // 夜间跟随主题：压低背景饱和度作暗墙，将 accent 柔和提亮作斜射光束。
    const bgLuma = luminance(rawBg);
    const neutralBg = [bgLuma, bgLuma, bgLuma];
    const tonedBg = mixRgb(rawBg, neutralBg, 0.42);
    const darkScale = bgLuma > 0.22 ? 0.22 / bgLuma : 1;
    const wallShadow = [
        clamp01(tonedBg[0] * darkScale * 0.68 + 0.03),
        clamp01(tonedBg[1] * darkScale * 0.70 + 0.035),
        clamp01(tonedBg[2] * darkScale * 0.74 + 0.045),
    ];
    const wallMid = mixRgb(wallShadow, [0.18, 0.20, 0.24], 0.32);
    const accentLuma = luminance(rawAccent);
    const liftedAccent = accentLuma < 0.42 ? mixRgb(rawAccent, [0.95, 0.82, 0.66], 0.45) : rawAccent;
    const beamWarm = mixRgb(liftedAccent, [0.95, 0.78, 0.56], 0.28);
    const beamCore = mixRgb(beamWarm, [1.0, 0.94, 0.84], 0.52);
    const inkRgb = luminance(rawPrimary) < 0.72 ? mixRgb(rawPrimary, [0.98, 0.96, 0.92], 0.55) : rawPrimary;
    const speakerRgb = mixRgb(beamWarm, inkRgb, 0.22);
    const waveRgb = mixRgb(beamCore, inkRgb, 0.25);

    return {
        isDaylight: false,
        wallShadow,
        wallMid,
        beamWarm,
        beamCore,
        inkCss: rgbToCss(inkRgb),
        secondaryCss: rgbToCss(inkRgb, 0.70),
        metaCss: rgbToCss(inkRgb, 0.72),
        speakerCss: rgbToCss(speakerRgb),
        accentCss: rgbToCss(beamWarm),
        haloInnerCss: rgbToCss(beamWarm, 0.48),
        haloOuterCss: rgbToCss(beamWarm, 0.24),
        shadowCss: 'rgb(6 8 12 / .84)',
        waveCoreCss: rgbToCss(waveRgb),
        waveGlowCss: rgbToCss(beamWarm, 0.60),
        waveRailCss: rgbToCss(waveRgb, 0.40),
        coverRimCss: rgbToCss(beamCore, 0.32),
        bgCss: rgbToCss(wallShadow),
        coverLightTint: beamWarm,
        coverShadowStrength: 0.22,
        coverLightStrength: 0.20,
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
