import { MONET_GLOW_TAIL } from './monetType.mjs';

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

export function buildTimeline(lines) {
    const cues = lines.map((line, sourceIndex) => ({ line, sourceIndex }))
        .filter(({ line }) => line.fullText.trim())
        .sort((a, b) => a.line.startTime - b.line.startTime || a.sourceIndex - b.sourceIndex);
    const starts = cues.map(({ line }) => line.startTime);
    const boundaries = new Set(starts);
    let leaf = 1;
    while (leaf < cues.length) leaf *= 2;
    // Store the latest end of each subtree so an expired range can be skipped in one step.
    const maxEnds = new Float64Array(leaf * 2).fill(-Infinity);
    for (let index = 0; index < cues.length; index++) {
        const end = cues[index].line.endTime;
        maxEnds[leaf + index] = end;
        boundaries.add(end);
        boundaries.add(end + MONET_GLOW_TAIL);
    }
    for (let node = leaf - 1; node > 0; node--) maxEnds[node] = Math.max(maxEnds[2 * node], maxEnds[2 * node + 1]);
    return { cues, starts, maxEnds, leaf, boundaries: [...boundaries].sort((a, b) => a - b) };
}

// 回看只画锚点附近的已开始台词；跟随时同时保留仍在说的早期台词。
export function visibleCues(timeline, time, reviewIndex, glowTail = 0) {
    const { cues, starts, maxEnds, leaf } = timeline;
    const started = after(starts, time);
    const indices = [];
    const active = [];
    const overlap = [];
    const addOverlap = (node, first, last) => {
        if (first >= started || maxEnds[node] + glowTail <= time) return;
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
    const first = Math.max(0, (reviewIndex ?? started - 1) - 7);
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
