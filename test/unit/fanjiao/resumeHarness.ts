import { vi } from 'vitest';
import type { FoliumClientApi, FoliumSong, FoliumSourceDef, FoliumSourceExternalPlayback, FoliumSourceTimeline } from '@folia/folium';
import type { FanjiaoHistoryEntry } from '../../../sources/fanjiao/contracts';

// 真正的模组、历史和播放器。只把宿主的目录请求和 beforePlay 停在可控的两个等待点。
vi.mock('hls.js', () => ({ default: class {
    static isSupported = () => true;
    static Events = { ERROR: 'error' };
    constructor(private readonly config: { startPosition: number }) {}
    on() {}
    loadSource() {}
    destroy() {}
    attachMedia(audio: { currentTime: number }) { audio.currentTime = this.config.startPosition; }
} }));

class AudioFixture extends EventTarget {
    currentTime = 0;
    duration = 120;
    paused = true;
    async play() {
        this.paused = false;
        this.dispatchEvent(new Event('playing'));
    }
    pause() { this.paused = true; }
    load() {}
    removeAttribute() {}
}

const settle = () => new Promise<void>(resolve => setImmediate(resolve));
const noop = () => {};
const song = (id: string) => ({ id, title: id, artist: '', album: 'Show', source: 'fanjiao', ref: id });

export const resumeHarness = (activate: (folium: FoliumClientApi) => () => void) => {
    const entries: FanjiaoHistoryEntry[] = ['a', 'b'].map(id => ({
        id, title: id, albumId: id, albumTitle: 'Show', position: 30, duration: 120, completed: false, listenedAt: 1,
    }));
    const data = new Map<string, unknown>([['episodeHistory', entries]]);
    const loads = new Map<string, () => void>();
    const hooks = new Map<string, () => void>();
    const calls: string[] = [];
    const starts: { id: string; position: number }[] = [];
    const toasts: string[] = [];
    let queue = [song('other'), song('manual')];
    let version = 'initial';
    let timeline!: FoliumSourceTimeline;
    let player!: FoliumSourceExternalPlayback;
    let changed!: (event: { song: FoliumSong }) => void;
    const audios: AudioFixture[] = [];
    vi.stubGlobal('Audio', class extends AudioFixture {
        constructor() { super(); audios.push(this); }
    });
    const dispose = activate({
        host: { folium: { major: 2, minor: 3 } },
        registries: {
            settingsSections: { register: () => ({ settings: { get: () => ({}) }, unregister: noop }) },
            commands: { register: () => ({ unregister: noop }) },
        },
        log: console, ui: { toast: (message: string) => toasts.push(message) },
        i18n: { key: (i18nKey: string) => ({ i18nKey }), text: (key: string) => key },
        storage: {
            get: async (key: string) => structuredClone(data.get(key)),
            set: async (key: string, value: unknown) => { data.set(key, structuredClone(value)); },
        },
        rpc: { call: async () => ({ ok: true, data: { configured: true, url: 'local', token: 'test' } }) },
        events: { on: (_name: string, listener: typeof changed) => { changed = listener; return noop; } },
        sources: { register: (def: FoliumSourceDef) => {
            const history = def.capabilities['timeline@1'];
            const external = def.capabilities['playback.external@1'];
            if (!history || !external) throw new Error('Missing history or player');
            timeline = history;
            player = external;
            return { id: 'fanjiao', unregister: noop, changed: noop };
        } },
        omni: {
            resolveCollection: async (target: { id: string }) => target,
            getTracks: async ({ id }: { id: string }) => {
                await new Promise<void>(resolve => loads.set(id, resolve));
                return { items: [song(id)], nextCursor: null };
            },
        },
        playback: {
            getState: () => ({ song: queue[0] }),
            getQueue: () => ({ version, length: queue.length, items: queue.map((item, index) => ({ index, song: item })) }),
            playSongWithQueue: async ({ id }: { id: string }, options: { expectedVersion: string; startAtSec: number }) => {
                calls.push(id);
                if (version !== options.expectedVersion) return false;
                await new Promise<void>(resolve => hooks.set(id, resolve));
                if (version !== options.expectedVersion) return false;
                queue = [song(id)];
                version = id;
                changed({ song: song(id) });
                await player.play({ id, title: id, artists: [], album: { id, name: 'Show' } }, options.startAtSec);
                const audio = audios[audios.length - 1];
                starts.push({ id, position: audio.currentTime });
                audio.currentTime += 7;
                await player.pause();
                return true;
            },
        },
    } as unknown as FoliumClientApi);
    const release = async (pending: Map<string, () => void>, id: string) => {
        const resume = pending.get(id);
        if (!resume) throw new Error(`No pending request for ${id}`);
        pending.delete(id);
        resume();
        await settle();
    };
    return {
        calls, starts, toasts, loads, hooks,
        click: async (id: string) => { void timeline.onOpenItem?.(`episode:${id}`); await settle(); },
        edit: async (id: string, action: string) => { await timeline.onItemAction?.(`episode:${id}`, action); },
        loaded: (id: string) => release(loads, id),
        allow: (id: string) => release(hooks, id),
        manual: () => changed({ song: song('manual') }),
        metadata: () => changed({ song: { ...queue[0], title: 'New title' } }),
        replace: () => { version = 'external'; queue = [song('external')]; },
        saved: (id: string) => (data.get('episodeHistory') as FanjiaoHistoryEntry[]).find(entry => entry.id === id && entry.deletedAt === undefined),
        dispose: () => {
            dispose();
            vi.unstubAllGlobals();
        },
    };
};
