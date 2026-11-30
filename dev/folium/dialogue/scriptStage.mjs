// 「台本」剧场光影舞台渲染器：WebGL2 灰泥墙面与右上丁达尔聚光束 + 同源受光方形封面 + 52% 黄金焦点防剧透台词 + 对称微光声波。
import { after, buildTimeline, focalCueGlow, visibleFocalCues } from './dialogueTimeline.mjs';
import { isInnerVoiceSpeaker, parseScriptLine, plainScriptLine, shouldCollapseSpeaker } from './dialogueScript.mjs';
import { scriptStyles } from './scriptStyles.mjs';
import {
    MONET_GLOW_TAIL,
    MONET_SCROLL_EASE,
    MONET_SCROLL_MS,
    monetType,
} from './monetType.mjs';
import { resolveLeadApproach, selectNextLeadTarget } from './monetLead.mjs';
import { getCachedCoverAtmosphere, resolveRoomPalette, sampleCoverAtmosphere, windowHistory } from './windowLighting.mjs';
import { computeScriptTrackLayout, resolveEnterStartY, resolveScriptGap, resolveScriptTrackMeta } from './scriptTrackLayout.mjs';
import { mountCoverLightOverlay, mountWindowBackdrop } from './windowBackdrop.mjs';
import { mountWindowWaveform } from './windowWaveform.mjs';
import { createMonetCover } from './monetCover.mjs';

const clamp01 = value => Math.max(0, Math.min(1, value));
const HAS_NON_ASCII = /[^\x00-\x7F]/;
const REVIEW_IDLE_MS = 1800;
const WINDOW_FOLLOW_HISTORY = 2;
const WINDOW_REVIEW_HISTORY = 11;
/** 构建垂落光丝与珍珠吊坠装饰节点（纯 CSS 渲染，无内联 SVG）。 */
function createPendant(prefix) {
    const wrap = document.createElement('span');
    wrap.className = `${prefix}-pendant`;
    wrap.setAttribute('aria-hidden', 'true');
    for (const part of ['thread', 'pearl', 'tassel', 'bead']) {
        const node = document.createElement('span');
        node.className = `${prefix}-pendant-${part}`;
        wrap.append(node);
    }
    return wrap;
}

function renderSegments(target, parsed, colorRanges, applyColors) {
    target.replaceChildren();
    const { body, segments } = parsed;
    if (!body) return;
    if (!applyColors || !colorRanges?.length) {
        for (const segment of segments) {
            if (segment.type === 'aside') {
                const aside = document.createElement('span');
                aside.className = 'dialogue-aside';
                aside.textContent = segment.text;
                target.append(aside);
            } else {
                target.append(segment.text);
            }
        }
        return;
    }

    for (const segment of segments) {
        let cursor = segment.start;
        const container = segment.type === 'aside' ? document.createElement('span') : target;
        if (segment.type === 'aside') container.className = 'dialogue-aside';

        for (const range of colorRanges) {
            if (range.endOffset <= segment.start) continue;
            if (range.startOffset >= segment.end) break;
            const pieceStart = Math.max(cursor, range.startOffset);
            const pieceEnd = Math.min(segment.end, range.endOffset);
            if (pieceStart > cursor) container.append(body.slice(cursor, pieceStart));
            if (pieceEnd > pieceStart) {
                const colored = document.createElement('span');
                colored.style.color = range.color;
                colored.textContent = body.slice(pieceStart, pieceEnd);
                container.append(colored);
                cursor = pieceEnd;
            }
        }
        if (cursor < segment.end) container.append(body.slice(cursor, segment.end));
        if (segment.type === 'aside') target.append(container);
    }
}

export function mountScript(folium, container, ctx, portraitImage, liveCover) {
    const timeline = buildTimeline(ctx.lines);
    const { cues, starts } = timeline;
    const timeNow = () => (ctx.staticMode && ctx.staticLineIndex !== null
        ? ctx.lines[ctx.staticLineIndex]?.startTime ?? ctx.lyricTime.get()
        : ctx.lyricTime.get());
    const liveWindow = folium.env.context === 'main';
    const interactive = liveWindow && !ctx.isPreview && !ctx.staticMode;
    const mediaMotion = matchMedia('(prefers-reduced-motion: reduce)');
    const controller = new AbortController();
    const { signal } = controller;

    const readTransparent = () => !ctx.isPreview && Boolean(ctx.getSurface?.().transparent);

    const root = document.createElement('div');
    root.className = 'dialogue-script';
    root.dataset.dialogueScript = '';
    root.toggleAttribute('data-dialogue-interactive', interactive);
    root.toggleAttribute('data-window-transparent', readTransparent());
    const style = document.createElement('style');
    style.textContent = scriptStyles;
    root.append(style);

    const backdrop = mountWindowBackdrop(root, ctx);

    const poster = document.createElement('div');
    poster.className = 'dialogue-poster';

    // 顶边垂落光丝吊坠报头（完全保留主题字体；第一行：作品名 · 作者；第二行：阶梯错落丝线 + 集数）
    const trackMeta = resolveScriptTrackMeta(ctx.song, folium.i18n.text(cues.length ? 'waiting' : 'empty'));
    const hasHeaderMeta = !trackMeta.isFallback && Boolean(trackMeta.work || trackMeta.author || trackMeta.episode);
    const header = document.createElement('header');
    header.className = 'dialogue-meta';
    header.toggleAttribute('data-meta-episode', trackMeta.isEpisode);

    const headerPendant = createPendant('dialogue-meta');

    const headerWorkRow = document.createElement('div');
    headerWorkRow.className = 'dialogue-meta-work-row';
    const titleNode = document.createElement('h2');
    titleNode.className = 'dialogue-title';
    titleNode.dir = 'auto';
    titleNode.textContent = trackMeta.isFallback ? '' : trackMeta.work;
    titleNode.hidden = trackMeta.isFallback || !trackMeta.work;
    const headerWorkSep = document.createElement('span');
    headerWorkSep.className = 'dialogue-meta-work-sep';
    headerWorkSep.setAttribute('aria-hidden', 'true');
    headerWorkSep.textContent = '·';
    headerWorkSep.hidden = trackMeta.isFallback || !trackMeta.work || !trackMeta.author;
    const headerAuthor = document.createElement('span');
    headerAuthor.className = 'dialogue-meta-author';
    headerAuthor.dir = 'auto';
    headerAuthor.textContent = trackMeta.isFallback ? '' : trackMeta.author;
    headerAuthor.hidden = trackMeta.isFallback || !trackMeta.author;
    headerWorkRow.append(titleNode, headerWorkSep, headerAuthor);
    headerWorkRow.hidden = trackMeta.isFallback || (!trackMeta.work && !trackMeta.author);

    const headerEpisodeRow = document.createElement('div');
    headerEpisodeRow.className = 'dialogue-meta-episode';
    const headerEpThread = document.createElement('span');
    headerEpThread.className = 'dialogue-ep-thread';
    headerEpThread.setAttribute('aria-hidden', 'true');
    const headerEpIndex = document.createElement('span');
    headerEpIndex.className = 'dialogue-meta-ep-index';
    headerEpIndex.textContent = trackMeta.episodeIndex;
    headerEpIndex.hidden = !trackMeta.episodeIndex;
    const headerEpSep = document.createElement('span');
    headerEpSep.className = 'dialogue-meta-ep-sep';
    headerEpSep.setAttribute('aria-hidden', 'true');
    headerEpSep.textContent = '·';
    headerEpSep.hidden = !trackMeta.episodeIndex || !trackMeta.episodeTitle;
    const headerEpTitle = document.createElement('span');
    headerEpTitle.className = 'dialogue-meta-ep-title';
    headerEpTitle.dir = 'auto';
    headerEpTitle.textContent = trackMeta.episodeTitle;
    headerEpisodeRow.append(headerEpThread, headerEpIndex, headerEpSep, headerEpTitle);
    headerEpisodeRow.hidden = trackMeta.isFallback || !trackMeta.episode;

    header.append(headerPendant, headerWorkRow, headerEpisodeRow);
    header.hidden = !hasHeaderMeta;

    const column = document.createElement('div');
    column.className = 'dialogue-column';

    const viewport = document.createElement('div');
    viewport.className = 'dialogue-window';
    viewport.setAttribute('role', 'region');
    viewport.setAttribute('aria-label', folium.i18n.text('region'));
    if (interactive && cues.length) viewport.tabIndex = 0;

    const stack = document.createElement('div');
    stack.className = 'dialogue-stack';

    const waveformWrap = document.createElement('div');
    waveformWrap.className = 'dialogue-waveform-wrap';
    waveformWrap.setAttribute('aria-hidden', 'true');
    waveformWrap.hidden = true;
    const waveformCanvas = document.createElement('canvas');
    waveformCanvas.className = 'dialogue-waveform';
    const waveformHairline = document.createElement('span');
    waveformHairline.className = 'dialogue-waveform-hairline';
    waveformHairline.hidden = true;
    waveformWrap.append(waveformCanvas, waveformHairline);
    const waveform = mountWindowWaveform(waveformCanvas, ctx);

    const prelude = document.createElement('div');
    prelude.className = 'dialogue-prelude';
    prelude.toggleAttribute('data-prelude-fallback', trackMeta.isFallback);
    prelude.toggleAttribute('data-prelude-episode', trackMeta.isEpisode);

    const preludePendant = createPendant('dialogue-prelude');
    preludePendant.hidden = trackMeta.isFallback;

    const preludeHead = document.createElement('div');
    preludeHead.className = 'dialogue-prelude-head';
    const preludeTitle = document.createElement('p');
    preludeTitle.className = 'dialogue-prelude-title';
    preludeTitle.dir = 'auto';
    preludeTitle.textContent = trackMeta.work;
    const preludeWorkSep = document.createElement('span');
    preludeWorkSep.className = 'dialogue-prelude-work-sep';
    preludeWorkSep.setAttribute('aria-hidden', 'true');
    preludeWorkSep.textContent = '·';
    preludeWorkSep.hidden = trackMeta.isFallback || !trackMeta.work || !trackMeta.author;
    const preludeAuthor = document.createElement('span');
    preludeAuthor.className = 'dialogue-prelude-author';
    preludeAuthor.dir = 'auto';
    preludeAuthor.textContent = trackMeta.author;
    preludeAuthor.hidden = trackMeta.isFallback || !trackMeta.author;
    preludeHead.append(preludeTitle, preludeWorkSep, preludeAuthor);

    const preludeEpisodeRow = document.createElement('div');
    preludeEpisodeRow.className = 'dialogue-prelude-episode';
    const preludeEpThread = document.createElement('span');
    preludeEpThread.className = 'dialogue-ep-thread';
    preludeEpThread.setAttribute('aria-hidden', 'true');
    const preludeEpIndex = document.createElement('span');
    preludeEpIndex.className = 'dialogue-prelude-ep-index';
    preludeEpIndex.textContent = trackMeta.episodeIndex;
    preludeEpIndex.hidden = !trackMeta.episodeIndex;
    const preludeEpSep = document.createElement('span');
    preludeEpSep.className = 'dialogue-prelude-ep-sep';
    preludeEpSep.setAttribute('aria-hidden', 'true');
    preludeEpSep.textContent = '·';
    preludeEpSep.hidden = !trackMeta.episodeIndex || !trackMeta.episodeTitle;
    const preludeEpTitle = document.createElement('span');
    preludeEpTitle.className = 'dialogue-prelude-ep-title';
    preludeEpTitle.dir = 'auto';
    preludeEpTitle.textContent = trackMeta.episodeTitle;
    preludeEpisodeRow.append(preludeEpThread, preludeEpIndex, preludeEpSep, preludeEpTitle);
    preludeEpisodeRow.hidden = trackMeta.isFallback || !trackMeta.episode;

    prelude.append(preludePendant, preludeHead, preludeEpisodeRow);
    viewport.append(stack, prelude, waveformWrap);

    column.append(viewport);

    // 底部浮动交互栏（仅在回看按钮或常显描述时出现）
    const footer = document.createElement('div');
    footer.className = 'dialogue-footer';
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
    footer.append(back, description);

    // 右侧精装画幅封面 + 世界坐标同源受光覆盖层
    const cover = interactive ? liveCover : createMonetCover();
    const coverFrame = document.createElement('div');
    coverFrame.className = 'dialogue-cover-frame';
    const reusedCover = cover.mount(coverFrame);
    const coverLight = mountCoverLightOverlay(coverFrame, root);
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
    coverColumn.addEventListener('animationend', () => refreshCoverLight(true), { signal });

    poster.append(header, column, coverColumn, footer);
    root.append(poster);
    container.append(root);

    const rows = new Map();
    const exitingRows = new Map();
    let boundary = -1;
    let previousTime = NaN;
    let previousClock = performance.now();
    let latest = -1;
    let review = null;
    let idle;
    let currentRoomFont = 36;
    let waveformY = null;
    let waveformAnim = null;
    let preludeY = null;
    let preludeAnim = null;
    let preludeVisible = false;
    let headerAnim = null;
    let glowRows = [];
    let nextLeadTarget = null;
    let inactiveScale = 0.72;
    let theme;
    let palette = resolveRoomPalette(false);
    let sampledCoverUrl = null;
    let coverAtmosphere = null;
    let coverSampleToken = 0;
    let isDaylight = false;
    let foliageShadow;
    let scale;
    let subtitleScale;
    let subtitleMode;
    let subtitleTheme;
    let coverStyle;
    let wordColors;
    let scriptFormatting;
    let upcomingLead;
    let descriptionVisibility;
    let editing = false;
    let drag;
    let draftSettings;
    let draftOffset;
    let moved;
    let mirrored;
    let audioStyle;
    let renderScale;
    let transparentMode;
    let animateVisualsState;
    let lastPortraitOffset;
    let reduced = false;
    let paused;
    let touchY;
    let wheelDistance = 0;
    let coverLightTimer = null;
    let coverLightRaf = 0;
    let lastHairlineProgress = -1;

    const isCoverVisible = () => !poster.hidden && !coverColumn.hidden && container.clientWidth >= 768;

    const refreshCoverLight = (remeasureBounds = false) => {
        if (!isCoverVisible()) return;
        if (remeasureBounds) coverLight.measure();
        coverLight.sync(palette, mirrored, backdrop.getClock(), backdrop.getAudioBreath());
    };

    const scheduleCoverLight = () => {
        if (coverLightRaf || !isCoverVisible()) return;
        coverLightRaf = requestAnimationFrame(() => {
            coverLightRaf = 0;
            refreshCoverLight(true);
        });
    };

    const syncCoverLightTimer = shouldRun => {
        const active = Boolean(shouldRun && isCoverVisible());
        if (active && !coverLightTimer) {
            // 每 180ms 低频同步一次缓慢摆动的聚光受光层，复用缓存几何边界，零强制回流。
            coverLightTimer = setInterval(() => refreshCoverLight(false), 180);
        } else if (!active && coverLightTimer) {
            clearInterval(coverLightTimer);
            coverLightTimer = null;
        }
    };

    const syncWaveform = (forceResize = false) => {
        const effectiveMode = !poster.hidden && !waveformCanvas.hidden ? audioStyle : 'none';
        waveform?.sync(effectiveMode, palette, Boolean(animateVisualsState), renderScale ?? 1, forceResize);
    };

    const placePortrait = (syncImmediate = false) => {
        const value = editing ? draftOffset : portraitImage.getOffset();
        lastPortraitOffset = value;
        coverBox.style.translate = `${mirrored ? -value : value}px`;
        poster.style.setProperty('--dialogue-portrait-inset', `${-value}px`);
        if (syncImmediate) refreshCoverLight(true);
        else scheduleCoverLight();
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
                console.warn('[Dialogue:Script] Cannot save portrait position', error);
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

    const readCurrentY = (node, anim, fallbackY) => {
        if (anim && anim.playState === 'running') {
            const m42 = new DOMMatrixReadOnly(getComputedStyle(node).transform).m42;
            if (Number.isFinite(m42)) return m42;
        }
        return fallbackY;
    };

    const clearExitingSubtitle = row => {
        if (!row.exitSubtitle) return;
        const { node, anim } = row.exitSubtitle;
        row.exitSubtitle = null;
        anim.onfinish = null;
        anim.oncancel = null;
        anim.cancel();
        node.remove();
    };

    const clearExitingRows = () => {
        for (const entry of [...exitingRows.values()]) entry.clear();
        exitingRows.clear();
    };

    const cancelPreludeMotion = () => {
        const anim = preludeAnim;
        preludeAnim = null;
        if (anim) {
            anim.onfinish = null;
            anim.oncancel = null;
            anim.cancel();
        }
        prelude.removeAttribute('data-prelude-exiting');
        if (!preludeVisible) {
            prelude.hidden = true;
            preludeY = null;
        }
    };

    const cancelHeaderMotion = () => {
        headerAnim?.cancel();
        headerAnim = null;
    };

    const stopRowAnimations = row => {
        row.moveAnim?.cancel();
        row.moveAnim = null;
        row.entrance?.cancel();
        row.entrance = null;
        row.subtitleMotion?.cancel();
        row.subtitleMotion = null;
        clearExitingSubtitle(row);
    };

    const isCompactViewport = () => container.clientHeight > 0 && container.clientHeight <= 390;

    const paintGlow = time => {
        const steady = ctx.staticMode || paused || review !== null;
        for (const row of glowRows) {
            const intensity = focalCueGlow(time, row.line.startTime, row.handoffTime, row.isActive, steady, MONET_GLOW_TAIL);
            const alpha = clamp01(intensity * (row.line.isChorus ? 1 : 0.92));
            if (!row.isActive && row.fadingTail && alpha === 0) row.fadingTail = false;
            if (alpha === row.glow) continue;
            if ((alpha > 0) !== (row.glow > 0)) row.halo.toggleAttribute('data-lit', alpha > 0);
            row.glow = alpha;
            if (alpha > 0) row.halo.style.opacity = String(alpha);
            else row.halo.style.removeProperty('opacity');
        }
    };

    const paintLeadApproach = time => {
        if (!upcomingLead || !nextLeadTarget || waveformWrap.hidden) {
            lastHairlineProgress = -1;
            waveform?.setApproach(0);
            waveformHairline.style.removeProperty('opacity');
            waveformHairline.style.removeProperty('transform');
            return;
        }
        const liveAnim = liveWindow && !ctx.staticMode && !paused && !poster.hidden && !reduced;
        const progress = liveAnim ? resolveLeadApproach(time, nextLeadTarget.startTime) : 0;
        waveform?.setApproach(progress);
        if (!waveformHairline.hidden && progress !== lastHairlineProgress) {
            lastHairlineProgress = progress;
            waveformHairline.style.opacity = (0.68 + progress * 0.32).toFixed(3);
            waveformHairline.style.transform = `scaleX(${(1 + progress * 0.24).toFixed(4)})`;
        }
    };

    const applyTypeSize = () => {
        const { font, subtitle, railHeight, inactiveScale: nextInactiveScale, compositionWidth, screenScale } = monetType(innerWidth, container.clientWidth, scale, subtitleScale);
        // 剧场长句略微收敛主字号，保证 18–20 字中文对白舒展落在一行内。
        const roomFont = font * 0.90;
        currentRoomFont = roomFont;
        inactiveScale = nextInactiveScale;
        root.style.setProperty('--dialogue-font', `${roomFont}px`);
        root.style.setProperty('--dialogue-subtitle-size', `${subtitle * 0.94}px`);
        root.style.setProperty('--dialogue-max-rail-height', `${railHeight}px`);
        root.style.setProperty('--dialogue-composition', `${compositionWidth}px`);
        root.style.setProperty('--dialogue-screen-scale', String(screenScale));
        root.style.setProperty('--dialogue-rail-inset', `${Math.round(roomFont * 1.15)}px`);
    };

    const applyPaletteVars = () => {
        root.toggleAttribute('data-window-daylight', Boolean(palette.isDaylight));
        root.style.setProperty('--window-bg', palette.bgCss);
        root.style.setProperty('--window-ink', palette.inkCss);
        root.style.setProperty('--window-secondary', palette.secondaryCss);
        root.style.setProperty('--window-meta', palette.metaCss);
        root.style.setProperty('--window-speaker', palette.speakerCss);
        root.style.setProperty('--window-accent', palette.accentCss);
        root.style.setProperty('--window-halo-inner', palette.haloInnerCss);
        root.style.setProperty('--window-halo-outer', palette.haloOuterCss);
        root.style.setProperty('--window-shadow', palette.shadowCss);
        root.style.setProperty('--window-wave-core', palette.waveCoreCss);
        root.style.setProperty('--window-wave-rail', palette.waveRailCss);
        root.style.setProperty('--window-cover-rim', palette.coverRimCss);
        root.style.setProperty('--window-cover-shadow', palette.coverShadowCss);
    };

    const updateRowScript = (row, useScriptFormatting, colors) => {
        const parsed = useScriptFormatting ? parseScriptLine(row.line.fullText) : plainScriptLine(row.line.fullText);
        row.parsed = parsed;
        row.scriptFormatting = useScriptFormatting;
        row.wordColors = colors;
        row.node.dataset.dialogueKind = parsed.kind;
        if (parsed.speaker) {
            row.speakerName.textContent = parsed.speaker;
            row.speakerIcon.dataset.voice = isInnerVoiceSpeaker(parsed) ? 'inner' : 'spoken';
            const annotations = parsed.speakerAnnotations ?? [];
            const parens = [];
            const tags = [];
            for (const item of annotations) {
                if (item.kind === 'paren') {
                    const node = document.createElement('span');
                    node.className = 'dialogue-speaker-paren';
                    const isCjk = HAS_NON_ASCII.test(parsed.speaker) || HAS_NON_ASCII.test(item.text);
                    if (isCjk) {
                        node.textContent = `（${item.text}）`;
                    } else {
                        node.textContent = `(${item.text})`;
                        node.toggleAttribute('data-ascii', true);
                    }
                    parens.push(node);
                } else {
                    const node = document.createElement('span');
                    node.className = 'dialogue-speaker-tag';
                    node.textContent = item.text;
                    tags.push(node);
                }
            }
            if (parens.length) {
                row.speakerParens.replaceChildren(...parens);
                row.speakerParens.hidden = false;
            } else {
                row.speakerParens.replaceChildren();
                row.speakerParens.hidden = true;
            }
            if (tags.length) {
                row.speakerTags.replaceChildren(...tags);
                row.speakerTags.hidden = false;
            } else {
                row.speakerTags.replaceChildren();
                row.speakerTags.hidden = true;
            }
            row.speakerBox.hidden = false;
        } else {
            row.speakerName.textContent = '';
            delete row.speakerIcon.dataset.voice;
            row.speakerParens.replaceChildren();
            row.speakerParens.hidden = true;
            row.speakerTags.replaceChildren();
            row.speakerTags.hidden = true;
            row.speakerBox.hidden = true;
        }
        const colorRanges = colors?.length ? folium.lyrics.buildWordColorRanges(parsed.body, colors) : null;
        renderSegments(row.halo, parsed, colorRanges, false);
        renderSegments(row.main, parsed, colorRanges, true);
    };

    function render(time, animateCues = false) {
        stack.toggleAttribute('data-dialogue-cue-motion', animateCues);
        const tail = ctx.staticMode ? 0 : MONET_GLOW_TAIL;
        const historyCount = review === null ? WINDOW_FOLLOW_HISTORY : WINDOW_REVIEW_HISTORY;
        const { started, anchor, indices } = visibleFocalCues(timeline, time, review, historyCount);
        latest = started - 1;
        if (started > 0 && !viewport.hasAttribute('data-dialogue-started')) viewport.setAttribute('data-dialogue-started', '');

        const shouldAnimate = animateCues && !reduced && !poster.hidden;
        const nextIndices = new Set(indices);

        // 阶段一：在任何 DOM 变更前读取当前渲染纵坐标、高度与即将退位译文的相对位置。
        const prevYs = new Map();
        const prevHeights = new Map();
        const prevExitYs = new Map();
        const exitingSubTops = new Map();
        for (const [index, row] of rows) {
            if (nextIndices.has(index)) {
                prevYs.set(index, shouldAnimate ? readCurrentY(row.node, row.moveAnim, row.y) : row.y);
                prevHeights.set(index, row.height);
                if (shouldAnimate && row.subtitleVisible && index !== anchor) {
                    exitingSubTops.set(index, row.text.offsetTop + row.subtitle.offsetTop);
                }
            } else if (shouldAnimate) {
                prevExitYs.set(index, readCurrentY(row.node, row.moveAnim, row.y));
            }
        }
        const prevWaveY = shouldAnimate && waveformY !== null
            ? readCurrentY(waveformWrap, waveformAnim, waveformY)
            : waveformY;
        const prevPreludeY = shouldAnimate && preludeVisible && preludeY !== null
            ? readCurrentY(prelude, preludeAnim, preludeY)
            : preludeY;

        // 阶段二：处理离场行、创建/更新在场行（译文退场转为兄弟 ghost，不改变文档流高度）。
        if (!shouldAnimate) clearExitingRows();
        const focused = root.getRootNode().activeElement;
        for (const [index, row] of rows) {
            if (nextIndices.has(index)) continue;
            if (row.node.contains(focused)) viewport.focus({ preventScroll: true });
            row.entrance?.cancel();
            row.entrance = null;
            row.subtitleMotion?.cancel();
            row.subtitleMotion = null;
            clearExitingSubtitle(row);
            row.moveAnim?.cancel();
            row.moveAnim = null;
            rows.delete(index);

            const startY = prevExitYs.get(index);
            if (shouldAnimate && Number.isFinite(startY)) {
                if (exitingRows.has(index)) exitingRows.get(index).clear();
                row.node.setAttribute('aria-hidden', 'true');
                row.node.dataset.dialogueExiting = '';
                if (row.text instanceof HTMLButtonElement) {
                    row.text.tabIndex = -1;
                    row.text.disabled = true;
                }
                const exitOffset = indices.length && index > indices.at(-1) ? 38 : -38;
                const anim = row.node.animate([
                    { opacity: 1, transform: `translateY(${startY}px)`, filter: 'blur(0px)' },
                    { opacity: 0, transform: `translateY(${startY + exitOffset}px)`, filter: 'blur(5px)' },
                ], { duration: 240, easing: 'cubic-bezier(.32,.72,0,1)', fill: 'forwards' });
                let cleaned = false;
                const clear = () => {
                    if (cleaned) return;
                    cleaned = true;
                    anim.onfinish = null;
                    anim.oncancel = null;
                    anim.cancel();
                    if (exitingRows.get(index)?.anim === anim) exitingRows.delete(index);
                    row.node.remove();
                };
                anim.onfinish = clear;
                anim.oncancel = clear;
                exitingRows.set(index, { node: row.node, anim, clear });
            } else {
                row.node.remove();
            }
        }

        let sibling = stack.firstElementChild;
        while (sibling && sibling.hasAttribute('data-dialogue-exiting')) {
            sibling = sibling.nextElementSibling;
        }
        glowRows = [];
        const measures = [];
        let prevRow = null;

        for (const index of indices) {
            if (exitingRows.has(index)) exitingRows.get(index).clear();
            const cue = cues[index];
            const line = cue.line;
            const isActive = index === anchor;
            const handoffTime = cues[index + 1]?.line.startTime ?? Infinity;
            let row = rows.get(index);
            let isNew = false;
            if (!row) {
                isNew = true;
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
                const speakerBox = document.createElement('span');
                speakerBox.className = 'dialogue-speaker';
                speakerBox.hidden = true;
                const speakerIcon = document.createElement('span');
                speakerIcon.className = 'dialogue-speaker-icon';
                speakerIcon.setAttribute('aria-hidden', 'true');
                const speakerIdentity = document.createElement('span');
                speakerIdentity.className = 'dialogue-speaker-identity';
                const speakerName = document.createElement('span');
                speakerName.className = 'dialogue-speaker-name';
                const speakerParens = document.createElement('span');
                speakerParens.className = 'dialogue-speaker-parens';
                speakerParens.hidden = true;
                speakerIdentity.append(speakerName, speakerParens);
                const speakerTags = document.createElement('span');
                speakerTags.className = 'dialogue-speaker-tags';
                speakerTags.hidden = true;
                speakerBox.append(speakerIcon, speakerIdentity, speakerTags);

                const lineBox = document.createElement('span');
                lineBox.className = 'dialogue-line';
                lineBox.dir = 'auto';
                const halo = document.createElement('span');
                halo.className = 'dialogue-halo';
                halo.setAttribute('aria-hidden', 'true');
                const main = document.createElement('span');
                main.className = 'dialogue-line-content';
                lineBox.append(halo, main);

                const subtitle = document.createElement('span');
                subtitle.className = 'dialogue-subtitle';
                subtitle.dir = 'auto';
                subtitle.hidden = true;
                text.append(speakerBox, lineBox, subtitle);
                text.toggleAttribute('data-dialogue-chorus', Boolean(line.isChorus));
                if (text instanceof HTMLButtonElement) text.type = 'button';
                node.append(text);
                row = {
                    node, line, renderEnd: cue.renderEnd, text, speakerBox, speakerIcon, speakerName, speakerParens, speakerTags,
                    lineBox, main, halo, subtitle, parsed: null, scriptFormatting: null,
                    subtitleMode: null, subtitleVisible: false, subtitleMotion: null, exitSubtitle: null,
                    wordColors: undefined, glow: 0, entrance: null, moveAnim: null, y: null, height: 0,
                    isActive: false, fadingTail: false, handoffTime: Infinity,
                };
                rows.set(index, row);
            }
            if (row.node !== sibling) stack.insertBefore(row.node, sibling);
            sibling = row.node.nextElementSibling;
            while (sibling && sibling.hasAttribute('data-dialogue-exiting')) {
                sibling = sibling.nextElementSibling;
            }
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
            if (row.scriptFormatting !== scriptFormatting || row.wordColors !== colors) {
                updateRowScript(row, scriptFormatting, colors);
            }
            const collapseSpeaker = Boolean(prevRow && shouldCollapseSpeaker(prevRow.parsed, row.parsed));
            row.node.toggleAttribute('data-same-speaker', collapseSpeaker);
            prevRow = row;

            if (row.subtitleMode !== subtitleMode) {
                row.subtitleMode = subtitleMode;
                const text = subtitleMode === 'none' ? '' : line[subtitleMode]?.trim()
                    || line.alternateTexts?.find(item => item.role === subtitleMode && item.text.trim())?.text.trim() || '';
                row.subtitle.textContent = /[\p{L}\p{N}]/u.test(text) ? text : '';
                row.subtitle.dataset.subtitleTrack = subtitleMode;
            }
            const nextSubtitleVisible = isActive && Boolean(row.subtitle.textContent);
            const animateSubtitle = nextSubtitleVisible && !row.subtitleVisible && animateCues && !reduced;
            if (shouldAnimate && row.subtitleVisible && !nextSubtitleVisible && exitingSubTops.has(index)) {
                clearExitingSubtitle(row);
                const ghost = row.subtitle.cloneNode(true);
                ghost.className = 'dialogue-subtitle dialogue-subtitle-exit';
                ghost.hidden = false;
                ghost.setAttribute('aria-hidden', 'true');
                ghost.style.top = `${exitingSubTops.get(index)}px`;
                row.node.append(ghost);
                const anim = ghost.animate(
                    [{ opacity: 1, transform: 'translateY(0)' }, { opacity: 0, transform: 'translateY(-4px)' }],
                    { duration: 180, easing: 'cubic-bezier(.32,.72,0,1)', fill: 'forwards' },
                );
                const clearGhost = () => {
                    if (row.exitSubtitle?.anim !== anim) return;
                    row.exitSubtitle = null;
                    anim.onfinish = null;
                    anim.oncancel = null;
                    anim.cancel();
                    ghost.remove();
                };
                anim.onfinish = clearGhost;
                anim.oncancel = clearGhost;
                row.exitSubtitle = { node: ghost, anim };
            } else if (!shouldAnimate || nextSubtitleVisible) {
                clearExitingSubtitle(row);
            }
            row.subtitle.hidden = !nextSubtitleVisible;
            if (!nextSubtitleVisible || !animateCues) {
                row.subtitleMotion?.cancel();
                row.subtitleMotion = null;
            }
            row.subtitleVisible = nextSubtitleVisible;

            const entranceEnd = Number.isFinite(handoffTime) ? handoffTime : Math.max(line.endTime, line.startTime + 0.32);
            const fadeDuration = Math.min(0.32, Math.max(0, entranceEnd - line.startTime));
            const elapsed = time - line.startTime;
            if (animateCues && isActive && elapsed < fadeDuration && !row.entrance) {
                // 单段透明度柔化淡入：前几帧轻柔显影不冲撞声波，位移完全交给外层单行莫奈弹簧轨道。
                row.entrance = row.text.animate([{ opacity: 0 }, { opacity: 1 }], {
                    duration: fadeDuration * 1000,
                    easing: 'ease-out',
                });
                row.entrance.currentTime = elapsed * 1000;
            }
            if ((!animateCues || !isActive) && row.entrance) {
                row.entrance.cancel();
                row.entrance = null;
            }

            const tone = isActive ? { scale: 1, opacity: 1, blur: 0 } : windowHistory(Math.abs(index - anchor), inactiveScale);
            row.text.style.setProperty('--dialogue-cue-scale', String(tone.scale));
            row.text.style.setProperty('--dialogue-cue-opacity', String(tone.opacity));
            row.text.style.setProperty('--dialogue-cue-blur', `${tone.blur}px`);
            measures.push({
                index,
                row,
                isNew,
                isActive,
                sameSpeaker: collapseSpeaker,
                scale: tone.scale,
                height: 0,
                overflow: false,
                lineCenterOffset: 0,
                subtitleClipped: false,
                edgeFade: null,
                animateSubtitle,
            });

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

        const showPrelude = started === 0;
        const wasHeaderHidden = header.hidden;
        header.hidden = showPrelude || !hasHeaderMeta;
        if (shouldAnimate && wasHeaderHidden && !header.hidden) {
            cancelHeaderMotion();
            header.setAttribute('data-meta-handoff', '');
            const anim = header.animate(
                [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'translateY(0)' }],
                { duration: 380, easing: 'cubic-bezier(.32,.72,0,1)' },
            );
            headerAnim = anim;
            anim.onfinish = () => { if (headerAnim === anim) headerAnim = null; };
            anim.oncancel = () => { if (headerAnim === anim) headerAnim = null; };
        } else if (header.hidden || !shouldAnimate) {
            cancelHeaderMotion();
        }

        if (review === null && focused === back) viewport.focus({ preventScroll: true });
        back.hidden = review === null;
        footer.hidden = back.hidden && description.hidden;

        nextLeadTarget = selectNextLeadTarget(cues, started, review)
            ?? (review === null && started === 0 && cues.length > 0 ? { index: 0, startTime: cues[0].line.startTime } : null);
        const showWaveCanvas = review === null && audioStyle !== 'none';
        const showWaveHairline = Boolean(nextLeadTarget && audioStyle === 'none' && upcomingLead);
        const waveVisibilityChanged = waveformCanvas.hidden !== !showWaveCanvas;
        waveformWrap.hidden = !showWaveCanvas && !showWaveHairline;
        waveformCanvas.hidden = !showWaveCanvas;
        waveformHairline.hidden = !showWaveHairline;
        if (!showWaveHairline) {
            lastHairlineProgress = -1;
            waveformHairline.style.removeProperty('opacity');
            waveformHairline.style.removeProperty('transform');
        }

        // 阶段三：集中测量一次布局指标。
        const railHeight = viewport.clientHeight;
        const compact = isCompactViewport();
        const waveHeight = !waveformWrap.hidden && review === null ? (waveformWrap.offsetHeight || (compact ? 28 : 56)) : 0;
        const waveGap = compact ? 14 : Math.round(Math.min(42, Math.max(24, railHeight * 0.036)));
        viewport.style.setProperty('--dialogue-rail-height', `${railHeight}px`);
        if (showPrelude) {
            cancelPreludeMotion();
            prelude.hidden = false;
            prelude.style.removeProperty('opacity');
            prelude.style.removeProperty('filter');
            preludeVisible = true;
        }
        for (const measure of measures) {
            const { row, scale: rowScale, isActive } = measure;
            const rawHeight = row.text.scrollHeight * rowScale;
            measure.overflow = rawHeight > railHeight;
            measure.height = Math.min(rawHeight, railHeight);
            measure.subtitleClipped = !row.subtitle.hidden && row.subtitle.scrollHeight > row.subtitle.clientHeight + 1;
            if (row.main.scrollWidth > row.main.clientWidth + 1) {
                measure.edgeFade = getComputedStyle(row.lineBox).direction === 'rtl' ? 'rtl' : 'ltr';
            }
            measure.lineCenterOffset = isActive
                ? row.text.offsetTop + row.lineBox.offsetTop + row.lineBox.offsetHeight / 2
                : measure.height / 2;
        }
        const preludeHeight = showPrelude ? Math.min(prelude.offsetHeight, railHeight) : 0;
        const preludeCenterOffset = showPrelude ? preludeHead.offsetTop + preludeHead.offsetHeight / 2 : 0;

        // 阶段四：纯函数计算每行独立轨道纵坐标与声波纵坐标。
        const anchorPos = measures.findIndex(item => item.index === anchor);
        const layout = showPrelude
            ? computeScriptTrackLayout({
                items: [{
                    isActive: true,
                    sameSpeaker: false,
                    height: preludeHeight,
                    lineCenterOffset: preludeCenterOffset,
                }],
                anchorPos: 0,
                viewportHeight: railHeight,
                fontPx: currentRoomFont,
                compact,
                isReview: false,
                waveHeight,
                waveGap,
            })
            : computeScriptTrackLayout({
                items: measures,
                anchorPos,
                viewportHeight: railHeight,
                fontPx: currentRoomFont,
                compact,
                isReview: review !== null,
                waveHeight,
                waveGap,
            });

        // 阶段五：集中写入样式与每行独立莫奈弹簧动画。
        viewport.toggleAttribute('data-dialogue-tight', !layout.fitsMask);
        if (showPrelude) {
            preludeY = layout.positions[0] ?? 0;
            prelude.style.transform = `translateY(${preludeY}px)`;
        } else if (preludeVisible) {
            preludeVisible = false;
            if (shouldAnimate && Number.isFinite(prevPreludeY)) {
                cancelPreludeMotion();
                prelude.setAttribute('data-prelude-exiting', '');
                const anim = prelude.animate([
                    { opacity: 1, transform: `translateY(${prevPreludeY}px)`, filter: 'blur(0px)' },
                    { opacity: 0, transform: `translateY(${prevPreludeY - 28}px)`, filter: 'blur(4px)' },
                ], { duration: 320, easing: 'cubic-bezier(.32,.72,0,1)', fill: 'forwards' });
                preludeAnim = anim;
                const clearExit = () => {
                    if (preludeAnim !== anim) return;
                    preludeAnim = null;
                    prelude.removeAttribute('data-prelude-exiting');
                    if (!preludeVisible) {
                        prelude.hidden = true;
                        preludeY = null;
                    }
                };
                anim.onfinish = clearExit;
                anim.oncancel = clearExit;
            } else {
                cancelPreludeMotion();
                prelude.hidden = true;
                preludeY = null;
            }
        }
        for (let i = 0; i < measures.length; i++) {
            const { index, row, isNew, isActive, height, overflow, subtitleClipped, edgeFade, animateSubtitle } = measures[i];
            row.text.toggleAttribute('data-dialogue-overflow', overflow);
            row.subtitle.toggleAttribute('data-clipped', subtitleClipped);
            if (edgeFade) row.lineBox.dataset.edgeFade = edgeFade;
            else row.lineBox.removeAttribute('data-edge-fade');
            row.node.style.blockSize = `${height}px`;
            row.height = height;
            row.node.style.zIndex = isActive ? '4' : String(Math.max(2, 4 - Math.abs(index - anchor)));

            const targetY = layout.positions[i] ?? 0;
            let fromY;
            if (shouldAnimate) {
                if (isNew) {
                    const prevItem = i > 0 ? measures[i - 1] : null;
                    fromY = resolveEnterStartY({
                        targetY,
                        fontPx: currentRoomFont,
                        viewportHeight: railHeight,
                        direction: index >= anchor ? 1 : -1,
                        prevTop: prevItem ? prevYs.get(prevItem.index) : undefined,
                        prevHeight: prevItem ? prevHeights.get(prevItem.index) : undefined,
                        gap: prevItem ? resolveScriptGap(prevItem, measures[i], currentRoomFont) : 0,
                    });
                } else {
                    fromY = prevYs.get(index);
                }
            }
            row.moveAnim?.cancel();
            row.moveAnim = null;
            row.y = targetY;
            row.node.style.transform = `translateY(${targetY}px)`;
            if (shouldAnimate && Number.isFinite(fromY) && Math.abs(fromY - targetY) >= 0.5) {
                const anim = row.node.animate([
                    { transform: `translateY(${fromY}px)` },
                    { transform: `translateY(${targetY}px)` },
                ], { duration: MONET_SCROLL_MS, easing: MONET_SCROLL_EASE });
                row.moveAnim = anim;
                anim.onfinish = () => { if (row.moveAnim === anim) row.moveAnim = null; };
                anim.oncancel = () => { if (row.moveAnim === anim) row.moveAnim = null; };
            }

            if (animateSubtitle) {
                row.subtitleMotion?.cancel();
                row.subtitleMotion = row.subtitle.animate(
                    [{ opacity: 0 }, { opacity: 1 }],
                    { duration: 260, easing: 'cubic-bezier(.32,.72,0,1)' },
                );
            }
        }

        if (layout.waveformY !== null) {
            waveformAnim?.cancel();
            waveformAnim = null;
            waveformY = layout.waveformY;
            waveformWrap.style.transform = `translateY(${layout.waveformY}px)`;
            if (shouldAnimate && !waveVisibilityChanged && prevWaveY !== null && Math.abs(prevWaveY - layout.waveformY) >= 0.5) {
                const anim = waveformWrap.animate([
                    { transform: `translateY(${prevWaveY}px)` },
                    { transform: `translateY(${layout.waveformY}px)` },
                ], { duration: MONET_SCROLL_MS, easing: MONET_SCROLL_EASE });
                waveformAnim = anim;
                anim.onfinish = () => { if (waveformAnim === anim) waveformAnim = null; };
                anim.oncancel = () => { if (waveformAnim === anim) waveformAnim = null; };
            }
        } else {
            waveformAnim?.cancel();
            waveformAnim = null;
            waveformY = null;
        }

        if (waveVisibilityChanged) syncWaveform(showWaveCanvas);
        else if (showWaveCanvas) waveform?.resize();
    }

    function replayPoster() {
        if (poster.hidden || ctx.isPaused() || mediaMotion.matches) return;
        header.removeAttribute('data-meta-handoff');
        viewport.setAttribute('data-dialogue-rail-replay', '');
        if (root.hasAttribute('data-dialogue-poster-motion')) {
            for (const target of [header, viewport]) {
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
        const jump = Math.abs(step) > 0.35 || step - (now - previousClock) / 1000 > 0.12
            || time < (starts[boundary - 1] ?? -Infinity);
        previousClock = now;
        previousTime = time;
        if (poster.hidden) return;
        const rewind = liveWindow && !ctx.staticMode && !realign && time < 0.1 && time - step > 2;
        if (jump) {
            review = null;
            clearExitingRows();
            cancelPreludeMotion();
            cancelHeaderMotion();
            waveformAnim?.cancel();
            waveformAnim = null;
            for (const row of rows.values()) {
                row.fadingTail = false;
                stopRowAnimations(row);
            }
            clearTimeout(idle);
            for (const animation of viewport.getAnimations()) animation.finish();
        }
        if (realign || jump || boundary < 0 || time >= starts[boundary]) {
            boundary = after(starts, time);
            render(time, liveWindow && !ctx.staticMode && !realign && !jump && review === null && !ctx.isPaused());
        }
        if (rewind) replayPoster();
        paintGlow(time);
        paintLeadApproach(time);
    }

    function follow() {
        clearTimeout(idle);
        if (review === null) return;
        review = null;
        const time = timeNow();
        render(time);
        paintGlow(time);
        paintLeadApproach(time);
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
            paintLeadApproach(time);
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
        const nextScriptFormatting = Boolean(settings.scriptFormatting);
        const nextIsDaylight = Boolean(nextTheme.isDaylight);
        const nextFoliage = Boolean(settings.foliageShadow);
        const nextPaused = ctx.isPaused();
        const pauseChanged = paused !== nextPaused;
        paused = nextPaused;

        const nextRenderScale = readRenderScale(settings);
        const nextTransparent = readTransparent();
        const nextPosterHidden = !display.showText;
        const posterVisibilityChanged = poster.hidden !== nextPosterHidden;
        const audioChanged = audioStyle !== settings.audio;
        const visibilityChanged = descriptionVisibility !== settings.descriptionVisibility;
        const paletteChanged = firstDisplay || isDaylight !== nextIsDaylight;
        const mirrorChanged = mirrored !== settings.mirror;
        const foliageChanged = foliageShadow !== nextFoliage;
        const renderScaleChanged = renderScale !== nextRenderScale;
        const transparentChanged = transparentMode !== nextTransparent;
        const coverStyleChanged = coverStyle !== settings.cover;

        descriptionVisibility = settings.descriptionVisibility;
        isDaylight = nextIsDaylight;
        foliageShadow = nextFoliage;
        renderScale = nextRenderScale;
        transparentMode = nextTransparent;

        const relayout = paletteChanged || theme !== nextTheme || scale !== nextScale || subtitleScale !== display.subtitleFontScale
            || subtitleTheme !== nextSubtitleTheme || subtitleMode !== nextSubtitleMode || reduced !== nextReduced
            || wordColors !== nextWordColors || scriptFormatting !== nextScriptFormatting
            || upcomingLead !== settings.upcomingLead || coverStyleChanged
            || mirrorChanged || audioChanged || visibilityChanged || renderScaleChanged
            || transparentChanged || posterVisibilityChanged;

        scriptFormatting = nextScriptFormatting;
        upcomingLead = settings.upcomingLead;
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
        // 仅隐藏前景文字与封面，保留独立 WebGL2 房间墙面背景，契合 hostLayers.background: false 契约。
        poster.hidden = nextPosterHidden;

        const descriptionHidden = settings.descriptionVisibility === 'hidden';
        const descriptionLabel = settings.customDescription.trim() || nextTheme.description?.trim() || nextTheme.name;
        const descriptionChanged = descriptionText.textContent !== descriptionLabel || description.hidden !== descriptionHidden;
        description.hidden = descriptionHidden;
        description.dataset.visibility = settings.descriptionVisibility;
        if (descriptionText.textContent !== descriptionLabel) descriptionText.textContent = descriptionLabel;
        footer.hidden = back.hidden && description.hidden;

        root.toggleAttribute('data-window-transparent', transparentMode);
        const roomMotion = liveWindow && !ctx.staticMode && !paused;
        const posterMotion = roomMotion && !poster.hidden;
        root.toggleAttribute('data-dialogue-motion', posterMotion);
        if (firstDisplay && posterMotion && !nextReduced) {
            root.setAttribute('data-dialogue-poster-motion', '');
            if (!reusedCover) root.setAttribute('data-dialogue-cover-intro', '');
        }
        if (poster.hidden || nextReduced || (pauseChanged && nextPaused)) {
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

        const desiredSampleUrl = isDaylight ? nextCover : null;
        let atmosphereChanged = false;
        if (desiredSampleUrl !== sampledCoverUrl) {
            sampledCoverUrl = desiredSampleUrl;
            coverSampleToken += 1;
            const token = coverSampleToken;
            if (!desiredSampleUrl) {
                if (coverAtmosphere !== null) {
                    coverAtmosphere = null;
                    atmosphereChanged = true;
                }
            } else {
                const cachedAtmosphere = getCachedCoverAtmosphere(desiredSampleUrl);
                if (cachedAtmosphere !== undefined) {
                    if (coverAtmosphere !== cachedAtmosphere) {
                        coverAtmosphere = cachedAtmosphere;
                        atmosphereChanged = true;
                    }
                } else {
                    if (coverAtmosphere !== null) {
                        coverAtmosphere = null;
                        atmosphereChanged = true;
                    }
                    void sampleCoverAtmosphere(desiredSampleUrl).then(result => {
                        if (signal.aborted || token !== coverSampleToken) return;
                        if (coverAtmosphere === result) return;
                        coverAtmosphere = result;
                        palette = resolveRoomPalette(isDaylight, coverAtmosphere);
                        applyPaletteVars();
                        backdrop.sync(palette, mirrored, foliageShadow, animateVisualsState, renderScale, transparentMode);
                        syncWaveform(false);
                        refreshCoverLight(false);
                    });
                }
            }
        }
        const effectivePaletteChanged = paletteChanged || atmosphereChanged;

        if (effectivePaletteChanged) {
            palette = resolveRoomPalette(isDaylight, coverAtmosphere);
            applyPaletteVars();
        }

        const nextAnimateVisuals = roomMotion && !nextReduced && !ctx.isPreview;
        const animateChanged = animateVisualsState !== nextAnimateVisuals;
        animateVisualsState = nextAnimateVisuals;

        if (effectivePaletteChanged || mirrorChanged || foliageChanged || animateChanged || renderScaleChanged || transparentChanged) {
            backdrop.sync(palette, mirrored, foliageShadow, animateVisualsState, renderScale, transparentMode);
        }

        cover.show(nextCover, posterMotion && !nextReduced && !coverColumn.hidden, onCoverError);

        const nextPortraitOffset = editing ? draftOffset : portraitImage.getOffset();
        if (firstDisplay || mirrorChanged || coverStyleChanged || posterVisibilityChanged || effectivePaletteChanged || lastPortraitOffset !== nextPortraitOffset) {
            placePortrait(true);
        }
        syncCoverLightTimer(posterMotion && !nextReduced && !ctx.isPreview);
        if (animateChanged && !animateVisualsState) refreshCoverLight(false);

        if (relayout) {
            theme = nextTheme;
            scale = nextScale;
            subtitleScale = display.subtitleFontScale;
            subtitleMode = nextSubtitleMode;
            subtitleTheme = nextSubtitleTheme;
            reduced = nextReduced;
            wordColors = nextWordColors;
            const baseWeight = String(folium.theme.resolveFontWeight(theme, 400));
            root.style.fontFamily = folium.theme.resolveFontStack(theme);
            root.style.fontWeight = baseWeight;
            root.style.setProperty('--dialogue-base-weight', baseWeight);
            root.style.setProperty('--dialogue-medium-weight', String(folium.theme.resolveFontWeight(theme, 500)));
            root.style.setProperty('--dialogue-lyric-weight', String(folium.theme.resolveFontWeight(theme, 600)));
            root.style.setProperty('--dialogue-subtitle-font', folium.theme.resolveTranslationFontStack(subtitleTheme));
            root.style.setProperty('--dialogue-subtitle-weight', String(folium.theme.resolveFontWeight(subtitleTheme, 500)));
            applyTypeSize();
        }
        if (poster.hidden) {
            clearExitingRows();
            cancelPreludeMotion();
            cancelHeaderMotion();
            waveformAnim?.cancel();
            waveformAnim = null;
            for (const row of rows.values()) stopRowAnimations(row);
        }
        update(timeNow(), relayout || pauseChanged || descriptionChanged);
        if (firstDisplay || audioChanged || effectivePaletteChanged || animateChanged || renderScaleChanged || posterVisibilityChanged) {
            syncWaveform(audioChanged || renderScaleChanged || posterVisibilityChanged);
        }
    };

    const remeasure = () => {
        applyTypeSize();
        backdrop.resize();
        refreshCoverLight(true);
        syncCoverLightTimer(Boolean(animateVisualsState && !poster.hidden));
        waveform?.resize();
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
        if (coverLightRaf) cancelAnimationFrame(coverLightRaf);
        syncCoverLightTimer(false);
        unsubscribePortrait();
        unsubscribeQuality();
        clearExitingRows();
        cancelPreludeMotion();
        cancelHeaderMotion();
        waveformAnim?.cancel();
        cover.unmount(coverFrame);
        coverLight.destroy();
        backdrop.destroy();
        waveform?.destroy();
        for (const row of rows.values()) stopRowAnimations(row);
        root.remove();
    };
}
