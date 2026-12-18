// 「台本」剧场光影舞台渲染器：WebGL2 灰泥墙面与右上丁达尔聚光束 + 同源受光方形封面 + 52% 黄金焦点防剧透台词 + 待续细光丝。
import { after, buildTimeline, focalCueGlow, visibleFocalCues } from './librettoTimeline.mjs';
import { isInnerVoiceSpeaker, parseScriptLine, plainScriptLine, shouldCollapseSpeaker } from './librettoParser.mjs';
import { scriptStyles } from './scriptStyles.mjs';
import {
    MONET_GLOW_TAIL,
    monetType,
} from './monetType.mjs';
import { resolveLeadApproach, selectNextLeadTarget } from './monetLead.mjs';
import { getCachedCoverAtmosphere, resolveRoomPalette, sampleCoverAtmosphere, windowHistory } from './windowLighting.mjs';
import { computeScriptTrackLayout, resolveEnterStartY, resolveScriptGap, resolveScriptTrackMeta } from './scriptTrackLayout.mjs';
import { mountCoverLightOverlay, mountWindowBackdrop } from './windowBackdrop.mjs';
import { createMonetCover } from './monetCover.mjs';
import { mountScriptBookCover } from './scriptBookCover.mjs';
import { createSpringRail } from './springRail.mjs';
import { computeCueLineProgress, mountWindowProgressRail } from './windowProgressRail.mjs';

const clamp01 = value => Math.max(0, Math.min(1, value));
const HAS_NON_ASCII = /[^\x00-\x7F]/;
const REVIEW_IDLE_MS = 1800;
const SEEK_ALIGN_MS = 120;
const WINDOW_FOLLOW_HISTORY = 2;
const WINDOW_REVIEW_HISTORY = 11;
const UPPER_FRAC = 0.711;
const LOWER_FRAC = 0.951;
const PENDANT_ART_URL = new URL('./assets/mastheadPendant.webp', import.meta.url).href;

/** 构建双珠垂链贴图、微光晕和 CSS 兜底装饰（无内联 SVG）。 */
function createPendant(prefix, container, title, episodeRow, signal) {
    const pendant = document.createElement('span');
    pendant.className = `${prefix}-pendant`;
    pendant.setAttribute('aria-hidden', 'true');
    for (const part of ['thread', 'pearl', 'tassel', 'bead']) {
        const node = document.createElement('span');
        node.className = `${prefix}-pendant-${part}`;
        pendant.append(node);
    }
    const primaryHalo = document.createElement('span');
    primaryHalo.className = `${prefix}-pendant-halo ${prefix}-pendant-halo-primary`;
    const secondaryHalo = document.createElement('span');
    secondaryHalo.className = `${prefix}-pendant-halo ${prefix}-pendant-halo-secondary`;
    const art = document.createElement('img');
    art.className = `${prefix}-pendant-art`;
    art.alt = '';
    art.decoding = 'async';
    art.draggable = false;
    pendant.append(primaryHalo, secondaryHalo, art);

    // 用两枚珠子的标定位置反推贴图高度和顶边，让珠心分别对准两行中线。
    const sync = () => {
        if (signal.aborted || container.hidden || pendant.hidden || !pendant.hasAttribute('data-pendant-art-ready')) return;
        const titleRect = title.getBoundingClientRect();
        if (titleRect.height <= 0) return;
        const pendantTop = pendant.getBoundingClientRect().top;
        const episodeRect = episodeRow.getBoundingClientRect();
        const primaryY = titleRect.top + titleRect.height / 2 - pendantTop;
        const hasEpisode = !episodeRow.hidden && episodeRect.height > 0;
        const secondaryY = hasEpisode
            ? episodeRect.top + episodeRect.height / 2 - pendantTop
            : primaryY + Math.max(22, titleRect.height * 0.92);
        const artHeight = (secondaryY - primaryY) / (LOWER_FRAC - UPPER_FRAC);
        art.style.height = `${artHeight.toFixed(2)}px`;
        art.style.top = `${(primaryY - artHeight * UPPER_FRAC).toFixed(2)}px`;
        primaryHalo.style.top = `${primaryY.toFixed(2)}px`;
        secondaryHalo.style.top = `${secondaryY.toFixed(2)}px`;
        secondaryHalo.hidden = !hasEpisode;
    };
    const showArt = () => {
        pendant.setAttribute('data-pendant-art-ready', '');
        sync();
    };
    art.addEventListener('load', showArt, { signal });
    art.addEventListener('error', () => {
        // 保留 CSS 垂丝灯珠作为降级显示。
        pendant.removeAttribute('data-pendant-art-ready');
    }, { signal });
    art.src = PENDANT_ART_URL;
    if (art.complete && art.naturalWidth > 0) showArt();
    return { pendant, sync };
}

function renderSegments(target, parsed) {
    target.replaceChildren();
    for (const segment of parsed.segments) {
        if (segment.type !== 'aside') {
            target.append(segment.text);
            continue;
        }
        const aside = document.createElement('span');
        aside.className = 'libretto-aside';
        aside.textContent = segment.text;
        target.append(aside);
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
    root.className = 'libretto-stage';
    root.dataset.librettoStage = '';
    root.toggleAttribute('data-libretto-interactive', interactive);
    root.toggleAttribute('data-window-transparent', readTransparent());
    const style = document.createElement('style');
    style.textContent = scriptStyles;
    root.append(style);

    const backdrop = mountWindowBackdrop(root, ctx);

    const poster = document.createElement('div');
    poster.className = 'libretto-poster';

    // 顶边双珠垂链报头，保留主题字体，作品名和集数两行对齐。
    const trackMeta = resolveScriptTrackMeta(ctx.song, folium.i18n.text(cues.length ? 'waiting' : 'empty'));
    const hasHeaderMeta = !trackMeta.isFallback && Boolean(trackMeta.work || trackMeta.episode);
    const header = document.createElement('header');
    header.className = 'libretto-meta';
    header.toggleAttribute('data-meta-episode', trackMeta.isEpisode);

    const headerWorkRow = document.createElement('div');
    headerWorkRow.className = 'libretto-meta-work-row';
    const titleNode = document.createElement('h2');
    titleNode.className = 'libretto-title';
    titleNode.dir = 'auto';
    titleNode.textContent = trackMeta.isFallback ? '' : trackMeta.work;
    headerWorkRow.append(titleNode);
    headerWorkRow.hidden = trackMeta.isFallback || !trackMeta.work;

    const headerEpisodeRow = document.createElement('div');
    headerEpisodeRow.className = 'libretto-meta-episode';
    const headerEpIndex = document.createElement('span');
    headerEpIndex.className = 'libretto-meta-ep-index';
    headerEpIndex.textContent = trackMeta.episodeIndex;
    headerEpIndex.hidden = !trackMeta.episodeIndex;
    const headerEpSep = document.createElement('span');
    headerEpSep.className = 'libretto-meta-ep-sep';
    headerEpSep.setAttribute('aria-hidden', 'true');
    headerEpSep.textContent = '·';
    headerEpSep.hidden = !trackMeta.episodeIndex || !trackMeta.episodeTitle;
    const headerEpTitle = document.createElement('span');
    headerEpTitle.className = 'libretto-meta-ep-title';
    headerEpTitle.dir = 'auto';
    headerEpTitle.textContent = trackMeta.episodeTitle;
    headerEpisodeRow.append(headerEpIndex, headerEpSep, headerEpTitle);
    headerEpisodeRow.hidden = trackMeta.isFallback || !trackMeta.episode;

    const { pendant: headerPendant, sync: syncHeaderPendant } = createPendant(
        'libretto-meta', header, titleNode, headerEpisodeRow, signal,
    );
    header.append(headerPendant, headerWorkRow, headerEpisodeRow);
    header.hidden = !hasHeaderMeta;

    const column = document.createElement('div');
    column.className = 'libretto-column';

    const viewport = document.createElement('div');
    viewport.className = 'libretto-window';
    viewport.setAttribute('role', 'region');
    viewport.setAttribute('aria-label', folium.i18n.text('region'));
    if (interactive && cues.length) viewport.tabIndex = 0;

    const stack = document.createElement('div');
    stack.className = 'libretto-stack';

    const leadWrap = document.createElement('div');
    leadWrap.className = 'libretto-lead-wrap';
    leadWrap.setAttribute('aria-hidden', 'true');
    leadWrap.hidden = true;
    const leadCanvas = document.createElement('canvas');
    leadCanvas.className = 'libretto-lead-canvas';
    leadCanvas.hidden = true;
    const leadHairline = document.createElement('span');
    leadHairline.className = 'libretto-lead-hairline';
    leadWrap.append(leadCanvas, leadHairline);
    const progressRail = mountWindowProgressRail(leadCanvas, ctx);

    const prelude = document.createElement('div');
    prelude.className = 'libretto-prelude';
    prelude.hidden = true;
    prelude.toggleAttribute('data-prelude-fallback', trackMeta.isFallback);
    prelude.toggleAttribute('data-prelude-episode', trackMeta.isEpisode);

    const preludeHead = document.createElement('div');
    preludeHead.className = 'libretto-prelude-head';
    const preludeTitle = document.createElement('p');
    preludeTitle.className = 'libretto-prelude-title';
    preludeTitle.dir = 'auto';
    preludeTitle.textContent = trackMeta.work;
    preludeHead.append(preludeTitle);

    const preludeEpisodeRow = document.createElement('div');
    preludeEpisodeRow.className = 'libretto-prelude-episode';
    const preludeEpIndex = document.createElement('span');
    preludeEpIndex.className = 'libretto-prelude-ep-index';
    preludeEpIndex.textContent = trackMeta.episodeIndex;
    preludeEpIndex.hidden = !trackMeta.episodeIndex;
    const preludeEpSep = document.createElement('span');
    preludeEpSep.className = 'libretto-prelude-ep-sep';
    preludeEpSep.setAttribute('aria-hidden', 'true');
    preludeEpSep.textContent = '·';
    preludeEpSep.hidden = !trackMeta.episodeIndex || !trackMeta.episodeTitle;
    const preludeEpTitle = document.createElement('span');
    preludeEpTitle.className = 'libretto-prelude-ep-title';
    preludeEpTitle.dir = 'auto';
    preludeEpTitle.textContent = trackMeta.episodeTitle;
    preludeEpisodeRow.append(preludeEpIndex, preludeEpSep, preludeEpTitle);
    preludeEpisodeRow.hidden = trackMeta.isFallback || !trackMeta.episode;

    const { pendant: preludePendant, sync: syncPreludePendant } = createPendant(
        'libretto-prelude', prelude, preludeTitle, preludeEpisodeRow, signal,
    );
    preludePendant.hidden = trackMeta.isFallback;
    prelude.append(preludePendant, preludeHead, preludeEpisodeRow);
    viewport.append(stack, prelude, leadWrap);

    const syncPendants = () => {
        syncHeaderPendant();
        syncPreludePendant();
    };

    column.append(viewport);

    // 底部浮动交互栏（仅在回看按钮或常显描述时出现）
    const footer = document.createElement('div');
    footer.className = 'libretto-footer';
    const back = document.createElement('button');
    back.type = 'button';
    back.className = 'libretto-back';
    back.textContent = folium.i18n.text('back');
    back.hidden = true;
    const description = document.createElement('div');
    description.className = 'libretto-description';
    const descriptionText = document.createElement('span');
    if (interactive) descriptionText.tabIndex = 0;
    description.append(descriptionText);
    footer.append(back, description);

    // 右侧精装台本书封（可点击 3D 向左翻开阅读剧情简介） + 世界坐标同源受光覆盖层
    const cover = interactive ? liveCover : createMonetCover();
    const coverFrame = document.createElement('div');
    coverFrame.className = 'libretto-cover-frame';
    const coverBox = document.createElement('div');
    coverBox.className = 'libretto-cover-box';
    coverBox.append(coverFrame);
    let bookCover;
    const bookCoverEditing = () => editing;
    let onBookOpenChange = () => {};
    bookCover = mountScriptBookCover({
        folium,
        root,
        poster,
        coverFrame,
        cover,
        mountCoverLight: mountCoverLightOverlay,
        trackMeta,
        song: ctx.song,
        interactive,
        signal,
        isEditing: bookCoverEditing,
        isDaylight: Boolean(ctx.getTheme?.()?.isDaylight),
        onOpenChange: open => onBookOpenChange(open),
    });
    const { reusedCover, coverLight } = bookCover;

    const hanger = document.createElement('button');
    hanger.type = 'button';
    hanger.className = 'libretto-cover-hanger';
    hanger.hidden = true;
    hanger.setAttribute('aria-pressed', 'false');
    const hangerDragLabel = folium.i18n.text('portraitDrag');
    hanger.setAttribute('aria-label', hangerDragLabel);
    const hangerTip = document.createElement('span');
    hangerTip.className = 'libretto-cover-tip';
    hangerTip.setAttribute('role', 'tooltip');
    hangerTip.textContent = hangerDragLabel;
    hangerTip.hidden = true;
    coverBox.append(hanger, hangerTip);

    const travel = document.createElement('div');
    travel.className = 'libretto-cover-travel';
    travel.hidden = true;
    const resetPortrait = document.createElement('button');
    resetPortrait.type = 'button';
    resetPortrait.className = 'libretto-cover-reset';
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
    coverSlot.className = 'libretto-cover-slot';
    coverSlot.append(coverBox, travel);
    const coverColumn = document.createElement('div');
    coverColumn.className = 'libretto-cover-column';
    coverColumn.hidden = true;
    coverColumn.append(coverSlot);
    coverColumn.addEventListener('animationend', () => refreshCoverLight(true), { signal });

    poster.append(header, column, coverColumn, footer);
    root.append(poster);
    container.append(root);

    const rows = new Map();
    const exitingRows = new Map();
    const rail = createSpringRail();
    const leadKey = Symbol('lead');
    let boundary = -1;
    let previousTime = NaN;
    let previousClock = performance.now();
    let latest = -1;
    let review = null;
    let idle;
    let seekAlignTimer;
    let currentRoomFont = 36;
    let leadFade = null;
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
    let scale;
    let subtitleScale;
    let subtitleMode;
    let subtitleTheme;
    let coverStyle;
    let bookCoverEnabled = true;
    let scriptFormatting;
    let upcomingLead;
    let descriptionVisibility;
    let editing = false;
    let drag;
    let draftSettings;
    let draftOffset;
    let moved;
    let mirrored;
    let renderScale;
    let transparentMode;
    let animateVisualsState;
    let lastPortraitOffset;
    let reduced = false;
    let paused;
    let touchY;
    let touchDistance = 0;
    let wheelDistance = 0;
    let coverLightTimer = null;
    let coverLightRaf = 0;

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

    const placePortrait = (syncImmediate = false) => {
        const value = bookCover.isOpen() ? 0 : (editing ? draftOffset : portraitImage.getOffset());
        lastPortraitOffset = value;
        coverBox.style.translate = `${mirrored ? -value : value}px`;
        poster.style.setProperty('--libretto-portrait-inset', `${-value}px`);
        if (syncImmediate) refreshCoverLight(true);
        else scheduleCoverLight();
    };

    const setEditing = next => {
        editing = next;
        if (editing) bookCover.setOpen(false);
        if (!editing) drag = undefined;
        travel.hidden = !editing;
        hanger.setAttribute('aria-pressed', String(editing));
        const tip = folium.i18n.text(editing ? 'portraitDragSave' : 'portraitDrag');
        hanger.setAttribute('aria-label', tip);
        hangerTip.textContent = tip;
    };

    onBookOpenChange = open => {
        hanger.tabIndex = open ? -1 : 0;
        placePortrait(false);
        syncCoverLightTimer(Boolean(animateVisualsState && !poster.hidden && !open));
        if (!open) refreshCoverLight(true);
    };
    bookCover.leaf.addEventListener('transitionend', event => {
        if (event.target === bookCover.leaf && event.propertyName === 'transform' && !bookCover.isOpen()) {
            refreshCoverLight(true);
        }
    }, { signal });

    hanger.addEventListener('click', () => {
        if (moved) return;
        if (editing) {
            setEditing(false);
            void portraitImage.move(draftOffset).catch(error => {
                console.warn('[Libretto:Stage] Cannot save portrait position', error);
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

    const cancelPreludeMotion = (keepVisible = false) => {
        const anim = preludeAnim;
        preludeAnim = null;
        if (anim) {
            anim.onfinish = null;
            anim.oncancel = null;
            anim.cancel();
        }
        prelude.removeAttribute('data-prelude-exiting');
        if (!preludeVisible && !keepVisible) {
            prelude.hidden = true;
            preludeY = null;
        }
    };

    const cancelHeaderMotion = () => {
        headerAnim?.cancel();
        headerAnim = null;
    };

    const stopRowAnimations = row => {
        row.entrance?.cancel();
        row.entrance = null;
        row.subtitleMotion?.cancel();
        row.subtitleMotion = null;
        clearExitingSubtitle(row);
    };

    const clearTouch = () => {
        touchY = undefined;
        touchDistance = 0;
    };

    const cancelSeekAlign = () => {
        clearTimeout(seekAlignTimer);
        seekAlignTimer = undefined;
    };

    const clearReview = () => {
        cancelSeekAlign();
        clearTimeout(idle);
        idle = undefined;
        wheelDistance = 0;
        review = null;
    };

    const stopRailMotion = () => {
        rail.stopAll();
        leadFade?.cancel();
        leadFade = null;
        stack.removeAttribute('data-libretto-cue-motion');
    };

    const isCompactViewport = () => container.clientHeight > 0 && container.clientHeight <= 390;
    const isBookCoverLayoutVisible = () => !coverColumn.hidden && !poster.hidden && container.clientWidth >= 768;

    const allowChorus = !trackMeta.isEpisode;

    const paintGlow = time => {
        const steady = ctx.staticMode || paused || review !== null;
        for (const row of glowRows) {
            const intensity = focalCueGlow(time, row.line.startTime, row.handoffTime, row.isActive, steady, MONET_GLOW_TAIL);
            const alpha = clamp01(intensity * (allowChorus && row.line.isChorus ? 1 : 0.92));
            if (!row.isActive && row.fadingTail && alpha === 0) row.fadingTail = false;
            if (alpha === row.glow) continue;
            if ((alpha > 0) !== (row.glow > 0)) row.halo.toggleAttribute('data-lit', alpha > 0);
            row.glow = alpha;
            if (alpha > 0) row.halo.style.opacity = String(alpha);
            else row.halo.style.removeProperty('opacity');
        }
    };

    const paintLead = time => {
        if (leadCanvas.hidden) return;
        progressRail.setProgress(computeCueLineProgress(time, cues[latest]?.line, starts[latest + 1], ctx.getDuration()));
        progressRail.setApproach(nextLeadTarget ? resolveLeadApproach(time, nextLeadTarget.startTime) : 0);
    };

    const syncLeadRail = (forceResize = false) => {
        progressRail?.sync(!leadCanvas.hidden, palette, true, renderScale, forceResize, paused);
    };

    const applyTypeSize = () => {
        const { font, subtitle, railHeight, inactiveScale: nextInactiveScale, compositionWidth, screenScale } = monetType(innerWidth, container.clientWidth, scale, subtitleScale);
        // 剧场长句略微收敛主字号，保证 18–20 字中文台词舒展落在一行内。
        const roomFont = font * 0.90;
        currentRoomFont = roomFont;
        inactiveScale = nextInactiveScale;
        root.style.setProperty('--libretto-font', `${roomFont}px`);
        root.style.setProperty('--libretto-subtitle-size', `${subtitle * 0.94}px`);
        root.style.setProperty('--libretto-max-rail-height', `${railHeight}px`);
        root.style.setProperty('--libretto-composition', `${compositionWidth}px`);
        root.style.setProperty('--libretto-screen-scale', String(screenScale));
        root.style.setProperty('--libretto-rail-inset', `${Math.round(roomFont * 1.15)}px`);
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

    const updateRowScript = (row, useScriptFormatting) => {
        const parsed = useScriptFormatting ? parseScriptLine(row.line.fullText) : plainScriptLine(row.line.fullText);
        row.parsed = parsed;
        row.scriptFormatting = useScriptFormatting;
        row.node.dataset.librettoKind = parsed.kind;
        if (parsed.speaker) {
            row.speakerName.textContent = parsed.speaker;
            row.speakerIcon.dataset.voice = isInnerVoiceSpeaker(parsed) ? 'inner' : 'spoken';
            const annotations = parsed.speakerAnnotations ?? [];
            const parens = [];
            const tags = [];
            for (const item of annotations) {
                if (item.kind === 'paren') {
                    const node = document.createElement('span');
                    node.className = 'libretto-speaker-paren';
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
                    node.className = 'libretto-speaker-tag';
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
        renderSegments(row.halo, parsed);
        renderSegments(row.main, parsed);
    };

    function render(time, mode = 'none') {
        const shouldAnimate = mode !== 'none' && liveWindow && !ctx.staticMode && !reduced && !poster.hidden;
        const animateCues = shouldAnimate && mode === 'cue';
        const animateScroll = shouldAnimate && mode === 'scroll';
        stack.toggleAttribute('data-libretto-cue-motion', shouldAnimate);
        const tail = ctx.staticMode ? 0 : MONET_GLOW_TAIL;
        const historyCount = review === null ? WINDOW_FOLLOW_HISTORY : WINDOW_REVIEW_HISTORY;
        const { started, anchor, indices } = visibleFocalCues(timeline, time, review, historyCount);
        const cueChanged = latest !== started - 1;
        latest = started - 1;
        if (started > 0 && !viewport.hasAttribute('data-libretto-started')) viewport.setAttribute('data-libretto-started', '');

        const nextIndices = new Set(indices);

        // 阶段一：在任何 DOM 变更前读取当前渲染纵坐标、高度与即将退位译文的相对位置。
        const previousRows = new Map();
        const exitingSubTops = new Map();
        if (shouldAnimate) {
            for (const [index, row] of rows) {
                previousRows.set(index, { ...rail.read(index), height: row.height });
                if (nextIndices.has(index) && row.subtitleVisible && index !== anchor) {
                    exitingSubTops.set(index, row.text.offsetTop + row.subtitle.offsetTop);
                }
            }
        }
        const prevPreludeY = animateCues && preludeVisible && preludeY !== null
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
            rail.remove(index);
            rows.delete(index);

            const startY = previousRows.get(index)?.y;
            if (shouldAnimate && Number.isFinite(startY)) {
                if (exitingRows.has(index)) exitingRows.get(index).clear();
                row.node.setAttribute('aria-hidden', 'true');
                row.node.dataset.librettoExiting = '';
                row.node.style.removeProperty('z-index');
                if (row.text instanceof HTMLButtonElement) {
                    row.text.tabIndex = -1;
                    row.text.disabled = true;
                }
                const exitOffset = indices.length && index > indices.at(-1) ? 38 : -38;
                const anim = row.node.animate([
                    { opacity: 1, transform: `translateY(${startY}px)`, filter: 'blur(0px)' },
                    { opacity: 0, transform: `translateY(${startY + exitOffset}px)`, filter: 'blur(5px)' },
                ], { duration: 200, easing: 'cubic-bezier(.32,.72,0,1)', fill: 'forwards' });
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
        while (sibling && sibling.hasAttribute('data-libretto-exiting')) {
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
                node.className = 'libretto-cue';
                node.dataset.librettoIndex = String(index);
                const text = document.createElement(interactive ? 'button' : 'span');
                text.className = 'libretto-text';
                const speakerBox = document.createElement('span');
                speakerBox.className = 'libretto-speaker';
                speakerBox.hidden = true;
                const speakerIcon = document.createElement('span');
                speakerIcon.className = 'libretto-speaker-icon';
                speakerIcon.setAttribute('aria-hidden', 'true');
                const speakerIdentity = document.createElement('span');
                speakerIdentity.className = 'libretto-speaker-identity';
                const speakerName = document.createElement('span');
                speakerName.className = 'libretto-speaker-name';
                const speakerParens = document.createElement('span');
                speakerParens.className = 'libretto-speaker-parens';
                speakerParens.hidden = true;
                speakerIdentity.append(speakerName, speakerParens);
                const speakerTags = document.createElement('span');
                speakerTags.className = 'libretto-speaker-tags';
                speakerTags.hidden = true;
                speakerBox.append(speakerIcon, speakerIdentity, speakerTags);

                const lineBox = document.createElement('span');
                lineBox.className = 'libretto-line';
                lineBox.dir = 'auto';
                const halo = document.createElement('span');
                halo.className = 'libretto-halo';
                halo.setAttribute('aria-hidden', 'true');
                const main = document.createElement('span');
                main.className = 'libretto-line-content';
                lineBox.append(halo, main);

                const subtitle = document.createElement('span');
                subtitle.className = 'libretto-subtitle';
                subtitle.dir = 'auto';
                subtitle.hidden = true;
                text.append(speakerBox, lineBox, subtitle);
                text.toggleAttribute('data-libretto-chorus', allowChorus && Boolean(line.isChorus));
                if (text instanceof HTMLButtonElement) text.type = 'button';
                node.append(text);
                row = {
                    node, line, renderEnd: cue.renderEnd, text, speakerBox, speakerIcon, speakerName, speakerParens, speakerTags,
                    lineBox, main, halo, subtitle, parsed: null, scriptFormatting: null,
                    subtitleMode: null, subtitleVisible: false, subtitleMotion: null, exitSubtitle: null,
                    glow: 0, entrance: null, height: 0,
                    isActive: false, fadingTail: false, handoffTime: Infinity,
                };
                rows.set(index, row);
            }
            if (row.node !== sibling) stack.insertBefore(row.node, sibling);
            sibling = row.node.nextElementSibling;
            while (sibling && sibling.hasAttribute('data-libretto-exiting')) {
                sibling = sibling.nextElementSibling;
            }
            const wasActive = row.isActive;
            row.isActive = isActive;
            row.handoffTime = handoffTime;
            if (isActive || mode !== 'cue' || review !== null || ctx.staticMode || paused) {
                row.fadingTail = false;
            } else if (animateCues && wasActive) {
                row.fadingTail = true;
            }
            if (row.fadingTail && (!Number.isFinite(handoffTime) || handoffTime <= line.startTime || time < handoffTime || time >= handoffTime + tail)) {
                row.fadingTail = false;
            }
            row.node.dataset.librettoState = isActive ? 'active' : 'past';

            if (row.scriptFormatting !== scriptFormatting) {
                updateRowScript(row, scriptFormatting);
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
            const animateSubtitle = nextSubtitleVisible && !row.subtitleVisible && animateCues;
            if (shouldAnimate && row.subtitleVisible && !nextSubtitleVisible && exitingSubTops.has(index)) {
                clearExitingSubtitle(row);
                const ghost = row.subtitle.cloneNode(true);
                ghost.className = 'libretto-subtitle libretto-subtitle-exit';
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
                // 单段透明度柔化淡入：前几帧轻柔显影不冲撞光轨，位移完全交给外层单行莫奈弹簧轨道。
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
            row.text.style.setProperty('--libretto-cue-scale', String(tone.scale));
            row.text.style.setProperty('--libretto-cue-opacity', String(tone.opacity));
            row.text.style.setProperty('--libretto-cue-blur', `${tone.blur}px`);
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
        if (wasHeaderHidden && !header.hidden) syncHeaderPendant();
        if (animateCues && wasHeaderHidden && !header.hidden) {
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
        const railHeight = viewport.clientHeight;
        const compact = isCompactViewport();
        const canvasLeadHeight = compact ? 28 : 56;
        const leadGap = compact ? 14 : Math.round(Math.min(42, Math.max(24, railHeight * 0.036)));
        const leadEnabled = upcomingLead && review === null;
        const showLeadCanvas = Boolean(leadEnabled && cues.length && progressRail && !reduced && !ctx.staticMode
            && !ctx.isPreview && railHeight >= currentRoomFont + leadGap + canvasLeadHeight);
        const showLeadHairline = Boolean(leadEnabled && nextLeadTarget && !showLeadCanvas);
        const showLead = showLeadCanvas || showLeadHairline;
        const restoreLead = animateScroll && leadWrap.hidden && showLead;
        leadWrap.hidden = !showLead;
        leadWrap.toggleAttribute('data-libretto-lead-canvas', showLeadCanvas);
        leadCanvas.hidden = !showLeadCanvas;
        leadHairline.hidden = !showLeadHairline;

        // 阶段三：集中测量一次布局指标。
        const leadHeight = showLead ? (leadWrap.offsetHeight || (showLeadCanvas ? canvasLeadHeight : 1)) : 0;
        const activeRailHeight = showLead ? Math.max(0, railHeight - leadGap - leadHeight) : railHeight;
        viewport.style.setProperty('--libretto-rail-height', `${railHeight}px`);
        viewport.style.setProperty('--libretto-active-rail-height', `${activeRailHeight}px`);
        if (showPrelude) {
            cancelPreludeMotion();
            const wasPreludeHidden = prelude.hidden;
            prelude.hidden = false;
            prelude.toggleAttribute('data-libretto-prelude-overflow', showLead && prelude.scrollHeight > activeRailHeight);
            if (wasPreludeHidden) syncPendants();
            prelude.style.removeProperty('opacity');
            prelude.style.removeProperty('filter');
            preludeVisible = true;
        }
        for (const measure of measures) {
            const { row, scale: rowScale, isActive } = measure;
            const rawHeight = row.text.scrollHeight * rowScale;
            const maxHeight = isActive ? activeRailHeight : railHeight;
            measure.overflow = rawHeight > maxHeight;
            measure.height = Math.min(rawHeight, maxHeight);
            measure.subtitleClipped = !row.subtitle.hidden && row.subtitle.scrollHeight > row.subtitle.clientHeight + 1;
            if (row.main.scrollWidth > row.main.clientWidth + 1) {
                measure.edgeFade = getComputedStyle(row.lineBox).direction === 'rtl' ? 'rtl' : 'ltr';
            }
            measure.lineCenterOffset = isActive
                ? row.text.offsetTop + row.lineBox.offsetTop + row.lineBox.offsetHeight / 2
                : measure.height / 2;
        }
        const preludeHeight = showPrelude ? Math.min(prelude.offsetHeight, activeRailHeight) : 0;
        const preludeCenterOffset = showPrelude ? preludeHead.offsetTop + preludeHead.offsetHeight / 2 : 0;
        // 阶段四：纯函数计算每行独立轨道与待续细光丝的纵坐标。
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
                leadHeight,
                leadGap,
            })
            : computeScriptTrackLayout({
                items: measures,
                anchorPos,
                viewportHeight: railHeight,
                fontPx: currentRoomFont,
                compact,
                isReview: review !== null,
                leadHeight,
                leadGap,
            });

        // 阶段五：集中写入样式与每行独立莫奈弹簧动画。
        if (!shouldAnimate) rail.stopAll();
        viewport.toggleAttribute('data-libretto-tight', !layout.fitsMask);
        if (showPrelude) {
            preludeY = layout.positions[0] ?? 0;
            prelude.style.transform = `translateY(${preludeY}px)`;
        } else if (preludeVisible) {
            preludeVisible = false;
            if (animateCues && Number.isFinite(prevPreludeY)) {
                cancelPreludeMotion(true);
                prelude.setAttribute('data-prelude-exiting', '');
                const anim = prelude.animate([
                    { opacity: 1, transform: `translateY(${prevPreludeY}px)`, filter: 'blur(0px)' },
                    { opacity: 0, transform: `translateY(${prevPreludeY - 28}px)`, filter: 'blur(4px)' },
                ], { duration: 320, easing: 'cubic-bezier(.32,.72,0,1)', fill: 'forwards' });
                preludeAnim = anim;
                const clearExit = () => {
                    if (preludeAnim !== anim) return;
                    anim.onfinish = null;
                    anim.oncancel = null;
                    preludeAnim = null;
                    if (!preludeVisible) {
                        prelude.hidden = true;
                        preludeY = null;
                    }
                    prelude.removeAttribute('data-prelude-exiting');
                    anim.cancel();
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
            row.text.toggleAttribute('data-libretto-overflow', overflow);
            row.subtitle.toggleAttribute('data-clipped', subtitleClipped);
            if (edgeFade) row.lineBox.dataset.edgeFade = edgeFade;
            else row.lineBox.removeAttribute('data-edge-fade');
            row.node.style.blockSize = `${height}px`;
            row.height = height;
            row.node.style.zIndex = isActive ? '4' : String(Math.max(2, 4 - Math.abs(index - anchor)));

            const targetY = layout.positions[i] ?? 0;
            if (!shouldAnimate) {
                rail.snap(index, row.node, targetY);
            } else {
                let start;
                if (isNew && animateScroll) {
                    // 新窗口从最近的保留行延伸，复用排版距离和该行的瞬时速度。
                    const neighbor = measures.reduce((closest, item, pos) => {
                        if (!previousRows.has(item.index)) return closest;
                        return closest < 0 || Math.abs(pos - i) < Math.abs(closest - i) ? pos : closest;
                    }, -1);
                    if (neighbor >= 0) {
                        const previous = previousRows.get(measures[neighbor].index);
                        start = { y: targetY + previous.y - (layout.positions[neighbor] ?? 0), velocity: previous.velocity };
                    } else if (previousRows.size) {
                        // 跨过整页时两窗口没有交集，让新窗口整体从相应方向滑入。
                        const direction = index > (previousRows.keys().next().value ?? index) ? 1 : -1;
                        start = { y: targetY + direction * railHeight * 0.6 };
                    }
                } else if (isNew) {
                    const prevItem = i > 0 ? measures[i - 1] : null;
                    const previous = prevItem && previousRows.get(prevItem.index);
                    start = {
                        y: resolveEnterStartY({
                            targetY,
                            fontPx: currentRoomFont,
                            viewportHeight: railHeight,
                            direction: index >= anchor ? 1 : -1,
                            prevTop: previous?.y,
                            prevHeight: previous?.height,
                            gap: prevItem ? resolveScriptGap(prevItem, measures[i], currentRoomFont) : 0,
                        }),
                        velocity: previous?.velocity,
                    };
                }
                if (isActive && showLead) {
                    const current = start ?? rail.read(index);
                    const maxY = activeRailHeight - height;
                    if (current && current.y > maxY) {
                        // 限制长句入场和结束回看时的位置，为下方光轨留出空间。
                        rail.remove(index);
                        start = { y: maxY };
                    }
                }
                rail.setTarget(index, row.node, targetY, start);
            }

            if (animateSubtitle) {
                row.subtitleMotion?.cancel();
                row.subtitleMotion = row.subtitle.animate(
                    [{ opacity: 0 }, { opacity: 1 }],
                    { duration: 260, easing: 'cubic-bezier(.32,.72,0,1)' },
                );
            }
        }

        if (!shouldAnimate || leadWrap.hidden || restoreLead) {
            leadFade?.cancel();
            leadFade = null;
        }
        if (layout.leadY === null) {
            rail.remove(leadKey);
            leadWrap.hidden = true;
            leadCanvas.hidden = true;
        } else if (shouldAnimate) {
            const active = restoreLead || (showLeadCanvas && cueChanged) ? rail.read(anchor) : null;
            const start = active && {
                y: layout.leadY + active.y - layout.positions[anchorPos],
                velocity: active.velocity,
            };
            if (showLeadCanvas && start) rail.remove(leadKey);
            rail.setTarget(leadKey, leadWrap, layout.leadY, start ?? undefined);
            if (restoreLead) {
                leadFade = leadWrap.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' });
            }
        } else {
            rail.snap(leadKey, leadWrap, layout.leadY);
        }

        // 等溢出样式和行高写入后再测量，文字边界需要计入滚动条占用的宽度。
        let trackBounds = null;
        const canvasWidth = leadCanvas.hidden ? 0 : leadCanvas.clientWidth;
        if (canvasWidth > 0) {
            const activeRow = rows.get(anchor);
            const text = showPrelude ? preludeTitle : activeRow.main;
            const range = document.createRange();
            range.selectNodeContents(text);
            const textRange = range.getBoundingClientRect();
            const textWidth = text.getBoundingClientRect().width;
            const canvasBox = leadCanvas.getBoundingClientRect();
            // 文字可能仍在弹簧过渡中，宽度用布局尺寸还原，横向偏移换算到 Canvas 的 CSS 像素。
            const measuredWidth = textWidth > 0 ? textRange.width * text.offsetWidth / textWidth : 0;
            const alignRight = Boolean(mirrored || (activeRow && getComputedStyle(activeRow.lineBox).direction === 'rtl'));
            const offset = alignRight ? canvasBox.right - textRange.right : textRange.left - canvasBox.left;
            trackBounds = {
                length: Math.min(stack.clientWidth, showPrelude && measuredWidth <= 0 ? 220 : measuredWidth),
                offset: measuredWidth > 0 && canvasBox.width > 0 ? offset * canvasWidth / canvasBox.width : 16,
                alignRight,
            };
        }
        progressRail?.setTrackBounds(trackBounds);
        paintLead(time);
        syncLeadRail(showLeadCanvas);
    }

    function replayPoster() {
        if (poster.hidden || ctx.isPaused() || mediaMotion.matches) return;
        header.removeAttribute('data-meta-handoff');
        viewport.setAttribute('data-libretto-rail-replay', '');
        if (root.hasAttribute('data-libretto-poster-motion')) {
            for (const target of [header, viewport]) {
                for (const animation of target.getAnimations({ subtree: target === header })) {
                    animation.currentTime = 0;
                    animation.play();
                }
            }
        }
        root.setAttribute('data-libretto-poster-motion', '');
    }

    function update(time, realign = false) {
        const now = performance.now();
        const step = time - previousTime;
        const jump = Math.abs(step) > 0.35 || step - (now - previousClock) / 1000 > 0.12
            || time < (starts[boundary - 1] ?? -Infinity);
        previousClock = now;
        previousTime = time;
        if (poster.hidden) return;
        const resetMotion = jump || seekAlignTimer !== undefined;
        const snap = realign || resetMotion;
        const rewind = liveWindow && !ctx.staticMode && !realign && time < 0.1 && time - step > 2;
        if (resetMotion) {
            clearReview();
            clearTouch();
            clearExitingRows();
            cancelPreludeMotion();
            cancelHeaderMotion();
            stopRailMotion();
            for (const row of rows.values()) {
                row.fadingTail = false;
                stopRowAnimations(row);
            }
            for (const animation of viewport.getAnimations()) animation.finish();
        }
        const needsLayout = snap || boundary < 0 || time >= starts[boundary];
        if (needsLayout) {
            boundary = after(starts, time);
            const mode = snap ? 'none' : review !== null ? 'scroll' : ctx.isPaused() ? 'none' : 'cue';
            render(time, mode);
        }
        if (!needsLayout) paintLead(time);
        if (rewind) replayPoster();
        paintGlow(time);
    }

    function follow() {
        const wasReviewing = review !== null;
        clearReview();
        if (!wasReviewing || poster.hidden) return;
        const time = timeNow();
        render(time, 'scroll');
        paintGlow(time);
    }

    const browse = index => {
        if (latest < 0 || poster.hidden) return;
        cancelSeekAlign();
        const next = Math.max(0, Math.min(latest, index));
        if (next === latest) {
            follow();
            return;
        }
        if (review !== next) {
            review = next;
            const time = timeNow();
            render(time, 'scroll');
            paintGlow(time);
        }
        clearTimeout(idle);
        idle = setTimeout(follow, REVIEW_IDLE_MS);
    };

    if (interactive) {
        back.addEventListener('click', follow, { signal });
        viewport.addEventListener('click', event => {
            const button = event.target.closest('button.libretto-text');
            if (!button) return;
            const index = Number(button.parentElement.dataset.librettoIndex);
            if (index === latest) follow();
            wheelDistance = 0;
            if (review !== null) {
                // 保留回看界面，等歌词时钟回报后直接对齐；同一时间的 seek 可能没有通知。
                cancelSeekAlign();
                clearTimeout(idle);
                idle = undefined;
                seekAlignTimer = setTimeout(() => update(timeNow()), SEEK_ALIGN_MS);
            }
            folium.playback.seekToLyricTime(cues[index].line.startTime);
        }, { signal });
        viewport.addEventListener('wheel', event => {
            if (event.deltaY === 0) return;
            if (!event.ctrlKey && event.target.closest('[data-libretto-overflow]')) {
                event.stopPropagation();
                return;
            }
            if (Math.abs(event.deltaX) > Math.abs(event.deltaY) || latest < 1 || event.ctrlKey) return;
            event.preventDefault();
            const delta = event.deltaY * (event.deltaMode === 1 ? 20 : event.deltaMode === 2 ? 100 : 1);
            if (wheelDistance !== 0 && Math.sign(delta) !== Math.sign(wheelDistance)) wheelDistance = 0;
            wheelDistance += delta;
            if (Math.abs(wheelDistance) < 72) return;
            const direction = Math.sign(wheelDistance);
            wheelDistance = 0;
            browse((review ?? latest) + direction);
        }, { signal, passive: false });
        viewport.addEventListener('touchstart', event => {
            clearTouch();
            if (event.touches.length === 1) touchY = event.touches[0].clientY;
        }, { signal, passive: true });
        viewport.addEventListener('touchmove', event => {
            if (event.target.closest('[data-libretto-overflow]')) {
                event.stopPropagation();
                return;
            }
            if (event.touches.length !== 1 || touchY === undefined) return;
            const y = event.touches[0].clientY;
            const distance = touchY - y;
            touchY = y;
            if (distance === 0) return;
            if (touchDistance !== 0 && Math.sign(distance) !== Math.sign(touchDistance)) touchDistance = 0;
            touchDistance += distance;
            if (Math.abs(touchDistance) < 52) return;
            if (event.cancelable) event.preventDefault();
            const direction = Math.sign(touchDistance);
            touchDistance = 0;
            browse((review ?? latest) + direction);
        }, { signal, passive: false });
        viewport.addEventListener('touchend', clearTouch, { signal, passive: true });
        viewport.addEventListener('touchcancel', clearTouch, { signal, passive: true });
        viewport.addEventListener('keydown', event => {
            const anchor = review ?? latest;
            const key = event.key;
            const text = event.target.closest('[data-libretto-overflow]');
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
        const nextScriptFormatting = Boolean(settings.scriptFormatting);
        const nextIsDaylight = Boolean(nextTheme.isDaylight);
        const nextPaused = ctx.isPaused();
        const pauseChanged = paused !== nextPaused;
        paused = nextPaused;

        const nextRenderScale = readRenderScale(settings);
        const nextTransparent = readTransparent();
        const nextPosterHidden = !display.showText;
        const posterVisibilityChanged = poster.hidden !== nextPosterHidden;
        const visibilityChanged = descriptionVisibility !== settings.descriptionVisibility;
        const paletteChanged = firstDisplay || isDaylight !== nextIsDaylight;
        const mirrorChanged = mirrored !== settings.mirror;
        const renderScaleChanged = renderScale !== nextRenderScale;
        const transparentChanged = transparentMode !== nextTransparent;
        const coverStyleChanged = coverStyle !== settings.cover;

        descriptionVisibility = settings.descriptionVisibility;
        isDaylight = nextIsDaylight;
        renderScale = nextRenderScale;
        transparentMode = nextTransparent;

        const relayout = paletteChanged || theme !== nextTheme || scale !== nextScale || subtitleScale !== display.subtitleFontScale
            || subtitleTheme !== nextSubtitleTheme || subtitleMode !== nextSubtitleMode || reduced !== nextReduced
            || scriptFormatting !== nextScriptFormatting
            || upcomingLead !== settings.upcomingLead || coverStyleChanged
            || mirrorChanged || visibilityChanged || renderScaleChanged
            || transparentChanged || posterVisibilityChanged;

        scriptFormatting = nextScriptFormatting;
        upcomingLead = settings.upcomingLead;
        coverStyle = settings.cover;
        bookCoverEnabled = settings.bookCover !== false;
        coverColumn.hidden = coverStyle === 'none';

        const hangerVisibility = settings.hangerVisibility;
        hanger.hidden = !interactive || coverColumn.hidden || hangerVisibility === 'hidden';
        hangerTip.hidden = hanger.hidden;
        coverBox.dataset.hanger = hangerVisibility;
        if (editing && (hanger.hidden || !display.showText || settings !== draftSettings)) setEditing(false);

        poster.dataset.librettoCover = coverStyle;
        mirrored = settings.mirror;
        poster.toggleAttribute('data-libretto-mirror', mirrored);
        // 仅隐藏前景文字与封面，保留独立 WebGL2 房间墙面背景，契合 hostLayers.background: false 契约。
        poster.hidden = nextPosterHidden;
        bookCover.setEnabled(bookCoverEnabled && isBookCoverLayoutVisible());
        bookCover.setDaylight(isDaylight);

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
        root.toggleAttribute('data-libretto-motion', posterMotion);
        if (firstDisplay && posterMotion && !nextReduced) {
            root.setAttribute('data-libretto-poster-motion', '');
            if (!reusedCover) root.setAttribute('data-libretto-cover-intro', '');
        }
        if (poster.hidden || nextReduced || (pauseChanged && nextPaused)) {
            root.removeAttribute('data-libretto-poster-motion');
            root.removeAttribute('data-libretto-cover-intro');
            viewport.removeAttribute('data-libretto-rail-replay');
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
                        backdrop.sync(palette, mirrored, animateVisualsState, renderScale, transparentMode);
                        syncLeadRail();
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

        if (effectivePaletteChanged || mirrorChanged || animateChanged || renderScaleChanged || transparentChanged) {
            backdrop.sync(palette, mirrored, animateVisualsState, renderScale, transparentMode);
        }

        cover.show(nextCover, posterMotion && !nextReduced && !coverColumn.hidden, onCoverError);
        bookCover.setCoverUrl(nextCover);

        const nextPortraitOffset = editing ? draftOffset : portraitImage.getOffset();
        if (firstDisplay || mirrorChanged || coverStyleChanged || posterVisibilityChanged || effectivePaletteChanged || lastPortraitOffset !== nextPortraitOffset) {
            placePortrait(true);
        }
        syncCoverLightTimer(posterMotion && !nextReduced && !ctx.isPreview && !bookCover.isOpen());
        if (animateChanged && !animateVisualsState) refreshCoverLight(false);

        if (relayout) {
            theme = nextTheme;
            scale = nextScale;
            subtitleScale = display.subtitleFontScale;
            subtitleMode = nextSubtitleMode;
            subtitleTheme = nextSubtitleTheme;
            reduced = nextReduced;
            const baseWeight = String(folium.theme.resolveFontWeight(theme, 400));
            root.style.fontFamily = folium.theme.resolveFontStack(theme);
            root.style.fontWeight = baseWeight;
            root.style.setProperty('--libretto-base-weight', baseWeight);
            root.style.setProperty('--libretto-medium-weight', String(folium.theme.resolveFontWeight(theme, 500)));
            root.style.setProperty('--libretto-lyric-weight', String(folium.theme.resolveFontWeight(theme, 600)));
            root.style.setProperty('--libretto-subtitle-font', folium.theme.resolveTranslationFontStack(subtitleTheme));
            root.style.setProperty('--libretto-subtitle-weight', String(folium.theme.resolveFontWeight(subtitleTheme, 500)));
            applyTypeSize();
        }
        if (poster.hidden) {
            leadWrap.hidden = true;
            leadWrap.removeAttribute('data-libretto-lead-canvas');
            leadCanvas.hidden = true;
            leadHairline.hidden = true;
            syncLeadRail();
            clearReview();
            clearTouch();
            clearExitingRows();
            cancelPreludeMotion();
            cancelHeaderMotion();
            stopRailMotion();
            for (const row of rows.values()) stopRowAnimations(row);
        }
        update(timeNow(), relayout || pauseChanged || descriptionChanged);
        if (relayout) syncPendants();
    };

    const remeasure = () => {
        applyTypeSize();
        backdrop.resize();
        bookCover.setEnabled(Boolean(coverStyle && coverStyle !== 'none' && isBookCoverLayoutVisible() && bookCoverEnabled));
        refreshCoverLight(true);
        syncCoverLightTimer(Boolean(animateVisualsState && !poster.hidden && !bookCover.isOpen()));
        update(timeNow(), true);
        syncPendants();
    };

    syncDisplay();
    const pendantObserver = new ResizeObserver(syncPendants);
    for (const node of [header, titleNode, headerEpisodeRow, prelude, preludeTitle, preludeEpisodeRow]) {
        pendantObserver.observe(node);
    }
    mediaMotion.addEventListener('change', syncDisplay, { signal });
    ctx.onChange(syncDisplay);
    const unsubscribePortrait = portraitImage.subscribe(syncDisplay);
    const unsubscribeQuality = folium.events.on('visualizer.renderQualityChanged', syncDisplay);
    ctx.onResize(remeasure);
    document.fonts.addEventListener('loadingdone', remeasure, { signal });
    if (!ctx.staticMode) ctx.onLyricTime(update);

    return () => {
        controller.abort();
        pendantObserver.disconnect();
        clearReview();
        clearTouch();
        if (coverLightRaf) cancelAnimationFrame(coverLightRaf);
        syncCoverLightTimer(false);
        unsubscribePortrait();
        unsubscribeQuality();
        clearExitingRows();
        cancelPreludeMotion();
        cancelHeaderMotion();
        stopRailMotion();
        bookCover.destroy();
        progressRail?.destroy();
        backdrop.destroy();
        for (const row of rows.values()) stopRowAnimations(row);
        root.remove();
    };
}
