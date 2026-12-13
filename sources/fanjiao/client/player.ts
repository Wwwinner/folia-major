import Hls from 'hls.js';
import type { FoliumClientApi, FoliumSourceExternalPlayback, FoliumSourceSong } from '@folia/folium';
import type { FanjiaoRequest } from '../contracts';
import { formatHistoryTime, resumePositionOf } from './history';
import type { FanjiaoHistory } from './history';

// HLS 只读取模组短期媒体地址；Folia 通过 external 路由驱动同一个音轨及播放时钟。
interface Session {
    song: FoliumSourceSong;
    startSec: number;
    startedAt: number;
    sessionEpoch: number;
    audio: HTMLAudioElement;
    events: AbortController;
    token?: string;
    hls?: Hls;
    wantsPlay: boolean;
    waiting: boolean;
    played: boolean;
    dirty: boolean;
    lastSave: number;
    nearEndSaved: boolean;
    failure?: Error;
    positionAfterFailure?: number;
}

export function createFanjiaoPlayer(
    folium: FoliumClientApi,
    request: FanjiaoRequest,
    history: FanjiaoHistory,
    autoResume = () => true,
) {
    let session: Session | undefined;
    let pendingResume: { id: string; epoch: number } | undefined;
    let volume = 1;

    const durationOf = (current: Session) => Number.isFinite(current.audio.duration)
        ? current.audio.duration : (current.song.durationMs ?? 0) / 1000;
    const nearEnd = (position: number, duration: number) => duration > 30 && position >= duration - 10;
    const checkpoint = (current: Session, ended = false) => {
        if (current.played && !current.failure && (current.dirty || ended)) {
            const position = current.audio.currentTime;
            const duration = durationOf(current);
            current.dirty = false;
            current.lastSave = Date.now();
            current.nearEndSaved = nearEnd(position, duration);
            history.record(current.song, position, duration,
                ended || (position > 0 && current.audio.ended) || current.nearEndSaved, current.startedAt, current.sessionEpoch);
        }
    };
    const close = (token: string) => {
        void request('closeAudio', { token }).catch((error: unknown) => folium.log.warn('[Fanjiao] Could not close media session', error));
    };
    const releaseMedia = (current: Session) => {
        if (current.events.signal.aborted) return;
        current.events.abort();
        current.audio.pause();
        current.hls?.destroy();
        current.audio.removeAttribute('src');
        current.audio.load();
        if (current.token) close(current.token);
        current.token = undefined;
        current.hls = undefined;
    };
    const failSession = (current: Session, error: Error) => {
        if (session !== current || current.failure) return;
        checkpoint(current);
        current.positionAfterFailure = current.played ? current.audio.currentTime : current.startSec;
        current.failure = error;
        releaseMedia(current);
    };
    const playbackFailure = () => folium.sources.error('network', folium.i18n.text('playbackFailed'));
    const dispose = () => {
        const current = session;
        if (!current) return;
        session = undefined;
        checkpoint(current);
        releaseMedia(current);
    };
    const begin = async (current: Session) => {
        if (!current.wantsPlay || !current.token || !current.audio.paused) return;
        current.waiting = true;
        await current.audio.play().catch(() => {
            if (session === current && current.wantsPlay) throw current.failure ?? playbackFailure();
        });
    };
    const player = {
        dispose,
        setPendingResume(resume: typeof pendingResume) {
            pendingResume = resume;
        },
        async play(song, startSec, allowAutoResume = true) {
            dispose();
            if (!Hls.isSupported()) throw folium.sources.error('unavailable', folium.i18n.text('unsupportedPlayback'));
            const events = new AbortController();
            const options = { signal: events.signal };
            const resume = pendingResume?.id === song.id ? pendingResume : undefined;
            const editedWhileStarting = resume && history.currentEpoch() > resume.epoch;
            const current: Session = {
                song, startSec: Math.max(0, startSec), startedAt: Date.now(), sessionEpoch: history.beginSession(),
                audio: new Audio(), events,
                wantsPlay: true, waiting: true, played: false, dirty: false, lastSave: 0, nearEndSaved: false,
            };
            session = current;
            try {
                let resumed = false;
                // An edit queued during beforePlay must settle before the old offset can reach HLS.
                if (editedWhileStarting) {
                    const latest = await history.getEntry(song.id);
                    if (session !== current) return;
                    if (history.hasManualEditAfter(song.id, resume.epoch)) {
                        current.startSec = latest ? resumePositionOf(latest) : 0;
                        if (!latest) current.sessionEpoch = resume.epoch;
                    }
                }
                if (!resume && startSec <= 0 && allowAutoResume && autoResume()) {
                    const saved = await history.getEntry(song.id).catch((error: unknown) => {
                        folium.log.warn('[Fanjiao] Could not read saved playback position', error);
                        return undefined;
                    });
                    if (session !== current) return;
                    if (saved && !saved.completed && saved.position >= 5
                        && (saved.duration <= 0 || saved.position < saved.duration - 10)) {
                        current.startSec = saved.position;
                        resumed = true;
                    }
                }
                const source = await request('audioSource', { id: song.id });
                if (session !== current) {
                    close(source.token);
                    return;
                }
                current.token = source.token;
                const { audio } = current;
                audio.volume = volume;
                audio.addEventListener('playing', () => {
                    if (resumed && !current.played) {
                        folium.ui.toast(folium.i18n.text('autoResumedAt', { time: formatHistoryTime(current.startSec) }), { type: 'info' });
                    }
                    current.played = true;
                    current.dirty = true;
                    current.waiting = false;
                }, options);
                audio.addEventListener('waiting', () => { current.waiting = true; }, options);
                audio.addEventListener('timeupdate', () => {
                    if (!audio.paused) current.dirty = true;
                    if (!audio.paused && (Date.now() - current.lastSave >= 5000
                        || (!current.nearEndSaved && nearEnd(audio.currentTime, durationOf(current))))) checkpoint(current);
                }, options);
                audio.addEventListener('seeked', () => { current.dirty = true; checkpoint(current); }, options);
                audio.addEventListener('ended', () => { current.dirty = true; checkpoint(current, true); }, options);
                audio.addEventListener('error', () => failSession(current, playbackFailure()), options);
                const hls = new Hls({
                    enableWorker: false,
                    startPosition: current.startSec,
                    maxBufferLength: 60,
                    maxMaxBufferLength: 120,
                    fragLoadPolicy: { default: {
                        maxTimeToFirstByteMs: 65_000, maxLoadTimeMs: 65_000, timeoutRetry: null, errorRetry: null,
                    } },
                });
                current.hls = hls;
                hls.on(Hls.Events.ERROR, (_event, detail) => {
                    if (detail.fatal) failSession(current, playbackFailure());
                });
                hls.loadSource(source.url);
                hls.attachMedia(audio);
                await begin(current);
                if (current.failure) throw current.failure;
            } catch (error) {
                if (session !== current) return;
                failSession(current, error instanceof Error ? error : playbackFailure());
                throw error;
            }
        },
        pause() {
            if (session) {
                session.wantsPlay = false;
                session.audio.pause();
                checkpoint(session);
            }
            return Promise.resolve();
        },
        async resume() {
            const current = session;
            if (!current || !current.audio.paused) return;
            current.wantsPlay = true;
            current.startedAt = Date.now();
            current.sessionEpoch = history.beginSession();
            if (!current.token) {
                if (current.positionAfterFailure !== undefined) await player.play(current.song, current.positionAfterFailure, false);
                return;
            }
            const stillResuming = () => session === current && current.wantsPlay;
            const alive = await request('hasAudio', { token: current.token });
            if (!stillResuming()) return;
            if (!alive || current.failure) {
                await player.play(current.song, current.positionAfterFailure ?? current.audio.currentTime, false);
                return;
            }
            await begin(current);
        },
        seek(seconds) {
            if (session) {
                const duration = durationOf(session);
                const position = Math.max(0, duration > 0 ? Math.min(seconds, duration) : seconds);
                if (session.failure) session.positionAfterFailure = position;
                if (!session.failure) {
                    session.audio.currentTime = position;
                    session.startedAt = Date.now();
                    session.sessionEpoch = history.beginSession();
                    session.dirty = true;
                    if (position === 0) checkpoint(session);
                }
            }
            return Promise.resolve();
        },
        setVolume(level) {
            volume = level;
            if (session) session.audio.volume = level;
            return Promise.resolve();
        },
        getStatus() {
            if (!session) return Promise.resolve({ mediaId: '', isPlaying: false, positionMs: 0, durationMs: 0, ended: false });
            if (session.failure) return Promise.reject(session.failure);
            const { audio, song, waiting, wantsPlay } = session;
            return Promise.resolve({
                mediaId: song.id,
                isPlaying: !audio.paused && !audio.ended && !waiting,
                positionMs: audio.currentTime * 1000,
                durationMs: durationOf(session) * 1000,
                ended: audio.ended,
                seeking: audio.seeking,
                starting: wantsPlay && waiting && !audio.ended,
            });
        },
        isStatusForSong: (song, status) => song.id === status.mediaId,
    } satisfies FoliumSourceExternalPlayback & { dispose: () => void; setPendingResume: (resume: typeof pendingResume) => void };
    return player;
}
