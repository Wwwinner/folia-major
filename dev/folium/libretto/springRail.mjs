// 用莫奈的过阻尼弹簧推动台词轨道，静止时释放动画帧。
const stiffness = 142;
const damping = 28;
const mass = 0.82;
const discriminant = Math.sqrt(damping * damping - 4 * mass * stiffness);
const slow = (-damping + discriminant) / (2 * mass);
const fast = (-damping - discriminant) / (2 * mass);

/** 解析积分保留当前速度，继承的速度若将穿过目标则在目标处停住。 */
export function stepOverdampedSpring(current, target, velocity, dtSec) {
    const dt = Math.min(0.05, Math.max(0, dtSec));
    if (dt === 0) return { y: current, velocity };
    const distance = current - target;
    const slowCoefficient = (velocity - fast * distance) / (slow - fast);
    const slowPart = slowCoefficient * Math.exp(slow * dt);
    const fastPart = (distance - slowCoefficient) * Math.exp(fast * dt);
    const remaining = slowPart + fastPart;
    if (distance === 0 || Math.sign(distance) !== Math.sign(remaining)) return { y: target, velocity: 0 };
    return { y: target + remaining, velocity: slow * slowPart + fast * fastPart };
}

const atRest = ({ y, target, velocity }) => Math.abs(y - target) < 0.2 && Math.abs(velocity) < 1;
const place = ({ node, y }) => { node.style.transform = `translateY(${y}px)`; };

export function createSpringRail() {
    const entries = new Map();
    const moving = new Set();
    let frame = null;
    let previous = null;

    function sleep() {
        if (frame !== null) cancelAnimationFrame(frame);
        frame = null;
        previous = null;
    }

    function tick(now) {
        frame = null;
        const dt = previous === null ? 0 : (now - previous) / 1000;
        previous = now;
        for (const entry of moving) {
            const next = stepOverdampedSpring(entry.y, entry.target, entry.velocity, dt);
            entry.y = next.y;
            entry.velocity = next.velocity;
            if (atRest(entry)) {
                entry.y = entry.target;
                entry.velocity = 0;
                moving.delete(entry);
            }
            place(entry);
        }
        if (moving.size) frame = requestAnimationFrame(tick);
        else previous = null;
    }

    function remove(key) {
        moving.delete(entries.get(key));
        entries.delete(key);
        if (!moving.size) sleep();
    }

    function snap(key, node, y) {
        remove(key);
        const entry = { node, y, target: y, velocity: 0 };
        entries.set(key, entry);
        place(entry);
    }

    function setTarget(key, node, target, { y = target, velocity = 0 } = {}) {
        let entry = entries.get(key);
        if (!entry) {
            entry = { node, y, target, velocity };
            entries.set(key, entry);
            place(entry);
        }
        entry.target = target;
        if (entry.y === target && entry.velocity === 0) return;
        moving.add(entry);
        if (frame === null) frame = requestAnimationFrame(tick);
    }

    return {
        setTarget,
        snap,
        read(key) {
            const entry = entries.get(key);
            return entry && { y: entry.y, velocity: entry.velocity };
        },
        remove,
        stopAll() {
            sleep();
            moving.clear();
            entries.clear();
        },
    };
}
