import type { FoliumSourceCollection, FoliumSourceLyricsResult } from '@folia/folium';
import type { FanjiaoHistorySyncPayload } from './historySyncCodec';

// 饭角跨进程只传目录 DTO、字幕原文和本地媒体会话；不传上游媒体授权。
export interface FanjiaoAlbum {
    id: string;
    name: string;
    coverUrl: string;
    coverVariants?: FoliumSourceCollection['coverVariants'];
    description: string;
    author: string;
    publisher: string;
    publisherId?: string;
    playCount?: number;
}

export interface FanjiaoStudio {
    id: string;
    name: string;
    coverUrl: string;
    description: string;
    albumCount?: number;
}

export interface FanjiaoEpisode {
    id: string;
    albumId: string;
    name: string;
    durationMs: number;
    albumName: string;
    coverUrl: string;
    author: string;
    isPositive?: 1 | 2 | null;
    playCount?: number;
}

/** A named playlist of albums, shown as a native playlist card rather than an episode list. */
export interface FanjiaoPlaylist {
    kind: 'playlist';
    id: string;
    name: string;
    coverUrl: string;
    coverVariants?: FanjiaoAlbum['coverVariants'];
    playlistContents: 'albums';
}

export type FanjiaoRecommendation = FanjiaoAlbum | FanjiaoPlaylist;

export interface FanjiaoPage<T> {
    items: T[];
    total?: number;
    hasMore: boolean;
    nextOffset: number;
}

export interface S3Config {
    endpoint: string;
    bucket: string;
    region?: string;
    prefix?: string;
    addressStyle?: 'auto' | 'path' | 'virtual-hosted';
}

export type FanjiaoParams = {
    authorize?: boolean;
    config?: S3Config;
    payload?: FanjiaoHistorySyncPayload;
    lastEtag?: string;
    expectedEtag?: string | null;
    id?: string;
    limit?: number;
    offset?: number;
    query?: string;
    quality?: string;
    token?: string;
};

export interface FanjiaoResponses {
    commitHistorySnapshot: null;
    s3SyncConfirm: null;
    s3SyncTest: null;
    s3SyncPull: { status: 'not-modified' } | { status: 'empty'; etag: null }
        | { status: 'ok'; payload: FanjiaoHistorySyncPayload; etag: string | null };
    s3SyncPush: { status: 'conflict' } | { status: 'ok'; etag: string | null };
    status: { configured: boolean };
    recommendations: FanjiaoRecommendation[];
    searchAlbums: FanjiaoPage<FanjiaoAlbum>;
    playlistAlbums: FanjiaoPage<FanjiaoAlbum>;
    album: FanjiaoAlbum;
    studio: FanjiaoStudio | null;
    studioAlbums: FanjiaoPage<FanjiaoAlbum>;
    episodes: FanjiaoEpisode[];
    episode: FanjiaoEpisode;
    lyrics: FoliumSourceLyricsResult | null;
    audioSource: { url: string; token: string };
    hasAudio: boolean;
    closeAudio: null;
}

export type HistorySyncError = 's3Missing' | 's3Unconfirmed' | 's3Invalid' | 's3Signature' | 's3BucketMissing' | 's3Redirect'
    | 's3Unauthorized' | 's3Forbidden' | 's3Conflict' | 's3Failed' | 'historyInvalid' | 'historyTooLarge';

export type FanjiaoRpcResponse<T> = { ok: true; data: T }
    | { ok: false; code: 'history-sync'; reason: HistorySyncError }
    | { ok: false; code: 'not-configured' | 'not-playable' | 'network' | 'invalid'; message?: string };
export type FanjiaoRequest = <K extends keyof FanjiaoResponses>(operation: K, params?: FanjiaoParams) => Promise<FanjiaoResponses[K]>;

export type EntryRank = [number, number, number, number, number, number, string];

export const FANJIAO_ID = /^[1-9]\d{0,14}$/;

export interface FanjiaoHistoryEntry {
    inherited?: Partial<Record<'studio' | 'coverUrl', EntryRank>>;
    id: string;
    albumId: string;
    title: string;
    albumTitle: string;
    coverUrl?: string;
    position: number;
    duration: number;
    listenedAt: number;
    completed: boolean;
    studio?: string;
    updatedAt?: number;
    deviceId?: string;
    deviceName?: string;
    deletedAt?: number;
}

export interface FanjiaoAlbumMeta {
    inherited?: Partial<Record<'studio' | 'coverUrl' | 'square' | 'portrait' | 'landscape', number>>;
    id: string;
    name: string;
    studio?: string;
    coverUrl?: string;
    coverVariants?: FanjiaoAlbum['coverVariants'];
    updatedAt?: number;
}
