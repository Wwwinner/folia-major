// 「台本」外置左脊书封与 3D 翻开剧情简介控制器：0px 遮挡封面 + 左侧鎏金星月细脊（夜间微月牙 / 日间浮雕弦月日章） + 1.5px 单层封底露边 + 点击向左翻开阅读剧情简介。

const DEFAULT_MAX_CACHE = 32;
const BOOK_FRAME_ASSET_PATH = './assets/bookFrameCrescent.webp';
const BOOK_FRAME_DAYLIGHT_ASSET_PATH = './assets/bookFrameSun.webp';
const omniLoaderCache = new WeakMap();

/** 解析外置鎏金星月书脊边框贴图地址（测试或非标准环境解析失败时返回 null）。 */
export function resolveBookFrameAssetUrl(assetPath = BOOK_FRAME_ASSET_PATH, baseUrl = import.meta.url) {
    try {
        return new URL(assetPath, baseUrl).href;
    } catch {
        return null;
    }
}

/** 按日间 / 夜间主题解析对应的外置书脊挂饰边框贴图地址。 */
export function resolveBookFrameVariantUrl(isDaylight = false, baseUrl = import.meta.url) {
    return resolveBookFrameAssetUrl(isDaylight ? BOOK_FRAME_DAYLIGHT_ASSET_PATH : BOOK_FRAME_ASSET_PATH, baseUrl);
}

/** 规范化剧情简介段落，兼容纯文本换行与常见 HTML 换行标签。 */
export function normalizeSynopsisParagraphs(raw) {
    if (typeof raw !== 'string') return [];
    const cleaned = raw
        .replace(/\r\n?/g, '\n')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/p>/gi, '\n')
        .replace(/<[^>]+>/g, '');
    return cleaned
        .split('\n')
        .map(line => line.trim())
        .filter(Boolean);
}

function songCacheKey(song) {
    if (!song?.source || !song?.id) return '';
    return `${song.source}:${song.id}`;
}

/** 创建带有限缓存的专辑/剧目简介加载器（通过 folium.omni.getAlbum -> resolveCollection 读取）。 */
export function createBookSynopsisLoader(folium, { maxEntries = DEFAULT_MAX_CACHE } = {}) {
    const albumCache = new Map();
    const songKeyToAlbumKey = new Map();
    const limit = Number.isFinite(maxEntries) && maxEntries > 0 ? Math.floor(maxEntries) : DEFAULT_MAX_CACHE;

    const setBounded = (map, key, value) => {
        if (map.has(key)) map.delete(key);
        else if (map.size >= limit) {
            const oldest = map.keys().next().value;
            if (oldest !== undefined) map.delete(oldest);
        }
        map.set(key, value);
    };

    const peek = song => {
        const sKey = songCacheKey(song);
        if (!sKey || !songKeyToAlbumKey.has(sKey)) return null;
        const aKey = songKeyToAlbumKey.get(sKey);
        if (!aKey) return { status: 'empty', collection: null };
        if (!albumCache.has(aKey)) return null;
        return { status: 'ready', collection: albumCache.get(aKey) };
    };

    const load = async (song, signal) => {
        const cached = peek(song);
        if (cached) return cached;

        const omni = folium?.omni;
        if (!song?.ref || typeof omni?.getAlbum !== 'function' || typeof omni?.resolveCollection !== 'function') {
            return { status: 'empty', collection: null };
        }

        try {
            const summary = await omni.getAlbum(song, { signal });
            if (signal?.aborted) return { status: 'aborted', collection: null };
            const sKey = songCacheKey(song);
            if (!summary) {
                if (sKey) setBounded(songKeyToAlbumKey, sKey, '');
                return { status: 'empty', collection: null };
            }

            const aKey = `${summary.source}:${summary.id}`;
            if (albumCache.has(aKey)) {
                const hit = albumCache.get(aKey);
                if (sKey) setBounded(songKeyToAlbumKey, sKey, aKey);
                return { status: 'ready', collection: hit };
            }

            const detail = await omni.resolveCollection(
                { source: summary.source, kind: 'album', id: summary.id },
                { signal },
            );
            if (signal?.aborted) return { status: 'aborted', collection: null };

            const resolved = detail ? { ...summary, ...detail } : summary;
            setBounded(albumCache, aKey, resolved);
            if (sKey) setBounded(songKeyToAlbumKey, sKey, aKey);
            return { status: 'ready', collection: resolved };
        } catch (error) {
            if (signal?.aborted || error?.code === 'aborted') {
                return { status: 'aborted', collection: null };
            }
            if (error?.code === 'unsupported') {
                return { status: 'empty', collection: null };
            }
            return { status: 'error', collection: null };
        }
    };

    return { peek, load };
}

function getSharedSynopsisLoader(folium) {
    const omni = folium?.omni;
    if (omni && typeof omni === 'object') {
        let loader = omniLoaderCache.get(omni);
        if (!loader) {
            loader = createBookSynopsisLoader(folium);
            omniLoaderCache.set(omni, loader);
        }
        return loader;
    }
    return createBookSynopsisLoader(folium);
}

/** 挂载「台本」精装书封壳与 3D 翻开剧情简介面板。 */
export function mountScriptBookCover({
    folium,
    root,
    poster,
    coverFrame,
    cover,
    mountCoverLight,
    trackMeta,
    song,
    interactive,
    signal,
    isEditing,
    isDaylight = false,
    onOpenChange,
}) {
    const loader = getSharedSynopsisLoader(folium);

    /** 只在播放曲目与台本上下文一致时借用其 ref。 */
    function resolveTargetSong() {
        if (!song || song.ref) return song;
        let playbackSong;
        try {
            playbackSong = folium?.playback?.getState?.()?.song;
        } catch {
            return song;
        }
        if (!playbackSong?.ref) return song;

        for (const field of ['source', 'id']) {
            if (song[field] && playbackSong[field] && song[field] !== playbackSong[field]) return song;
        }
        let hasMatchingMetadata = false;
        for (const field of ['title', 'artist', 'album']) {
            const contextValue = song[field]?.trim();
            const playbackValue = playbackSong[field]?.trim();
            if (!contextValue || !playbackValue) continue;
            if (contextValue !== playbackValue) return song;
            hasMatchingMetadata = true;
        }
        return hasMatchingMetadata ? playbackSong : song;
    }

    const inside = document.createElement('div');
    inside.className = 'libretto-book-inside';
    inside.setAttribute('aria-hidden', 'true');

    const foreEdge = document.createElement('span');
    foreEdge.className = 'libretto-book-fore-edge';
    foreEdge.setAttribute('aria-hidden', 'true');

    const page = document.createElement('div');
    page.className = 'libretto-book-page';

    const pageHead = document.createElement('div');
    pageHead.className = 'libretto-book-page-head';

    const eyebrow = document.createElement('span');
    eyebrow.className = 'libretto-book-eyebrow';
    eyebrow.textContent = folium.i18n.text('bookSynopsis');

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'libretto-book-close';
    const closeLabel = folium.i18n.text('bookClose');
    closeBtn.setAttribute('aria-label', closeLabel);
    closeBtn.title = closeLabel;
    closeBtn.textContent = '×';
    closeBtn.tabIndex = -1;
    if (interactive && typeof folium.ui?.icon === 'function') {
        void folium.ui.icon('x', { size: 14 }).then(icon => {
            if (icon && !signal.aborted) closeBtn.replaceChildren(icon);
        }, () => {});
    }
    pageHead.append(eyebrow, closeBtn);

    const pageRule = document.createElement('div');
    pageRule.className = 'libretto-book-rule';
    pageRule.setAttribute('aria-hidden', 'true');

    const body = document.createElement('div');
    body.className = 'libretto-book-body';
    body.tabIndex = -1;

    page.append(pageHead, pageRule, body);
    inside.append(foreEdge, page);

    const leaf = document.createElement('div');
    leaf.className = 'libretto-book-leaf';

    const front = document.createElement('div');
    front.className = 'libretto-book-front';
    const art = document.createElement('div');
    art.className = 'libretto-book-art';
    const reusedCover = cover.mount(art);
    const coverLight = mountCoverLight(art, root);

    const frameArt = document.createElement('img');
    frameArt.className = 'libretto-book-frame-art';
    frameArt.alt = '';
    frameArt.decoding = 'async';
    frameArt.draggable = false;
    frameArt.setAttribute('aria-hidden', 'true');
    let daylight = Boolean(isDaylight);
    let activeFrameUrl = null;
    const failedFrameUrls = new Set();
    const matchesActiveFrame = () => Boolean(
        activeFrameUrl && (frameArt.src === activeFrameUrl || frameArt.getAttribute('src') === activeFrameUrl),
    );
    frameArt.addEventListener('error', () => {
        if (!matchesActiveFrame()) return;
        failedFrameUrls.add(activeFrameUrl);
        frameArt.hidden = true;
    }, { signal });
    frameArt.addEventListener('load', () => {
        if (!matchesActiveFrame()) return;
        failedFrameUrls.delete(activeFrameUrl);
        frameArt.hidden = false;
    }, { signal });
    const syncFrameAsset = nextDaylight => {
        const nextUrl = resolveBookFrameVariantUrl(nextDaylight);
        if (!nextUrl) {
            activeFrameUrl = null;
            frameArt.hidden = true;
            frameArt.removeAttribute('src');
            return;
        }
        if (nextUrl === activeFrameUrl) return;
        activeFrameUrl = nextUrl;
        if (failedFrameUrls.has(nextUrl)) {
            frameArt.hidden = true;
            frameArt.removeAttribute('src');
            return;
        }
        frameArt.hidden = false;
        frameArt.src = nextUrl;
    };
    syncFrameAsset(daylight);

    front.append(frameArt, art);

    const back = document.createElement('div');
    back.className = 'libretto-book-back';
    back.tabIndex = -1;

    const endpaper = document.createElement('div');
    endpaper.className = 'libretto-book-endpaper-inner';

    const titlePageMain = document.createElement('div');
    titlePageMain.className = 'libretto-book-titlepage-main';

    const emblem = document.createElement('span');
    emblem.className = 'libretto-book-emblem';
    emblem.setAttribute('aria-hidden', 'true');

    const svgNamespace = 'http://www.w3.org/2000/svg';
    const nightEmblem = document.createElementNS(svgNamespace, 'svg');
    const daylightEmblem = document.createElementNS(svgNamespace, 'svg');
    for (const svg of [nightEmblem, daylightEmblem]) {
        svg.setAttribute('viewBox', '0 0 28 28');
        svg.setAttribute('fill', 'none');
    }

    const crescent = document.createElementNS(svgNamespace, 'path');
    crescent.setAttribute('d', 'M16.2 5.6A8.6 8.6 0 1 0 21.8 19.3A6.9 6.9 0 0 1 16.2 5.6Z');
    crescent.setAttribute('fill', 'currentColor');
    crescent.setAttribute('fill-opacity', '0.14');
    crescent.setAttribute('stroke', 'currentColor');
    crescent.setAttribute('stroke-width', '1.15');
    crescent.setAttribute('stroke-linejoin', 'round');

    const nightStar = document.createElementNS(svgNamespace, 'path');
    nightStar.setAttribute('d', 'M19.6 6.2Q19.8 9.2 22.8 9.4Q19.8 9.6 19.6 12.6Q19.4 9.6 16.4 9.4Q19.4 9.2 19.6 6.2Z');
    nightStar.setAttribute('fill', 'currentColor');

    const nightDot = document.createElementNS(svgNamespace, 'circle');
    nightDot.setAttribute('cx', '22.4');
    nightDot.setAttribute('cy', '14.4');
    nightDot.setAttribute('r', '0.72');
    nightDot.setAttribute('fill', 'currentColor');
    nightDot.setAttribute('opacity', '0.78');
    nightEmblem.append(crescent, nightStar, nightDot);

    const sunRing = document.createElementNS(svgNamespace, 'circle');
    sunRing.setAttribute('cx', '14');
    sunRing.setAttribute('cy', '14');
    sunRing.setAttribute('r', '4.2');
    sunRing.setAttribute('fill', 'currentColor');
    sunRing.setAttribute('fill-opacity', '0.16');
    sunRing.setAttribute('stroke', 'currentColor');
    sunRing.setAttribute('stroke-width', '1.15');

    const sunDot = document.createElementNS(svgNamespace, 'circle');
    sunDot.setAttribute('cx', '14');
    sunDot.setAttribute('cy', '14');
    sunDot.setAttribute('r', '1.15');
    sunDot.setAttribute('fill', 'currentColor');
    sunDot.setAttribute('opacity', '0.82');

    const sunRays = document.createElementNS(svgNamespace, 'g');
    sunRays.setAttribute('stroke', 'currentColor');
    sunRays.setAttribute('stroke-linecap', 'round');
    for (const [x1, y1, x2, y2, width, opacity] of [
        ['14', '3.2', '14', '7.0', '1.15'],
        ['14', '21.0', '14', '24.8', '1.15'],
        ['3.2', '14', '7.0', '14', '1.15'],
        ['21.0', '14', '24.8', '14', '1.15'],
        ['6.9', '6.9', '9.1', '9.1', '0.95', '0.78'],
        ['18.9', '18.9', '21.1', '21.1', '0.95', '0.78'],
        ['21.1', '6.9', '18.9', '9.1', '0.95', '0.78'],
        ['9.1', '18.9', '6.9', '21.1', '0.95', '0.78'],
    ]) {
        const ray = document.createElementNS(svgNamespace, 'line');
        ray.setAttribute('x1', x1);
        ray.setAttribute('y1', y1);
        ray.setAttribute('x2', x2);
        ray.setAttribute('y2', y2);
        ray.setAttribute('stroke-width', width);
        if (opacity) ray.setAttribute('opacity', opacity);
        sunRays.append(ray);
    }
    daylightEmblem.append(sunRing, sunDot, sunRays);

    const syncEmblem = () => {
        emblem.dataset.emblem = daylight ? 'daylight' : 'night';
        emblem.replaceChildren(daylight ? daylightEmblem : nightEmblem);
    };
    syncEmblem();

    const exTitle = document.createElement('p');
    exTitle.className = 'libretto-book-exlibris-title';
    exTitle.dir = 'auto';

    const exDivider = document.createElement('span');
    exDivider.className = 'libretto-book-exlibris-divider';
    exDivider.setAttribute('aria-hidden', 'true');

    const exAuthor = document.createElement('p');
    exAuthor.className = 'libretto-book-exlibris-author';
    exAuthor.dir = 'auto';

    const publisherLabel = document.createElement('p');
    publisherLabel.className = 'libretto-book-exlibris-publisher';
    publisherLabel.dir = 'auto';
    const publisherButton = document.createElement('button');
    publisherButton.type = 'button';
    publisherButton.className = 'libretto-book-exlibris-publisher is-actionable';
    publisherButton.dir = 'auto';
    publisherButton.tabIndex = -1;
    let exPublisher = publisherLabel;

    titlePageMain.append(emblem, exTitle, exDivider, exAuthor);
    endpaper.append(titlePageMain, exPublisher);
    back.append(endpaper);

    leaf.append(front, back);
    coverFrame.append(inside, leaf);

    const fallbackWorkTitle = song?.album?.trim()
        || (!trackMeta.isFallback ? trackMeta.work?.trim() : '')
        || song?.title?.trim()
        || '';
    const fallbackAuthor = song?.artist?.trim() || '';

    let enabled = true;
    let isOpen = false;
    let synopsisState = 'idle'; // 'idle' | 'loading' | 'ready' | 'empty' | 'error'
    let synopsisTargetKey = null;
    let resolvedCollection = null;
    let studioTarget = null;
    let fetchController = null;
    let openController = null;

    const renderTitlePage = () => {
        const titleText = resolvedCollection?.name?.trim() || fallbackWorkTitle;
        const authorText = resolvedCollection?.artist?.trim() || fallbackAuthor;
        const publisherText = resolvedCollection?.publisher?.trim() || '';
        const publisherId = resolvedCollection?.publisherId?.trim();
        const source = resolvedCollection?.source;
        studioTarget = interactive && publisherText && publisherId && source && typeof folium.ui?.openCollection === 'function'
            ? { source, kind: 'artist', id: publisherId, name: publisherText }
            : null;
        exTitle.textContent = titleText;
        exTitle.hidden = !titleText;
        exAuthor.textContent = authorText;
        exAuthor.hidden = !authorText;
        exDivider.hidden = !(titleText && authorText);
        const nextPublisher = studioTarget ? publisherButton : publisherLabel;
        if (exPublisher !== nextPublisher) {
            exPublisher.replaceWith(nextPublisher);
            exPublisher = nextPublisher;
        }
        exPublisher.textContent = publisherText;
        exPublisher.hidden = !publisherText || (!studioTarget && publisherText === authorText);
        if (studioTarget) {
            const label = folium.i18n.text('bookOpenStudio', { name: publisherText });
            publisherButton.setAttribute('aria-label', label);
            publisherButton.title = label;
            publisherButton.tabIndex = enabled && isOpen ? 0 : -1;
        }
    };
    renderTitlePage();

    const renderSynopsisContent = () => {
        renderTitlePage();
        body.replaceChildren();
        if (synopsisState === 'loading') {
            const note = document.createElement('p');
            note.className = 'libretto-book-status';
            note.textContent = folium.i18n.text('bookLoading');
            body.append(note);
            return;
        }
        if (synopsisState === 'error') {
            const note = document.createElement('p');
            note.className = 'libretto-book-status';
            note.textContent = folium.i18n.text('bookLoadError');
            const retry = document.createElement('button');
            retry.type = 'button';
            retry.className = 'libretto-book-retry';
            retry.textContent = folium.i18n.text('bookRetry');
            retry.addEventListener('click', event => {
                event.stopPropagation();
                void ensureSynopsisLoaded(true);
            }, { signal });
            body.append(note, retry);
            return;
        }

        const paragraphs = normalizeSynopsisParagraphs(resolvedCollection?.description);
        if (!paragraphs.length) {
            const note = document.createElement('p');
            note.className = 'libretto-book-status';
            note.textContent = folium.i18n.text('bookNoSynopsis');
            body.append(note);
            return;
        }

        for (const text of paragraphs) {
            const p = document.createElement('p');
            p.dir = 'auto';
            p.textContent = text;
            body.append(p);
        }
    };

    const ensureSynopsisLoaded = async (forceRetry = false) => {
        const targetSong = resolveTargetSong();
        const targetKey = targetSong?.ref ? (songCacheKey(targetSong) || targetSong) : null;
        if (!forceRetry && targetKey && synopsisTargetKey === targetKey
            && (synopsisState === 'loading' || synopsisState === 'ready' || synopsisState === 'empty')) {
            return;
        }

        fetchController?.abort();
        fetchController = null;
        synopsisTargetKey = targetKey;
        if (!targetKey) {
            resolvedCollection = null;
            synopsisState = 'empty';
            renderSynopsisContent();
            return;
        }
        const peeked = !forceRetry ? loader.peek(targetSong) : null;
        if (peeked) {
            synopsisState = peeked.status;
            resolvedCollection = peeked.collection;
            renderSynopsisContent();
            return;
        }

        fetchController = new AbortController();
        const activeController = fetchController;

        resolvedCollection = null;
        synopsisState = 'loading';
        renderSynopsisContent();

        const result = await loader.load(targetSong, activeController.signal);
        if (signal.aborted) return;
        if (activeController.signal.aborted || result.status === 'aborted') {
            if (fetchController === activeController) {
                fetchController = null;
                synopsisState = 'idle';
            }
            return;
        }
        fetchController = null;
        resolvedCollection = result.collection;
        synopsisState = result.status;
        renderSynopsisContent();
    };

    const syncFrontAccessibility = () => {
        const clickable = interactive && enabled;
        const showBack = clickable && isOpen;
        if (clickable) {
            front.setAttribute('role', 'button');
            front.setAttribute('aria-label', folium.i18n.text('bookOpen'));
            front.setAttribute('aria-expanded', String(isOpen));
            front.tabIndex = isOpen ? -1 : 0;
        } else {
            front.removeAttribute('role');
            front.removeAttribute('aria-label');
            front.removeAttribute('aria-expanded');
            front.removeAttribute('tabindex');
        }
        publisherButton.tabIndex = showBack ? 0 : -1;
        closeBtn.tabIndex = showBack ? 0 : -1;
        body.tabIndex = showBack ? 0 : -1;

        const visibleFace = showBack ? back : front;
        const hiddenFace = showBack ? front : back;
        visibleFace.setAttribute('aria-hidden', 'false');
        if (showBack) inside.setAttribute('aria-hidden', 'false');
        const activeEl = coverFrame.getRootNode()?.activeElement ?? document.activeElement;
        if (hiddenFace.contains(activeEl) || (!showBack && inside.contains(activeEl))) {
            if (clickable) (showBack ? closeBtn : front).focus({ preventScroll: true });
            if (!clickable) activeEl.blur();
        }
        hiddenFace.setAttribute('aria-hidden', 'true');
        if (!showBack) inside.setAttribute('aria-hidden', 'true');
    };

    const setOpen = nextOpen => {
        const target = Boolean(nextOpen);
        if (target && (!interactive || !enabled || isEditing())) return;
        if (isOpen === target) return;

        isOpen = target;
        poster.toggleAttribute('data-book-open', isOpen);
        syncFrontAccessibility();

        openController?.abort();
        openController = null;

        if (isOpen) {
            void ensureSynopsisLoaded(false);

            openController = new AbortController();
            const openSig = openController.signal;
            document.addEventListener('pointerdown', event => {
                if (!coverFrame.contains(event.target)) {
                    setOpen(false);
                }
            }, { signal: openSig });
            document.addEventListener('keydown', event => {
                if (event.key === 'Escape') {
                    event.preventDefault();
                    event.stopPropagation();
                    setOpen(false);
                }
            }, { signal: openSig });
        } else {
            fetchController?.abort();
            fetchController = null;
            if (synopsisState === 'loading') synopsisState = 'idle';
        }
        onOpenChange?.(isOpen);
    };

    const setEnabled = nextEnabled => {
        const target = Boolean(nextEnabled);
        if (enabled === target) return;
        enabled = target;
        if (!enabled && isOpen) setOpen(false);
        root.toggleAttribute('data-book-cover', enabled);
        syncFrontAccessibility();
    };

    const setDaylight = nextDaylight => {
        const target = Boolean(nextDaylight);
        if (daylight === target) return;
        daylight = target;
        syncFrameAsset(daylight);
        syncEmblem();
    };

    if (interactive) {
        front.addEventListener('click', event => {
            if (!enabled || isOpen || isEditing()) return;
            event.stopPropagation();
            setOpen(true);
        }, { signal });
        front.addEventListener('keydown', event => {
            if (!enabled || isOpen || isEditing()) return;
            if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                event.stopPropagation();
                setOpen(true);
            }
        }, { signal });
        back.addEventListener('click', event => {
            if (!isOpen) return;
            event.stopPropagation();
        }, { signal });
        publisherButton.addEventListener('click', event => {
            event.stopPropagation();
            if (isOpen && studioTarget && folium.ui.openCollection(studioTarget)) setOpen(false);
        }, { signal });
        closeBtn.addEventListener('click', event => {
            event.stopPropagation();
            setOpen(false);
        }, { signal });
        body.addEventListener('wheel', event => {
            if (isOpen) event.stopPropagation();
        }, { signal, passive: true });
        body.addEventListener('touchmove', event => {
            if (isOpen) event.stopPropagation();
        }, { signal, passive: true });
    }

    root.toggleAttribute('data-book-cover', enabled);
    syncFrontAccessibility();

    return {
        leaf,
        reusedCover,
        coverLight,
        isOpen: () => isOpen,
        setEnabled,
        setDaylight,
        setOpen,
        // 保留 scriptStage 的调用接口。
        setCoverUrl() {},
        destroy() {
            openController?.abort();
            openController = null;
            fetchController?.abort();
            fetchController = null;
            poster.removeAttribute('data-book-open');
            root.removeAttribute('data-book-cover');
            cover.unmount(art);
            coverLight.destroy();
            inside.remove();
            leaf.remove();
        },
    };
}
