import type { FanjiaoAlbum, FanjiaoEpisode, FanjiaoStudio } from '../contracts';
import { FANJIAO_ID } from '../contracts';
import { number, text, type FanjiaoRecord } from './normalize';

// sources/fanjiao/main/catalog.ts
// 饭角目录 DTO 白名单；不把播放授权、上游媒体 URL 或账号字段带过 RPC。

function optionalId(value: unknown): string | undefined {
    const id = typeof value === 'string' ? value
        : typeof value === 'number' && Number.isSafeInteger(value) ? String(value) : '';
    return FANJIAO_ID.test(id) ? id : undefined;
}

export function requireId(value: unknown): string {
    const id = optionalId(value);
    if (!id) throw new Error('Invalid Fanjiao media ID');
    return id;
}

const cover = (value: unknown): string => {
    if (typeof value !== 'string') return '';
    try {
        const url = new URL(value);
        return url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
    } catch { return ''; }
};

const count = (value: unknown): number | undefined => (
    typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined
);

const STUDIO_AVATAR_DOMAINS = ['rela.me', 'fanjiao.co', 'fanjiao.cn'];

function studioAvatar(value: unknown): string {
    if (typeof value !== 'string') return '';
    try {
        const url = new URL(value);
        if (url.username || url.password) return '';
        if (url.protocol === 'https:') return url.href;
        if (url.protocol !== 'http:' || !STUDIO_AVATAR_DOMAINS.some(domain => (
            url.hostname === domain || url.hostname.endsWith(`.${domain}`)
        ))) return '';
        url.protocol = 'https:';
        return url.href;
    } catch { return ''; }
}

export function studioDto(raw: FanjiaoRecord): FanjiaoStudio | null {
    const id = optionalId(raw.up_id);
    const name = text(raw.name).trim();
    if (!id || !name) return null;
    return { id, name, coverUrl: studioAvatar(raw.avatar), description: text(raw.description), albumCount: count(raw.up_album_total) };
}

export function albumDto(raw: FanjiaoRecord): FanjiaoAlbum {
    const square = cover(raw.square);
    const portrait = cover(raw.cover);
    const landscape = cover(raw.horizontal);
    const publisherId = optionalId(raw.up_id);
    return { id: requireId(raw.album_id), name: text(raw.name || raw.title),
        coverUrl: square || portrait || cover(raw.cover_url) || landscape,
        ...(square || portrait || landscape ? {
            coverVariants: { square: square || undefined, portrait: portrait || undefined, landscape: landscape || undefined },
        } : {}),
        description: text(raw.description),
        author: text(raw.author_name), publisher: text(raw.up_name),
        ...(publisherId ? { publisherId } : {}),
        playCount: count(raw.play),
    };
}

export function episodeDto(raw: FanjiaoRecord, album?: FanjiaoAlbum): FanjiaoEpisode {
    const positive = raw.is_positive;
    return { id: requireId(raw.audio_id), albumId: requireId(raw.album_id || album?.id),
        isPositive: positive === 1 || positive === 2 ? positive : null,
        playCount: count(raw.play),
        name: text(raw.name), durationMs: Math.max(0, number(raw.duration)) * 1000,
        albumName: album?.name || text(raw.album_name), coverUrl: album?.coverUrl || cover(raw.cover),
        author: album?.author || text(raw.author_name),
    };
}

// 元数据标记不代表媒体访问结果；这里只检查能否发起 VOD 解析，实际可播性由上游请求确认。
export function hasEpisodeMediaAuthorization(raw: FanjiaoRecord): boolean {
    const auth = raw.play_auth;
    const source = raw.encrypt_src;
    return typeof auth === 'string' && auth.trim().length > 0
        && typeof source === 'string' && source.trim().length > 0;
}
