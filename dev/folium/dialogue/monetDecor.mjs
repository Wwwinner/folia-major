// 内置莫奈 MonetFloatingDecor 的浮动图标装饰层：读取 theme.lyricsIcons，用 folium.ui.icon 绘制。
const PARTICLE_COUNT = 10;

/** 把主题中的 PascalCase / kebab-case 图标名（含 Lucide* / *Icon 别名）转成 folium.ui.icon 接受的 kebab-case 候选名。 */
export function resolveLucideKebabCandidates(name) {
    if (typeof name !== 'string') return [];
    const trimmed = name.trim();
    if (!trimmed) return [];
    const candidates = [];
    const add = value => {
        if (value && !candidates.includes(value)) candidates.push(value);
    };
    const pushVariants = raw => {
        if (!raw) return;
        if (/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(raw)) add(raw);
        // 保留数字+小写字母紧邻形式（如 Rotate3d -> rotate-3d, Grid2x2 -> grid-2x2）。
        const compactNum = raw
            .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
            .replace(/([A-Z]+)([A-Z][a-z])/g, '$1-$2')
            .replace(/([a-zA-Z])(\d)/g, '$1-$2')
            .replace(/[_\s]+/g, '-')
            .replace(/-+/g, '-')
            .toLowerCase();
        add(compactNum.replace(/(\d)x-(\d)/g, '$1x$2'));
        add(compactNum);
        // 数字后接字母拆连字符（如 Music2Note -> music-2-note）。
        const splitNumAlpha = compactNum.replace(/(\d)([a-z])/g, '$1-$2');
        add(splitNumAlpha);
        // 连续数字逐位拆连字符（如 ArrowDown01 -> arrow-down-0-1）。
        if (/\d{2}/.test(splitNumAlpha)) add(splitNumAlpha.replace(/(\d)(?=\d)/g, '$1-'));
        // 连续大写字母逐字拆连字符（如 ArrowDownAZ -> arrow-down-a-z）。
        if (/[A-Z]{2}/.test(raw)) {
            const splitCaps = raw
                .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
                .replace(/([A-Z])(?=[A-Z])/g, '$1-')
                .replace(/([a-zA-Z])(\d)/g, '$1-$2')
                .replace(/(\d)([a-zA-Z])/g, '$1-$2')
                .replace(/[_\s]+/g, '-')
                .replace(/-+/g, '-')
                .toLowerCase();
            add(splitCaps);
        }
    };
    pushVariants(trimmed);
    if (/[A-Z]/.test(trimmed)) {
        const strippedPrefix = trimmed.startsWith('Lucide') && trimmed.length > 6 ? trimmed.slice(6) : '';
        const strippedSuffix = trimmed.endsWith('Icon') && trimmed.length > 4 ? trimmed.slice(0, -4) : '';
        pushVariants(strippedPrefix);
        pushVariants(strippedSuffix);
        if (strippedPrefix.endsWith('Icon') && strippedPrefix.length > 4) {
            pushVariants(strippedPrefix.slice(0, -4));
        }
    }
    return candidates;
}

/** 按内置莫奈的确定性公式生成浮动粒子布局。 */
export function buildDecorParticles(availableIcons) {
    if (!Array.isArray(availableIcons) || availableIcons.length === 0) return [];
    const particles = [];
    for (let i = 0; i < PARTICLE_COUNT; i++) {
        if (((i * 37 + 11) % 100) <= 20) continue;
        particles.push({
            id: i,
            x: ((i * 127 + 43) % 80) + 10,
            y: ((i * 211 + 17) % 80) + 5,
            size: 46 + ((i * 53) % 40),
            rotation: (i * 97) % 360,
            duration: 20 + ((i * 71) % 20),
            delay: ((i * 41) % 80) / 10,
            opacity: 0.06 + ((i * 31) % 12) / 100,
            iconName: availableIcons[i % availableIcons.length],
            reverse: i % 2 === 0,
        });
    }
    return particles;
}

export function mountMonetDecor(folium, container) {
    const layer = document.createElement('div');
    layer.className = 'dialogue-decor';
    layer.setAttribute('aria-hidden', 'true');
    layer.hidden = true;
    container.append(layer);

    const resolvedNames = new Map();
    const nodes = [];
    let iconsKey = null;
    let animatedState = null;
    let generation = 0;
    let disposed = false;

    const safeIcon = async (iconName, size, strokeWidth) => {
        try {
            return { svg: await folium.ui.icon(iconName, { size, strokeWidth, color: 'currentColor' }), failed: false };
        } catch {
            return { svg: null, failed: true };
        }
    };

    const loadIcon = async (rawName, size) => {
        const strokeWidth = 24 / size;
        if (resolvedNames.has(rawName)) {
            const cached = resolvedNames.get(rawName);
            if (!cached) return null;
            return (await safeIcon(cached, size, strokeWidth)).svg;
        }
        let hadFailure = false;
        for (const candidate of resolveLucideKebabCandidates(rawName)) {
            const { svg, failed } = await safeIcon(candidate, size, strokeWidth);
            if (svg) {
                resolvedNames.set(rawName, candidate);
                return svg;
            }
            if (failed) hadFailure = true;
        }
        // 仅在全部候选都确认不存在时缓存 null；网络或 chunk 加载异常允许下次重试。
        if (!hadFailure) resolvedNames.set(rawName, null);
        return null;
    };

    const applyMotion = animated => {
        for (const item of nodes) {
            item.animation?.cancel();
            item.animation = null;
            const { particle, element } = item;
            if (!animated) {
                element.style.opacity = String(particle.opacity);
                element.style.transform = `rotate(${particle.rotation}deg)`;
                continue;
            }
            element.style.removeProperty('opacity');
            element.style.removeProperty('transform');
            const dir = particle.reverse ? -1 : 1;
            const r = particle.rotation;
            const o = particle.opacity;
            item.animation = element.animate([
                { transform: `translate(${-15 * dir}px, ${40 * dir}px) rotate(${r}deg)`, opacity: o * 0.6 },
                { transform: `translate(${25 * dir}px, ${-60 * dir}px) rotate(${r + 120 * dir}deg)`, opacity: o * 1.2 },
                { transform: `translate(${-10 * dir}px, ${20 * dir}px) rotate(${r + 60 * dir}deg)`, opacity: o },
                { transform: `translate(${20 * dir}px, ${-40 * dir}px) rotate(${r + 180 * dir}deg)`, opacity: o * 1.3 },
                { transform: `translate(${-15 * dir}px, ${40 * dir}px) rotate(${r}deg)`, opacity: o * 0.7 },
            ], {
                duration: particle.duration * 1000,
                delay: particle.delay * 1000,
                iterations: Infinity,
                easing: 'ease-in-out',
                fill: 'backwards',
            });
        }
    };

    const clear = () => {
        for (const item of nodes) item.animation?.cancel();
        nodes.length = 0;
        layer.replaceChildren();
    };

    return {
        node: layer,
        sync(icons, animated) {
            const list = Array.isArray(icons) ? icons.filter(name => typeof name === 'string' && name.trim()) : [];
            const nextKey = list.join(',');
            if (nextKey !== iconsKey) {
                iconsKey = nextKey;
                generation += 1;
                const currentGen = generation;
                clear();
                const particles = buildDecorParticles(list);
                layer.hidden = particles.length === 0;
                for (const particle of particles) {
                    const element = document.createElement('div');
                    element.className = 'dialogue-decor-item';
                    element.style.left = `${particle.x}%`;
                    element.style.top = `${particle.y}%`;
                    element.style.opacity = String(particle.opacity);
                    element.style.transform = `rotate(${particle.rotation}deg)`;
                    layer.append(element);
                    nodes.push({ particle, element, animation: null });
                    void loadIcon(particle.iconName, particle.size).then(svg => {
                        if (disposed || currentGen !== generation || !svg) return;
                        element.replaceChildren(svg);
                    }, () => {});
                }
                animatedState = null;
            }
            if (animatedState !== animated) {
                animatedState = animated;
                applyMotion(animated);
            }
        },
        destroy() {
            disposed = true;
            generation += 1;
            clear();
            layer.remove();
        },
    };
}
