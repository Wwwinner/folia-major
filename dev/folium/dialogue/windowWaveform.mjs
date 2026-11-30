// 当前台词正下方的中心对称微光人声声波：实时跟随 ctx.audio，静默收束为暖金发丝，临近开口轻泛涟漪。
import { resolveRoomPalette } from './windowLighting.mjs';

const BAR_COUNT = 73; // 奇数保证严格中心对称
const HALF = Math.floor(BAR_COUNT / 2);
const MIN_BIN = 6;
// 按 dt 归一化的非对称时间常数（60Hz 下约等价于 attack 0.28 / decay 0.10，高刷屏一致）
const ATTACK_RATE = 19.7;
const DECAY_RATE = 6.3;

// 预计算每个对称位置的钟形包络与频段映射，避免每帧分配对象。
const ENVELOPE = new Float32Array(BAR_COUNT);
const STATIC_SHAPE = new Float32Array(BAR_COUNT);
const FREQ_RATIO = new Float32Array(BAR_COUNT);
for (let i = 0; i < BAR_COUNT; i++) {
    const dist = Math.abs(i - HALF) / HALF; // 0 在正中，1 在两端
    // 多峰自然声纹包络：中央主峰挺拔、两侧次峰柔润、外沿丝滑收敛进发丝线。
    const mainPeak = Math.exp(-dist * dist * 16.5) * 0.95;
    const flankPeak = Math.exp(-Math.pow((dist - 0.34) * 5.2, 2)) * 0.48;
    const tail = Math.exp(-dist * dist * 3.8) * 0.24;
    ENVELOPE[i] = Math.min(1, mainPeak + flankPeak + tail);
    const harmonic = 0.46 + 0.34 * (0.5 + 0.5 * Math.cos(dist * Math.PI * 6.0))
        + 0.20 * (0.5 + 0.5 * Math.sin(dist * Math.PI * 13.0 + 0.5));
    STATIC_SHAPE[i] = Math.min(1, harmonic * ENVELOPE[i] * 1.12);
    FREQ_RATIO[i] = Math.pow(dist, 1.3);
}

/** 挂载内联对称微光人声声波画布。 */
export function mountWindowWaveform(canvas, ctx) {
    const ink = canvas.getContext('2d');
    if (!ink) return null;

    const still = ctx.staticMode || ctx.isPreview;
    const smoothed = new Float32Array(BAR_COUNT);
    let mode = 'bar';
    let palette = resolveRoomPalette(false);
    let animated = false;
    let renderScale = 1;
    let approach = 0;
    let stopFrame = null;
    let width = 0;
    let height = 0;
    let lastNow = 0;
    let railGradient = null;
    let cachedKey = '';

    const resize = () => {
        // 读取布局尺寸 clientWidth/clientHeight（对齐 monetSpectrum），避免被样式预览 transform: scale 压扁变形。
        const cssW = Math.max(0, canvas.clientWidth);
        const cssH = Math.max(0, canvas.clientHeight);
        if (cssW <= 0 || cssH <= 0) return false;
        const dpr = Math.min(2, Math.max(0.5, (window.devicePixelRatio || 1) * renderScale));
        const nextW = Math.max(1, Math.round(cssW * dpr));
        const nextH = Math.max(1, Math.round(cssH * dpr));
        if (canvas.width !== nextW || canvas.height !== nextH) {
            canvas.width = nextW;
            canvas.height = nextH;
        }
        ink.setTransform(dpr, 0, 0, dpr, 0, 0);
        width = cssW;
        height = cssH;
        const key = `${cssW.toFixed(0)}:${renderScale}:${palette.waveRailCss}:${palette.waveCoreCss}`;
        if (key !== cachedKey || !railGradient) {
            cachedKey = key;
            railGradient = ink.createLinearGradient(0, 0, cssW, 0);
            railGradient.addColorStop(0, 'transparent');
            railGradient.addColorStop(0.18, palette.waveRailCss);
            railGradient.addColorStop(0.5, palette.waveCoreCss);
            railGradient.addColorStop(0.82, palette.waveRailCss);
            railGradient.addColorStop(1, 'transparent');
        }
        return true;
    };

    const sampleAudio = now => {
        if (still || !animated) {
            for (let i = 0; i < BAR_COUNT; i++) smoothed[i] = STATIC_SHAPE[i] * 0.72;
            lastNow = 0;
            return;
        }
        const dt = lastNow ? Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000)) : 1 / 60;
        lastNow = now;
        const attackAlpha = 1 - Math.exp(-dt * ATTACK_RATE);
        const decayAlpha = 1 - Math.exp(-dt * DECAY_RATE);
        const raw = ctx.audio.getSpectrum();
        const rawLen = raw?.length ?? 0;
        const hasRaw = rawLen > MIN_BIN;
        const power = Math.min(1, Math.max(0, ctx.audio.getPower()));
        const bands = hasRaw ? null : ctx.audio.getBands();
        const usable = Math.max(1, rawLen - MIN_BIN - 1);
        const t = now * 0.0022;

        for (let i = 0; i < BAR_COUNT; i++) {
            const ratio = FREQ_RATIO[i];
            let energy;
            if (hasRaw) {
                const bin = Math.min(rawLen - 1, Math.floor(MIN_BIN + Math.expm1(ratio * Math.log(usable + 1))));
                const prev = raw[Math.max(MIN_BIN, bin - 1)] ?? 0;
                const curr = raw[bin] ?? 0;
                const next = raw[Math.min(rawLen - 1, bin + 1)] ?? 0;
                const avg = (prev * 0.25 + curr * 0.5 + next * 0.25) / 255;
                energy = Math.pow(Math.max(0, (avg - 0.08) / 0.92), 1.45);
            } else {
                const vocal = bands.vocal ?? 0;
                const mid = bands.mid ?? 0;
                const bass = bands.bass ?? 0;
                const treble = bands.treble ?? 0;
                energy = (1 - ratio) * (vocal * 0.62 + mid * 0.26 + bass * 0.12)
                    + ratio * (treble * 0.55 + mid * 0.45);
            }
            // 安静时留一道极轻的有机微息；临近开口前 1.2s 中央泛起轻柔暖波。
            const dist = Math.abs(i - HALF) / HALF;
            const idleWave = (0.045 + 0.03 * Math.sin(t * 1.4 - dist * 5.2)) * ENVELOPE[i];
            const preCueRipple = approach > 0
                ? approach * 0.26 * Math.exp(-Math.pow((dist - approach * 0.72) * 5.5, 2))
                : 0;
            const target = Math.min(1, idleWave + (energy * 0.88 + power * 0.12) * ENVELOPE[i] + preCueRipple);
            const rate = target > smoothed[i] ? attackAlpha : decayAlpha;
            smoothed[i] += (target - smoothed[i]) * rate;
        }
    };

    const drawFrame = now => {
        if (width <= 0 || height <= 0) return;
        sampleAudio(now);
        ink.clearRect(0, 0, width, height);

        const midY = height * 0.5;
        const maxAmp = Math.max(6, height * 0.46);

        // 底层左右渐隐 1px 暖金/炭墨水平发丝线
        ink.save();
        ink.strokeStyle = railGradient || palette.waveRailCss;
        ink.globalAlpha = (palette.isDaylight ? 0.56 : 0.72) + approach * 0.24;
        ink.lineWidth = 1;
        ink.beginPath();
        ink.moveTo(0, midY);
        ink.lineTo(width, midY);
        ink.stroke();

        // 临近开口前 1.2s 从中心向两侧舒展的柔和掠光
        if (approach > 0.01) {
            const span = width * (0.14 + approach * 0.36);
            const glintGrad = ink.createLinearGradient(width * 0.5 - span, 0, width * 0.5 + span, 0);
            glintGrad.addColorStop(0, 'transparent');
            glintGrad.addColorStop(0.5, palette.waveCoreCss);
            glintGrad.addColorStop(1, 'transparent');
            ink.strokeStyle = glintGrad;
            ink.globalAlpha = approach * 0.75;
            ink.lineWidth = 1.6;
            ink.beginPath();
            ink.moveTo(width * 0.5 - span, midY);
            ink.lineTo(width * 0.5 + span, midY);
            ink.stroke();
        }

        const activeLeft = width * 0.15;
        const activeWidth = width * 0.70;

        if (mode === 'line') {
            // 双股中心对称柔和丝带波形
            ink.shadowColor = palette.isDaylight ? 'transparent' : palette.waveGlowCss;
            ink.shadowBlur = palette.isDaylight ? 0 : 10;
            ink.strokeStyle = palette.waveCoreCss;
            for (const sign of [1, -1]) {
                ink.globalAlpha = sign > 0 ? (palette.isDaylight ? 0.76 : 0.88) : (palette.isDaylight ? 0.34 : 0.42);
                ink.lineWidth = sign > 0 ? (palette.isDaylight ? 1.3 : 1.5) : 1.0;
                ink.beginPath();
                for (let i = 0; i < BAR_COUNT; i++) {
                    const x = activeLeft + (i / (BAR_COUNT - 1)) * activeWidth;
                    const y = midY - sign * smoothed[i] * maxAmp;
                    if (i === 0) ink.moveTo(x, y);
                    else ink.lineTo(x, y);
                }
                ink.stroke();
            }
            ink.restore();
            return;
        }

        // 默认 'bar'：1:1 对齐概念图的中心对称圆头细密微光柱（日间关闭发光阴影）
        const step = activeWidth / (BAR_COUNT - 1);
        ink.lineCap = 'round';
        ink.strokeStyle = palette.waveCoreCss;
        ink.shadowColor = palette.isDaylight ? 'transparent' : palette.waveGlowCss;
        ink.shadowBlur = palette.isDaylight ? 0 : 12;
        ink.lineWidth = palette.isDaylight
            ? Math.max(1.15, Math.min(1.65, step * 0.34))
            : Math.max(1.35, Math.min(2.1, step * 0.42));

        for (let i = 0; i < BAR_COUNT; i++) {
            const value = smoothed[i];
            const dist = Math.abs(i - HALF) / HALF;
            const halfLen = value * maxAmp;
            if (halfLen < 0.7) continue;
            const x = activeLeft + i * step;
            const rawAlpha = Math.max(0.22, (1 - dist * 0.72) * (0.64 + value * 0.36));
            ink.globalAlpha = palette.isDaylight ? rawAlpha * 0.82 : rawAlpha;
            ink.beginPath();
            ink.moveTo(x, midY - halfLen);
            ink.lineTo(x, midY + halfLen);
            ink.stroke();
        }
        ink.restore();
    };

    const stopLoop = () => {
        stopFrame?.();
        stopFrame = null;
        lastNow = 0;
    };

    const startLoop = () => {
        if (stopFrame || !animated || still || mode === 'none') return;
        lastNow = 0;
        stopFrame = ctx.onFrame(drawFrame);
    };

    return {
        sync(nextMode, nextPalette, nextAnimated, nextRenderScale, forceResize = false) {
            mode = nextMode;
            palette = nextPalette;
            animated = Boolean(nextAnimated);
            renderScale = Number.isFinite(nextRenderScale) && nextRenderScale > 0 ? nextRenderScale : 1;
            if (mode === 'none') {
                stopLoop();
                if (width > 0 && height > 0) ink.clearRect(0, 0, width, height);
                return;
            }
            const nextKey = `${width.toFixed(0)}:${renderScale}:${palette.waveRailCss}:${palette.waveCoreCss}`;
            if (forceResize || width === 0 || height === 0 || nextKey !== cachedKey) resize();
            if (!animated || still) {
                stopLoop();
                drawFrame(performance.now());
                return;
            }
            if (!stopFrame) {
                drawFrame(performance.now());
                startLoop();
            }
        },
        setApproach(value) {
            const next = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
            if (Math.abs(next - approach) < 0.005 && !(next === 0 && approach !== 0)) return;
            approach = next;
            if (!stopFrame && mode !== 'none') drawFrame(performance.now());
        },
        resize() {
            if (mode === 'none') return;
            if (resize()) drawFrame(performance.now());
        },
        destroy() {
            stopLoop();
            width = 0;
            height = 0;
            railGradient = null;
        },
    };
}
