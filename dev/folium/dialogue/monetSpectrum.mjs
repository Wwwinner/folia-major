// 内置莫奈 AudioOverlay 的轮廓与 FFT 滤波，读取 Folium 公开的音频数据。
const COUNT = 72;
const MIN_BIN = 6;
const SHAPE = Array.from({ length: COUNT }, (_, i) => {
    const index = i / (COUNT - 1);
    return {
        index,
        envelope: Math.sin(index * Math.PI),
        still: 0.12 + (Math.sin(i * 0.35) * 0.5 + 0.5) * 0.42,
        profile: Math.log10(1 + index * 9) * 10,
        contour: 0.92 + Math.sin(index * Math.PI * 3.4 - Math.PI * 0.3) * 0.08 + Math.sin(index * Math.PI * 9.2 + Math.PI * 0.2) * 0.035,
        radius: Math.round(2 + Math.abs(index - 0.5) * 6),
        noise: 16 + (1 - index) * 12,
        power: 1.8 + (1 - index) * 0.4,
        lift: (0.52 + index * 0.62) * (0.92 + Math.sqrt(index) * 0.14),
    };
});

export function mountMonetSpectrum(canvas, ctx) {
    const ink = canvas.getContext('2d');
    if (!ink) return null;

    const still = ctx.staticMode || ctx.isPreview;
    const bins = new Float64Array(COUNT);
    const bands = new Float64Array(11);
    const points = new Float32Array(COUNT);
    let spectrumLength = 0;
    let stopFrame = null;
    let running = false;
    let width = 0;
    let height = 0;
    let color;
    let mode;
    let gradient;
    let scale;
    let staticBars;
    let staticLine;
    let fill;

    const traceWave = () => {
        const step = width / (COUNT - 1);
        ink.moveTo(0, points[0]);
        for (let i = 0; i < COUNT - 1; i++) ink.quadraticCurveTo(i * step, points[i], (i + 0.5) * step, (points[i] + points[i + 1]) / 2);
        ink.lineTo(width, points[COUNT - 1]);
    };

    function draw(now) {
        const raw = still ? null : ctx.audio.getSpectrum();
        const length = raw?.length ?? 0;
        const hasRaw = length > MIN_BIN;
        if (hasRaw && length !== spectrumLength) {
            const binScale = Math.log(length - MIN_BIN + 1);
            for (let i = 0; i < COUNT; i++) bins[i] = MIN_BIN + Math.expm1(SHAPE[i].index * binScale);
            spectrumLength = length;
        }
        if (!still && !hasRaw) {
            const { bass, lowMid, mid, vocal, treble } = ctx.audio.getBands();
            bands[0] = Math.min(1, bass * 1.08);
            bands[1] = bass * 0.96;
            bands[2] = bass * 0.74 + lowMid * 0.26;
            bands[3] = lowMid;
            bands[4] = lowMid * 0.58 + mid * 0.42;
            bands[5] = mid;
            bands[6] = mid * 0.42 + vocal * 0.58;
            bands[7] = vocal;
            bands[8] = vocal * 0.48 + treble * 0.52;
            bands[9] = treble;
            bands[10] = treble * 0.82;
        }
        const energy = still ? 0 : Math.max(0.08, ctx.audio.getPower()) * 0.04;
        ink.clearRect(0, 0, width, height);
        ink.fillStyle = still ? staticBars : gradient;
        const gap = width / COUNT;
        const isBar = mode === 'bar';
        for (let i = 0; i < COUNT; i++) {
            const shape = SHAPE[i];
            let amplitude;
            if (still) {
                amplitude = shape.still * (isBar ? 0.8 : 1);
            }
            if (!still && hasRaw) {
                const center = bins[i];
                const radius = shape.radius;
                let sum = 0;
                let weight = 0;
                for (let bin = Math.max(MIN_BIN, Math.floor(center - radius)); bin <= Math.min(length - 1, Math.ceil(center + radius)); bin++) {
                    const contribution = Math.max(.1, 1 - Math.abs(bin - center) / (radius + 1));
                    sum += raw[bin] * contribution;
                    weight += contribution;
                }
                const normalized = Math.max(0, (sum / weight - shape.noise) / (255 - shape.noise));
                amplitude = Math.min(1, normalized ** shape.power * shape.lift);
            }
            if (!still && !hasRaw) {
                const from = Math.floor(shape.profile);
                const to = Math.min(from + 1, bands.length - 1);
                amplitude = Math.min(1, (bands[from] + (bands[to] - bands[from]) * (shape.profile - from)) * shape.contour);
            }
            if (!still) {
                const pulse = running && isBar ? (Math.sin(i * 0.45 + now * 0.006) * 0.5 + 0.5) * 0.02 : 0;
                const wave = running && !isBar
                    ? (Math.sin(i * 0.24 + now * 0.004) * 0.08 + Math.sin(i * 0.68 + now * 0.0028) * 0.05) * 0.04 : 0;
                amplitude = Math.max(0, energy + amplitude * (isBar ? 0.82 : 0.8) + pulse + wave);
            }
            const level = amplitude * shape.envelope;
            if (isBar) {
                const barHeight = height * (0.02 + level);
                ink.fillRect(i * gap + gap * .14, height - barHeight, Math.max(1.35, gap * .34), barHeight);
                continue;
            }
            points[i] = height * (1 - level);
        }
        if (isBar) return;
        ink.beginPath();
        traceWave();
        ink.lineTo(width, height);
        ink.lineTo(0, height);
        ink.closePath();
        ink.fillStyle = fill;
        ink.fill();
        ink.beginPath();
        traceWave();
        ink.strokeStyle = still ? staticLine : gradient;
        ink.lineWidth = 2;
        ink.lineCap = 'round';
        ink.stroke();
    }

    const stop = () => {
        running = false;
        stopFrame?.();
        stopFrame = null;
    };

    return {
        sync(nextMode, nextColor, active, nextScale, changed = false) {
            const modeChanged = nextMode !== mode;
            mode = nextMode;
            if (nextMode === 'none') {
                stop();
                return;
            }
            const repaint = changed || modeChanged || color !== nextColor || scale !== nextScale || !gradient;
            if (repaint) {
                width = canvas.clientWidth;
                height = canvas.clientHeight;
                if (!width || !height) {
                    stop();
                    return;
                }
                scale = nextScale;
                const base = devicePixelRatio;
                const ratio = scale > 1 ? Math.max(base, Math.min(base * scale, 3)) : base * scale;
                const pixelWidth = Math.max(1, Math.floor(width * ratio));
                const pixelHeight = Math.max(1, Math.floor(height * ratio));
                if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
                    canvas.width = pixelWidth;
                    canvas.height = pixelHeight;
                }
                ink.setTransform(ratio, 0, 0, ratio, 0, 0);
                color = nextColor;
                staticBars = `color-mix(in srgb, ${color} 90%, transparent)`;
                staticLine = `color-mix(in srgb, ${color} 96%, transparent)`;
                gradient = ink.createLinearGradient(0, 0, width, 0);
                gradient.addColorStop(0, `color-mix(in srgb, ${color} 72%, transparent)`);
                gradient.addColorStop(.5, `color-mix(in srgb, ${color} 94%, transparent)`);
                gradient.addColorStop(1, `color-mix(in srgb, ${color} 72%, transparent)`);
                fill = ink.createLinearGradient(0, 0, 0, height);
                fill.addColorStop(0, `color-mix(in srgb, ${color} 24%, transparent)`);
                fill.addColorStop(1, 'transparent');
            }
            if (!width || !height) return;
            if (still || !active) {
                stop();
                if (!still || repaint) draw(0);
                return;
            }
            if (!running) {
                running = true;
                stopFrame = ctx.onFrame(draw);
            }
        },
        stop,
    };
}
