import { MONET_GLOW_TAIL, monetGlowEndTime } from './monetType.mjs';

// 找到第一个晚于当前时刻的边界；等于起点算开始，等于终点算结束。
export function after(values, time) {
    let low = 0;
    let high = values.length;
    while (low < high) {
        const middle = low + Math.floor((high - low) / 2);
        if (values[middle] > time) {
            high = middle;
            continue;
        }
        low = middle + 1;
    }
    return low;
}

const resolveRenderEnd = line => (
    Number.isFinite(line.renderHints?.renderEndTime)
        ? Math.max(line.endTime, line.renderHints.renderEndTime)
        : line.endTime
);

export function buildTimeline(lines) {
    const cues = lines.map((line, sourceIndex) => ({ line, sourceIndex, renderEnd: resolveRenderEnd(line) }))
        .filter(({ line }) => line.fullText.trim())
        .sort((a, b) => a.line.startTime - b.line.startTime || a.sourceIndex - b.sourceIndex);
    const starts = cues.map(({ line }) => line.startTime);
    const boundaries = new Set(starts);
    for (const { line, renderEnd } of cues) {
        boundaries.add(line.endTime);
        boundaries.add(monetGlowEndTime(line.endTime, renderEnd, MONET_GLOW_TAIL));
    }
    return { cues, starts, boundaries: [...boundaries].sort((a, b) => a - b) };
}

// 单焦点窗口：焦点永远是最新已开始的那一句（回看时是被选中的那一句），只在起点边界变化；
// 句间空隙与时间交叠都不会让焦点回退或提前交接，译文显隐与对齐锚点因此保持稳定。
export function visibleFocalCues(timeline, time, reviewIndex, historyCount = 7) {
    const { starts } = timeline;
    const started = after(starts, time);
    if (started === 0) return { started: 0, anchor: -1, indices: [] };
    const latest = started - 1;
    const anchor = reviewIndex === null ? latest : Math.max(0, Math.min(latest, reviewIndex));
    const first = Math.max(0, anchor - historyCount);
    const end = reviewIndex === null ? started : Math.min(started, anchor + 8);
    const indices = [];
    for (let i = first; i < end; i++) indices.push(i);
    return { started, anchor, indices };
}

// 焦点句的暖光强度：首帧即有 0.58 的柔光，0.28s 内舒展到 1，空隙里保持，交接后在 glowTail 内平滑熄灭。
export function focalCueGlow(time, startTime, handoffTime, isActive, staticMode = false, glowTail = MONET_GLOW_TAIL) {
    if (staticMode) return isActive ? 1 : 0;
    if (isActive) {
        if (time < startTime) return 0;
        const progress = Math.min(1, Math.max(0, (time - startTime) / 0.28));
        return 0.58 + 0.42 * (progress * progress * (3 - 2 * progress));
    }
    if (!Number.isFinite(handoffTime) || handoffTime <= startTime || glowTail <= 0) return 0;
    const afterHandoff = time - handoffTime;
    if (afterHandoff < 0 || afterHandoff >= glowTail) return 0;
    const remaining = 1 - Math.min(1, Math.max(0, afterHandoff / glowTail));
    return remaining * remaining * (3 - 2 * remaining);
}
