import { after, buildTimeline, visibleCues } from './dialogueTimeline.mjs';
import { dialogueStyles } from './dialogueStyles.mjs';
import { MONET_GLOW_TAIL, monetCueDuration, monetHistory, monetSentenceGlow, monetType } from './monetType.mjs';

// 独立歌词动画：沿用莫奈文字层次，只显示已经开始的整句对白。
const clamp01 = value => Math.max(0, Math.min(1, value));
const FOLLOW_SECONDS = 0.33;
const REVIEW_IDLE_MS = 6500;

function mountDialogue(folium, container, ctx) {
    const timeline = buildTimeline(ctx.lines);
    const { cues, boundaries } = timeline;
    const timeNow = () => ctx.staticMode && ctx.staticLineIndex !== null
        ? ctx.lines[ctx.staticLineIndex]?.startTime ?? ctx.lyricTime.get() : ctx.lyricTime.get();
    const liveWindow = folium.env.context === 'main';
    const interactive = liveWindow && !ctx.isPreview && !ctx.staticMode;
    const mediaMotion = matchMedia('(prefers-reduced-motion: reduce)');
    const controller = new AbortController();
    const { signal } = controller;
    const root = document.createElement('div');
    root.className = 'dialogue';
    root.dataset.dialogue = '';
    root.toggleAttribute('data-dialogue-interactive', interactive);
    const style = document.createElement('style');
    style.textContent = dialogueStyles;
    const poster = document.createElement('div');
    poster.className = 'dialogue-poster';
    const column = document.createElement('div');
    column.className = 'dialogue-column';
    const header = document.createElement('header');
    header.className = 'dialogue-meta';
    for (const [field, tag] of [['artist', 'p'], ['title', 'h2'], ['album', 'p']]) {
        const value = ctx.song?.[field]?.trim();
        if (!value) continue;
        const item = document.createElement(tag);
        item.className = `dialogue-${field}`;
        item.textContent = value;
        header.append(item);
    }
    header.hidden = !header.hasChildNodes();
    const cover = document.createElement('img');
    cover.className = 'dialogue-cover';
    cover.alt = '';
    cover.hidden = true;
    cover.decoding = 'async';
    const viewport = document.createElement('div');
    viewport.className = 'dialogue-window';
    viewport.setAttribute('role', 'region');
    viewport.setAttribute('aria-label', folium.i18n.text('region'));
    if (interactive && cues.length) viewport.tabIndex = 0;
    const stack = document.createElement('div');
    stack.className = 'dialogue-stack';
    viewport.append(stack);
    const empty = document.createElement('p');
    empty.className = 'dialogue-empty';
    empty.textContent = folium.i18n.text(cues.length ? 'waiting' : 'empty');
    const back = document.createElement('button');
    back.type = 'button';
    back.className = 'dialogue-back';
    back.textContent = folium.i18n.text('back');
    back.hidden = true;
    viewport.append(empty);
    column.append(header, viewport, back);
    poster.append(column, cover);
    root.append(style, poster);
    container.append(root);

    const rows = new Map();
    let boundary = -1;
    let previousTime = NaN;
    let latest = -1;
    let review = null;
    let idle;
    let movement;
    let offset = 0;
    let glowRows = [];
    let glowStrength = 0;
    let inactiveScale = 0.72;
    let theme;
    let scale;
    let reduced = false;
    let paused;
    let coverUrl;
    let touchY;
    let wheelDistance = 0;

    const offsetTo = next => {
        if (offset === next && stack.style.transform) return;
        offset = next;
        stack.style.transform = `translateY(${next}px)`;
    };

    const paintMovement = time => {
        if (!movement) return;
        const progress = clamp01((time - movement.start) / FOLLOW_SECONDS);
        if (progress >= 1) {
            offsetTo(movement.to);
            movement = undefined;
            return;
        }
        offsetTo(movement.to + (movement.from - movement.to) * (1 - progress) ** 3);
    };

    const align = (index, active, from, start) => {
        const anchor = rows.get(index);
        let to = anchor ? -anchor.node.offsetTop - anchor.node.offsetHeight / 2 : 0;
        if (anchor) {
            const first = active.length ? rows.get(active[0]).node : anchor.node;
            const last = active.length ? rows.get(active.at(-1)).node : anchor.node;
            const height = viewport.clientHeight;
            const end = last.offsetTop + last.offsetHeight;
            const fitsMask = end - first.offsetTop <= height * 0.77;
            const min = height * (fitsMask ? 0.10 : 0) - stack.offsetTop - first.offsetTop;
            const max = height * (fitsMask ? 0.87 : 1) - stack.offsetTop - end;
            if (min > max) {
                // If the block cannot fit, show the newest line instead of clipping it below the viewport.
                const anchorTop = stack.offsetTop + anchor.node.offsetTop;
                const top = -anchorTop;
                const bottom = height - anchorTop - anchor.node.offsetHeight;
                to = bottom >= top ? Math.min(bottom, Math.max(top, to)) : top;
                from = undefined;
            }
            if (min <= max) {
                to = Math.min(max, Math.max(min, to));
                if (from !== undefined) from = Math.min(max, Math.max(min, from));
            }
            viewport.toggleAttribute('data-dialogue-tight', !fitsMask);
        }
        movement = from !== undefined && from !== to ? { from, to, start } : undefined;
        offsetTo(movement?.from ?? to);
    };

    const paintGlow = time => {
        for (const row of glowRows) {
            const { startTime, endTime, isChorus } = row.line;
            const intensity = reduced || ctx.staticMode ? Number(time >= startTime && time < endTime)
                : monetSentenceGlow(time, startTime, endTime);
            const alpha = clamp01(intensity * (isChorus ? 1 : 0.88) * glowStrength);
            if (alpha === row.glow) continue;
            row.glow = alpha;
            row.text.style.setProperty('--dialogue-glow-alpha', String(alpha));
        }
    };

    const applyTypeSize = () => {
        const { font, inactiveScale: nextInactiveScale, compositionWidth, screenScale } = monetType(innerWidth, container.clientWidth, scale);
        inactiveScale = nextInactiveScale;
        root.style.setProperty('--dialogue-font', `${font}px`);
        root.style.setProperty('--dialogue-composition', `${compositionWidth}px`);
        root.style.setProperty('--dialogue-screen-scale', String(screenScale));
        root.style.setProperty('--dialogue-rail-inset', `${Math.round(font * 1.2)}px`);
    };

    function render(time, transitionStart) {
        const tail = !reduced && !ctx.staticMode && glowStrength > 0 ? MONET_GLOW_TAIL : 0;
        const { started, anchor, indices, active } = visibleCues(timeline, time, review, tail);
        latest = started - 1;
        // Keep a surviving line in place while older rows leave the window.
        const referenceIndex = transitionStart !== undefined ? indices.find(index => rows.has(index)) : undefined;
        const reference = rows.get(referenceIndex)?.node;
        const from = reference ? reference.offsetTop + offset : undefined;
        const nextIndices = new Set(indices);
        const focused = root.getRootNode().activeElement;
        for (const [index, row] of rows) {
            if (nextIndices.has(index)) continue;
            if (row.node.contains(focused)) viewport.focus({ preventScroll: true });
            row.entrance?.cancel();
            row.node.remove();
            rows.delete(index);
        }
        let sibling = stack.firstElementChild;
        glowRows = [];
        const animateCues = transitionStart !== undefined;
        const measures = [];
        for (const index of indices) {
            const line = cues[index].line;
            const speaking = time < line.endTime;
            let row = rows.get(index);
            if (!row) {
                const node = document.createElement('div');
                node.className = 'dialogue-cue';
                node.dataset.dialogueIndex = String(index);
                const text = document.createElement(interactive ? 'button' : 'span');
                text.className = 'dialogue-text';
                text.textContent = line.fullText;
                text.toggleAttribute('data-dialogue-chorus', Boolean(line.isChorus));
                if (text instanceof HTMLButtonElement) text.type = 'button';
                node.append(text);
                row = { node, line, text, glow: 0, entrance: null };
                rows.set(index, row);
            }
            if (row.node !== sibling) stack.insertBefore(row.node, sibling);
            sibling = row.node.nextElementSibling;
            row.node.dataset.dialogueState = speaking ? 'active' : 'past';
            const duration = monetCueDuration(line.startTime, line.endTime);
            const elapsed = time - line.startTime;
            if (animateCues && speaking && elapsed < duration && !row.entrance) {
                // Anchor the start at the cue's clock, then let Chromium interpolate even between lyric samples.
                row.entrance = row.text.animate([
                    { opacity: .46, translate: '0 .34em', scale: .95 },
                    { opacity: 1, translate: '0 0', scale: 1 },
                ], { duration: duration * 1000, easing: 'cubic-bezier(.16,1,.3,1)' });
                row.entrance.currentTime = elapsed * 1000;
            }
            if ((!animateCues || !speaking) && row.entrance) {
                row.entrance.cancel();
                row.entrance = null;
            }
            const tone = speaking ? { scale: 1, opacity: 1, blur: 0 } : monetHistory(Math.abs(index - anchor), inactiveScale);
            row.text.style.setProperty('--dialogue-cue-scale', String(tone.scale));
            row.text.style.setProperty('--dialogue-cue-opacity', String(tone.opacity));
            row.text.style.setProperty('--dialogue-cue-blur', `${tone.blur}px`);
            measures.push({ row, scale: tone.scale, height: 0 });
            const canGlow = glowStrength > 0 && time < line.endTime + tail;
            if (canGlow) glowRows.push(row);
            if (!canGlow && row.glow > 0) {
                row.glow = 0;
                row.text.style.removeProperty('--dialogue-glow-alpha');
            }
            if (row.text instanceof HTMLButtonElement) {
                row.text.tabIndex = index === anchor ? 0 : -1;
                if (index !== anchor && focused === row.text) viewport.focus({ preventScroll: true });
            }
        }
        empty.hidden = started > 0;
        if (review === null && focused === back) viewport.focus({ preventScroll: true });
        back.hidden = review === null;
        // Wrap at the native font size, then reserve the painted height of each scaled row.
        const railHeight = viewport.clientHeight;
        viewport.style.setProperty('--dialogue-rail-height', `${railHeight}px`);
        for (const measure of measures) measure.height = measure.row.text.scrollHeight * measure.scale;
        for (const { row, height } of measures) {
            row.text.toggleAttribute('data-dialogue-overflow', height > railHeight);
            row.node.style.blockSize = `${Math.min(height, railHeight)}px`;
        }
        align(anchor, active, reference && from !== undefined ? from - reference.offsetTop : undefined, transitionStart);
    }

    function update(time, realign = false) {
        if (root.hidden) return;
        const jump = Math.abs(time - previousTime) > 0.35 || time < (boundaries[boundary - 1] ?? -Infinity);
        if (jump) {
            review = null;
            clearTimeout(idle);
        }
        previousTime = time;
        if (!jump) paintMovement(time);
        if (realign || jump || boundary < 0 || time >= boundaries[boundary]) {
            boundary = after(boundaries, time);
            const move = liveWindow && !realign && !jump && review === null && !reduced && !ctx.isPaused();
            render(time, move ? boundaries[boundary - 1] : undefined);
            paintMovement(time);
        }
        paintGlow(time);
    }

    function follow() {
        clearTimeout(idle);
        if (review === null) return;
        review = null;
        const time = timeNow();
        render(time);
        paintGlow(time);
    }

    const browse = index => {
        if (latest < 0) return;
        const next = Math.max(0, Math.min(latest, index));
        if (next === latest) {
            follow();
            return;
        }
        if (review !== next) {
            review = next;
            const time = timeNow();
            render(time);
            paintGlow(time);
        }
        clearTimeout(idle);
        idle = setTimeout(follow, REVIEW_IDLE_MS);
    };

    if (interactive) {
        back.addEventListener('click', follow, { signal });
        viewport.addEventListener('click', event => {
            const button = event.target.closest('button.dialogue-text');
            if (!button) return;
            const index = Number(button.parentElement.dataset.dialogueIndex);
            follow();
            folium.playback.seekToLyricTime(cues[index].line.startTime);
        }, { signal });
        viewport.addEventListener('wheel', event => {
            if (!event.ctrlKey && event.target.closest('[data-dialogue-overflow]')) {
                event.stopPropagation();
                return;
            }
            if (Math.abs(event.deltaX) > Math.abs(event.deltaY) || latest < 1 || event.ctrlKey) return;
            event.preventDefault();
            wheelDistance += event.deltaY * (event.deltaMode === 1 ? 20 : event.deltaMode === 2 ? 100 : 1);
            if (Math.abs(wheelDistance) < 40) return;
            browse((review ?? latest) + Math.sign(wheelDistance));
            wheelDistance = 0;
        }, { signal, passive: false });
        viewport.addEventListener('touchstart', event => { touchY = event.touches[0].clientY; }, { signal, passive: true });
        viewport.addEventListener('touchmove', event => {
            if (event.target.closest('[data-dialogue-overflow]')) {
                event.stopPropagation();
                return;
            }
            if (event.touches.length !== 1) return;
            const y = event.touches[0].clientY;
            const distance = touchY - y;
            if (Math.abs(distance) < 42) return;
            if (event.cancelable) event.preventDefault();
            touchY = y;
            browse((review ?? latest) + Math.sign(distance));
        }, { signal, passive: false });
        viewport.addEventListener('keydown', event => {
            const anchor = review ?? latest;
            const key = event.key;
            const text = event.target.closest('[data-dialogue-overflow]');
            const delta = key === 'ArrowUp' ? -40 : key === 'ArrowDown' ? 40
                : key === 'PageUp' ? -text?.clientHeight : key === 'PageDown' ? text?.clientHeight : 0;
            if (text && delta) {
                event.preventDefault();
                event.stopPropagation();
                text.scrollTop += delta;
                return;
            }
            if ((key === 'Enter' || key === ' ') && event.target instanceof HTMLButtonElement) event.stopPropagation();
            const index = key === 'ArrowUp' ? anchor - 1 : key === 'ArrowDown' ? anchor + 1
                : key === 'PageUp' ? anchor - 6 : key === 'PageDown' ? anchor + 6
                    : key === 'Home' ? 0 : key === 'End' || (key === 'Escape' && review !== null) ? latest : null;
            if (index === null || latest < 0) return;
            event.preventDefault();
            event.stopPropagation();
            browse(index);
        }, { signal });
    }

    const showCover = () => {
        cover.hidden = !coverUrl || !cover.complete || cover.naturalWidth === 0;
        poster.toggleAttribute('data-dialogue-cover', Boolean(coverUrl) && (!cover.complete || !cover.hidden));
    };

    const syncDisplay = () => {
        const nextTheme = ctx.getTheme();
        const display = ctx.getDisplay();
        const settings = ctx.getSettings();
        const nextReduced = mediaMotion.matches || nextTheme.animationIntensity === 'calm' || settings.reduceMotion === true;
        const firstDisplay = paused === undefined;
        const nextGlow = Number(settings.glow ?? 100) / 100;
        const nextPaused = ctx.isPaused();
        const pauseChanged = paused !== nextPaused;
        paused = nextPaused;
        const relayout = theme !== nextTheme || scale !== display.lyricsFontScale || reduced !== nextReduced
            || glowStrength !== nextGlow || root.hidden;
        root.hidden = !display.showText;
        const motion = liveWindow && !nextReduced && !ctx.staticMode && !paused && !root.hidden;
        root.toggleAttribute('data-dialogue-motion', motion);
        if (firstDisplay || !motion) root.toggleAttribute('data-dialogue-poster-motion', firstDisplay && motion);
        const nextCover = ctx.getCoverUrl();
        const coverChanged = coverUrl !== nextCover;
        if (coverChanged) {
            coverUrl = nextCover;
            if (coverUrl) cover.src = coverUrl;
            if (!coverUrl) cover.removeAttribute('src');
            showCover();
        }
        if (relayout) {
            theme = nextTheme;
            scale = display.lyricsFontScale;
            reduced = nextReduced;
            glowStrength = nextGlow;
            root.style.setProperty('--dialogue-glow-size', String(Math.sqrt(glowStrength)));
            root.style.fontFamily = folium.theme.resolveFontStack(theme);
            root.style.fontWeight = String(folium.theme.resolveFontWeight(theme, 600));
            applyTypeSize();
            root.style.setProperty('--dialogue-primary', theme.primaryColor);
            root.style.setProperty('--dialogue-secondary', theme.secondaryColor);
            root.style.setProperty('--dialogue-shadow', theme.isDaylight ? 'rgb(255 255 255 / .72)' : 'rgb(0 0 0 / .86)');
        }
        if (root.hidden) {
            for (const row of rows.values()) {
                row.entrance?.cancel();
                row.entrance = null;
            }
        }
        update(timeNow(), relayout || coverChanged || pauseChanged);
    };

    const remeasure = () => {
        applyTypeSize();
        update(timeNow(), true);
    };

    for (const event of ['load', 'error']) cover.addEventListener(event, () => { showCover(); remeasure(); }, { signal });
    syncDisplay();
    mediaMotion.addEventListener('change', syncDisplay, { signal });
    ctx.onChange(syncDisplay);
    ctx.onResize(remeasure);
    document.fonts.addEventListener('loadingdone', remeasure, { signal });
    if (!ctx.staticMode) ctx.onLyricTime(update);
    return () => {
        controller.abort();
        clearTimeout(idle);
        for (const row of rows.values()) row.entrance?.cancel();
        root.remove();
    };
}

export default function activate(folium) {
    folium.registries.visualizers.register({
        id: 'subtitles',
        label: { 'zh-CN': '对白', 'zh-TW': '對白', en: 'Dialogue', in: 'Dialog' },
        hostLayers: { subtitles: false },
        settings: [
            { key: 'glow', type: 'number', min: 0, max: 200, step: 5, defaultValue: 100,
                label: { 'zh-CN': '发光强度 (%)', 'zh-TW': '發光強度 (%)', en: 'Glow strength (%)', in: 'Intensitas cahaya (%)' } },
            { key: 'reduceMotion', type: 'boolean', defaultValue: false,
                label: { 'zh-CN': '减少动效', 'zh-TW': '減少動效', en: 'Reduce motion', in: 'Kurangi animasi' } },
        ],
        mount: (container, ctx) => mountDialogue(folium, container, ctx),
    });
}
