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
    let leaf = 1;
    while (leaf < cues.length) leaf *= 2;
    // Store the latest end and renderEnd of each subtree so an expired range can be skipped in one step.
    const maxEnds = new Float64Array(leaf * 2).fill(-Infinity);
    const maxRenderEnds = new Float64Array(leaf * 2).fill(-Infinity);
    for (let index = 0; index < cues.length; index++) {
        const end = cues[index].line.endTime;
        const renderEnd = cues[index].renderEnd;
        maxEnds[leaf + index] = end;
        maxRenderEnds[leaf + index] = renderEnd;
        boundaries.add(end);
        boundaries.add(monetGlowEndTime(end, renderEnd, MONET_GLOW_TAIL));
    }
    for (let node = leaf - 1; node > 0; node--) {
        maxEnds[node] = Math.max(maxEnds[2 * node], maxEnds[2 * node + 1]);
        maxRenderEnds[node] = Math.max(maxRenderEnds[2 * node], maxRenderEnds[2 * node + 1]);
    }
    return { cues, starts, maxEnds, maxRenderEnds, leaf, boundaries: [...boundaries].sort((a, b) => a - b) };
}

// 回看只画锚点附近的已开始台词；跟随时同时保留仍在说的早期台词。
export function visibleCues(timeline, time, reviewIndex, glowTail = 0, historyCount = 7) {
    const { cues, starts, maxEnds, maxRenderEnds, leaf } = timeline;
    const started = after(starts, time);
    const indices = [];
    const active = [];
    const overlap = [];
    const addOverlap = (node, first, last) => {
        const upperEnd = glowTail > 0
            ? Math.max(maxRenderEnds[node], maxEnds[node] + glowTail)
            : maxEnds[node];
        if (first >= started || upperEnd <= time) return;
        if (last - first === 1) {
            overlap.push(first);
            if (cues[first].line.endTime > time) active.push(first);
            return;
        }
        const middle = (first + last) / 2;
        addOverlap(node * 2, first, middle);
        addOverlap(node * 2 + 1, middle, last);
    };
    if (reviewIndex === null) addOverlap(1, 0, leaf);
    const anchor = reviewIndex ?? active.at(-1) ?? Math.max(0, started - 1);
    const first = Math.max(0, (reviewIndex ?? started - 1) - historyCount);
    if (reviewIndex !== null) {
        for (let i = first; i < Math.min(started, anchor + 8); i++) indices.push(i);
        return { started, anchor, indices, active };
    }
    // Retain interleaved cues only until their glow has faded; then the speaking rows join up again.
    for (let i = first; i < (overlap[0] ?? started); i++) indices.push(i);
    for (const index of overlap) indices.push(index);
    for (let i = Math.max(first, (overlap.at(-1) ?? started - 1) + 1); i < started; i++) indices.push(i);
    return { started, anchor, indices, active };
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
