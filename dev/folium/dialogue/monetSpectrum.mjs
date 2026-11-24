// 使用 Folium 提供的实时 FFT，按内置莫奈的对数频段、边缘包络和 72 柱绘制。
const COUNT = 72;
const MIN_BIN = 6;
const ENVELOPE = Float32Array.from({ length: COUNT }, (_, index) => Math.sin(index / (COUNT - 1) * Math.PI));

export function mountMonetSpectrum(canvas, ctx) {
    const ink = canvas.getContext('2d');
    if (!ink) return null;

    const bins = new Float32Array(COUNT);
    const points = new Float32Array(COUNT);
    let spectrumLength = 0;
    let frame = 0;
    let running = false;
    let width = 0;
    let height = 0;
    let color;
    let mode;
    let gradient;
    let scale;
    let fill;

    function draw(now) {
        const raw = ctx.audio.getSpectrum();
        const length = raw?.length ?? 0;
        const hasRaw = length > MIN_BIN;
        if (hasRaw && length !== spectrumLength) {
            const binScale = Math.log(length - MIN_BIN + 1);
            for (let i = 0; i < COUNT; i++) bins[i] = MIN_BIN + Math.expm1(i / (COUNT - 1) * binScale);
            spectrumLength = length;
        }
        const { bass, lowMid, mid, vocal, treble } = ctx.audio.getBands();
        const energy = Math.max(0.08, ctx.audio.getPower());
        ink.clearRect(0, 0, width, height);
        ink.fillStyle = gradient;
        const gap = width / COUNT;
        for (let i = 0; i < COUNT; i++) {
            const index = i / (COUNT - 1);
            let band = index < 0.12 ? bass : index < 0.3 ? lowMid : index < 0.57 ? mid : index < 0.8 ? vocal : treble;
            if (hasRaw) {
                const center = bins[i];
                const radius = Math.round(2 + Math.abs(index - .5) * 6);
                let sum = 0;
                let weight = 0;
                for (let bin = Math.max(MIN_BIN, Math.floor(center - radius)); bin <= Math.min(length - 1, Math.ceil(center + radius)); bin++) {
                    const contribution = Math.max(.1, 1 - Math.abs(bin - center) / (radius + 1));
                    sum += raw[bin] * contribution;
                    weight += contribution;
                }
                const floor = 16 + (1 - index) * 12;
                band = (Math.max(0, (sum / weight - floor) / (255 - floor)) ** (1.8 + (1 - index) * .4))
                    * (.52 + .62 * index) * (.92 + .14 * Math.sqrt(index));
            }
            const pulse = running ? (Math.sin(i * .45 + now * .006) * .5 + .5) * .02 : 0;
            const amplitude = (energy * .04 + band * .82 + pulse) * ENVELOPE[i];
            if (mode === 'bar') {
                const barHeight = height * (.02 + amplitude);
                ink.fillRect(i * gap + gap * .14, height - barHeight, Math.max(1.35, gap * .34), barHeight);
                continue;
            }
            points[i] = height * (1 - amplitude);
        }
        if (mode === 'bar') return;
        const step = width / (COUNT - 1);
        ink.beginPath();
        ink.moveTo(0, points[0]);
        for (let i = 0; i < COUNT - 1; i++) ink.quadraticCurveTo(i * step, points[i], (i + .5) * step, (points[i] + points[i + 1]) / 2);
        ink.lineTo(width, points[COUNT - 1]);
        ink.strokeStyle = gradient;
        ink.lineWidth = 2;
        ink.stroke();
        ink.lineTo(width, height);
        ink.lineTo(0, height);
        ink.closePath();
        ink.fillStyle = fill;
        ink.fill();
    }

    const tick = now => {
        draw(now);
        frame = requestAnimationFrame(tick);
    };
    const stop = () => {
        running = false;
        cancelAnimationFrame(frame);
        frame = 0;
    };

    return {
        sync(nextMode, nextColor, active, nextScale, changed = false) {
            if (nextMode === 'none') {
                stop();
                return;
            }
            if (changed || color !== nextColor || scale !== nextScale || !gradient) {
                width = canvas.clientWidth;
                height = canvas.clientHeight;
                if (!width || !height) {
                    stop();
                    return;
                }
                scale = nextScale;
                const base = devicePixelRatio;
                const ratio = scale > 1 ? Math.max(base, Math.min(base * scale, 3)) : base * scale;
                canvas.width = Math.round(width * ratio);
                canvas.height = Math.round(height * ratio);
                ink.setTransform(ratio, 0, 0, ratio, 0, 0);
                color = nextColor;
                gradient = ink.createLinearGradient(0, 0, width, 0);
                gradient.addColorStop(0, `color-mix(in srgb, ${color} 72%, transparent)`);
                gradient.addColorStop(.5, `color-mix(in srgb, ${color} 94%, transparent)`);
                gradient.addColorStop(1, `color-mix(in srgb, ${color} 72%, transparent)`);
                fill = ink.createLinearGradient(0, 0, 0, height);
                fill.addColorStop(0, `color-mix(in srgb, ${color} 24%, transparent)`);
                fill.addColorStop(1, 'transparent');
            }
            if (!width || !height) return;
            mode = nextMode;
            if (!active) {
                stop();
                draw(0);
                return;
            }
            if (!running) {
                running = true;
                frame = requestAnimationFrame(tick);
            }
        },
        stop,
    };
}
