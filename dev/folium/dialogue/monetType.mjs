// 字阶、间距和历史行取自宿主 Monet；句级双层光晕取自旧版 MonetSentenceText。
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
export const MONET_GLOW_TAIL = 0.6;

export function monetType(viewportWidth, railWidth, fontScale) {
    const screenScale = 1 + 0.16 * clamp((railWidth - 1536) / (2200 - 1536), 0, 1);
    const active = clamp(viewportWidth * 0.0275, 1.34 * 16, 2.28 * 16);
    const inactive = clamp(viewportWidth * 0.02, 1.08 * 16, 1.48 * 16);
    const font = active * 1.2 * fontScale * screenScale;
    return { font, inactiveScale: clamp(inactive / active, 0.72, 0.92), compositionWidth: Math.round(1520 * screenScale), screenScale };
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
export const monetCueDuration = (start, end) => Math.min(0.48, Math.max(0, end - start));

