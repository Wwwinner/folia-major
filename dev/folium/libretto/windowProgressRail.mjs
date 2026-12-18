// 绘制「台本」当前句下方的浮光金丝进度轨与开口预告。
const rgbCache = new Map();

function clamp01(v) {
    if (!Number.isFinite(v)) return 0;
    return Math.max(0, Math.min(1, v));
}

function smoothstep(edge0, edge1, x) {
    const t = clamp01((x - edge0) / (edge1 - edge0));
    return t * t * (3 - 2 * t);
}

function parseCssRgb(css) {
    if (typeof css !== 'string') return null;
    const trimmed = css.trim();
    if (!trimmed || trimmed === 'transparent') return null;
    if (rgbCache.has(trimmed)) return rgbCache.get(trimmed);

    let parsed = null;
    const isHex = trimmed.startsWith('#');
    if (isHex) {
        const hex = trimmed.slice(1);
        if (hex.length === 3 || hex.length === 4) {
            parsed = [
                parseInt(hex[0] + hex[0], 16),
                parseInt(hex[1] + hex[1], 16),
                parseInt(hex[2] + hex[2], 16),
            ];
        }
        if (hex.length === 6 || hex.length === 8) {
            parsed = [
                parseInt(hex.slice(0, 2), 16),
                parseInt(hex.slice(2, 4), 16),
                parseInt(hex.slice(4, 6), 16),
            ];
        }
    }
    if (!isHex) {
        const m = trimmed.match(/rgba?\(\s*([\d.]+%?)\s*[,\s]\s*([\d.]+%?)\s*[,\s]\s*([\d.]+%?)/i);
        if (m) {
            const ch = (token) => {
                if (token.endsWith('%')) {
                    return Math.round(clamp01(parseFloat(token) / 100) * 255);
                }
                const n = parseFloat(token);
                return Math.max(0, Math.min(255, Math.round(Number.isFinite(n) ? n : 0)));
            };
            parsed = [ch(m[1]), ch(m[2]), ch(m[3])];
        }
    }

    if (parsed && (Number.isNaN(parsed[0]) || Number.isNaN(parsed[1]) || Number.isNaN(parsed[2]))) {
        parsed = null;
    }
    if (rgbCache.size > 48) rgbCache.clear();
    rgbCache.set(trimmed, parsed);
    return parsed;
}

function mixRgb(a, b, t) {
    const k = clamp01(t);
    return [
        Math.round(a[0] + (b[0] - a[0]) * k),
        Math.round(a[1] + (b[1] - a[1]) * k),
        Math.round(a[2] + (b[2] - a[2]) * k),
    ];
}

function rgba(rgb, alpha) {
    const a = clamp01(alpha);
    return `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${a.toFixed(4)})`;
}

// 绘制四向双曲线收尖的光学梭芒
function tracePinchedNeedle(ink, x, y, leftLen, rightLen, topLen, botLen) {
    ink.beginPath();
    ink.moveTo(x - leftLen, y);
    ink.quadraticCurveTo(x - leftLen * 0.16, y, x, y - topLen);
    ink.quadraticCurveTo(x + rightLen * 0.16, y, x + rightLen, y);
    ink.quadraticCurveTo(x + rightLen * 0.16, y, x, y + botLen);
    ink.quadraticCurveTo(x - leftLen * 0.16, y, x - leftLen, y);
    ink.closePath();
}

// 绘制轻柔旋转菱形焦核
function traceDiamond(ink, x, y, rx, ry) {
    ink.beginPath();
    ink.moveTo(x - rx, y);
    ink.lineTo(x, y - ry);
    ink.lineTo(x + rx, y);
    ink.lineTo(x, y + ry);
    ink.closePath();
}

// 绘制带椭圆形缩放的柔和光晕
function drawEllipticalGlow(ink, cx, cy, rx, ry, stops) {
    if (rx <= 0.5 || ry <= 0.5) return;
    ink.save();
    try {
        ink.translate(cx, cy);
        ink.scale(rx, ry);
        const grad = ink.createRadialGradient(0, 0, 0, 0, 0, 1);
        for (let i = 0; i < stops.length; i += 1) {
            grad.addColorStop(stops[i][0], stops[i][1]);
        }
        ink.fillStyle = grad;
        ink.beginPath();
        ink.arc(0, 0, 1, 0, Math.PI * 2);
        ink.fill();
    } finally {
        ink.restore();
    }
}

// 绘制焦点后方的微颤金丝光纹
function drawHarmonicSilk(ink, startX, headX, midY, maxAmp, now, phaseOffset, freq, strokeColor, lineWidth) {
    const len = headX - startX;
    if (len < 12) return;
    const steps = Math.max(14, Math.min(36, Math.round(len / 5)));

    ink.save();
    try {
        ink.beginPath();
        for (let i = 0; i <= steps; i += 1) {
            const u = i / steps;
            const x = startX + len * u;
            const env = Math.sin(u * Math.PI) * Math.pow(u, 0.72);
            const wave = Math.sin(u * Math.PI * freq - now * 0.0021 + phaseOffset);
            const lift = -env * (maxAmp * 0.32);
            const y = midY + lift + env * maxAmp * wave;
            if (i === 0) {
                ink.moveTo(x, y);
                continue;
            }
            ink.lineTo(x, y);
        }
        ink.strokeStyle = strokeColor;
        ink.lineWidth = lineWidth;
        ink.lineCap = 'round';
        ink.stroke();
    } finally {
        ink.restore();
    }
}

// 渲染受光梭点亮的确定性悬浮微尘（呼应剧场丁达尔光束）
function drawTyndallMotes(ink, startX, endX, midY, maxSpread, focusX, now, intensity, isActive, isDaylight, moteRgb, ivoryRgb) {
    if (intensity <= 0.01) return;
    const span = endX - startX;
    if (span <= 16) return;

    const moteCount = 24;
    const trailReach = isActive ? Math.min(185, span * 0.34) : Math.min(92, span * 0.22);
    const leadReach = isActive ? 34 : 76;

    ink.save();
    try {
        for (let i = 0; i < moteCount; i += 1) {
            const frac = (i * 0.61803398875 + 0.09) % 1;
            const baseX = startX + 4 + frac * Math.max(4, span - 8);

            const speed = 0.00014 + (i % 5) * 0.000032;
            const cycle = (now * speed + i * 0.317) % 1;
            const life = Math.sin(cycle * Math.PI);
            if (life <= 0.03) continue;

            const sway = Math.sin(now * (0.00055 + (i % 4) * 0.00014) + i * 2.13);
            const moteX = baseX + sway * 4.5 + (cycle - 0.5) * 5.2;
            const signedDist = moteX - focusX;

            if (signedDist > leadReach || signedDist < -trailReach) continue;

            const norm = signedDist >= 0 ? signedDist / leadReach : -signedDist / trailReach;
            const proximity = signedDist >= 0
                ? Math.exp(-norm * norm * 3.2)
                : Math.exp(-Math.pow(norm, 1.45) * 2.75);

            const twinkle = 0.68 + 0.32 * Math.sin(now * (0.0018 + (i % 6) * 0.00036) + i * 1.71);
            const alpha = intensity * life * proximity * twinkle;
            if (alpha <= 0.025) continue;

            const ySeed = ((i * 0.7548776662 + 0.23) % 1) * 2 - 1;
            const baseOffsetY = (ySeed * 0.72 - 0.22) * (maxSpread * 0.82);
            const riseY = (0.45 - cycle) * Math.min(11, maxSpread * 0.52);
            const moteY = midY + baseOffsetY + riseY;

            const radius = 0.68 + ((i * 17) % 7) * 0.13;
            const haloRadius = radius * (isDaylight ? 2.5 : 3.2);

            if (alpha > 0.18) {
                const haloGrad = ink.createRadialGradient(moteX, moteY, 0, moteX, moteY, haloRadius);
                haloGrad.addColorStop(0, rgba(moteRgb, alpha * (isDaylight ? 0.34 : 0.42)));
                haloGrad.addColorStop(1, rgba(moteRgb, 0));
                ink.fillStyle = haloGrad;
                ink.beginPath();
                ink.arc(moteX, moteY, haloRadius, 0, Math.PI * 2);
                ink.fill();
            }

            ink.fillStyle = rgba(isDaylight ? moteRgb : ivoryRgb, alpha * (isDaylight ? 0.84 : 0.92));
            ink.beginPath();
            ink.arc(moteX, moteY, radius, 0, Math.PI * 2);
            ink.fill();
        }
    } finally {
        ink.restore();
    }
}

export function drawProgressRail(ink, state) {
    const { width, height, trackLength, trackOffset, alignRight } = state;
    if (trackLength === 0 || !Number.isFinite(width) || !Number.isFinite(height) || width <= 4 || height <= 4) return;

    const palette = state.palette ?? {};
    const isDaylight = Boolean(palette.isDaylight);
    const p = typeof state.progress === 'number' && Number.isFinite(state.progress) ? clamp01(state.progress) : null;
    const now = typeof state.now === 'number' && Number.isFinite(state.now) ? state.now : 0;
    const approach = typeof state.approach === 'number' && Number.isFinite(state.approach) ? clamp01(state.approach) : 0;

    const midY = Math.floor(height * 0.5) + 0.5;
    const maxSpread = Math.max(8, Math.min(22, height * 0.5 - 4));
    const inset = Math.min(18, Math.max(8, width * 0.028));
    const hasTrackBounds = Number.isFinite(trackLength) && trackLength > 0;
    const safeOffset = Number.isFinite(trackOffset) ? Math.max(0, Math.min(width, trackOffset)) : 0;
    const clampedSpan = hasTrackBounds ? Math.min(width - safeOffset, trackLength) : 0;
    if (hasTrackBounds && clampedSpan === 0) return;
    const startX = hasTrackBounds ? (alignRight ? width - safeOffset - clampedSpan : safeOffset) : inset;
    const endX = hasTrackBounds ? (alignRight ? width - safeOffset : startX + clampedSpan) : width - inset;
    const span = hasTrackBounds ? clampedSpan : Math.max(1, endX - startX);
    const detailScale = hasTrackBounds ? Math.min(1, span / 300) : 1;
    const focusScale = hasTrackBounds ? Math.min(1, span / 48) : 1;

    const coreRgb = parseCssRgb(palette.waveCoreCss) || (isDaylight ? [136, 90, 42] : [244, 214, 166]);
    const rawGlowRgb = parseCssRgb(palette.waveGlowCss);

    const glowRgb = isDaylight
        ? mixRgb(coreRgb, [212, 150, 62], 0.56)
        : (rawGlowRgb || mixRgb(coreRgb, [238, 182, 104], 0.45));
    const filamentRgb = isDaylight
        ? mixRgb(coreRgb, [182, 120, 42], 0.44)
        : mixRgb(coreRgb, [252, 228, 184], 0.25);
    const silkRgb = isDaylight
        ? mixRgb(coreRgb, [198, 138, 52], 0.52)
        : mixRgb(coreRgb, [255, 236, 198], 0.36);
    const ivoryRgb = isDaylight
        ? [255, 250, 236]
        : mixRgb(coreRgb, [255, 250, 238], 0.76);
    const deepBrassRgb = isDaylight
        ? mixRgb(coreRgb, [74, 44, 18], 0.38)
        : coreRgb;
    const moteRgb = isDaylight
        ? mixRgb(coreRgb, [188, 126, 42], 0.54)
        : mixRgb(coreRgb, [255, 234, 190], 0.46);

    const breath = 0.5 + 0.5 * Math.sin(now * 0.0024);

    ink.save();
    try {
        if (p === null) {
            const cue = smoothstep(0, 1, approach);
            if (approach > 0.01) {
                const cuePulse = cue * (0.86 + 0.14 * breath);
                const reach = Math.min(138, span * 0.24) * (0.45 + 0.55 * cue);
                const cueGlowX = startX + reach * 0.18;

                drawEllipticalGlow(
                    ink,
                    cueGlowX,
                    midY - 2,
                    Math.min(Math.max(16 * detailScale, reach * 0.52), hasTrackBounds ? Math.min(cueGlowX, width - cueGlowX) : Infinity),
                    Math.min(14, maxSpread * 0.65),
                    isDaylight
                        ? [
                            [0, rgba(glowRgb, cuePulse * 0.20)],
                            [0.52, rgba(glowRgb, cuePulse * 0.07)],
                            [1, rgba(glowRgb, 0)],
                        ]
                        : [
                            [0, rgba(glowRgb, cuePulse * 0.30)],
                            [0.48, rgba(glowRgb, cuePulse * 0.10)],
                            [1, rgba(glowRgb, 0)],
                        ]
                );

                if (reach > 2) {
                    const cueGrad = ink.createLinearGradient(startX, midY, startX + reach, midY);
                    cueGrad.addColorStop(0, rgba(filamentRgb, cuePulse * (isDaylight ? 0.72 : 0.78)));
                    cueGrad.addColorStop(0.42, rgba(filamentRgb, cuePulse * (isDaylight ? 0.30 : 0.34)));
                    cueGrad.addColorStop(1, rgba(filamentRgb, 0));

                    ink.strokeStyle = cueGrad;
                    ink.lineWidth = 1.25;
                    ink.beginPath();
                    ink.moveTo(startX, midY);
                    ink.lineTo(startX + reach, midY);
                    ink.stroke();
                }

                const glintScale = 0.5 + 0.5 * cuePulse;
                const leftReach = hasTrackBounds ? startX : Infinity;
                const coreReach = hasTrackBounds ? Math.min(startX, width - startX) : Infinity;
                tracePinchedNeedle(ink, startX, midY, Math.min(leftReach, 5 * glintScale * detailScale), 12 * glintScale * detailScale, 1.1 * glintScale, 1.1 * glintScale);
                ink.fillStyle = rgba(isDaylight ? deepBrassRgb : ivoryRgb, cuePulse * (isDaylight ? 0.58 : 0.68));
                ink.fill();

                const glintWidth = Math.min(coreReach, 0.9 * glintScale * focusScale);
                tracePinchedNeedle(ink, startX, midY, glintWidth, glintWidth, 7.5 * glintScale, 6 * glintScale);
                ink.fillStyle = rgba(isDaylight ? filamentRgb : ivoryRgb, cuePulse * (isDaylight ? 0.45 : 0.58));
                ink.fill();

                traceDiamond(ink, startX, midY, Math.min(coreReach, 2.3 * glintScale * focusScale), 1.6 * glintScale);
                ink.fillStyle = rgba(ivoryRgb, cuePulse * 0.85);
                ink.fill();
                if (isDaylight) {
                    ink.strokeStyle = rgba(deepBrassRgb, cuePulse * 0.68);
                    ink.lineWidth = 0.75;
                    ink.stroke();
                }

                drawTyndallMotes(ink, startX, endX, midY, maxSpread, startX + 8, now, cuePulse * 0.72, false, isDaylight, moteRgb, ivoryRgb);
            }

            return;
        }

        const fadeIn = smoothstep(0, 0.06, p);
        const fadeOut = 1 - smoothstep(0.92, 1.0, p);
        const envelope = fadeIn * fadeOut;
        if (envelope <= 0.004) {
            return;
        }

        const headX = hasTrackBounds ? Math.min(endX, startX + p * span) : startX + p * span;
        const playedLen = headX - startX;
        const wakeLen = Math.min(playedLen, Math.min(220, span * 0.38));

        // 脚灯余韵后移，椭圆光晕沿边缘自然衰减。
        if (wakeLen > 6) {
            const wakeGlowX = headX - wakeLen * 0.42;
            drawEllipticalGlow(
                ink,
                wakeGlowX,
                midY - 3.2,
                Math.min(Math.max(24 * detailScale, wakeLen * 0.54), hasTrackBounds ? Math.min(wakeGlowX, width - wakeGlowX) : Infinity),
                Math.min(18.5, maxSpread * 0.88),
                isDaylight
                    ? [
                        [0, rgba(glowRgb, envelope * 0.165)],
                        [0.45, rgba(glowRgb, envelope * 0.075)],
                        [0.78, rgba(glowRgb, envelope * 0.02)],
                        [1, rgba(glowRgb, 0)],
                    ]
                    : [
                        [0, rgba(glowRgb, envelope * 0.24)],
                        [0.44, rgba(glowRgb, envelope * 0.10)],
                        [0.76, rgba(glowRgb, envelope * 0.028)],
                        [1, rgba(glowRgb, 0)],
                    ]
            );
        }

        if (playedLen > 1) {
            const localLen = Math.min(playedLen, Math.min(125, span * 0.28));
            const localStart = headX - localLen;
            const localGrad = ink.createLinearGradient(localStart, midY, headX, midY);
            localGrad.addColorStop(0, rgba(filamentRgb, 0));
            localGrad.addColorStop(0.55, rgba(filamentRgb, envelope * (isDaylight ? 0.42 : 0.48)));
            localGrad.addColorStop(1, rgba(isDaylight ? deepBrassRgb : ivoryRgb, envelope * (isDaylight ? 0.85 : 0.90)));

            ink.strokeStyle = localGrad;
            ink.lineWidth = 1.15;
            ink.lineCap = 'round';
            ink.beginPath();
            ink.moveTo(localStart, midY);
            ink.lineTo(headX, midY);
            ink.stroke();

            if (isDaylight && localLen > 12) {
                const glintGrad = ink.createLinearGradient(localStart, midY + 1, headX, midY + 1);
                glintGrad.addColorStop(0, rgba(ivoryRgb, 0));
                glintGrad.addColorStop(0.55, rgba(ivoryRgb, envelope * 0.42));
                glintGrad.addColorStop(1, rgba(ivoryRgb, envelope * 0.72));

                ink.strokeStyle = glintGrad;
                ink.lineWidth = 0.8;
                ink.beginPath();
                ink.moveTo(localStart, midY + 1);
                ink.lineTo(headX, midY + 1);
                ink.stroke();
            }
        }

        if (wakeLen > Math.max(12, 24 * detailScale)) {
            const silkLen = Math.min(wakeLen, 165);
            const silkStart = headX - silkLen;

            const silkGradA = ink.createLinearGradient(silkStart, midY, headX, midY);
            silkGradA.addColorStop(0, rgba(silkRgb, 0));
            silkGradA.addColorStop(0.42, rgba(silkRgb, envelope * (isDaylight ? 0.24 : 0.28)));
            silkGradA.addColorStop(0.86, rgba(isDaylight ? deepBrassRgb : ivoryRgb, envelope * (isDaylight ? 0.30 : 0.36)));
            silkGradA.addColorStop(1, rgba(silkRgb, 0));
            drawHarmonicSilk(ink, silkStart, headX, midY, Math.min(4.4, maxSpread * 0.22), now, 0, 2.0, silkGradA, 0.82);

            const silkGradB = ink.createLinearGradient(silkStart + silkLen * 0.18, midY, headX, midY);
            silkGradB.addColorStop(0, rgba(silkRgb, 0));
            silkGradB.addColorStop(0.52, rgba(silkRgb, envelope * (isDaylight ? 0.14 : 0.17)));
            silkGradB.addColorStop(1, rgba(silkRgb, 0));
            drawHarmonicSilk(ink, silkStart + silkLen * 0.18, headX, midY, Math.min(2.9, maxSpread * 0.15), now * 0.82, 2.35, 1.5, silkGradB, 0.62);
        }

        drawTyndallMotes(ink, startX, endX, midY, maxSpread, headX, now, envelope, true, isDaylight, moteRgb, ivoryRgb);

        const pulseScale = 0.94 + 0.10 * breath;
        const coreReach = hasTrackBounds ? Math.min(headX, width - headX) : Infinity;
        const outerGlowX = headX - 3 * detailScale;
        drawEllipticalGlow(
            ink,
            outerGlowX,
            midY - 1.5,
            Math.min(34 * pulseScale * detailScale, hasTrackBounds ? Math.min(outerGlowX, width - outerGlowX) : Infinity),
            Math.min(15.5, maxSpread * 0.72) * pulseScale,
            isDaylight
                ? [
                    [0, rgba(glowRgb, envelope * 0.26)],
                    [0.42, rgba(glowRgb, envelope * 0.10)],
                    [1, rgba(glowRgb, 0)],
                ]
                : [
                    [0, rgba(glowRgb, envelope * 0.42)],
                    [0.38, rgba(glowRgb, envelope * 0.16)],
                    [1, rgba(glowRgb, 0)],
                ]
        );

        drawEllipticalGlow(
            ink,
            headX,
            midY,
            Math.min(coreReach, 10.5 * pulseScale * focusScale),
            7.2 * pulseScale,
            isDaylight
                ? [
                    [0, rgba(filamentRgb, envelope * 0.34)],
                    [0.55, rgba(glowRgb, envelope * 0.12)],
                    [1, rgba(glowRgb, 0)],
                ]
                : [
                    [0, rgba(ivoryRgb, envelope * 0.56)],
                    [0.45, rgba(coreRgb, envelope * 0.24)],
                    [1, rgba(coreRgb, 0)],
                ]
        );

        const leftBlade = Math.min(32 * detailScale, hasTrackBounds ? headX : Infinity);
        const rightBlade = Math.min(5.5 * detailScale, hasTrackBounds ? width - headX : Infinity);
        const bladeSpan = leftBlade + rightBlade;
        if (bladeSpan > 0) {
            const peakStop = leftBlade / bladeSpan;
            const riseStop = peakStop * 0.83;
            const fallStop = peakStop + (1 - peakStop) * (isDaylight ? 0.47 : 0.5);
            const bladeGrad = ink.createLinearGradient(headX - leftBlade, midY, headX + rightBlade, midY);
            const bladeRgb = isDaylight ? filamentRgb : coreRgb;
            if (peakStop > 0) bladeGrad.addColorStop(0, rgba(bladeRgb, 0));
            if (riseStop > 0 && riseStop < peakStop) {
                bladeGrad.addColorStop(riseStop, rgba(bladeRgb, envelope * (isDaylight ? 0.54 : 0.62)));
            }
            bladeGrad.addColorStop(peakStop, rgba(isDaylight ? deepBrassRgb : ivoryRgb, envelope * (isDaylight ? 0.92 : 0.96)));
            if (fallStop > peakStop && fallStop < 1) {
                bladeGrad.addColorStop(fallStop, rgba(bladeRgb, envelope * (isDaylight ? 0.46 : 0.52)));
            }
            if (peakStop < 1) bladeGrad.addColorStop(1, rgba(bladeRgb, 0));

            tracePinchedNeedle(ink, headX, midY, leftBlade, rightBlade, 1.75, 1.75);
            ink.fillStyle = bladeGrad;
            ink.fill();
        }

        const topGlint = Math.min(13.5, maxSpread * 0.64) * (0.94 + 0.09 * breath);
        const botGlint = Math.min(9.5, maxSpread * 0.48) * (0.94 + 0.09 * breath);
        const vGlintGrad = ink.createLinearGradient(headX, midY - topGlint, headX, midY + botGlint);
        const glintMidCol = isDaylight ? deepBrassRgb : ivoryRgb;
        const glintEdgeCol = isDaylight ? filamentRgb : coreRgb;
        vGlintGrad.addColorStop(0, rgba(glintEdgeCol, 0));
        vGlintGrad.addColorStop(0.44, rgba(glintEdgeCol, envelope * (isDaylight ? 0.36 : 0.48)));
        vGlintGrad.addColorStop(0.58, rgba(glintMidCol, envelope * (isDaylight ? 0.78 : 0.90)));
        vGlintGrad.addColorStop(0.72, rgba(glintEdgeCol, envelope * (isDaylight ? 0.32 : 0.42)));
        vGlintGrad.addColorStop(1, rgba(glintEdgeCol, 0));

        const glintWidth = Math.min(coreReach, 1.15 * focusScale);
        tracePinchedNeedle(ink, headX, midY, glintWidth, glintWidth, topGlint, botGlint);
        ink.fillStyle = vGlintGrad;
        ink.fill();

        traceDiamond(ink, headX, midY, Math.min(coreReach, 3.6 * focusScale), 2.25);
        ink.fillStyle = rgba(isDaylight ? filamentRgb : ivoryRgb, envelope * (isDaylight ? 0.92 : 0.96));
        ink.fill();
        if (isDaylight) {
            ink.strokeStyle = rgba(deepBrassRgb, envelope * 0.76);
            ink.lineWidth = 0.75;
            ink.stroke();
        }

        ink.fillStyle = rgba(ivoryRgb, envelope * (isDaylight ? 0.92 : 1));
        ink.beginPath();
        ink.arc(headX, midY, Math.min(coreReach, (isDaylight ? 1.05 : 1.15) * focusScale), 0, Math.PI * 2);
        ink.fill();
    } finally {
        ink.restore();
    }
}

/**
 * 计算当前句有效区间内的线性进度。
 * @param {number} time
 * @param {{ startTime: number, endTime?: number } | null | undefined} line
 * @param {number | undefined} nextStartTime
 * @param {number} duration
 */
export function computeCueLineProgress(time, line, nextStartTime, duration) {
    if (!line || !Number.isFinite(time) || time < line.startTime) return null;
    const { startTime, endTime } = line;
    const end = Number.isFinite(endTime) && endTime > startTime ? endTime
        : Number.isFinite(nextStartTime) && nextStartTime > startTime ? nextStartTime : duration;
    if (!Number.isFinite(end) || end <= startTime || time > end) return null;
    return (time - startTime) / (end - startTime);
}

/**
 * 管理句内光轨的 Canvas 分辨率和帧订阅。
 * @param {HTMLCanvasElement} canvas
 * @param {{ onFrame: (draw: (now: number) => void) => () => void, staticMode?: boolean, isPreview?: boolean }} ctx
 */
export function mountWindowProgressRail(canvas, ctx) {
    const ink = canvas.getContext('2d');
    if (!ink) return null;

    const still = ctx.staticMode || ctx.isPreview;
    const state = {
        width: 0, height: 0, progress: null, approach: 0, now: 0, palette: null,
        trackLength: undefined, trackOffset: undefined, alignRight: undefined,
    };
    let visible = false;
    let animated = false;
    let paused = false;
    let renderScale = 1;
    let stopFrame = null;
    let painted = false;

    const clear = () => {
        if (!painted) return;
        ink.clearRect(0, 0, state.width, state.height);
        painted = false;
    };

    const measure = () => {
        const width = canvas.clientWidth;
        const height = canvas.clientHeight;
        if (width !== state.width || height !== state.height) clear();
        state.width = width;
        state.height = height;
        if (width <= 4 || height <= 4) return;
        const dpr = Math.min(2, Math.max(0.5, (window.devicePixelRatio || 1) * renderScale));
        const pixelWidth = Math.round(width * dpr);
        const pixelHeight = Math.round(height * dpr);
        if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
            canvas.width = pixelWidth;
            canvas.height = pixelHeight;
            painted = false;
        }
        ink.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const draw = now => {
        state.now = now;
        clear();
        drawProgressRail(ink, state);
        painted = true;
    };

    const stop = () => {
        stopFrame?.();
        stopFrame = null;
    };

    const refresh = () => {
        if (!visible || state.width <= 4 || state.height <= 4 || state.trackLength === 0
            || (state.progress === null && state.approach <= 0.01)) {
            stop();
            clear();
            return;
        }
        if (animated && !paused && !still) {
            if (!stopFrame) stopFrame = ctx.onFrame(draw);
            return;
        }
        stop();
        draw(state.now);
    };

    return {
        sync(nextVisible, palette, animate, scale, forceResize = false, nextPaused = false) {
            const nextScale = Number.isFinite(scale) && scale > 0 ? scale : 1;
            const needsMeasure = nextVisible && (!visible || forceResize || renderScale !== nextScale);
            const changed = visible !== nextVisible || state.palette !== palette || animated !== animate || paused !== nextPaused;
            visible = nextVisible;
            state.palette = palette;
            animated = animate;
            paused = nextPaused;
            renderScale = nextScale;
            if (needsMeasure) measure();
            if (needsMeasure || changed) refresh();
        },
        /** @param {number | null} progress */
        setProgress(progress) {
            if (state.progress === progress) return;
            state.progress = progress;
            refresh();
        },
        setApproach(value) {
            const approach = clamp01(value);
            if (state.approach === approach) return;
            state.approach = approach;
            refresh();
        },
        /** @param {{ length: number, offset: number, alignRight: boolean } | null} bounds */
        setTrackBounds(bounds) {
            if (state.trackLength === bounds?.length && state.trackOffset === bounds?.offset
                && state.alignRight === bounds?.alignRight) return;
            state.trackLength = bounds?.length;
            state.trackOffset = bounds?.offset;
            state.alignRight = bounds?.alignRight;
            refresh();
        },
        resize() {
            if (!visible) return;
            measure();
            refresh();
        },
        destroy() {
            visible = false;
            stop();
            clear();
        },
    };
}
