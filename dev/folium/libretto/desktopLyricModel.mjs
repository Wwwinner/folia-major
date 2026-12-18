import { after, buildTimeline } from './librettoTimeline.mjs';
import { isInnerVoiceSpeaker, parseScriptLine, shouldCollapseSpeaker } from './librettoParser.mjs';
import { resolveRoomPalette } from './windowLighting.mjs';
// 「台本浮签」桌面歌词共享数据模型：配置规范化、防剧透两行选句、广播剧语义预处理与日夜配色。

export const DESKTOP_LYRIC_DEFAULTS = Object.freeze({
    visible: false,
    locked: false,
    surface: 'transparent',
    lines: 2,
    fontSize: 22,
    width: 660,
    opacity: 0.9,
    themeMode: 'follow',
    showTranslation: true,
    alwaysOnTop: true,
});

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

const toFiniteNumber = value => {
    const num = Number(value);
    return Number.isFinite(num) ? num : null;
};

/** 规范化并裁剪桌面歌词配置，保证主进程与渲染端共用一致边界。 */
export function normalizeDesktopLyricConfig(raw) {
    const source = raw && typeof raw === 'object' ? raw : {};
    const fontSize = toFiniteNumber(source.fontSize);
    const width = toFiniteNumber(source.width);
    const opacity = toFiniteNumber(source.opacity);
    const lineCount = Number(source.lines);
    return {
        visible: typeof source.visible === 'boolean' ? source.visible : DESKTOP_LYRIC_DEFAULTS.visible,
        locked: typeof source.locked === 'boolean' ? source.locked : DESKTOP_LYRIC_DEFAULTS.locked,
        surface: source.surface === 'card' ? 'card' : DESKTOP_LYRIC_DEFAULTS.surface,
        lines: lineCount === 1 ? 1 : DESKTOP_LYRIC_DEFAULTS.lines,
        fontSize: fontSize === null ? DESKTOP_LYRIC_DEFAULTS.fontSize : Math.round(clamp(fontSize, 16, 40)),
        width: width === null ? DESKTOP_LYRIC_DEFAULTS.width : Math.round(clamp(width, 360, 1120)),
        opacity: opacity === null ? DESKTOP_LYRIC_DEFAULTS.opacity : Number(clamp(opacity, 0.45, 0.98).toFixed(2)),
        themeMode: source.themeMode === 'night' || source.themeMode === 'daylight'
            ? source.themeMode
            : DESKTOP_LYRIC_DEFAULTS.themeMode,
        showTranslation: typeof source.showTranslation === 'boolean'
            ? source.showTranslation
            : DESKTOP_LYRIC_DEFAULTS.showTranslation,
        alwaysOnTop: typeof source.alwaysOnTop === 'boolean'
            ? source.alwaysOnTop
            : DESKTOP_LYRIC_DEFAULTS.alwaysOnTop,
    };
}

/** 切歌或歌词更新时一次性预处理整轨台词，避免渲染层重复正则解析。 */
export function prepareDesktopLyricTrack(rawLines) {
    const timeline = buildTimeline(Array.isArray(rawLines) ? rawLines : []);
    const cues = timeline.cues.map(({ line }) => {
        const rawText = typeof line.fullText === 'string' ? line.fullText : '';
        const parsed = parseScriptLine(rawText);
        const translation = typeof line.translation === 'string' && line.translation.trim()
            ? line.translation.trim()
            : '';
        return {
            startTime: Number(line.startTime) || 0,
            endTime: Number(line.endTime) || 0,
            rawText,
            translation,
            parsed,
            innerVoice: isInnerVoiceSpeaker(parsed),
        };
    });
    return {
        starts: timeline.starts,
        cues,
    };
}

/** 按防剧透原则选取桌面显示行（最多上句淡出 + 当前焦句，绝不剧透下一句）。 */
export function resolveDesktopLyricDisplay(track, timeSec, options = {}) {
    const cues = Array.isArray(track?.cues) ? track.cues : [];
    const starts = Array.isArray(track?.starts) ? track.starts : [];
    const lineCount = Number(options?.lineCount) === 1 ? 1 : 2;
    if (cues.length === 0 || starts.length === 0) {
        return { status: 'empty', activeIndex: -1, nextStartTime: null, rows: [] };
    }
    const safeTime = Number.isFinite(timeSec) ? timeSec : 0;
    const started = after(starts, safeTime);
    if (started <= 0) {
        return { status: 'waiting', activeIndex: -1, nextStartTime: starts[0] ?? null, rows: [] };
    }
    const activeIndex = started - 1;
    const nextStartTime = activeIndex + 1 < starts.length ? starts[activeIndex + 1] : null;
    const activeCue = cues[activeIndex];
    const activeRow = {
        index: activeIndex,
        state: 'active',
        cue: activeCue,
        collapseSpeaker: false,
    };
    if (lineCount >= 2 && activeIndex > 0) {
        const pastCue = cues[activeIndex - 1];
        const pastRow = {
            index: activeIndex - 1,
            state: 'past',
            cue: pastCue,
            collapseSpeaker: false,
        };
        activeRow.collapseSpeaker = shouldCollapseSpeaker(pastCue.parsed, activeCue.parsed);
        return { status: 'ready', activeIndex, nextStartTime, rows: [pastRow, activeRow] };
    }
    return { status: 'ready', activeIndex, nextStartTime, rows: [activeRow] };
}

/** 复用台本调色板，生成桌面浮签与纯透明两种表面的配色 Token。 */
export function resolveDesktopPalette(isDaylight, themeMode = 'follow', surface = 'transparent', opacity = 0.9) {
    const daylight = themeMode === 'daylight'
        ? true
        : themeMode === 'night'
            ? false
            : Boolean(isDaylight);
    const room = resolveRoomPalette(daylight, null);
    const safeOpacity = Number(clamp(Number(opacity) || 0.9, 0.45, 0.98).toFixed(2));
    const isTransparent = surface === 'transparent';

    if (daylight) {
        return {
            isDaylight: true,
            surface: isTransparent ? 'transparent' : 'card',
            cardBg: isTransparent ? 'transparent' : `rgb(242 237 229 / ${safeOpacity})`,
            cardBorder: isTransparent ? 'transparent' : 'rgb(42 36 32 / 0.14)',
            cardHighlight: isTransparent ? 'transparent' : 'rgb(255 253 248 / 0.72)',
            cardShadow: isTransparent ? 'none' : '0 5px 14px rgb(52 44 36 / 0.16), 0 1px 4px rgb(34 30 34 / 0.08)',
            toolbarBg: 'rgb(247 243 236 / 0.95)',
            toolbarBorder: 'rgb(42 36 32 / 0.12)',
            ink: room.inkCss,
            secondary: room.secondaryCss,
            meta: room.metaCss,
            speaker: room.speakerCss,
            accent: room.accentCss,
            haloInner: room.haloInnerCss,
            haloOuter: room.haloOuterCss,
            waveCore: room.waveCoreCss,
            waveRail: room.waveRailCss,
            textShadow: isTransparent
                ? '0 1px 2px rgb(255 253 248 / 0.96), 0 0 8px rgb(250 246 238 / 0.85), 0 0 16px rgb(242 237 229 / 0.65)'
                : 'none',
            pastOpacity: 0.54,
        };
    }

    return {
        isDaylight: false,
        surface: isTransparent ? 'transparent' : 'card',
        cardBg: isTransparent ? 'transparent' : `rgb(14 16 21 / ${safeOpacity})`,
        cardBorder: isTransparent ? 'transparent' : 'rgb(242 194 130 / 0.16)',
        cardHighlight: isTransparent ? 'transparent' : 'rgb(255 244 230 / 0.08)',
        cardShadow: isTransparent ? 'none' : '0 6px 16px rgb(4 6 10 / 0.42), 0 1px 4px rgb(0 0 0 / 0.28)',
        toolbarBg: 'rgb(18 20 27 / 0.93)',
        toolbarBorder: 'rgb(242 194 130 / 0.18)',
        ink: room.inkCss,
        secondary: room.secondaryCss,
        meta: room.metaCss,
        speaker: room.speakerCss,
        accent: room.accentCss,
        haloInner: room.haloInnerCss,
        haloOuter: room.haloOuterCss,
        waveCore: room.waveCoreCss,
        waveRail: room.waveRailCss,
        textShadow: isTransparent
            ? '0 1px 3px rgb(4 6 10 / 0.92), 0 2px 10px rgb(4 6 10 / 0.72), 0 0 18px rgb(4 6 10 / 0.45)'
            : '0 1px 10px rgb(8 11 16 / 0.75)',
        pastOpacity: 0.52,
    };
}

/** 从播放页歌词时钟与音频时钟采样单曲歌词偏移（秒）。 */
export function computeLyricOffsetSample(lyricTimeSec, playbackTimeSec, maxAbsSec = 60) {
    if (!Number.isFinite(lyricTimeSec) || !Number.isFinite(playbackTimeSec)) return null;
    const diff = lyricTimeSec - playbackTimeSec;
    if (!Number.isFinite(diff) || Math.abs(diff) > maxAbsSec) return null;
    return Number(diff.toFixed(3));
}
