import { expect, it, vi } from 'vitest';
import type { FoliumClientApi, FoliumSourceDef, FoliumSourceExternalStatus } from '@folia/folium';
import activate from '../../sources/fanjiao/client/index';
import type { createFanjiaoPlayer } from '../../sources/fanjiao/client/player';
import { explore, type FormalAction } from './explorer';

// Drive the registered player and its songChanged listener with two overlapping media requests and deferred Web Audio resumes.
vi.mock('hls.js', () => ({ default: class {
    static isSupported = () => true;
    static Events = { ERROR: 'error' };
    audio?: AudioFixture;
    constructor(private readonly config: { startPosition: number }) {}
    on() {}
    loadSource() {}
    attachMedia(audio: AudioFixture) {
        this.audio = audio;
        audio.currentTime = this.config.startPosition;
        audio.attached = true;
    }
    destroy() { if (this.audio) this.audio.attached = false; }
} }));

class AudioFixture extends EventTarget {
    currentTime = 0;
    duration = 120;
    paused = true;
    ended = false;
    attached = false;
    async play() {
        if (this.ended) this.currentTime = 0;
        this.ended = false;
        this.paused = false;
        this.dispatchEvent(new Event('playing'));
    }
    pause() { this.paused = true; }
    load() { this.ended = false; this.currentTime = 0; }
    removeAttribute() {}
}

const noop = () => {};
const song = (id: string) => ({ id, title: id, artists: [], album: { id, name: 'Show' } });
const target = new Uint8Array(1024);
const setup = () => {
    // A resume may request the same episode before the cancelled request returns.
    const tokens = new Map<string, string>();
    const requests: { id: string; resolve: () => void }[] = [];
    let issued = 0;
    const audios: AudioFixture[] = [];
    const contexts = new Set<Context>();
    const resumes: { context: Context; finish: (success: boolean) => void }[] = [];
    let connected = 0;
    let analysers = 0;
    class Context extends EventTarget {
        state: AudioContextState = 'running';
        constructor() { super(); contexts.add(this); }
        createAnalyser() {
            return {
                frequencyBinCount: 1024, getByteFrequencyData: noop,
                connect: () => { ++analysers; }, disconnect: () => { --analysers; },
            };
        }
        createMediaElementSource() {
            return { connect: () => { ++connected; }, disconnect: () => { --connected; } };
        }
        async close() { this.state = 'closed'; contexts.delete(this); }
        resume() {
            return new Promise<void>((resolve, reject) => resumes.push({
                context: this,
                finish: success => {
                    if (!success) return reject(new Error('resume failed'));
                    if (this.state !== 'closed') {
                        this.state = 'running';
                        this.dispatchEvent(new Event('statechange'));
                    }
                    resolve();
                },
            }));
        }
    }
    vi.stubGlobal('AudioContext', Context);
    vi.stubGlobal('Audio', class extends AudioFixture {
        constructor() { super(); audios.push(this); }
    });
    let player!: ReturnType<typeof createFanjiaoPlayer>;
    let changed!: (event: { song: { id: string; source: string } }) => void;
    const dispose = activate({
        host: { folium: { major: 2, minor: 5 } },
        registries: {
            settingsSections: { register: () => ({ settings: { get: () => ({ autoResume: false }) }, unregister: noop }) },
            commands: { register: () => ({ unregister: noop }) },
        },
        log: { warn: noop }, i18n: { key: (i18nKey: string) => ({ i18nKey }), text: (key: string) => key },
        storage: { get: async () => undefined, set: async () => {} },
        events: { on: (_name: string, listener: typeof changed) => { changed = listener; return noop; } },
        sources: {
            error: (code: string) => Object.assign(new Error(code), { code }),
            register: (def: FoliumSourceDef) => {
                player = def.capabilities['playback.external@1'] as typeof player;
                return { id: 'fanjiao', unregister: noop, changed: noop };
            },
        },
        rpc: { call: async (_channel: string, operation: string, params: { id: string; token: string }) => {
            if (operation === 'status') return { ok: true, data: { configured: true } };
            if (operation === 'audioSource') {
                await new Promise<void>(resolve => requests.push({ id: params.id, resolve }));
                const token = String(++issued);
                tokens.set(token, params.id);
                return { ok: true, data: { token, url: 'local' } };
            }
            if (operation === 'hasAudio') return { ok: true, data: tokens.has(params.token) };
            if (operation === 'closeAudio') tokens.delete(params.token);
            return { ok: true, data: null };
        } },
    } as unknown as FoliumClientApi);
    let other = false;
    return {
        player, dispose, requests, resumes, contexts, tokens, audios,
        nodes: () => ({ connected, analysers }),
        wanted: '', status: 'idle', mediaId: '', detached: false, expectedStart: 12, positionMs: 0,
        leave: () => {
            other = !other;
            changed({ song: { id: other ? 'x' : 'y', source: 'other' } });
        },
        deliver: (index: number) => { requests.splice(index, 1)[0].resolve(); },
    };
};
type System = ReturnType<typeof setup>;

// Drain the player's promise chain without advancing its timeout or answering outstanding requests.
const settle = async (system: System) => {
    await new Promise<void>(resolve => setImmediate(resolve));
    const status: FoliumSourceExternalStatus | null = await system.player.getStatus().catch((error: unknown) => {
        if (error instanceof Error && error.message === 'network') return null;
        throw error;
    });
    system.mediaId = status?.mediaId ?? '';
    system.positionMs = status?.positionMs ?? 0;
    system.status = !status ? 'failed' : status.starting ? 'starting' : status.isPlaying ? 'playing'
        : status.ended ? 'ended' : status.mediaId ? 'paused' : 'idle';
};

const actions = (system: System) => {
    const next: FormalAction<System>[] = [];
    const add = (label: string, run: () => void) => next.push({ label, run: async () => { run(); await settle(system); } });
    const { player, requests, resumes, contexts, wanted } = system;
    requests.forEach(({ id }, index) => add(`audioSource ${id} ${index}`, () => system.deliver(index)));
    resumes.forEach((_, index) => {
        for (const success of [true, false]) {
            add(`resume ${index} ${success ? 'resolved' : 'rejected'}`, () => resumes.splice(index, 1)[0].finish(success));
        }
    });
    if (vi.getTimerCount()) add('timeout', () => vi.advanceTimersByTime(2500));
    const id = wanted === 'a' ? 'b' : 'a';
    if (requests.length < 2) add(`play ${id}`, () => {
        system.wanted = id;
        system.detached = false;
        system.expectedStart = 12;
        void player.play(song(id), 12);
    });
    if (!wanted) return next;
    if (system.status === 'playing') add('ended', () => {
        const audio = system.audios.at(-1)!;
        audio.currentTime = audio.duration;
        audio.paused = true;
        audio.ended = true;
        audio.dispatchEvent(new Event('ended'));
        system.expectedStart = 0;
    });
    add('pause', () => {
        if (system.status === 'ended' || (system.status === 'starting' && !system.tokens.size)) system.detached = true;
        void player.pause();
    });
    const [context] = contexts;
    // Pausing during recovery and resuming after timeout can leave an earlier browser promise unsettled.
    const startsRecovery = system.status === 'paused' && context?.state === 'suspended' && !vi.getTimerCount();
    const needsRequest = system.detached || system.status === 'failed';
    if ((!startsRecovery || resumes.length < 2) && (!needsRequest || requests.length < 2)) {
        add('resume()', () => { system.detached = false; void player.resume(); });
    }
    add('songChanged', () => { system.wanted = ''; system.detached = false; system.leave(); });
    add('dispose', () => { system.wanted = ''; system.detached = false; player.dispose(); });
    if (context?.state === 'running' && resumes.length < 2 && system.tokens.size) {
        add('suspended', () => { context.state = 'suspended'; context.dispatchEvent(new Event('statechange')); });
    }
    return next;
};

const observe = (system: System) => ({
    wanted: system.wanted, status: system.status, mediaId: system.mediaId,
    detached: system.detached, expectedStart: system.expectedStart, positionMs: system.positionMs,
    requests: system.requests.map(request => request.id), tokens: [...system.tokens.values()], ...system.nodes(),
    contexts: [...system.contexts].map(context => context.state),
    resumes: system.resumes.map(({ context }) => context.state), timers: vi.getTimerCount(),
    attached: system.audios.filter(audio => audio.attached).length,
    sounding: system.audios.filter(audio => !audio.paused).length,
    spectrum: system.player.readFrequencyData(target),
});

it('releases cancelled media and bounds audio graph recovery across late completions', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
        const result = await explore({
            name: 'fanjiaoPlayerAudioGraph', setup, actions, observe, maxDepth: 24,
            teardown: system => { system.dispose(); vi.clearAllTimers(); vi.unstubAllGlobals(); },
            invariants: {
                '只有当前会话持有媒体': state => state.tokens.some(id => id !== state.wanted)
                    || state.attached !== state.tokens.length || state.connected !== state.attached ? '旧令牌或节点未释放' : null,
                '音频图随会话释放': state => state.contexts.length > 1 || state.analysers !== state.contexts.length
                    || ((!state.wanted || state.detached || state.status === 'failed') && (state.contexts.length || state.timers || state.attached || state.sounding))
                    ? '残留音频图、音轨或计时器' : null,
                '暂停释放后保留分集与恢复点': state => state.detached && (state.status !== 'paused'
                    || state.positionMs !== state.expectedStart * 1000) ? '暂停后分集或起点丢失' : null,
                '恢复位置正确': state => state.status === 'playing' && state.positionMs !== state.expectedStart * 1000
                    ? '起播取消后应保留起点，播完后应从头播放' : null,
                '仅正在播放的音轨有频谱': state => state.spectrum !== (state.status === 'playing')
                    || (state.spectrum && (state.sounding !== 1 || state.contexts[0] !== 'running')) ? '频谱与声音不一致' : null,
                '只有当前请求可以起播': state => state.status !== 'failed' && state.mediaId !== state.wanted ? '起播被旧请求覆盖' : null,
            },
            transitions: {
                '超时结束等待': (before, label, after) => label === 'timeout' && before.status === 'starting'
                    && after.status !== 'failed' ? '挂起的音频图未报错' : null,
                '切走后静音': (_before, label, after) => (label === 'songChanged' || label === 'dispose')
                    && after.status !== 'idle' ? '切走未生效' : null,
                '恢复释放的分集必须重开媒体': (before, label, after) => label === 'resume()' && before.detached
                    && (after.requests.length !== before.requests.length + 1 || after.requests.at(-1) !== before.wanted
                        || after.status !== 'starting') ? '没有重新请求原分集' : null,
                '只有最新请求返回才能起播': (before, label, after) => {
                    if (before.status !== 'starting' || before.attached || !label.startsWith('audioSource ')) return null;
                    const current = label === `audioSource ${before.wanted} ${before.requests.length - 1}`;
                    return after.status === (current ? 'playing' : 'starting') ? null : '旧请求抢先起播或新请求没有生效';
                },
            },
            eventually: {
                '媒体返回后无需等待音频图永久挂起的 Promise': {
                    drive: async system => {
                        while (system.requests.length) system.deliver(0);
                        await settle(system);
                        vi.advanceTimersByTime(2500);
                        await settle(system);
                    },
                    holds: state => state.status === 'starting' || state.timers || state.requests.length
                        || ((!state.wanted || state.detached) && (state.tokens.length || state.contexts.length || state.sounding || state.spectrum))
                        ? '仍有等待或已离开的音轨重新起播' : null,
                },
            },
        });
        expect(result.exhausted).toBe(true);
    } finally {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    }
}, 60_000);
