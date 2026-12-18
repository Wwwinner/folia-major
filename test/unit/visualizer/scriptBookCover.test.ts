// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import {
    createBookSynopsisLoader,
    mountScriptBookCover,
    normalizeSynopsisParagraphs,
    resolveBookFrameAssetUrl,
    resolveBookFrameVariantUrl,
} from '../../../dev/folium/libretto/scriptBookCover.mjs';
import { scriptStyles } from '../../../dev/folium/libretto/scriptStyles.mjs';

// 校验「台本」精装书封的剧情简介解析、曲目匹配与 folium.omni 缓存加载。

describe('normalizeSynopsisParagraphs', () => {
    it('normalizes line breaks, strips simple HTML tags, and drops empty lines', () => {
        const input = '  第一段剧情简介。<br/><p>第二段简介。\r\n\r\n   </p>\n  第三段 <b>补充</b>。 ';
        expect(normalizeSynopsisParagraphs(input)).toEqual([
            '第一段剧情简介。',
            '第二段简介。',
            '第三段 补充。',
        ]);
    });

    it('returns empty array for null, undefined, or whitespace-only strings', () => {
        expect(normalizeSynopsisParagraphs(null)).toEqual([]);
        expect(normalizeSynopsisParagraphs(undefined)).toEqual([]);
        expect(normalizeSynopsisParagraphs('   \n\t  ')).toEqual([]);
    });
});

describe('open script book', () => {
    const contextSong = {
        id: null,
        source: null,
        title: ' 第01集 ',
        artist: '一季轻甜',
        album: '蝴蝶光晕',
        ref: null,
    };
    const playbackSong = { ...contextSong, id: 'ep1', source: 'fanjiao', title: '第01集', ref: 'ref-1' };

    function mountPlaybackBook(
        getState: () => { song: typeof playbackSong } | null,
        { song = contextSong, isFallback = false, work = '蝴蝶光晕', episode = '第01集', interactive = true,
            openCollection = undefined as ((collection: { source: string; kind: 'artist'; id: string; name: string }) => boolean) | undefined } = {},
    ) {
        const root = document.createElement('div');
        const poster = document.createElement('div');
        const coverFrame = document.createElement('div');
        poster.append(coverFrame);
        root.append(poster);
        document.body.append(root);

        const getAlbum = vi.fn().mockResolvedValue({ source: 'fanjiao', id: '1001', publisher: null });
        const resolveCollection = vi.fn().mockResolvedValue({ description: '第一段剧情简介。<br>第二段剧情简介。', publisher: null });
        const controller = new AbortController();
        const instance = mountScriptBookCover({
            folium: {
                i18n: { text: (key: string, params?: { name: string }) => params ? `${key}: ${params.name}` : key },
                omni: { getAlbum, resolveCollection },
                playback: { getState },
                ui: { openCollection },
            },
            root,
            poster,
            coverFrame,
            cover: { mount: () => false, unmount: () => {} },
            mountCoverLight: () => ({ destroy: () => {} }),
            trackMeta: { isFallback, work, episode },
            song,
            interactive,
            signal: controller.signal,
            isEditing: () => false,
            onOpenChange: () => {},
        });

        onTestFinished(() => {
            controller.abort();
            instance.destroy();
            root.remove();
        });

        return { instance, coverFrame, getAlbum, resolveCollection };
    }

    it('limits the actionable hit area to the work studio name', () => {
        expect(scriptStyles).not.toMatch(/\.libretto-book-back\s*\{[^}]*cursor:\s*pointer;/);
        expect(scriptStyles).toMatch(/\.libretto-stage\[data-book-cover\] \.libretto-poster\[data-book-open\] \.libretto-book-back\s*\{[^}]*pointer-events:\s*auto;/);
        expect(scriptStyles).toMatch(/\.libretto-stage\[data-book-cover\] \.libretto-book-endpaper-inner\s*\{[^}]*pointer-events:\s*none;/);
        expect(scriptStyles).toMatch(/\.libretto-poster\[data-book-open\] \.libretto-book-exlibris-publisher\.is-actionable\s*\{[^}]*pointer-events:\s*auto;/);
        expect(scriptStyles).toMatch(/\.libretto-book-exlibris-publisher\.is-actionable\s*\{[^}]*width:\s*fit-content;[^}]*cursor:\s*pointer;/);
    });

    it('frames the title page and allows long titles to wrap across three lines', () => {
        expect(scriptStyles).not.toMatch(/\.libretto-book-exlibris-(thumb|ep)\b/);
        expect(scriptStyles).toMatch(/\.libretto-book-endpaper-inner\s*\{[^}]*width: 100%;[^}]*height: 100%;[^}]*border: 1px solid rgb\(224 196 154 \/ \.15\);/);
        expect(scriptStyles).toMatch(/\.libretto-book-exlibris-title\s*\{[^}]*-webkit-line-clamp: 3;[^}]*overflow-wrap: anywhere;/);
    });

    it('omits the work separator and author styles from the masthead', () => {
        expect(scriptStyles).not.toMatch(/\.libretto-meta-(author|work-sep)\b/);
    });

    it('styles the synopsis with a thin scrollbar in both themes', () => {
        expect(scriptStyles).toMatch(/\.libretto-stage\[data-book-cover\] \.libretto-book-body\s*\{[^}]*padding-right: 10px;[^}]*scrollbar-width: thin;[^}]*scrollbar-color: rgb\(224 196 154 \/ \.24\) transparent;/);
        expect(scriptStyles).toMatch(/\.libretto-book-body::-webkit-scrollbar\s*\{\s*width: 4px;/);
        expect(scriptStyles).toMatch(/\.libretto-book-body::-webkit-scrollbar-track\s*\{\s*background: transparent;/);
        expect(scriptStyles).toMatch(/\.libretto-book-body::-webkit-scrollbar-thumb\s*\{\s*background: rgb\(224 196 154 \/ \.24\);\s*border-radius: 999px;/);
        expect(scriptStyles).toMatch(/\.libretto-book-body::-webkit-scrollbar-thumb:hover\s*\{\s*background: rgb\(224 196 154 \/ \.42\);/);
        expect(scriptStyles).toMatch(/\[data-window-daylight\] \.libretto-book-body\s*\{\s*scrollbar-color: rgb\(92 74 52 \/ \.24\) transparent;/);
        expect(scriptStyles).toMatch(/\[data-window-daylight\] \.libretto-book-body::-webkit-scrollbar-thumb\s*\{\s*background: rgb\(92 74 52 \/ \.24\);/);
        expect(scriptStyles).toMatch(/\[data-window-daylight\] \.libretto-book-body::-webkit-scrollbar-thumb:hover\s*\{\s*background: rgb\(92 74 52 \/ \.42\);/);
        expect(scriptStyles).toContain(`@supports selector(::-webkit-scrollbar) {
        .libretto-stage[data-book-cover] .libretto-book-body,
        .libretto-stage[data-book-cover][data-window-daylight] .libretto-book-body {
            scrollbar-width: auto;
            scrollbar-color: auto;
        }
        .libretto-stage[data-book-cover] .libretto-book-body::-webkit-scrollbar-button {
            display: none;
            width: 0;
            height: 0;
        }
    }`);
    });

    it('renders the title page and loads the synopsis from the playback song when the context has no ref', async () => {
        const { instance, coverFrame, getAlbum, resolveCollection } = mountPlaybackBook(() => ({ song: playbackSong }));

        expect(() => Reflect.apply(instance.setCoverUrl, instance, ['https://example.com/cover.webp'])).not.toThrow();
        expect(() => Reflect.apply(instance.setCoverUrl, instance, [null])).not.toThrow();
        const front = coverFrame.querySelector<HTMLElement>('.libretto-book-front');
        const back = coverFrame.querySelector<HTMLElement>('.libretto-book-back');
        const emblem = back?.querySelector<HTMLElement>('.libretto-book-emblem');
        const title = back?.querySelector<HTMLElement>('.libretto-book-exlibris-title');
        const divider = back?.querySelector<HTMLElement>('.libretto-book-exlibris-divider');
        const author = back?.querySelector<HTMLElement>('.libretto-book-exlibris-author');
        const page = coverFrame.querySelector('.libretto-book-page');
        const close = page?.querySelector<HTMLButtonElement>('.libretto-book-page-head .libretto-book-close');
        const body = page?.querySelector('.libretto-book-body');

        expect(front?.getAttribute('aria-hidden')).toBe('false');
        expect(back?.getAttribute('aria-hidden')).toBe('true');
        expect(back?.tabIndex).toBe(-1);

        front?.focus();
        front?.click();
        expect(instance.isOpen()).toBe(true);
        expect(front?.getAttribute('aria-hidden')).toBe('true');
        expect(front?.tabIndex).toBe(-1);
        expect(back?.getAttribute('aria-hidden')).toBe('false');
        expect(back?.tabIndex).toBe(-1);
        expect(document.activeElement).toBe(close);
        expect(back?.getAttribute('role')).toBeNull();
        expect(back?.getAttribute('aria-label')).toBeNull();
        expect(back?.querySelector('.libretto-book-exlibris-hint, .libretto-book-exlibris-rule')).toBeNull();
        expect(back?.querySelector('.libretto-book-exlibris-thumb, .libretto-book-exlibris-ep')).toBeNull();
        expect(emblem?.getAttribute('aria-hidden')).toBe('true');
        expect(emblem?.dataset.emblem).toBe('night');
        expect(emblem?.querySelector('svg > path')).toBeInstanceOf(SVGElement);
        expect(title?.textContent).toBe('蝴蝶光晕');
        expect(title?.dir).toBe('auto');
        expect(divider?.getAttribute('aria-hidden')).toBe('true');
        expect(divider?.hidden).toBe(false);
        expect(author?.textContent).toBe('一季轻甜');
        expect(author?.dir).toBe('auto');
        expect(author?.hidden).toBe(false);

        expect(page?.querySelector('.libretto-book-work, .libretto-book-title, .libretto-book-meta')).toBeNull();
        expect(page?.querySelector('.libretto-book-page-head .libretto-book-eyebrow')?.textContent).toBe('bookSynopsis');
        expect(close?.textContent).toBe('×');
        expect(page?.querySelector('.libretto-book-rule')?.getAttribute('aria-hidden')).toBe('true');
        await vi.waitFor(() => {
            expect(Array.from(body?.querySelectorAll('p') ?? [], paragraph => paragraph.textContent)).toEqual([
                '第一段剧情简介。',
                '第二段剧情简介。',
            ]);
        });
        expect(getAlbum).toHaveBeenCalledWith(playbackSong, { signal: expect.any(AbortSignal) });
        expect(resolveCollection).toHaveBeenCalledWith(
            { source: 'fanjiao', kind: 'album', id: '1001' },
            { signal: expect.any(AbortSignal) },
        );

        close?.focus();
        close?.click();
        expect(instance.isOpen()).toBe(false);
        expect(front?.getAttribute('aria-hidden')).toBe('false');
        expect(front?.tabIndex).toBe(0);
        expect(back?.getAttribute('aria-hidden')).toBe('true');
        expect(back?.tabIndex).toBe(-1);
        expect(document.activeElement).toBe(front);
        front?.click();
        const leakedClick = vi.fn();
        coverFrame.addEventListener('click', leakedClick);
        for (const target of [back, emblem, title, divider, author]) {
            target?.click();
            expect(instance.isOpen()).toBe(true);
        }
        expect(leakedClick).not.toHaveBeenCalled();
        for (const key of ['Enter', ' ']) {
            back?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
            expect(instance.isOpen()).toBe(true);
        }
        close?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        expect(instance.isOpen()).toBe(false);
        front?.click();
        document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
        expect(instance.isOpen()).toBe(false);
    });

    it('prefers the album and then the resolved collection name when track metadata uses the episode title', async () => {
        const song = { ...contextSong, title: '前采', album: '细雨琢石', artist: '初禾' };
        const { instance, coverFrame, resolveCollection } = mountPlaybackBook(() => ({
            song: { ...playbackSong, title: song.title, album: song.album, artist: song.artist },
        }), { song, work: '前采', episode: '《细雨琢石》', isFallback: false });
        resolveCollection.mockResolvedValue({ name: ' 细雨琢石 · 广播剧 ', publisher: null });
        const title = coverFrame.querySelector('.libretto-book-exlibris-title');

        expect(title?.textContent).toBe('细雨琢石');

        instance.setOpen(true);

        await vi.waitFor(() => {
            expect(title?.textContent).toBe('细雨琢石 · 广播剧');
        });
    });

    it('hides the author and divider until the collection supplies an author and work title', async () => {
        const { instance, coverFrame, resolveCollection } = mountPlaybackBook(() => ({ song: playbackSong }), {
            song: { ...contextSong, artist: '   ' },
            isFallback: true,
        });
        resolveCollection.mockResolvedValue({ name: ' 蝴蝶光晕 · 原作 ', artist: ' 原作工作室 ', publisher: null });
        const title = coverFrame.querySelector<HTMLElement>('.libretto-book-exlibris-title');
        const divider = coverFrame.querySelector<HTMLElement>('.libretto-book-exlibris-divider');
        const author = coverFrame.querySelector<HTMLElement>('.libretto-book-exlibris-author');

        expect(title?.textContent).toBe('蝴蝶光晕');
        expect(divider?.hidden).toBe(true);
        expect(author?.hidden).toBe(true);

        instance.setOpen(true);

        await vi.waitFor(() => {
            expect(title?.textContent).toBe('蝴蝶光晕 · 原作');
            expect(divider?.hidden).toBe(false);
            expect(author?.textContent).toBe('原作工作室');
            expect(author?.hidden).toBe(false);
        });
    });

    it.each([
        { publisher: ' 出品工作室 ', imprint: '出品工作室' },
        { publisher: null, imprint: null },
        { publisher: '   ', imprint: null },
        { publisher: ' 原作工作室 ', imprint: null },
    ])('renders the title-page imprint $imprint for publisher $publisher', async ({ publisher, imprint }) => {
        const { instance, coverFrame, resolveCollection } = mountPlaybackBook(() => ({ song: playbackSong }), {
            openCollection: () => true,
        });
        resolveCollection.mockResolvedValue({ artist: ' 原作工作室 ', publisher });
        const author = coverFrame.querySelector('.libretto-book-exlibris-author');
        const publisherNode = coverFrame.querySelector<HTMLParagraphElement>('.libretto-book-back .libretto-book-exlibris-publisher');

        expect(publisherNode?.hidden).toBe(true);
        instance.setOpen(true);

        await vi.waitFor(() => {
            expect(author?.textContent).toBe('原作工作室');
        });
        expect(publisherNode?.tagName).toBe('P');
        expect(publisherNode?.dir).toBe('auto');
        expect(publisherNode?.parentElement?.lastElementChild).toBe(publisherNode);
        expect(publisherNode?.previousElementSibling?.className).toBe('libretto-book-titlepage-main');
        expect(publisherNode?.hidden).toBe(imprint === null);
        if (imprint !== null) expect(publisherNode?.textContent).toBe(imprint);
    });

    it('opens a same-name studio from the publisher button and closes only on successful navigation', async () => {
        const openCollection = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true);
        const { instance, coverFrame, resolveCollection } = mountPlaybackBook(() => ({ song: playbackSong }), { openCollection });
        resolveCollection.mockResolvedValue({ artist: '工作室', publisher: ' 工作室 ', publisherId: ' 32 ' });
        instance.setOpen(true);
        const button = await vi.waitFor(() => {
            const result = coverFrame.querySelector<HTMLButtonElement>('button.libretto-book-exlibris-publisher.is-actionable');
            expect(result).not.toBeNull();
            return result!;
        });
        expect(button.textContent).toBe('工作室');
        expect(button.hidden).toBe(false);
        expect(button.type).toBe('button');
        expect(button.title).toBe('bookOpenStudio: 工作室');
        expect(button.getAttribute('aria-label')).toBe(button.title);
        expect(button.tabIndex).toBe(0);
        const leakedClick = vi.fn();
        coverFrame.addEventListener('click', leakedClick);
        button.focus();
        button.click();
        expect(openCollection).toHaveBeenLastCalledWith({ source: 'fanjiao', kind: 'artist', id: '32', name: '工作室' });
        expect(instance.isOpen()).toBe(true);
        expect(button.tabIndex).toBe(0);
        button.click();
        expect(openCollection).toHaveBeenCalledTimes(2);
        expect(leakedClick).not.toHaveBeenCalled();
        expect(instance.isOpen()).toBe(false);
        expect(button.tabIndex).toBe(-1);
        expect(document.activeElement).toBe(coverFrame.querySelector('.libretto-book-front'));
    });

    it('uses a static label when the host has no collection navigation', async () => {
        const { instance, coverFrame, resolveCollection } = mountPlaybackBook(() => ({ song: playbackSong }));
        resolveCollection.mockResolvedValue({ publisher: '工作室', publisherId: '32' });
        instance.setOpen(true);
        await vi.waitFor(() => {
            expect(coverFrame.querySelector('p.libretto-book-exlibris-publisher')?.textContent).toBe('工作室');
        });
        expect(coverFrame.querySelector('button.libretto-book-exlibris-publisher')).toBeNull();
    });

    it('keeps a non-interactive book closed with a static publisher element', () => {
        const openCollection = vi.fn(() => true);
        const { instance, coverFrame, resolveCollection } = mountPlaybackBook(() => ({ song: playbackSong }), {
            interactive: false, openCollection,
        });
        instance.setOpen(true);
        expect(instance.isOpen()).toBe(false);
        expect(coverFrame.querySelector('p.libretto-book-exlibris-publisher')).not.toBeNull();
        expect(coverFrame.querySelector('button.libretto-book-exlibris-publisher')).toBeNull();
        expect(resolveCollection).not.toHaveBeenCalled();
        expect(openCollection).not.toHaveBeenCalled();
    });

    it('hides the title and divider when only the author is available', () => {
        const { coverFrame } = mountPlaybackBook(() => null, {
            song: { ...contextSong, title: '', album: '' },
            isFallback: true,
        });

        expect(coverFrame.querySelector<HTMLElement>('.libretto-book-exlibris-title')?.hidden).toBe(true);
        expect(coverFrame.querySelector<HTMLElement>('.libretto-book-exlibris-divider')?.hidden).toBe(true);
        expect(coverFrame.querySelector<HTMLElement>('.libretto-book-exlibris-author')?.hidden).toBe(false);
    });

    it('rejects the playback song when its title conflicts even if artist and album match', () => {
        const { instance, coverFrame, getAlbum } = mountPlaybackBook(() => ({
            song: { ...playbackSong, title: '第02集' },
        }));

        instance.setOpen(true);

        expect(coverFrame.querySelector('.libretto-book-body')?.textContent).toBe('bookNoSynopsis');
        expect(getAlbum).not.toHaveBeenCalled();
    });

    it('retries on reopening when the first open had no playback state', async () => {
        let playbackState: { song: typeof playbackSong } | null = null;
        const { instance, coverFrame, getAlbum } = mountPlaybackBook(() => playbackState);
        const body = coverFrame.querySelector('.libretto-book-body');

        instance.setOpen(true);
        expect(body?.textContent).toBe('bookNoSynopsis');
        expect(getAlbum).not.toHaveBeenCalled();

        instance.setOpen(false);
        playbackState = { song: playbackSong };
        instance.setOpen(true);

        await vi.waitFor(() => {
            expect(body?.textContent).toContain('第一段剧情简介。');
        });
        expect(getAlbum).toHaveBeenCalledExactlyOnceWith(playbackSong, { signal: expect.any(AbortSignal) });
    });

    it('shows the empty synopsis when reading playback state throws', () => {
        const { instance, coverFrame, getAlbum } = mountPlaybackBook(() => {
            throw new Error('playback unavailable');
        });

        instance.setOpen(true);

        expect(coverFrame.querySelector('.libretto-book-body')?.textContent).toBe('bookNoSynopsis');
        expect(getAlbum).not.toHaveBeenCalled();
    });
});

describe('createBookSynopsisLoader', () => {
    it('loads album detail via getAlbum -> resolveCollection and caches by album and song key', async () => {
        const getAlbum = vi.fn().mockResolvedValue({
            kind: 'album',
            source: 'fanjiao',
            id: '1001',
            name: '蝴蝶光晕',
            artist: '原作 / 工作室',
            coverUrl: null,
            description: null,
            trackCount: null,
            albumCount: null,
            publishedAt: null,
            publisher: null,
            ref: 'album-ref-1',
        });
        const resolveCollection = vi.fn().mockResolvedValue({
            kind: 'album',
            source: 'fanjiao',
            id: '1001',
            name: '蝴蝶光晕',
            artist: '原作 / 工作室',
            coverUrl: null,
            description: '这是第一段简介。\n这是第二段简介。',
            trackCount: 12,
            albumCount: null,
            publishedAt: null,
            publisher: null,
            ref: 'album-ref-1',
        });

        const loader = createBookSynopsisLoader({ omni: { getAlbum, resolveCollection } });
        const song1 = { id: 'ep1', source: 'fanjiao', title: '第01集', artist: 'CV', album: '蝴蝶光晕', ref: 'ref-1' };
        const song2 = { id: 'ep2', source: 'fanjiao', title: '第02集', artist: 'CV', album: '蝴蝶光晕', ref: 'ref-2' };

        const first = await loader.load(song1);
        expect(first.status).toBe('ready');
        expect(first.collection?.description).toContain('这是第一段简介');
        expect(first.collection?.trackCount).toBe(12);
        expect(getAlbum).toHaveBeenCalledTimes(1);
        expect(resolveCollection).toHaveBeenCalledTimes(1);

        // 同一集再次读取直接命中缓存
        const repeat = await loader.load(song1);
        expect(repeat.status).toBe('ready');
        expect(getAlbum).toHaveBeenCalledTimes(1);
        expect(resolveCollection).toHaveBeenCalledTimes(1);

        // 同专辑下一集仅查一次 getAlbum 即可复用已解析的 albumCache
        const secondEp = await loader.load(song2);
        expect(secondEp.status).toBe('ready');
        expect(getAlbum).toHaveBeenCalledTimes(2);
        expect(resolveCollection).toHaveBeenCalledTimes(1);
    });

    it('returns empty for local songs without ref or unsupported sources, and error on failure', async () => {
        const loaderNoRef = createBookSynopsisLoader({
            omni: {
                getAlbum: vi.fn(),
                resolveCollection: vi.fn(),
            },
        });
        expect(await loaderNoRef.load({ id: 'local-1', source: 'local', ref: null })).toEqual({
            status: 'empty',
            collection: null,
        });

        const loaderUnsupported = createBookSynopsisLoader({
            omni: {
                getAlbum: vi.fn().mockRejectedValue(Object.assign(new Error('unsupported'), { code: 'unsupported' })),
                resolveCollection: vi.fn(),
            },
        });
        expect(await loaderUnsupported.load({ id: 's1', source: 'x', ref: 'r1' })).toEqual({
            status: 'empty',
            collection: null,
        });

        const loaderError = createBookSynopsisLoader({
            omni: {
                getAlbum: vi.fn().mockRejectedValue(Object.assign(new Error('network'), { code: 'network' })),
                resolveCollection: vi.fn(),
            },
        });
        expect(await loaderError.load({ id: 's2', source: 'x', ref: 'r2' })).toEqual({
            status: 'error',
            collection: null,
        });
    });

    it('returns aborted when AbortSignal is aborted before completion', async () => {
        const controller = new AbortController();
        const loader = createBookSynopsisLoader({
            omni: {
                getAlbum: vi.fn().mockImplementation(async () => {
                    controller.abort();
                    return { source: 'fanjiao', id: '9' };
                }),
                resolveCollection: vi.fn(),
            },
        });
        const res = await loader.load({ id: 's3', source: 'fanjiao', ref: 'r3' }, controller.signal);
        expect(res).toEqual({ status: 'aborted', collection: null });
    });
});

describe('exterior crescent book frame', () => {
    it('resolves bookFrameCrescent.webp and bookFrameSun.webp variant URLs and returns null on invalid base', () => {
        const resolved = resolveBookFrameAssetUrl();
        expect(resolved).toMatch(/\/assets\/bookFrameCrescent\.webp$/);
        expect(resolveBookFrameVariantUrl(false)).toMatch(/\/assets\/bookFrameCrescent\.webp$/);
        expect(resolveBookFrameVariantUrl(true)).toMatch(/\/assets\/bookFrameSun\.webp$/);
        expect(resolveBookFrameAssetUrl('./assets/bookFrameCrescent.webp', 'not-a-valid-url')).toBeNull();
        expect(resolveBookFrameVariantUrl(true, 'not-a-valid-url')).toBeNull();
    });

    it('ships non-empty bookFrameCrescent.webp and bookFrameSun.webp asset files', () => {
        for (const filename of ['bookFrameCrescent.webp', 'bookFrameSun.webp']) {
            const assetPath = path.resolve(process.cwd(), 'dev/folium/libretto/assets', filename);
            const stat = fs.statSync(assetPath);
            expect(stat.isFile()).toBe(true);
            expect(stat.size).toBeGreaterThan(1024);
        }
    });

    it('keeps cover art full-bleed, mirrors exterior frame, and fades fore-edge when open', () => {
        expect(scriptStyles).toMatch(/\.libretto-stage:not\(\[data-book-cover\]\)[^}]*\.libretto-book-frame-art/);
        expect(scriptStyles).toMatch(/\.libretto-stage\[data-book-cover\] \.libretto-book-art\s*\{[^}]*inset:\s*0;/);
        expect(scriptStyles).toMatch(/\.libretto-stage\[data-book-cover\] \.libretto-book-frame-art\s*\{[^}]*max-width:\s*none;[^}]*max-height:\s*none;/);
        expect(scriptStyles).toMatch(/\.libretto-stage\[data-book-cover\] \[data-libretto-mirror\] \.libretto-book-frame-art\s*\{[^}]*transform:\s*scaleX\(-1\);/);
        expect(scriptStyles).toMatch(/\.libretto-stage\[data-book-cover\] \.libretto-poster\[data-book-open\] \.libretto-book-fore-edge\s*\{[^}]*opacity:\s*0;/);
    });

    it('handles frame image error fallback, closes open book on setEnabled(false), and cleans up listeners on destroy', () => {
        const root = document.createElement('div');
        const poster = document.createElement('div');
        const coverFrame = document.createElement('div');
        poster.append(coverFrame);
        root.append(poster);
        document.body.append(root);

        const controller = new AbortController();
        const coverLightDestroy = vi.fn();
        const coverUnmount = vi.fn();
        const instance = mountScriptBookCover({
            folium: {
                i18n: { text: (k: string) => k },
                ui: {},
                omni: {},
            },
            root,
            poster,
            coverFrame,
            cover: { mount: () => false, unmount: coverUnmount },
            mountCoverLight: () => ({ destroy: coverLightDestroy }),
            trackMeta: { isFallback: false, work: '蝴蝶光晕', author: '一季轻甜', episode: '第01集' },
            song: { id: 'ep1', source: 'fanjiao', title: '第01集', ref: null },
            interactive: true,
            signal: controller.signal,
            isEditing: () => false,
            onOpenChange: () => {},
        });

        const frameImg = coverFrame.querySelector<HTMLImageElement>('.libretto-book-frame-art');
        const front = coverFrame.querySelector<HTMLElement>('.libretto-book-front');
        expect(frameImg).not.toBeNull();
        expect(front).not.toBeNull();

        frameImg?.dispatchEvent(new Event('error'));
        expect(frameImg?.hidden).toBe(true);

        front?.click();
        expect(instance.isOpen()).toBe(true);
        expect(poster.hasAttribute('data-book-open')).toBe(true);

        instance.setEnabled(false);
        expect(instance.isOpen()).toBe(false);
        expect(poster.hasAttribute('data-book-open')).toBe(false);

        instance.setEnabled(true);
        front?.click();
        expect(instance.isOpen()).toBe(true);

        instance.destroy();
        expect(coverUnmount).toHaveBeenCalledTimes(1);
        expect(coverLightDestroy).toHaveBeenCalledTimes(1);

        const escEvent = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
        document.dispatchEvent(escEvent);
        expect(escEvent.defaultPrevented).toBe(false);
        root.remove();
    });

    it('switches the frame and title-page emblem via isDaylight and remembers failed frame variants', () => {
        const root = document.createElement('div');
        const poster = document.createElement('div');
        const coverFrame = document.createElement('div');
        poster.append(coverFrame);
        root.append(poster);
        document.body.append(root);

        const controller = new AbortController();
        const instance = mountScriptBookCover({
            folium: {
                i18n: { text: (k: string) => k },
                ui: {},
                omni: {},
            },
            root,
            poster,
            coverFrame,
            cover: { mount: () => false, unmount: () => {} },
            mountCoverLight: () => ({ destroy: () => {} }),
            trackMeta: { isFallback: false, work: '蝴蝶光晕', author: '一季轻甜', episode: '第01集' },
            song: { id: 'ep1', source: 'fanjiao', title: '第01集', ref: null },
            interactive: true,
            signal: controller.signal,
            isEditing: () => false,
            isDaylight: true,
            onOpenChange: () => {},
        });

        const frameImg = coverFrame.querySelector<HTMLImageElement>('.libretto-book-frame-art');
        const emblem = coverFrame.querySelector<HTMLElement>('.libretto-book-emblem');
        expect(frameImg).not.toBeNull();
        expect(frameImg?.src).toMatch(/\/assets\/bookFrameSun\.webp$/);
        expect(frameImg?.hidden).toBe(false);
        expect(emblem?.dataset.emblem).toBe('daylight');
        expect(emblem?.querySelectorAll('svg line')).toHaveLength(8);

        // 日间贴图加载失败时隐藏，切回夜间可用贴图时恢复展示
        frameImg?.dispatchEvent(new Event('error'));
        expect(frameImg?.hidden).toBe(true);

        instance.setDaylight(false);
        expect(frameImg?.src).toMatch(/\/assets\/bookFrameCrescent\.webp$/);
        expect(frameImg?.hidden).toBe(false);
        expect(emblem?.dataset.emblem).toBe('night');
        expect(emblem?.querySelector('svg > path')).toBeInstanceOf(SVGElement);
        expect(emblem?.querySelector('svg line')).toBeNull();

        // 再次切回曾失败的日间贴图时保持隐藏，切回夜间再恢复
        instance.setDaylight(true);
        expect(frameImg?.hidden).toBe(true);
        expect(frameImg?.hasAttribute('src')).toBe(false);
        expect(emblem?.dataset.emblem).toBe('daylight');
        expect(emblem?.querySelectorAll('svg line')).toHaveLength(8);

        instance.setDaylight(false);
        expect(frameImg?.src).toMatch(/\/assets\/bookFrameCrescent\.webp$/);
        expect(frameImg?.hidden).toBe(false);

        instance.destroy();
        root.remove();
    });
});
