// 排版与滚动基准：内置莫奈的 monetLyricsModel 和 monetRailLayout。
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
export const MONET_GLOW_TAIL = 0.6;

// 与内置莫奈同一组 scroll spring；采样一次后交给浏览器插值，不在歌词时钟上逐帧写位置。
const discriminant = Math.sqrt(28 ** 2 - 4 * 0.82 * 142);
const slow = (-28 + discriminant) / (2 * 0.82);
const fast = (-28 - discriminant) / (2 * 0.82);
export const MONET_SCROLL_MS = 820;
export const MONET_SCROLL_EASE = `linear(${Array.from({ length: 33 }, (_, step) => {
    if (step === 32) return 1;
    const time = step / 32 * MONET_SCROLL_MS / 1000;
    return (1 - (fast * Math.exp(slow * time) - slow * Math.exp(fast * time)) / (fast - slow)).toFixed(5);
}).join(', ')})`;

export function monetType(viewportWidth, railWidth, fontScale, subtitleScale) {
    const screenScale = 1 + 0.16 * clamp((railWidth - 1536) / (2200 - 1536), 0, 1);
    const font = clamp(viewportWidth * 0.0275, 1.34 * 16, 2.28 * 16) * fontScale * screenScale;
    const inactive = clamp(viewportWidth * 0.02, 1.08 * 16, 1.48 * 16) * fontScale * screenScale;
    const subtitle = clamp(viewportWidth * 0.0128, 0.94 * 16, 1.14 * 16) * fontScale * screenScale * subtitleScale;
    const railHeight = Math.round(Math.max(520 * screenScale, font * 1.18 * 7));
    return { font, subtitle, railHeight, inactiveScale: clamp(inactive / font, 0.72, 0.92), compositionWidth: Math.round(1520 * screenScale), screenScale };
}

export function monetHistory(distance, inactiveScale) {
    const away = Math.max(distance - 1, 0);
    return {
        scale: clamp(inactiveScale * 0.9 ** away, 0.68, 0.92),
        opacity: Math.max(0.28, 0.52 - away * 0.12),
        blur: 1.1 + away * 0.7,
    };
}

export function monetSentenceGlow(time, start, end) {
    if (time <= start || end <= start) return 0;
    const rise = Math.min(0.32, (end - start) * 0.25);
    const progress = time < end ? clamp((time - start) / rise, 0, 1) : 1 - clamp((time - end) / MONET_GLOW_TAIL, 0, 1);
    return progress * progress * (3 - 2 * progress);
}

// 短句在自己的结束点前完成入场。
export const monetCueDuration = (start, end) => Math.min(0.28, Math.max(0, end - start));

