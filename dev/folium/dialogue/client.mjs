import { after, buildTimeline, visibleCues } from './dialogueTimeline.mjs';
import { dialogueStyles } from './dialogueStyles.mjs';
import { MONET_GLOW_TAIL, MONET_SCROLL_EASE, MONET_SCROLL_MS, monetCueDuration, monetHistory, monetSentenceGlow, monetType } from './monetType.mjs';
import { mountMonetSpectrum } from './monetSpectrum.mjs';
import { mountSettingsPanel } from './settingsPanel.mjs';
import { createMonetPortrait } from './monetPortrait.mjs';

// 独立歌词动画：沿用莫奈文字层次，只显示已经开始的整句对白。
const clamp01 = value => Math.max(0, Math.min(1, value));
const REVIEW_IDLE_MS = 1800;

function mountDialogue(folium, container, ctx, portraitImage) {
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
    const titleGroup = document.createElement('div');
    titleGroup.className = 'dialogue-title-group';
    for (const [field, tag] of [['artist', 'p'], ['title', 'h2'], ['album', 'p']]) {
        const value = ctx.song?.[field]?.trim();
        if (!value) continue;
        const item = document.createElement(tag);
        item.className = `dialogue-${field}`;
        item.textContent = value;
        if (field !== 'artist') {
            titleGroup.append(item);
            continue;
        }
        const rule = document.createElement('span');
        rule.className = 'dialogue-rule';
        rule.setAttribute('aria-hidden', 'true');
        header.append(item, rule);
    }
    if (titleGroup.hasChildNodes()) header.append(titleGroup);
    header.hidden = !header.hasChildNodes();
    const cover = document.createElement('img');
    cover.className = 'dialogue-cover';
    cover.alt = '';
    cover.hidden = true;
    cover.decoding = 'async';
    const coverFrame = document.createElement('div');
    coverFrame.className = 'dialogue-cover-frame';
    coverFrame.append(cover);
    const coverBox = document.createElement('div');
    coverBox.className = 'dialogue-cover-box';
    coverBox.append(coverFrame);
    const hanger = document.createElement('button');
    hanger.type = 'button';
    hanger.className = 'dialogue-cover-hanger';
    hanger.hidden = true;
    hanger.setAttribute('aria-pressed', 'false');
    hanger.setAttribute('aria-label', folium.i18n.text('portraitDrag'));
    coverBox.append(hanger);
    const coverColumn = document.createElement('div');
    coverColumn.className = 'dialogue-cover-column';
    coverColumn.hidden = true;
    coverColumn.append(coverBox);
    const spectrumCanvas = document.createElement('canvas');
    spectrumCanvas.className = 'dialogue-spectrum';
    spectrumCanvas.setAttribute('aria-hidden', 'true');
    const spectrum = mountMonetSpectrum(spectrumCanvas, ctx);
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
    const description = document.createElement('div');
    description.className = 'dialogue-description';
    const descriptionText = document.createElement('span');
    if (interactive) descriptionText.tabIndex = 0;
    description.append(descriptionText);
    viewport.append(empty);
    column.append(header, viewport, back, description);
    poster.append(column, coverColumn);
    root.append(style, poster, spectrumCanvas);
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
    let inactiveScale = 0.72;
    let theme;
    let scale;
    let subtitleScale;
    let subtitleMode;
    let subtitleTheme;
    let coverStyle;
    let wordColors;
    let editing = false;
    let drag;
    let draftOffset;
    let moved;
    let mirrored;
    let audioStyle;
    let reduced = false;
    let paused;
    let coverUrl;
    let touchY;
    let wheelDistance = 0;

    const placePortrait = () => {
        const offset = editing ? draftOffset : portraitImage.getOffset();
        coverBox.style.translate = `${mirrored ? -offset : offset}px`;
        poster.style.setProperty('--dialogue-portrait-inset', `${-offset}px`);
    };
    const setEditing = next => {
        editing = next;
        hanger.setAttribute('aria-pressed', String(editing));
        hanger.setAttribute('aria-label', folium.i18n.text(editing ? 'portraitDragSave' : 'portraitDrag'));
    };
    hanger.addEventListener('click', () => {
        if (moved) return;
        if (editing) {
            setEditing(false);
            void portraitImage.move(draftOffset).catch(error => {
                console.warn('[Dialogue] Cannot save portrait position', error);
                if (!signal.aborted) {
                    placePortrait();
                    folium.ui.toast(folium.i18n.text('portraitError'), { type: 'error' });
                }
            });
            return;
        }
        draftOffset = portraitImage.getOffset();
        setEditing(true);
    }, { signal });
    hanger.addEventListener('pointerdown', event => {
        moved = false;
        if (!editing || event.button !== 0) return;
        drag = { pointer: event.pointerId, x: event.clientX, offset: draftOffset };
        hanger.setPointerCapture(event.pointerId);
    }, { signal });
    hanger.addEventListener('pointermove', event => {
        if (!drag || drag.pointer !== event.pointerId) return;
        const delta = event.clientX - drag.x;
        if (!moved && Math.abs(delta) < 3) return;
        moved = true;
        draftOffset = Math.max(-150, Math.min(0, drag.offset + (mirrored ? -delta : delta)));
        placePortrait();
    }, { signal });
    hanger.addEventListener('lostpointercapture', () => { drag = undefined; }, { signal });
    hanger.addEventListener('keydown', event => {
        moved = false;
        if (event.key === ' ' || event.key === 'Enter') event.stopPropagation();
        if (!editing || !['ArrowLeft', 'ArrowRight', 'Home', 'Escape'].includes(event.key)) return;
        event.preventDefault();
        event.stopPropagation();
        if (event.key === 'Escape') {
            setEditing(false);
            placePortrait();
            return;
        }
        const direction = (event.key === 'ArrowLeft') === Boolean(mirrored) ? 5 : -5;
        draftOffset = event.key === 'Home' ? 0 : Math.max(-150, Math.min(0, draftOffset + direction));
        placePortrait();
    }, { signal });

    const offsetTo = next => {
        if (offset === next && stack.style.transform) return;
        offset = next;
        stack.style.transform = `translateY(${next}px)`;
    };

    const align = (index, active, from) => {
        const anchor = rows.get(index);
        let to = anchor ? -anchor.node.offsetTop - anchor.node.offsetHeight / 2 : 0;
        if (anchor) {
            const first = active.length ? rows.get(active[0]).node : anchor.node;
            const last = active.length ? rows.get(active.at(-1)).node : anchor.node;
            const height = viewport.clientHeight;
            const end = last.offsetTop + last.offsetHeight;
            const fitsMask = end - first.offsetTop <= height * 0.77;
            const min = height * (fitsMask ? 0.11 : 0) - stack.offsetTop - first.offsetTop;
            const max = height * (fitsMask ? 0.88 : 1) - stack.offsetTop - end;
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
        movement?.cancel();
        offsetTo(to);
        movement = from !== undefined && Math.abs(from - to) >= .5 ? stack.animate([
            { transform: `translateY(${from}px)` },
            { transform: `translateY(${to}px)` },
        ], { duration: MONET_SCROLL_MS, easing: MONET_SCROLL_EASE }) : undefined;
    };

    const paintGlow = time => {
        for (const row of glowRows) {
            const { startTime, endTime, isChorus } = row.line;
            const intensity = reduced || ctx.staticMode ? Number(time >= startTime && time < endTime)
                : monetSentenceGlow(time, startTime, endTime);
            const alpha = clamp01(intensity * (isChorus ? 1 : 0.88));
            if (alpha === row.glow) continue;
            row.glow = alpha;
            row.text.style.setProperty('--dialogue-glow-alpha', String(alpha));
        }
    };

    const applyTypeSize = () => {
        const { font, subtitle, railHeight, inactiveScale: nextInactiveScale, compositionWidth, screenScale } = monetType(innerWidth, container.clientWidth, scale, subtitleScale);
        inactiveScale = nextInactiveScale;
        root.style.setProperty('--dialogue-font', `${font}px`);
        root.style.setProperty('--dialogue-subtitle-size', `${subtitle}px`);
        root.style.setProperty('--dialogue-max-rail-height', `${railHeight}px`);
        root.style.setProperty('--dialogue-composition', `${compositionWidth}px`);
        root.style.setProperty('--dialogue-screen-scale', String(screenScale));
        root.style.setProperty('--dialogue-rail-inset', `${Math.round(font * 1.2)}px`);
    };

    function render(time, animateCues = false) {
        const tail = !reduced && !ctx.staticMode ? MONET_GLOW_TAIL : 0;
        const { started, anchor, indices, active } = visibleCues(timeline, time, review, tail);
        latest = started - 1;
        if (started > 0) viewport.setAttribute('data-dialogue-started', '');
        // Keep a surviving line in place while older rows leave the window.
        const referenceIndex = animateCues ? indices.find(index => rows.has(index)) : undefined;
        const reference = rows.get(referenceIndex)?.node;
        const paintedOffset = reference && movement?.playState === 'running'
            ? new DOMMatrixReadOnly(getComputedStyle(stack).transform).m42 : offset;
        const from = reference ? reference.offsetTop + paintedOffset : undefined;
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
                const main = document.createElement('span');
                main.className = 'dialogue-line';
                main.textContent = line.fullText;
                main.dir = 'auto';
                const subtitle = document.createElement('span');
                subtitle.className = 'dialogue-subtitle';
                subtitle.dir = 'auto';
                subtitle.hidden = true;
                text.append(main, subtitle);
                text.toggleAttribute('data-dialogue-chorus', Boolean(line.isChorus));
                if (text instanceof HTMLButtonElement) text.type = 'button';
                node.append(text);
                row = { node, line, text, main, subtitle, subtitleMode: null, wordColors: undefined, glow: 0, entrance: null };
                rows.set(index, row);
            }
            if (row.node !== sibling) stack.insertBefore(row.node, sibling);
            sibling = row.node.nextElementSibling;
            row.node.dataset.dialogueState = speaking ? 'active' : 'past';
            const colors = speaking ? wordColors : undefined;
            if (row.wordColors !== colors) {
                row.wordColors = colors;
                row.main.replaceChildren();
                let end = 0;
                if (colors?.length) for (const range of folium.lyrics.buildWordColorRanges(line.fullText, colors)) {
                    if (range.startOffset > end) row.main.append(line.fullText.slice(end, range.startOffset));
                    const span = document.createElement('span');
                    span.style.color = range.color;
                    span.textContent = line.fullText.slice(range.startOffset, range.endOffset);
                    row.main.append(span);
                    end = range.endOffset;
                }
                if (end < line.fullText.length) row.main.append(line.fullText.slice(end));
            }
            if (row.subtitleMode !== subtitleMode) {
                row.subtitleMode = subtitleMode;
                const text = subtitleMode === 'none' ? '' : line[subtitleMode]?.trim()
                    || line.alternateTexts?.find(item => item.role === subtitleMode && item.text.trim())?.text.trim() || '';
                row.subtitle.textContent = /[\p{L}\p{N}]/u.test(text) ? text : '';
                row.subtitle.dataset.subtitleTrack = subtitleMode;
            }
            row.subtitle.hidden = !speaking || !row.subtitle.textContent;
            const duration = monetCueDuration(line.startTime, line.endTime);
            const elapsed = time - line.startTime;
            if (animateCues && speaking && elapsed < duration && !row.entrance) {
                // Anchor the start at the cue's clock, then let Chromium interpolate even between lyric samples.
                row.entrance = row.text.animate([
                    { opacity: 0, translate: '0 34px', scale: .98, filter: 'blur(5px)' },
                    { opacity: 1, translate: '0 0', scale: 1, filter: 'blur(0px)' },
                ], { duration: duration * 1000, easing: 'cubic-bezier(.32,.72,0,1)' });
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
            const canGlow = time < line.endTime + tail;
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
        align(anchor, active, reference && from !== undefined ? from - reference.offsetTop : undefined);
    }

    function update(time, realign = false) {
        if (root.hidden) return;
        const jump = Math.abs(time - previousTime) > 0.35 || time < (boundaries[boundary - 1] ?? -Infinity);
        if (jump) {
            review = null;
            clearTimeout(idle);
        }
        previousTime = time;
        if (realign || jump || boundary < 0 || time >= boundaries[boundary]) {
            boundary = after(boundaries, time);
            render(time, liveWindow && !ctx.staticMode && !realign && !jump && review === null && !reduced && !ctx.isPaused());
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
            if (Math.abs(wheelDistance) < 72) return;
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
            if (Math.abs(distance) < 52) return;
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
    };
    const failedCovers = new Set();

    const readRenderScale = settings => {
        if (ctx.isPreview || !liveWindow) return 1;
        return settings.renderScale === 'global' ? folium.visualizer.getRenderQuality().scale : Number(settings.renderScale);
    };

    const syncDisplay = () => {
        const nextTheme = ctx.getTheme();
        const display = ctx.getDisplay();
        const nextSubtitleTheme = ctx.getSubtitleTheme();
        const nextSubtitleMode = display.hideTranslationSubtitle ? 'none' : display.subtitleContentMode;
        const settings = ctx.getSettings();
        const nextReduced = mediaMotion.matches || nextTheme.animationIntensity === 'calm';
        const firstDisplay = paused === undefined;
        const nextWordColors = settings.keywordColoring ? nextTheme.wordColors : undefined;
        const nextPaused = ctx.isPaused();
        const pauseChanged = paused !== nextPaused;
        paused = nextPaused;
        const relayout = theme !== nextTheme || scale !== settings.fontScale || subtitleScale !== display.subtitleFontScale
            || subtitleTheme !== nextSubtitleTheme || subtitleMode !== nextSubtitleMode || reduced !== nextReduced
            || wordColors !== nextWordColors || coverStyle !== settings.cover || mirrored !== settings.mirror || root.hidden;
        const audioChanged = audioStyle !== settings.audio;
        audioStyle = settings.audio;
        coverStyle = settings.cover;
        coverColumn.hidden = coverStyle === 'none';
        const hangerVisibility = settings.hangerVisibility;
        hanger.hidden = !interactive || coverColumn.hidden || hangerVisibility === 'hidden';
        coverBox.dataset.hanger = hangerVisibility;
        if (hanger.hidden && editing) setEditing(false);
        poster.dataset.dialogueCover = coverStyle;
        mirrored = settings.mirror;
        poster.toggleAttribute('data-dialogue-mirror', mirrored);
        placePortrait();
        const descriptionHidden = settings.descriptionVisibility === 'hidden';
        const descriptionLabel = settings.customDescription.trim() || nextTheme.description?.trim() || nextTheme.name;
        const descriptionChanged = descriptionText.textContent !== descriptionLabel || description.hidden !== descriptionHidden;
        description.hidden = descriptionHidden;
        description.dataset.visibility = settings.descriptionVisibility;
        if (descriptionText.textContent !== descriptionLabel) descriptionText.textContent = descriptionLabel;
        root.hidden = !display.showText;
        spectrumCanvas.hidden = root.hidden || audioStyle === 'none';
        const motion = liveWindow && !nextReduced && !ctx.staticMode && !paused && !root.hidden;
        root.toggleAttribute('data-dialogue-motion', motion);
        if (firstDisplay || !motion) root.toggleAttribute('data-dialogue-poster-motion', firstDisplay && motion);
        const songCover = ctx.getCoverUrl();
        const customCover = portraitImage.get()?.url;
        const prefersCustom = settings.portraitSource === 'custom';
        const primary = prefersCustom ? customCover : songCover;
        const secondary = prefersCustom ? songCover : customCover;
        const nextCover = primary && !failedCovers.has(primary) ? primary
            : secondary && !failedCovers.has(secondary) ? secondary : null;
        const coverChanged = coverUrl !== nextCover;
        if (coverChanged) {
            coverUrl = nextCover;
            if (coverUrl) cover.src = coverUrl;
            if (!coverUrl) cover.removeAttribute('src');
        }
        showCover();
        spectrum?.sync(spectrumCanvas.hidden ? 'none' : audioStyle, nextTheme.primaryColor, motion && !ctx.isPreview, readRenderScale(settings), audioChanged);
        if (relayout) {
            theme = nextTheme;
            scale = settings.fontScale;
            subtitleScale = display.subtitleFontScale;
            subtitleMode = nextSubtitleMode;
            subtitleTheme = nextSubtitleTheme;
            reduced = nextReduced;
            wordColors = nextWordColors;
            root.style.fontFamily = folium.theme.resolveFontStack(theme);
            root.style.fontWeight = String(folium.theme.resolveFontWeight(theme, 400));
            root.style.setProperty('--dialogue-lyric-weight', String(folium.theme.resolveFontWeight(theme, 600)));
            root.style.setProperty('--dialogue-subtitle-font', folium.theme.resolveTranslationFontStack(subtitleTheme));
            root.style.setProperty('--dialogue-subtitle-weight', String(folium.theme.resolveFontWeight(subtitleTheme, 500)));
            applyTypeSize();
            root.style.setProperty('--dialogue-primary', theme.primaryColor);
            root.style.setProperty('--dialogue-secondary', theme.secondaryColor);
            root.style.setProperty('--dialogue-background', theme.backgroundColor);
            root.style.setProperty('--dialogue-accent', theme.accentColor);
            root.style.setProperty('--dialogue-shadow', theme.isDaylight ? 'rgb(255 255 255 / .72)' : 'rgb(0 0 0 / .86)');
        }
        if (root.hidden) {
            movement?.cancel();
            for (const row of rows.values()) {
                row.entrance?.cancel();
                row.entrance = null;
            }
        }
        update(timeNow(), relayout || pauseChanged || descriptionChanged);
    };

    const remeasure = () => {
        applyTypeSize();
        spectrum?.sync(spectrumCanvas.hidden ? 'none' : audioStyle, theme.primaryColor, root.hasAttribute('data-dialogue-motion') && !ctx.isPreview, readRenderScale(ctx.getSettings()), true);
        update(timeNow(), true);
    };

    cover.addEventListener('load', showCover, { signal });
    cover.addEventListener('error', () => {
        failedCovers.add(coverUrl);
        syncDisplay();
    }, { signal });
    syncDisplay();
    mediaMotion.addEventListener('change', syncDisplay, { signal });
    ctx.onChange(syncDisplay);
    const unsubscribePortrait = portraitImage.subscribe(syncDisplay);
    const unsubscribeQuality = folium.events.on('visualizer.renderQualityChanged', syncDisplay);
    ctx.onResize(remeasure);
    document.fonts.addEventListener('loadingdone', remeasure, { signal });
    if (!ctx.staticMode) ctx.onLyricTime(update);
    return () => {
        controller.abort();
        clearTimeout(idle);
        unsubscribePortrait();
        unsubscribeQuality();
        movement?.cancel();
        spectrum?.stop();
        for (const row of rows.values()) row.entrance?.cancel();
        root.remove();
    };
}

const coverShapes = [
    { value: 'square', label: { 'zh-CN': '正方形', 'zh-TW': '正方形', en: 'Square', in: 'Persegi' } },
    { value: 'rectangular', label: { 'zh-CN': '长方形', 'zh-TW': '長方形', en: 'Rectangular', in: 'Persegi panjang' } },
];
const audioStyles = [
    { value: 'bar', label: { 'zh-CN': '柱状', 'zh-TW': '柱狀', en: 'Bars', in: 'Batang' } },
    { value: 'line', label: { 'zh-CN': '线条', 'zh-TW': '線條', en: 'Line', in: 'Garis' } },
];

const chromeVisibility = [
    { value: 'auto', label: { 'zh-CN': '自动隐藏', 'zh-TW': '自動隱藏', en: 'Auto-hide', in: 'Sembunyi otomatis' } },
    { value: 'always', label: { 'zh-CN': '常显', 'zh-TW': '常顯', en: 'Always', in: 'Selalu' } },
    { value: 'hidden', label: { 'zh-CN': '隐藏', 'zh-TW': '隱藏', en: 'Hidden', in: 'Tersembunyi' } },
];

export default function activate(folium) {
    const portraitImage = createMonetPortrait(folium);
    folium.registries.visualizers.register({
        id: 'subtitles',
        label: { 'zh-CN': '对白', 'zh-TW': '對白', en: 'Dialogue', in: 'Dialog' },
        hostLayers: { subtitles: false },
        settingsPanel: (container, ctx) => mountSettingsPanel(container, ctx, folium, portraitImage),
        settings: [
            { key: 'fontScale', type: 'number', min: .7, max: 1.5, step: .05, defaultValue: 1.2,
                label: { 'zh-CN': '字体缩放', 'zh-TW': '字體縮放', en: 'Font scale', in: 'Skala huruf' } },
            { key: 'mirror', type: 'boolean', defaultValue: false,
                label: { 'zh-CN': '歌词左右镜像', 'zh-TW': '歌詞左右鏡像', en: 'Mirror layout', in: 'Cerminkan tata letak' } },
            { key: 'cover', type: 'select', defaultValue: 'square',
                label: { 'zh-CN': '封面形状', 'zh-TW': '封面形狀', en: 'Cover shape', in: 'Bentuk sampul' }, options: [
                    ...coverShapes,
                    { value: 'none', label: { 'zh-CN': '隐藏', 'zh-TW': '隱藏', en: 'Hidden', in: 'Sembunyikan' } },
                ] },
            { key: 'audio', type: 'select', defaultValue: 'bar',
                label: { 'zh-CN': '频谱样式', 'zh-TW': '頻譜樣式', en: 'Spectrum style', in: 'Gaya spektrum' }, options: [
                    ...audioStyles,
                    { value: 'none', label: { 'zh-CN': '隐藏', 'zh-TW': '隱藏', en: 'Hidden', in: 'Sembunyikan' } },
                ] },
            { key: 'keywordColoring', type: 'boolean', defaultValue: true,
                label: { 'zh-CN': '关键字着色', 'zh-TW': '關鍵字著色', en: 'Keyword coloring', in: 'Warna kata kunci' } },
            { key: 'descriptionVisibility', type: 'select', defaultValue: 'auto', options: chromeVisibility,
                label: { 'zh-CN': '歌曲描述', 'zh-TW': '歌曲描述', en: 'Song description', in: 'Deskripsi lagu' } },
            { key: 'customDescription', type: 'text', defaultValue: '',
                label: { 'zh-CN': '自定义描述', 'zh-TW': '自訂描述', en: 'Custom description', in: 'Deskripsi kustom' } },
            { key: 'portraitSource', type: 'select', defaultValue: 'cover', options: [
                { value: 'cover', label: { 'zh-CN': '封面', 'zh-TW': '封面', en: 'Cover', in: 'Sampul' } },
                { value: 'custom', label: { 'zh-CN': '自定义图片', 'zh-TW': '自訂圖片', en: 'Custom image', in: 'Gambar kustom' } },
            ], label: { 'zh-CN': '肖像来源', 'zh-TW': '肖像來源', en: 'Portrait source', in: 'Sumber potret' } },
            { key: 'hangerVisibility', type: 'select', defaultValue: 'auto', options: chromeVisibility,
                label: { 'zh-CN': '拖拽调整按钮', 'zh-TW': '拖曳調整按鈕', en: 'Drag handle', in: 'Tombol geser' } },
            { key: 'renderScale', type: 'select', defaultValue: 'global', options: [
                { value: 'global', label: { 'zh-CN': '跟随全局', 'zh-TW': '跟隨全域', en: 'Follow global', in: 'Ikuti global' } },
                ...[0.5, 0.75, 1, 1.5, 2].map(value => ({ value: String(value), label: { en: `${value}×` } })),
            ], label: { 'zh-CN': '歌词画布分辨率', 'zh-TW': '歌詞畫布解析度', en: 'Lyric canvas resolution', in: 'Resolusi kanvas lirik' } },
            // Keep `none` in the existing keys for old installs and imported configurations.
            { key: 'lastCoverShape', type: 'select', defaultValue: 'square', options: coverShapes,
                label: { 'zh-CN': '上次的封面形状', 'zh-TW': '上次的封面形狀', en: 'Last cover shape', in: 'Bentuk sampul terakhir' } },
            { key: 'lastAudioStyle', type: 'select', defaultValue: 'bar', options: audioStyles,
                label: { 'zh-CN': '上次的频谱样式', 'zh-TW': '上次的頻譜樣式', en: 'Last spectrum style', in: 'Gaya spektrum terakhir' } },
        ],
        mount: (container, ctx) => mountDialogue(folium, container, ctx, portraitImage),
    });
}
