// 「台本」逐行独立绝对定位轨道布局纯函数：对齐莫奈式行间间距、52% 黄金焦点与遮罩安全区约束。

/** 计算相邻两行台词之间的垂直间距。 */
export function resolveScriptGap(previous, next, fontPx) {
    if (next.isActive) {
        return next.sameSpeaker ? Math.max(14, fontPx * 0.38) : Math.max(22, fontPx * 0.62);
    }
    if (previous.isActive) {
        return Math.max(18, fontPx * 0.48);
    }
    return next.sameSpeaker ? Math.max(8, fontPx * 0.24) : Math.max(12, fontPx * 0.34);
}

/** 计算每一行台词与独立声波在视口中的绝对纵坐标（单位 px），以及是否仍在遮罩安全区内。 */
export function computeScriptTrackLayout({
    items,
    anchorPos,
    viewportHeight,
    fontPx,
    compact,
    isReview,
    waveHeight = 0,
    waveGap = 0,
}) {
    if (!items?.length || anchorPos < 0 || anchorPos >= items.length || viewportHeight <= 0) {
        return { positions: [], waveformY: null, fitsMask: true };
    }

    const anchor = items[anchorPos];
    let anchorY = isReview
        ? Math.round(viewportHeight * 0.50 - anchor.height / 2)
        : Math.round(viewportHeight * (compact ? 0.50 : 0.505) - anchor.lineCenterOffset);

    const safeTop = Math.round(viewportHeight * (compact ? 0.12 : 0.24));
    const safeBottom = Math.round(viewportHeight * (compact ? 0.10 : 0.14));
    const hasWave = !isReview && waveHeight > 0;
    const spanBottom = anchor.height + (hasWave ? waveGap + waveHeight : 0);
    const safeMin = safeTop;
    const safeMax = Math.floor(viewportHeight - safeBottom - spanBottom);

    let fitsMask = true;
    if (safeMin <= safeMax) {
        anchorY = Math.min(safeMax, Math.max(safeMin, anchorY));
    } else {
        fitsMask = false;
        const tightWaveMax = Math.floor(viewportHeight - spanBottom);
        const tightMax = tightWaveMax >= 0 ? tightWaveMax : Math.floor(viewportHeight - anchor.height);
        anchorY = tightMax >= 0 ? Math.min(tightMax, Math.max(0, anchorY)) : 0;
    }

    const positions = new Array(items.length);
    positions[anchorPos] = anchorY;

    for (let i = anchorPos - 1; i >= 0; i--) {
        positions[i] = Math.round(
            positions[i + 1] - resolveScriptGap(items[i], items[i + 1], fontPx) - items[i].height,
        );
    }
    for (let i = anchorPos + 1; i < items.length; i++) {
        positions[i] = Math.round(
            positions[i - 1] + items[i - 1].height + resolveScriptGap(items[i - 1], items[i], fontPx),
        );
    }

    const waveformY = hasWave ? Math.round(anchorY + anchor.height + waveGap) : null;
    return { positions, waveformY, fitsMask };
}

/**
 * 计算新入场台词的起始纵坐标：跟在上一句底边 + 行间距下方，防止过渡前几帧互相压字。
 * @param {{ targetY: number, fontPx: number, viewportHeight: number, direction?: number, prevTop?: number, prevHeight?: number, gap?: number }} params
 */
export function resolveEnterStartY({
    targetY,
    fontPx,
    viewportHeight,
    direction = 1,
    prevTop,
    prevHeight,
    gap = 0,
}) {
    const minOffset = Math.round(Math.min(34, Math.max(20, fontPx * 0.72)));
    if (direction < 0) return targetY - minOffset;
    const maxOffset = viewportHeight > 0 ? Math.max(minOffset, Math.round(viewportHeight * 0.24)) : minOffset;
    if (Number.isFinite(prevTop) && Number.isFinite(prevHeight) && prevHeight > 0) {
        const clearY = Math.round(prevTop + prevHeight + Math.max(0, gap));
        return Math.min(targetY + maxOffset, Math.max(targetY + minOffset, clearY));
    }
    return targetY + minOffset;
}

const EPISODE_TITLE_PATTERN = /^(?:第[\d零一二三四五六七八九十百千两]+[集期话章幕回卷部季场篇][上中下前后]?|全[\d一二三四五六七八九十两]+[集期话篇]|(?:上|中|下|前|后|终|最终|完结)[集期话篇部回幕]|(?:EP|Ep|ep|Episode|Vol|VOL|vol|Act|ACT|Part|PART|Scene|Track|Ch|Chapter)\.?\s*\d+|(?:预告片?|先导(?:片|预告)?|番外(?:[\d零一二三四五六七八九十]+)?|楔子|序幕|序章|尾声|终章|花絮|小剧场(?:[\d零一二三四五六七八九十]+)?|彩蛋|幕后|(?:主役)?FT|PV))(?=$|[\s:：·\-—/|（(【[])/;

const EPISODE_TITLE_SUFFIX_PATTERN = /^[\u4e00-\u9fff]{1,6}(?:预告片?|先导片?|花絮|小剧场(?:[\d零一二三四五六七八九十]+)?|番外(?:[\d零一二三四五六七八九十]+)?|彩蛋|声展|福利|[\s·\-—]?(?:FT|PV))(?=$|[\s:：·\-—/|（(【[])/;

const isFallbackEpisodeTitle = title => (
    EPISODE_TITLE_PATTERN.test(title)
    || (!title.includes('的') && EPISODE_TITLE_SUFFIX_PATTERN.test(title))
);

const formatAlbumLabel = album => (/^[《「『].*[》」』]$/.test(album) ? album : `《${album}》`);

const EPISODE_INDEX_PREFIX = /^((?:EP|Ep|ep)\.?\s*\d{1,3}|第[\d零一二三四五六七八九十百千两]+[集期话章幕回卷部季场篇][上中下前后]?|\d{1,3})\s*[.．、·:：\-—/|]\s*(.+)$/;
const EPISODE_INDEX_SPACE_PREFIX = /^((?:EP|Ep|ep)\.?\s*\d{1,3}|第[\d零一二三四五六七八九十百千两]+[集期话章幕回卷部季场篇][上中下前后]?)\s+(.+)$/;

function splitEpisodeLabel(label) {
    const match = EPISODE_INDEX_PREFIX.exec(label) ?? EPISODE_INDEX_SPACE_PREFIX.exec(label);
    if (!match) return { episodeIndex: '', episodeTitle: label };
    return { episodeIndex: match[1].trim(), episodeTitle: match[2].trim() };
}

/** 为开场序幕题卡与左上报头整理作品名、作者与独立集数/专辑信息，优先依 `song.kind === 'episode'` 判断。 */
export function resolveScriptTrackMeta(song, fallbackText = '') {
    const rawTitle = song?.title?.trim() || '';
    const rawAlbum = song?.album?.trim() || '';
    const rawArtist = song?.artist?.trim() || '';
    const rawKind = typeof song?.kind === 'string' ? song.kind.trim() : '';
    if (!rawTitle && !rawAlbum && !rawArtist) {
        return {
            isEpisode: false,
            work: fallbackText,
            author: '',
            episode: '',
            episodeIndex: '',
            episodeTitle: '',
            isFallback: true,
        };
    }

    const hasDistinctAlbum = Boolean(rawAlbum && rawTitle && rawAlbum !== rawTitle);
    const isEpisode = hasDistinctAlbum && (rawKind === 'episode' || (!rawKind && isFallbackEpisodeTitle(rawTitle)));
    if (isEpisode) {
        const author = rawArtist && rawArtist !== rawAlbum && rawArtist !== rawTitle ? rawArtist : '';
        const { episodeIndex, episodeTitle } = splitEpisodeLabel(rawTitle);
        return {
            isEpisode: true,
            work: rawAlbum,
            author,
            episode: rawTitle,
            episodeIndex,
            episodeTitle,
            isFallback: false,
        };
    }

    const work = rawTitle || rawAlbum || rawArtist;
    const author = rawArtist && rawArtist !== work ? rawArtist : '';
    const episode = rawAlbum && rawAlbum !== work && rawAlbum !== rawArtist ? formatAlbumLabel(rawAlbum) : '';
    return {
        isEpisode: false,
        work,
        author,
        episode,
        episodeIndex: '',
        episodeTitle: episode,
        isFallback: false,
    };
}
