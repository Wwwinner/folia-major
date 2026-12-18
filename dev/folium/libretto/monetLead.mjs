// 莫奈同源极简「待续细光丝」：沿用左上角 1px 渐变竖线的平面语言，
// 在当前句下方以水平 1px 渐变光丝与微光点安静呼吸，临近下一句开口前轻柔舒展提亮。
export const LEAD_APPROACH_WINDOW = 1.2;

const smoothstep = value => value * value * (3 - 2 * value);

/** 距下一句开始前 LEAD_APPROACH_WINDOW 秒内返回 0..1 的平滑舒展提亮进度。 */
export function resolveLeadApproach(time, nextStartTime) {
    if (!Number.isFinite(time) || !Number.isFinite(nextStartTime)) return 0;
    const remaining = nextStartTime - time;
    if (remaining <= 0 || remaining >= LEAD_APPROACH_WINDOW) return 0;
    return smoothstep(1 - remaining / LEAD_APPROACH_WINDOW);
}

/** 选出需要预示的下一句未开始台词；开场前、回看中或已播完返回 null。 */
export function selectNextLeadTarget(cues, started, reviewIndex) {
    if (reviewIndex !== null || started <= 0 || started >= cues.length) return null;
    return {
        index: started,
        startTime: cues[started].line.startTime,
    };
}
