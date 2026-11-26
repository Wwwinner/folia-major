import { after, buildTimeline, focalCueGlow, visibleFocalCues } from './dialogueTimeline.mjs';
import { dialogueStyles } from './dialogueStyles.mjs';
import { MONET_GLOW_TAIL, MONET_SCROLL_EASE, MONET_SCROLL_MS, monetCueDuration, monetHistory, monetType } from './monetType.mjs';
import { mountMonetSpectrum } from './monetSpectrum.mjs';
import { mountMonetDecor } from './monetDecor.mjs';
import { createMonetLead, selectNextLeadTarget } from './monetLead.mjs';
import { mountSettingsPanel } from './settingsPanel.mjs';
import { createMonetPortrait } from './monetPortrait.mjs';
import { createMonetCover } from './monetCover.mjs';
import { mountScript } from './scriptStage.mjs';

// 独立歌词动画：沿用莫奈文字层次，只显示已经开始的整句对白。
const clamp01 = value => Math.max(0, Math.min(1, value));
const REVIEW_IDLE_MS = 1800;

function mountDialogue(folium, container, ctx, portraitImage, liveCover) {
    const timeline = buildTimeline(ctx.lines);
    const { cues, starts } = timeline;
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
    const cover = interactive ? liveCover : createMonetCover();
    const coverFrame = document.createElement('div');
    coverFrame.className = 'dialogue-cover-frame';
    const reusedCover = cover.mount(coverFrame);
    const coverBox = document.createElement('div');
    coverBox.className = 'dialogue-cover-box';
    coverBox.append(coverFrame);
    const hanger = document.createElement('button');
    hanger.type = 'button';
    hanger.className = 'dialogue-cover-hanger';
    hanger.hidden = true;
    hanger.setAttribute('aria-pressed', 'false');
    const hangerDragLabel = folium.i18n.text('portraitDrag');
    hanger.setAttribute('aria-label', hangerDragLabel);
    const hangerTip = document.createElement('span');
    hangerTip.className = 'dialogue-cover-tip';
    hangerTip.setAttribute('role', 'tooltip');
    hangerTip.textContent = hangerDragLabel;
    hangerTip.hidden = true;
    coverBox.append(hanger, hangerTip);
    const travel = document.createElement('div');
    travel.className = 'dialogue-cover-travel';
    travel.hidden = true;
    const resetPortrait = document.createElement('button');
    resetPortrait.type = 'button';
    resetPortrait.className = 'dialogue-cover-reset';
    const resetLabel = folium.i18n.text('portraitReset');
    resetPortrait.setAttribute('aria-label', resetLabel);
    resetPortrait.title = resetLabel;
    resetPortrait.textContent = resetLabel;
    if (interactive) {
        void folium.ui.icon('rotate-ccw', { size: 14 }).then(icon => {
            if (icon && !signal.aborted) resetPortrait.replaceChildren(icon);
        }, () => {});
    }
    travel.append(resetPortrait);
    const coverSlot = document.createElement('div');
    coverSlot.className = 'dialogue-cover-slot';
    coverSlot.append(coverBox, travel);
    const coverColumn = document.createElement('div');
    coverColumn.className = 'dialogue-cover-column';
    coverColumn.hidden = true;
    coverColumn.append(coverSlot);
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
    const lead = createMonetLead(stack);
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
    root.append(style);
    const decor = mountMonetDecor(folium, root);
    root.append(poster, spectrumCanvas);
    container.append(root);

    const rows = new Map();
    let boundary = -1;
    let previousTime = NaN;
    let previousClock = performance.now();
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
    let upcomingLead;
    let editing = false;
    let drag;
    let draftSettings;
    let draftOffset;
    let moved;
    let mirrored;
    let audioStyle;
    let reduced = false;
    let paused;
    let portraitReturn;
    let touchY;
    let wheelDistance = 0;

    const placePortrait = () => {
        const offset = editing ? draftOffset : portraitImage.getOffset();
        coverBox.style.translate = `${mirrored ? -offset : offset}px`;
        poster.style.setProperty('--dialogue-portrait-inset', `${-offset}px`);
    };
    const setEditing = next => {
        editing = next;
        if (!editing) drag = undefined;
        travel.hidden = !editing;
        hanger.setAttribute('aria-pressed', String(editing));
        const tip = folium.i18n.text(editing ? 'portraitDragSave' : 'portraitDrag');
        hanger.setAttribute('aria-label', tip);
        hangerTip.textContent = tip;
    };
    hanger.addEventListener('click', () => {
        if (moved) return;
        if (editing) {
            setEditing(false);
            void portraitImage.move(draftOffset).catch(error => {
                console.warn('[Dialogue] Cannot save portrait position', error);
                if (signal.aborted) return;
                placePortrait();
                folium.ui.toast(folium.i18n.text('portraitError'), { type: 'error' });
            });
            return;
        }
        draftSettings = ctx.getSettings();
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
    resetPortrait.addEventListener('click', event => {
        event.stopPropagation();
        draftOffset = 0;
        placePortrait();
    }, { signal });
    resetPortrait.addEventListener('keydown', event => {
        if (event.key === ' ' || event.key === 'Enter') event.stopPropagation();
    }, { signal });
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

    // 以当前台词主词行的中心作为竖向锚点：译文显隐、单双语切换都不改变主词基线。
    const align = (index, from) => {
        const anchor = rows.get(index);
        let to = 0;
        let fitsMask = true;
        if (anchor) {
            const height = viewport.clientHeight;
            const firstTop = anchor.node.offsetTop;
            const end = firstTop + anchor.node.offsetHeight;
            const lineCenter = firstTop + anchor.text.offsetTop + anchor.lineBox.offsetTop + anchor.lineBox.offsetHeight / 2;
            to = Math.round(-lineCenter);
            fitsMask = end - firstTop <= height * 0.77;
            const min = Math.ceil(height * (fitsMask ? 0.11 : 0) - stack.offsetTop - firstTop);
            const max = Math.floor(height * (fitsMask ? 0.88 : 1) - stack.offsetTop - end);
            if (min > max) {
                // If the block cannot fit, show the newest line instead of clipping it below the viewport.
                const anchorTop = stack.offsetTop + anchor.node.offsetTop;
                const top = Math.ceil(-anchorTop);
                const bottom = Math.floor(height - anchorTop - anchor.node.offsetHeight);
                to = bottom >= top ? Math.min(bottom, Math.max(top, to)) : top;
                from = undefined;
            }
            if (min <= max) {
                to = Math.min(max, Math.max(min, to));
                if (from !== undefined) from = Math.min(max, Math.max(min, from));
            }
        }
        viewport.toggleAttribute('data-dialogue-tight', !fitsMask);
        movement?.cancel();
        offsetTo(to);
        movement = from !== undefined && Math.abs(from - to) >= .5 ? stack.animate([
            { transform: `translateY(${from}px)` },
            { transform: `translateY(${to}px)` },
        ], { duration: MONET_SCROLL_MS, easing: MONET_SCROLL_EASE }) : undefined;
    };

    const paintGlow = time => {
        const steady = ctx.staticMode || paused || review !== null;
        for (const row of glowRows) {
            const intensity = focalCueGlow(time, row.line.startTime, row.handoffTime, row.isActive, steady, MONET_GLOW_TAIL);
            const alpha = clamp01(intensity * (row.line.isChorus ? 1 : 0.88));
            if (!row.isActive && row.fadingTail && alpha === 0) row.fadingTail = false;
            if (alpha === row.glow) continue;
            if ((alpha > 0) !== (row.glow > 0)) row.halo.toggleAttribute('data-lit', alpha > 0);
            row.glow = alpha;
            if (alpha > 0) row.halo.style.opacity = String(alpha);
            else row.halo.style.removeProperty('opacity');
        }
    };

    const isCompactViewport = () => container.clientHeight > 0 && container.clientHeight <= 390;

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
        stack.toggleAttribute('data-dialogue-cue-motion', animateCues);
        const tail = ctx.staticMode ? 0 : MONET_GLOW_TAIL;
        const { started, anchor, indices } = visibleFocalCues(timeline, time, review);
        latest = started - 1;
        if (started > 0 && !viewport.hasAttribute('data-dialogue-started')) viewport.setAttribute('data-dialogue-started', '');
        // Keep a surviving line in place while older rows leave the window.
        const referenceIndex = animateCues && !reduced ? indices.findLast(index => rows.has(index)) : undefined;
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
            row.subtitleMotion?.cancel();
            row.node.remove();
            rows.delete(index);
        }
        let sibling = stack.firstElementChild;
        glowRows = [];
        const measures = [];
        for (const index of indices) {
            const cue = cues[index];
            const line = cue.line;
            const isActive = index === anchor;
            const handoffTime = cues[index + 1]?.line.startTime ?? Infinity;
            let row = rows.get(index);
            if (!row) {
                const node = document.createElement('div');
                node.className = 'dialogue-cue';
                node.dataset.dialogueIndex = String(index);
                if (line.isChorus) {
                    const chorusGlow = document.createElement('div');
                    chorusGlow.className = 'dialogue-chorus-glow';
                    chorusGlow.setAttribute('aria-hidden', 'true');
                    node.append(chorusGlow);
                }
                const text = document.createElement(interactive ? 'button' : 'span');
                text.className = 'dialogue-text';
                const lineBox = document.createElement('span');
                lineBox.className = 'dialogue-line';
                lineBox.dir = 'auto';
                const halo = document.createElement('span');
                halo.className = 'dialogue-halo';
                halo.textContent = line.fullText;
                halo.setAttribute('aria-hidden', 'true');
                const main = document.createElement('span');
                main.className = 'dialogue-line-content';
                main.textContent = line.fullText;
                lineBox.append(halo, main);
                const subtitle = document.createElement('span');
                subtitle.className = 'dialogue-subtitle';
                subtitle.dir = 'auto';
                subtitle.hidden = true;
                text.append(lineBox, subtitle);
                text.toggleAttribute('data-dialogue-chorus', Boolean(line.isChorus));
                if (text instanceof HTMLButtonElement) text.type = 'button';
                node.append(text);
                row = {
                    node, line, renderEnd: cue.renderEnd, text, lineBox, main, halo, subtitle,
                    subtitleMode: null, subtitleVisible: false, subtitleMotion: null,
                    wordColors: undefined, glow: 0, entrance: null, isActive: false, fadingTail: false, handoffTime: Infinity,
                };
                rows.set(index, row);
            }
            if (row.node !== sibling) stack.insertBefore(row.node, sibling);
            sibling = row.node.nextElementSibling;
            const wasActive = row.isActive;
            row.isActive = isActive;
            row.handoffTime = handoffTime;
            if (isActive || review !== null || ctx.staticMode || paused) {
                row.fadingTail = false;
            } else if (animateCues && wasActive) {
                row.fadingTail = true;
            }
            if (row.fadingTail && (!Number.isFinite(handoffTime) || handoffTime <= line.startTime || time < handoffTime || time >= handoffTime + tail)) {
                row.fadingTail = false;
            }
            row.node.dataset.dialogueState = isActive ? 'active' : 'past';
            const colors = isActive ? wordColors : undefined;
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
            const nextSubtitleVisible = isActive && Boolean(row.subtitle.textContent);
            const animateSubtitle = nextSubtitleVisible && !row.subtitleVisible && animateCues && !reduced;
            row.subtitle.hidden = !nextSubtitleVisible;
            if (!nextSubtitleVisible || !animateCues) {
                row.subtitleMotion?.cancel();
                row.subtitleMotion = null;
            }
            row.subtitleVisible = nextSubtitleVisible;
            const entranceEnd = Number.isFinite(handoffTime) ? handoffTime : Math.max(line.endTime, line.startTime + 0.28);
            const duration = monetCueDuration(line.startTime, entranceEnd);
            const elapsed = time - line.startTime;
            if (animateCues && isActive && elapsed < duration && !row.entrance) {
                // 柔和上浮淡入：不加模糊与缩放，字形从第一帧起边缘稳定，避免先朦胧后突然锐利。
                row.entrance = row.text.animate(reduced ? [{ opacity: 0 }, { opacity: 1 }] : [
                    { opacity: 0, translate: '0 16px' },
                    { opacity: 1, translate: '0 0' },
                ], { duration: duration * 1000, easing: 'cubic-bezier(.32,.72,0,1)' });
                row.entrance.currentTime = elapsed * 1000;
            }
            if ((!animateCues || !isActive) && row.entrance) {
                row.entrance.cancel();
                row.entrance = null;
            }

            const tone = isActive ? { scale: 1, opacity: 1, blur: 0 } : monetHistory(Math.abs(index - anchor), inactiveScale);
            row.text.style.setProperty('--dialogue-cue-scale', String(tone.scale));
            row.text.style.setProperty('--dialogue-cue-opacity', String(tone.opacity));
            row.text.style.setProperty('--dialogue-cue-blur', `${tone.blur}px`);
            measures.push({ row, scale: tone.scale, height: 0, subtitleClipped: false, edgeFade: null, animateSubtitle });
            const canGlow = isActive || row.fadingTail;
            if (canGlow) glowRows.push(row);
            if (!canGlow && row.glow > 0) {
                row.glow = 0;
                row.halo.style.removeProperty('opacity');
                row.halo.removeAttribute('data-lit');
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
        for (const measure of measures) {
            const { row, scale: rowScale } = measure;
            measure.height = row.text.scrollHeight * rowScale;
            measure.subtitleClipped = !row.subtitle.hidden && row.subtitle.scrollHeight > row.subtitle.clientHeight + 1;
            if (row.main.scrollWidth > row.main.clientWidth + 1) {
                measure.edgeFade = getComputedStyle(row.lineBox).direction === 'rtl' ? 'rtl' : 'ltr';
            }
        }
        for (const { row, height, subtitleClipped, edgeFade, animateSubtitle } of measures) {
            row.text.toggleAttribute('data-dialogue-overflow', height > railHeight);
            row.subtitle.toggleAttribute('data-clipped', subtitleClipped);
            if (edgeFade) row.lineBox.dataset.edgeFade = edgeFade;
            else row.lineBox.removeAttribute('data-edge-fade');
            row.node.style.blockSize = `${Math.min(height, railHeight)}px`;
            if (animateSubtitle) {
                row.subtitleMotion?.cancel();
                row.subtitleMotion = row.subtitle.animate(
                    [{ opacity: 0, translate: '0 6px' }, { opacity: 1, translate: '0 0' }],
                    { duration: 260, easing: 'cubic-bezier(.32,.72,0,1)' },
                );
            }
        }
        align(anchor, reference && from !== undefined ? from - reference.offsetTop : undefined);
        const compact = isCompactViewport();
        const leadAnimated = liveWindow && !ctx.staticMode && !paused && !root.hidden && !reduced && !compact;
        const nextTarget = upcomingLead && !compact ? selectNextLeadTarget(cues, started, review) : null;
        lead.sync(nextTarget, leadAnimated, animateCues && !reduced && !compact);
    }

    function replayPoster() {
        if (root.hidden || ctx.isPaused() || mediaMotion.matches) return;
        // Like Monet, leave the current portrait in place.
        viewport.setAttribute('data-dialogue-rail-replay', '');
        if (root.hasAttribute('data-dialogue-poster-motion')) {
            for (const target of [decor.node, header, viewport, description, spectrumCanvas]) {
                for (const animation of target.getAnimations({ subtree: target === header })) {
                    animation.currentTime = 0;
                    animation.play();
                }
            }
        }
        root.setAttribute('data-dialogue-poster-motion', '');
    }

    function update(time, realign = false) {
        const now = performance.now();
        const step = time - previousTime;
        // The host clock only supplies seconds; compare short forward jumps against elapsed playback.
        const jump = Math.abs(step) > 0.35 || step - (now - previousClock) / 1000 > 0.12
            || time < (starts[boundary - 1] ?? -Infinity);
        previousClock = now;
        previousTime = time;
        if (root.hidden) return;
        const rewind = liveWindow && !ctx.staticMode && !realign && time < 0.1 && time - step > 2;
        if (jump) {
            review = null;
            for (const row of rows.values()) row.fadingTail = false;
            clearTimeout(idle);
            for (const animation of viewport.getAnimations()) animation.finish();
        }
        if (realign || jump || boundary < 0 || time >= starts[boundary]) {
            boundary = after(starts, time);
            render(time, liveWindow && !ctx.staticMode && !realign && !jump && review === null && !ctx.isPaused());
        }
        if (rewind) replayPoster();
        paintGlow(time);
        lead.paintApproach(time);
    }

    function follow() {
        clearTimeout(idle);
        if (review === null) return;
        review = null;
        const time = timeNow();
        render(time);
        paintGlow(time);
        lead.paintApproach(time);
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

    const failedCovers = new Set();
    const onCoverError = url => {
        failedCovers.add(url);
        syncDisplay();
    };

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
        const nextScale = settings.fontScale * display.lyricsFontScale;
        const nextReduced = mediaMotion.matches;
        const firstDisplay = paused === undefined;
        const nextWordColors = settings.keywordColoring ? nextTheme.wordColors : undefined;
        const nextPaused = ctx.isPaused();
        const pauseChanged = paused !== nextPaused;
        paused = nextPaused;
        const relayout = theme !== nextTheme || scale !== nextScale || subtitleScale !== display.subtitleFontScale
            || subtitleTheme !== nextSubtitleTheme || subtitleMode !== nextSubtitleMode || reduced !== nextReduced
            || wordColors !== nextWordColors || upcomingLead !== settings.upcomingLead
            || coverStyle !== settings.cover || mirrored !== settings.mirror || root.hidden;
        upcomingLead = settings.upcomingLead;
        const audioChanged = audioStyle !== settings.audio;
        audioStyle = settings.audio;
        coverStyle = settings.cover;
        coverColumn.hidden = coverStyle === 'none';
        const hangerVisibility = settings.hangerVisibility;
        hanger.hidden = !interactive || coverColumn.hidden || hangerVisibility === 'hidden';
        hangerTip.hidden = hanger.hidden;
        coverBox.dataset.hanger = hangerVisibility;
        if (editing && (hanger.hidden || !display.showText || settings !== draftSettings)) setEditing(false);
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
        const motion = liveWindow && !ctx.staticMode && !paused && !root.hidden;
        root.toggleAttribute('data-dialogue-motion', motion);
        const coverMotion = motion && !nextReduced && !coverColumn.hidden;
        const nextSway = coverMotion && nextTheme.animationIntensity === 'chaotic';
        const wasSwaying = root.hasAttribute('data-dialogue-portrait-motion');
        if (nextSway || !coverMotion) portraitReturn?.cancel();
        if (wasSwaying && !nextSway && coverMotion && coverBox.getAnimations().some(animation => animation.animationName === 'dialogue-portrait-sway')) {
            const transform = getComputedStyle(coverBox).transform;
            root.removeAttribute('data-dialogue-portrait-motion');
            if (transform !== 'none') portraitReturn = coverBox.animate(
                [{ transform }, { transform: 'translate(0, 0) rotate(0)' }], { duration: 800, easing: 'ease-out' },
            );
        }
        root.toggleAttribute('data-dialogue-portrait-motion', nextSway);
        if (firstDisplay && motion && !nextReduced) {
            root.setAttribute('data-dialogue-poster-motion', '');
            if (!reusedCover) root.setAttribute('data-dialogue-cover-intro', '');
        }
        if (root.hidden || nextReduced || (pauseChanged && nextPaused)) {
            root.removeAttribute('data-dialogue-poster-motion');
            root.removeAttribute('data-dialogue-cover-intro');
            viewport.removeAttribute('data-dialogue-rail-replay');
        }
        const songCover = ctx.getCoverUrl();
        const customCover = portraitImage.get()?.url;
        const prefersCustom = settings.portraitSource === 'custom';
        const primary = prefersCustom ? customCover : songCover;
        const secondary = prefersCustom ? songCover : customCover;
        const nextCover = primary && !failedCovers.has(primary) ? primary
            : secondary && !failedCovers.has(secondary) ? secondary : null;
        cover.show(nextCover, coverMotion, onCoverError);
        decor.sync(nextTheme.lyricsIcons, motion && !nextReduced);
        lead.setAnimated(motion && !nextReduced && !isCompactViewport());
        spectrum?.sync(spectrumCanvas.hidden ? 'none' : audioStyle, nextTheme.primaryColor, motion && !nextReduced && !ctx.isPreview, readRenderScale(settings), audioChanged);
        if (relayout) {
            theme = nextTheme;
            scale = nextScale;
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
                row.subtitleMotion?.cancel();
                row.subtitleMotion = null;
            }
        }
        update(timeNow(), relayout || pauseChanged || descriptionChanged);
    };

    const remeasure = () => {
        applyTypeSize();
        spectrum?.sync(spectrumCanvas.hidden ? 'none' : audioStyle, theme.primaryColor, root.hasAttribute('data-dialogue-motion') && !reduced && !ctx.isPreview, readRenderScale(ctx.getSettings()), true);
        update(timeNow(), true);
    };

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
        portraitReturn?.cancel();
        cover.unmount(coverFrame);
        decor.destroy();
        lead.destroy();
        spectrum?.stop();
        for (const row of rows.values()) {
            row.entrance?.cancel();
            row.subtitleMotion?.cancel();
        }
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
    const liveCover = createMonetCover();
    const liveScriptCover = createMonetCover();
    const baseSettings = [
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
        { key: 'upcomingLead', type: 'boolean', defaultValue: true,
            label: { 'zh-CN': '待续细光丝', 'zh-TW': '待續細光絲', en: 'Upcoming cue hairline', in: 'Garis tipis dialog berikutnya' } },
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
    ];
    folium.registries.visualizers.register({
        id: 'subtitles',
        label: { 'zh-CN': '对白', 'zh-TW': '對白', en: 'Dialogue', in: 'Dialog' },
        hostLayers: { subtitles: false },
        settingsPanel: (container, ctx) => mountSettingsPanel(container, ctx, folium, portraitImage),
        settings: baseSettings,
        mount: (container, ctx) => mountDialogue(folium, container, ctx, portraitImage, liveCover),
    });
    folium.registries.visualizers.register({
        id: 'script',
        label: { 'zh-CN': '台本', 'zh-TW': '台本', en: 'Script', in: 'Naskah' },
        hostLayers: { background: false, subtitles: false },
        settingsPanel: (container, ctx) => mountSettingsPanel(container, ctx, folium, portraitImage),
        settings: [
            ...baseSettings.slice(0, 5),
            { key: 'colorMode', type: 'select', defaultValue: 'warmRoom', options: [
                { value: 'warmRoom', label: { 'zh-CN': '深夜暖灯', 'zh-TW': '深夜暖燈', en: 'Warm lamp', in: 'Lampu hangat' } },
                { value: 'theme', label: { 'zh-CN': '跟随主题', 'zh-TW': '跟隨主題', en: 'Follow theme', in: 'Ikuti tema' } },
            ], label: { 'zh-CN': '房间光色', 'zh-TW': '房間光色', en: 'Room lighting', in: 'Pencahayaan ruang' } },
            { key: 'foliageShadow', type: 'boolean', defaultValue: false,
                label: { 'zh-CN': '左下叶影', 'zh-TW': '左下葉影', en: 'Foliage shadow', in: 'Bayangan daun' } },
            { key: 'scriptFormatting', type: 'boolean', defaultValue: true,
                label: { 'zh-CN': '剧本语义排版', 'zh-TW': '劇本語意排版', en: 'Script formatting', in: 'Format naskah' } },
            ...baseSettings.slice(5),
        ],
        mount: (container, ctx) => mountScript(folium, container, ctx, portraitImage, liveScriptCover),
    });
    if (folium.env.context === 'main') {
        folium.registries.commands.register({
            id: 'switch-to-dialogue',
            label: {
                'zh-CN': '切换到可视化：对白',
                'zh-TW': '切換到視覺化：對白',
                en: 'Visualizer: Dialogue',
                in: 'Visualisasi: Dialog',
            },
            description: {
                'zh-CN': '切换到对白可视化',
                'zh-TW': '切換到對白視覺化',
                en: 'Switch to Dialogue visualizer',
                in: 'Beralih ke visualisasi Dialog',
            },
            keywords: ['dialogue', 'subtitles', '对白', '對白', '切换到可视化：对白', '切换到可视化对白'],
            run: () => {
                folium.visualizer.setMode('mod:dialogue:subtitles');
            },
        });
        folium.registries.commands.register({
            id: 'switch-to-dialogue-script',
            label: {
                'zh-CN': '切换到可视化：台本',
                'zh-TW': '切換到視覺化：台本',
                en: 'Visualizer: Script',
                in: 'Visualisasi: Naskah',
            },
            description: {
                'zh-CN': '切换到台本可视化',
                'zh-TW': '切換到台本視覺化',
                en: 'Switch to Script visualizer',
                in: 'Beralih ke visualisasi Naskah',
            },
            keywords: ['script', 'dialogue', '台本', '剧本', '劇本', '广播剧', '廣播劇', '切换到可视化：台本', '切换到可视化台本'],
            run: () => {
                folium.visualizer.setMode('mod:dialogue:script');
            },
        });
    }
}
