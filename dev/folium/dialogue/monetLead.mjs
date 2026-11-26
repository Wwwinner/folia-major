// 莫奈同源极简「待续细光丝」：沿用左上角 1px 渐变竖线的平面语言，
// 在当前句下方以水平 1px 渐变光丝与微光点安静呼吸，临近下一句开口前轻柔舒展提亮。
export const LEAD_APPROACH_WINDOW = 1.2;

const clamp01 = value => Math.max(0, Math.min(1, value));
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

const DEFAULT_LEAD_OPTIONS = {
    baseOpacity: 0.56,
    breathPeak: 0.72,
    breathTrough: 0.40,
    lineScaleDelta: 0.62,
    lineBaseOpacity: 0.62,
    dotScaleDelta: 0.35,
    dotBaseOpacity: 0.55,
    glintMaxOpacity: 0.92,
};

export function createMonetLead(stack, options = {}) {
    const config = { ...DEFAULT_LEAD_OPTIONS, ...options };
    const node = document.createElement('div');
    node.className = 'dialogue-lead';
    node.setAttribute('aria-hidden', 'true');
    node.hidden = true;

    const dot = document.createElement('span');
    dot.className = 'dialogue-lead-dot';

    const line = document.createElement('span');
    line.className = 'dialogue-lead-line';

    const glint = document.createElement('span');
    glint.className = 'dialogue-lead-glint';
    line.append(glint);

    node.append(dot, line);
    stack.append(node);

    let target = null;
    let animated = false;
    let breathAnim = null;
    let fadeAnim = null;
    let fadeKind = null;
    let lastApproach = -1;

    const clearFade = () => {
        fadeAnim?.cancel();
        fadeAnim = null;
        fadeKind = null;
    };

    const stopBreath = () => {
        breathAnim?.cancel();
        breathAnim = null;
        node.removeAttribute('data-breathing');
    };

    const startBreath = () => {
        if (breathAnim || fadeKind === 'in' || !animated || node.hidden) return;
        node.setAttribute('data-breathing', '');
        // 起止透明度与静态 CSS / 淡入终值完全对齐，避免过渡跳变。
        breathAnim = node.animate([
            { opacity: config.baseOpacity },
            { opacity: config.breathPeak },
            { opacity: config.breathTrough },
            { opacity: config.baseOpacity },
        ], {
            duration: 3600,
            iterations: Infinity,
            easing: 'ease-in-out',
        });
    };

    const applyApproach = value => {
        const clamped = clamp01(value);
        if (Math.abs(clamped - lastApproach) < 0.004 && !(clamped === 0 && lastApproach !== 0)) return;
        lastApproach = clamped;
        // 临近开口前 1.2s：细光丝平滑舒展，起笔光点微亮，一道柔光轻掠。
        const lineScale = 1 + clamped * config.lineScaleDelta;
        const dotScale = 1 + clamped * config.dotScaleDelta;
        line.style.transform = `scaleX(${lineScale.toFixed(4)})`;
        line.style.opacity = (config.lineBaseOpacity + clamped * (1 - config.lineBaseOpacity)).toFixed(3);
        dot.style.transform = `scale(${dotScale.toFixed(4)})`;
        dot.style.opacity = (config.dotBaseOpacity + clamped * (1 - config.dotBaseOpacity)).toFixed(3);
        glint.style.opacity = (clamped * config.glintMaxOpacity).toFixed(3);
        glint.style.transform = `translateX(calc(var(--dialogue-side, 1) * ${(clamped * 225 - 60).toFixed(2)}%))`;
    };

    const hide = animateOut => {
        if (fadeKind === 'out' && animateOut) {
            target = null;
            lastApproach = -1;
            return;
        }
        const wasHidden = node.hidden;
        // 先读取当前生效的实时透明度，再取消呼吸/淡入动画，确保淡出起点平滑衔接。
        const rawOpacity = !wasHidden && animateOut ? Number(getComputedStyle(node).opacity) : 0;
        const startOpacity = Number.isFinite(rawOpacity) ? rawOpacity : config.baseOpacity;
        target = null;
        lastApproach = -1;
        stopBreath();
        clearFade();
        if (wasHidden) return;
        if (!animateOut || startOpacity <= 0.005) {
            node.hidden = true;
            return;
        }
        fadeKind = 'out';
        fadeAnim = node.animate([
            { opacity: startOpacity, transform: 'translateY(0)' },
            { opacity: 0, transform: 'translateY(-4px)' },
        ], { duration: 220, easing: 'cubic-bezier(.32,.72,0,1)', fill: 'forwards' });
        const anim = fadeAnim;
        anim.onfinish = () => {
            if (fadeAnim !== anim) return;
            if (!target) node.hidden = true;
            clearFade();
        };
        anim.oncancel = () => {
            if (fadeAnim === anim) {
                fadeAnim = null;
                fadeKind = null;
            }
        };
    };

    return {
        node,
        sync(nextTarget, nextAnimated, animateTransitions) {
            animated = Boolean(nextAnimated);
            if (!nextTarget) {
                hide(animateTransitions && animated);
                return;
            }
            const wasHidden = node.hidden || fadeKind === 'out';
            const changedTarget = target?.index !== nextTarget.index;
            target = nextTarget;
            // 仅在之前处于淡出态或关闭动效时取消 fadeAnim；保留进行中的淡入避免截断跳变。
            if (fadeKind === 'out' || !animated) clearFade();
            node.hidden = false;
            // 始终保持在 stack 尾部，紧贴最新已开始台词下方。
            if (stack.lastElementChild !== node) stack.append(node);
            if (changedTarget || wasHidden) {
                lastApproach = -1;
                applyApproach(0);
            }
            if (wasHidden && animateTransitions && animated) {
                stopBreath();
                fadeKind = 'in';
                fadeAnim = node.animate([
                    { opacity: 0, transform: 'translateY(6px)' },
                    { opacity: config.baseOpacity, transform: 'translateY(0)' },
                ], { duration: 320, easing: 'cubic-bezier(.32,.72,0,1)' });
                const anim = fadeAnim;
                anim.onfinish = () => {
                    if (fadeAnim !== anim) return;
                    fadeAnim = null;
                    fadeKind = null;
                    if (animated && !node.hidden) startBreath();
                };
                anim.oncancel = () => {
                    if (fadeAnim === anim) {
                        fadeAnim = null;
                        fadeKind = null;
                    }
                };
            } else if (animated) {
                startBreath();
            } else {
                stopBreath();
            }
        },
        paintApproach(time) {
            if (!target || node.hidden) return;
            applyApproach(animated ? resolveLeadApproach(time, target.startTime) : 0);
        },
        setAnimated(nextAnimated) {
            const flag = Boolean(nextAnimated);
            if (animated === flag) return;
            animated = flag;
            if (!animated) {
                clearFade();
                stopBreath();
                applyApproach(0);
                if (!target) node.hidden = true;
            } else if (target && !node.hidden) {
                startBreath();
            }
        },
        destroy() {
            clearFade();
            stopBreath();
            target = null;
            lastApproach = -1;
            node.remove();
        },
    };
}
