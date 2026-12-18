'use strict';

// 「台本浮签」桌面歌词渲染器：纯事件边界调度与广播剧语义 DOM 渲染（无逐字动画与 60fps 空转）。
(() => {
    const api = window.librettoDesktopLyric;
    if (!api) return;

    const el = {
        shell: document.querySelector('.script-float-shell'),
        card: document.getElementById('script-card'),
        toolbar: document.getElementById('script-toolbar'),
        unlockPill: document.getElementById('script-unlock-pill'),
        playBtn: document.getElementById('btn-play-toggle'),
        rows: document.getElementById('script-rows'),
        empty: document.getElementById('script-empty'),
        emptyTitle: document.getElementById('script-empty-title'),
        emptySub: document.getElementById('script-empty-sub'),
    };

    const PLAY_SVG = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="6 4 20 12 6 20 6 4"></polygon></svg>';
    const PAUSE_SVG = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="4" width="4" height="16"></rect><rect x="14" y="4" width="4" height="16"></rect></svg>';

    let currentConfig = {
        visible: true,
        locked: false,
        surface: 'transparent',
        lines: 2,
        fontSize: 22,
        width: 660,
        opacity: 0.9,
        themeMode: 'follow',
        showTranslation: true,
        alwaysOnTop: true,
    };
    let currentStrings = {
        emptyIdleTitle: '等待剧集播放',
        emptyIdleSub: '在 Folia 开始播放后，台词会出现在这里',
        emptyWaitingSub: '等待台词开始…',
        emptyNoLyricsSub: '当前剧集暂无可用台本字幕',
        unlockLabel: '解锁',
        toolPrev: '上一集 / 上一首',
        toolToggle: '播放 / 暂停',
        toolNext: '下一集 / 下一首',
        toolFontDown: '减小字号',
        toolFontUp: '增大字号',
        toolSurface: '切换浮签 / 纯透明',
        toolLock: '锁定鼠标穿透',
        toolUnlock: '解除鼠标穿透',
        toolFocusApp: '切回 Folia',
        toolHide: '隐藏桌面歌词',
    };
    let currentState = null;
    let receivedAtMs = performance.now();
    let boundaryTimer = null;
    let lastRenderKey = '';
    let lastMeasuredHeight = 0;
    let layoutRaf = 0;
    let dragPointerId = null;

    const after = (values, time) => {
        let low = 0;
        let high = values.length;
        while (low < high) {
            const middle = low + ((high - low) >> 1);
            if (values[middle] > time) {
                high = middle;
            } else {
                low = middle + 1;
            }
        }
        return low;
    };

    const annotationKey = (parsed) => {
        const list = parsed?.speakerAnnotations;
        if (Array.isArray(list)) return list.map((item) => `${item.kind}:${item.text}`).join('|');
        return parsed?.speakerNote || '';
    };

    const shouldCollapseSpeaker = (prevParsed, nextParsed) => Boolean(
        prevParsed
        && nextParsed
        && prevParsed.kind === 'speech'
        && nextParsed.kind === 'speech'
        && prevParsed.speaker
        && nextParsed.speaker
        && prevParsed.speaker === nextParsed.speaker
        && annotationKey(prevParsed) === annotationKey(nextParsed),
    );

    const nowLyricTime = () => {
        if (!currentState) return 0;
        const base = (Number(currentState.position) || 0) + (Number(currentState.offsetSec) || 0);
        if (currentState.state !== 'playing') return base;
        return base + Math.max(0, performance.now() - receivedAtMs) / 1000;
    };

    const resolveDisplay = () => {
        const starts = Array.isArray(currentState?.starts) ? currentState.starts : [];
        const cues = Array.isArray(currentState?.cues) ? currentState.cues : [];
        if (cues.length === 0 || starts.length === 0) {
            return { status: 'empty', activeIndex: -1, nextStartTime: null, rows: [] };
        }
        const time = nowLyricTime();
        const started = after(starts, time);
        if (started <= 0) {
            return { status: 'waiting', activeIndex: -1, nextStartTime: starts[0] ?? null, rows: [] };
        }
        const activeIndex = started - 1;
        const nextStartTime = activeIndex + 1 < starts.length ? starts[activeIndex + 1] : null;
        const activeCue = cues[activeIndex];
        const activeRow = { index: activeIndex, state: 'active', cue: activeCue, collapseSpeaker: false };
        if (Number(currentConfig.lines) >= 2 && activeIndex > 0) {
            const pastCue = cues[activeIndex - 1];
            const pastRow = { index: activeIndex - 1, state: 'past', cue: pastCue, collapseSpeaker: false };
            activeRow.collapseSpeaker = shouldCollapseSpeaker(pastCue.parsed, activeCue.parsed);
            return { status: 'ready', activeIndex, nextStartTime, rows: [pastRow, activeRow] };
        }
        return { status: 'ready', activeIndex, nextStartTime, rows: [activeRow] };
    };

    const applyPalette = (palette) => {
        if (!palette || typeof palette !== 'object') return;
        const rootStyle = document.documentElement.style;
        rootStyle.setProperty('--card-bg', palette.cardBg);
        rootStyle.setProperty('--card-border', palette.cardBorder);
        rootStyle.setProperty('--card-highlight', palette.cardHighlight);
        rootStyle.setProperty('--card-shadow', palette.cardShadow);
        rootStyle.setProperty('--toolbar-bg', palette.toolbarBg);
        rootStyle.setProperty('--toolbar-border', palette.toolbarBorder);
        rootStyle.setProperty('--window-ink', palette.ink);
        rootStyle.setProperty('--window-secondary', palette.secondary);
        rootStyle.setProperty('--window-meta', palette.meta);
        rootStyle.setProperty('--window-speaker', palette.speaker);
        rootStyle.setProperty('--window-accent', palette.accent);
        rootStyle.setProperty('--window-halo-inner', palette.haloInner);
        rootStyle.setProperty('--window-halo-outer', palette.haloOuter);
        rootStyle.setProperty('--window-wave-core', palette.waveCore);
        rootStyle.setProperty('--window-wave-rail', palette.waveRail);
        rootStyle.setProperty('--text-shadow', palette.textShadow);
        rootStyle.setProperty('--past-opacity', String(palette.pastOpacity));
        document.body.dataset.daylight = String(Boolean(palette.isDaylight));
        document.body.dataset.surface = palette.surface === 'transparent' ? 'transparent' : 'card';
    };

    const applyThemeTypography = (theme) => {
        if (!theme || typeof theme !== 'object') return;
        const rootStyle = document.documentElement.style;
        if (theme.fontFamilyStack) rootStyle.setProperty('--script-font', theme.fontFamilyStack);
        if (theme.translationFontStack) rootStyle.setProperty('--script-subtitle-font', theme.translationFontStack);
        if (Number.isFinite(Number(theme.fontWeight))) {
            rootStyle.setProperty('--script-weight', String(theme.fontWeight));
        }
    };

    const buildSpeakerNode = (cue) => {
        const parsed = cue.parsed;
        if (!parsed || parsed.kind !== 'speech' || !parsed.speaker) return null;
        const row = document.createElement('div');
        row.className = 'script-speaker';

        const icon = document.createElement('span');
        icon.className = 'script-speaker-icon';
        icon.dataset.voice = cue.innerVoice ? 'inner' : 'normal';
        icon.setAttribute('aria-hidden', 'true');
        row.appendChild(icon);

        const name = document.createElement('span');
        name.className = 'script-speaker-name';
        name.textContent = parsed.speaker;
        row.appendChild(name);

        const annotations = Array.isArray(parsed.speakerAnnotations) ? parsed.speakerAnnotations : [];
        for (const item of annotations) {
            if (!item?.text) continue;
            if (item.kind === 'paren') {
                const paren = document.createElement('span');
                paren.className = 'script-speaker-paren';
                paren.textContent = `（${item.text}）`;
                row.appendChild(paren);
            } else {
                const tag = document.createElement('span');
                tag.className = 'script-speaker-tag';
                tag.textContent = item.text;
                row.appendChild(tag);
            }
        }
        return row;
    };

    const buildLineNode = (cue) => {
        const line = document.createElement('div');
        line.className = 'script-line';
        const segments = Array.isArray(cue.parsed?.segments) ? cue.parsed.segments : [];
        if (segments.length === 0) {
            line.textContent = cue.rawText || '';
            return line;
        }
        for (const segment of segments) {
            if (!segment?.text) continue;
            if (segment.type === 'aside') {
                const aside = document.createElement('span');
                aside.className = 'script-aside';
                aside.textContent = segment.text;
                line.appendChild(aside);
            } else {
                line.appendChild(document.createTextNode(segment.text));
            }
        }
        return line;
    };

    const buildRowElement = (entry) => {
        const { cue, state, collapseSpeaker } = entry;
        const row = document.createElement('article');
        row.className = 'script-row';
        row.dataset.state = state;
        row.dataset.kind = cue.parsed?.kind === 'stage' ? 'stage' : 'speech';

        if (!collapseSpeaker) {
            const speaker = buildSpeakerNode(cue);
            if (speaker) row.appendChild(speaker);
        }
        row.appendChild(buildLineNode(cue));

        if (state === 'active' && currentConfig.showTranslation !== false && cue.translation) {
            const translation = document.createElement('div');
            translation.className = 'script-translation';
            translation.textContent = cue.translation;
            row.appendChild(translation);
        }
        return row;
    };

    const reportRegionsAndLayout = () => {
        if (layoutRaf) cancelAnimationFrame(layoutRaf);
        layoutRaf = requestAnimationFrame(() => {
            layoutRaf = 0;
            const height = Math.ceil(el.shell.getBoundingClientRect().height);
            if (Math.abs(height - lastMeasuredHeight) >= 2) {
                lastMeasuredHeight = height;
                api.send('layout', { height });
            }
            const pillRect = el.unlockPill?.getBoundingClientRect();
            if (pillRect && pillRect.width > 0 && pillRect.height > 0) {
                api.send('regions', {
                    unlockRect: {
                        x: pillRect.left,
                        y: pillRect.top,
                        width: pillRect.width,
                        height: pillRect.height,
                    },
                });
            }
        });
    };

    const scheduleNextBoundary = (nextStartTime) => {
        if (boundaryTimer) {
            clearTimeout(boundaryTimer);
            boundaryTimer = null;
        }
        if (!currentState || currentState.state !== 'playing' || !Number.isFinite(nextStartTime)) return;
        const delayMs = Math.max(16, Math.round((nextStartTime - nowLyricTime()) * 1000) + 12);
        boundaryTimer = setTimeout(() => {
            boundaryTimer = null;
            render(true);
        }, Math.min(delayMs, 2147483647));
    };

    const syncPlayButton = () => {
        if (el.playBtn) {
            el.playBtn.innerHTML = currentState?.state === 'playing' ? PAUSE_SVG : PLAY_SVG;
        }
    };

    const render = (force = false) => {
        syncPlayButton();
        const display = resolveDisplay();
        const renderKey = [
            currentState?.trackRevision || '',
            display.status,
            display.activeIndex,
            currentConfig.lines,
            currentConfig.showTranslation,
            currentConfig.fontSize,
        ].join('|');

        scheduleNextBoundary(display.nextStartTime);
        if (!force && renderKey === lastRenderKey) return;
        lastRenderKey = renderKey;

        if (display.status !== 'ready') {
            el.rows.hidden = true;
            el.rows.replaceChildren();
            el.empty.hidden = false;
            if (!currentState?.song?.title) {
                el.emptyTitle.textContent = currentStrings.emptyIdleTitle;
                el.emptySub.textContent = currentStrings.emptyIdleSub;
                el.emptySub.hidden = false;
            } else if (display.status === 'waiting') {
                el.emptyTitle.textContent = currentStrings.emptyWaitingSub;
                el.emptySub.textContent = '';
                el.emptySub.hidden = true;
            } else {
                el.emptyTitle.textContent = currentStrings.emptyNoLyricsSub;
                el.emptySub.textContent = '';
                el.emptySub.hidden = true;
            }
            reportRegionsAndLayout();
            return;
        }

        el.empty.hidden = true;
        el.rows.hidden = false;
        const fragment = document.createDocumentFragment();
        display.rows.forEach((entry, idx) => {
            if (idx > 0) {
                const divider = document.createElement('div');
                divider.className = 'script-divider';
                divider.setAttribute('aria-hidden', 'true');
                fragment.appendChild(divider);
            }
            fragment.appendChild(buildRowElement(entry));
        });
        el.rows.replaceChildren(fragment);
        reportRegionsAndLayout();
    };

    document.addEventListener('click', (event) => {
        const button = event.target.closest('[data-action]');
        if (!button) return;
        event.preventDefault();
        event.stopPropagation();
        switch (button.dataset.action) {
            case 'prev':
                api.send('playback', { action: 'prev' });
                break;
            case 'toggle':
                api.send('playback', { action: 'toggle' });
                break;
            case 'next':
                api.send('playback', { action: 'next' });
                break;
            case 'font-down':
                api.send('font-delta', { delta: -2 });
                break;
            case 'font-up':
                api.send('font-delta', { delta: 2 });
                break;
            case 'surface':
                api.send('toggle-surface');
                break;
            case 'lock':
                api.send('lock');
                break;
            case 'unlock':
                api.send('unlock');
                break;
            case 'focus-app':
                api.send('focus-app');
                break;
            case 'hide':
                api.send('hide');
                break;
            default:
                break;
        }
    });

    el.card.addEventListener('pointerdown', (event) => {
        if (event.button !== 0 || currentConfig.locked || dragPointerId !== null) return;
        if (event.target.closest('button, a, input, .script-toolbar, .script-unlock-pill')) return;
        dragPointerId = event.pointerId;
        try {
            el.card.setPointerCapture(event.pointerId);
        } catch { /* ignore */ }
        api.send('drag-start', { x: event.screenX, y: event.screenY });
    });

    const endDrag = (event) => {
        if (dragPointerId === null) return;
        if (event && typeof event.pointerId === 'number' && event.pointerId !== dragPointerId) return;
        const pointerId = dragPointerId;
        dragPointerId = null;
        try {
            if (el.card.hasPointerCapture?.(pointerId)) {
                el.card.releasePointerCapture(pointerId);
            }
        } catch { /* ignore */ }
        api.send('drag-end');
    };
    el.card.addEventListener('pointerup', endDrag);
    el.card.addEventListener('pointercancel', endDrag);
    el.card.addEventListener('lostpointercapture', endDrag);
    window.addEventListener('blur', () => endDrag(null));
    window.addEventListener('resize', reportRegionsAndLayout);

    const applyStrings = (strings) => {
        if (!strings || typeof strings !== 'object') return;
        currentStrings = { ...currentStrings, ...strings };
        const toolLabels = {
            prev: currentStrings.toolPrev,
            toggle: currentStrings.toolToggle,
            next: currentStrings.toolNext,
            'font-down': currentStrings.toolFontDown,
            'font-up': currentStrings.toolFontUp,
            surface: currentStrings.toolSurface,
            lock: currentStrings.toolLock,
            unlock: currentStrings.toolUnlock,
            'focus-app': currentStrings.toolFocusApp,
            hide: currentStrings.toolHide,
        };
        for (const [action, label] of Object.entries(toolLabels)) {
            const btn = document.querySelector(`[data-action="${action}"]`);
            if (btn && label) {
                btn.title = label;
                btn.setAttribute('aria-label', label);
            }
        }
        const unlockSpan = el.unlockPill?.querySelector('span');
        if (unlockSpan && currentStrings.unlockLabel) {
            unlockSpan.textContent = currentStrings.unlockLabel;
        }
    };

    api.onConfig((payload) => {
        if (payload?.strings) applyStrings(payload.strings);
        if (payload?.config) {
            currentConfig = { ...currentConfig, ...payload.config };
            document.documentElement.style.setProperty('--font-size', `${currentConfig.fontSize}px`);
            document.body.dataset.locked = String(Boolean(currentConfig.locked));
        }
        if (payload?.palette) applyPalette(payload.palette);
        render(true);
    });

    api.onState((payload) => {
        currentState = payload && typeof payload === 'object' ? payload : null;
        const lagMs = currentState?.state === 'playing' && Number.isFinite(Number(currentState.capturedAt))
            ? Math.max(0, Date.now() - Number(currentState.capturedAt))
            : 0;
        receivedAtMs = performance.now() - lagMs;
        if (currentState?.palette) applyPalette(currentState.palette);
        if (currentState?.theme) applyThemeTypography(currentState.theme);
        render(true);
    });

    api.onLockHover((payload) => {
        document.body.dataset.unlockHover = String(Boolean(payload?.hover));
    });

    api.ready();
})();
