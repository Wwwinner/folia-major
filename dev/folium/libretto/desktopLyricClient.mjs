import { computeLyricOffsetSample, DESKTOP_LYRIC_DEFAULTS, normalizeDesktopLyricConfig } from './desktopLyricModel.mjs';
// 「台本浮签」桌面歌词客户端桥接：订阅宿主事件与歌词偏移并经 RPC 同步给主进程，同时注册设置、快捷键与播放条开关。

const BUTTON_STYLE = `
    .libretto-dl-btn {
        all: unset;
        box-sizing: border-box;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 4px;
        min-width: 26px;
        height: 24px;
        padding: 0 6px;
        border-radius: 8px;
        color: color-mix(in srgb, currentColor 72%, transparent);
        cursor: pointer;
        transition: color 140ms ease, background 140ms ease, opacity 140ms ease;
    }
    .libretto-dl-btn:hover {
        color: currentColor;
        background: rgb(255 255 255 / 0.12);
    }
    .libretto-dl-btn[data-visible="true"][data-locked="false"] {
        color: var(--folium-accent, #f2c282);
        background: color-mix(in srgb, var(--folium-accent, #f2c282) 16%, transparent);
    }
    .libretto-dl-btn[data-visible="true"][data-locked="true"] {
        color: var(--folium-accent, #f2c282);
        opacity: 0.78;
    }
    .libretto-dl-dot {
        width: 4px;
        height: 4px;
        border-radius: 9999px;
        background: currentColor;
        opacity: 0.85;
    }
    .libretto-dl-btn[data-visible="false"] .libretto-dl-dot {
        opacity: 0.25;
    }
`;

const songIdentity = song => {
    if (!song) return '';
    return `${song.source || ''}:${song.id || ''}:${song.title || ''}`;
};

const trackRevisionOf = (song, lines) => {
    const list = Array.isArray(lines) ? lines : [];
    const first = list[0];
    const last = list.at(-1);
    return `${songIdentity(song)}|${list.length}|${first?.startTime ?? ''}|${first?.fullText ?? ''}|${last?.startTime ?? ''}`;
};

const buildThemePayload = (folium, theme) => ({
    isDaylight: Boolean(theme?.isDaylight),
    fontFamilyStack: theme ? folium.theme.resolveFontStack(theme) : '',
    translationFontStack: theme ? folium.theme.resolveTranslationFontStack(theme) : '',
    fontWeight: folium.theme.resolveFontWeight(theme, 500),
});

/** 在主窗口上下文中挂载「台本浮签」桌面歌词桥接，返回统一清理函数。 */
export function mountDesktopLyricBridge(folium) {
    if (!folium || folium.env?.context !== 'main' || !folium.rpc) {
        return () => {};
    }

    let disposed = false;
    let visible = false;
    let locked = false;
    let applyingRemoteConfig = false;
    let syncTimer = 0;
    let pendingForceLines = false;
    let lastSentRevision = '';
    let lastSongKey = '';
    let currentOffsetSec = 0;
    let cachedLines = null;
    const buttons = new Set();
    const disposers = [];

    const readSettingsConfig = raw => normalizeDesktopLyricConfig({
        ...DESKTOP_LYRIC_DEFAULTS,
        ...raw,
        lines: Number(raw?.lines) === 1 ? 1 : 2,
    });

    const settingsHandle = folium.registries.settingsSections.register({
        id: 'desktop-lyrics',
        label: {
            'zh-CN': '台本桌面歌词',
            'zh-TW': '台本桌面歌詞',
            en: 'Libretto Desktop Lyrics',
            in: 'Lirik Desktop Naskah',
        },
        description: {
            'zh-CN': '独立悬浮的广播剧台本浮签窗口，默认两行防剧透显示。',
            'zh-TW': '獨立懸浮的廣播劇台本浮籤視窗，預設兩行防劇透顯示。',
            en: 'Standalone floating script-card window for audio dramas, 2 lines without spoilers.',
            in: 'Jendela kartu naskah mengambang mandiri untuk drama audio, 2 baris tanpa spoiler.',
        },
        settings: [
            {
                key: 'surface',
                type: 'select',
                defaultValue: 'transparent',
                label: { 'zh-CN': '浮签外观', 'zh-TW': '浮籤外觀', en: 'Surface style', in: 'Gaya tampilan' },
                options: [
                    { value: 'card', label: { 'zh-CN': '台本浮签', 'zh-TW': '台本浮籤', en: 'Script card', in: 'Kartu naskah' } },
                    { value: 'transparent', label: { 'zh-CN': '纯透明浮字', 'zh-TW': '純透明浮字', en: 'Transparent', in: 'Transparan' } },
                ],
            },
            {
                key: 'lines',
                type: 'select',
                defaultValue: '2',
                label: { 'zh-CN': '显示行数', 'zh-TW': '顯示行數', en: 'Line count', in: 'Jumlah baris' },
                options: [
                    { value: '2', label: { 'zh-CN': '两行（上句 + 当前句）', 'zh-TW': '兩行（上句 + 當前句）', en: '2 lines (previous + active)', in: '2 baris (sebelumnya + aktif)' } },
                    { value: '1', label: { 'zh-CN': '单行（仅当前句）', 'zh-TW': '單行（僅當前句）', en: '1 line (active only)', in: '1 baris (aktif saja)' } },
                ],
            },
            {
                key: 'fontSize',
                type: 'number',
                min: 16,
                max: 40,
                step: 1,
                defaultValue: 22,
                label: { 'zh-CN': '字号', 'zh-TW': '字號', en: 'Font size', in: 'Ukuran huruf' },
            },
            {
                key: 'width',
                type: 'number',
                min: 360,
                max: 1120,
                step: 20,
                defaultValue: 660,
                label: { 'zh-CN': '窗口宽度', 'zh-TW': '視窗寬度', en: 'Window width', in: 'Lebar jendela' },
            },
            {
                key: 'opacity',
                type: 'number',
                min: 0.45,
                max: 0.98,
                step: 0.02,
                defaultValue: 0.9,
                label: { 'zh-CN': '浮签透明度', 'zh-TW': '浮籤透明度', en: 'Card opacity', in: 'Opasitas kartu' },
            },
            {
                key: 'themeMode',
                type: 'select',
                defaultValue: 'follow',
                label: { 'zh-CN': '日夜配色', 'zh-TW': '日夜配色', en: 'Theme mode', in: 'Mode tema' },
                options: [
                    { value: 'follow', label: { 'zh-CN': '跟随 Folia 日/夜', 'zh-TW': '跟隨 Folia 日/夜', en: 'Follow Folia theme', in: 'Ikuti tema Folia' } },
                    { value: 'night', label: { 'zh-CN': '深夜暖灯', 'zh-TW': '深夜暖燈', en: 'Night lamp', in: 'Malam hangat' } },
                    { value: 'daylight', label: { 'zh-CN': '日间纸页', 'zh-TW': '日間紙頁', en: 'Daylight paper', in: 'Kertas siang' } },
                ],
            },
            {
                key: 'showTranslation',
                type: 'boolean',
                defaultValue: true,
                label: { 'zh-CN': '显示译文', 'zh-TW': '顯示譯文', en: 'Show translation', in: 'Tampilkan terjemahan' },
            },
            {
                key: 'alwaysOnTop',
                type: 'boolean',
                defaultValue: true,
                label: { 'zh-CN': '始终置顶', 'zh-TW': '始終置頂', en: 'Always on top', in: 'Selalu di atas' },
            },
        ],
    });
    disposers.push(() => settingsHandle.unregister());

    const renderButtons = () => {
        const label = !visible
            ? folium.i18n.text('desktopShow')
            : locked
                ? folium.i18n.text('desktopUnlock')
                : folium.i18n.text('desktopHide');
        for (const button of buttons) {
            button.dataset.visible = String(visible);
            button.dataset.locked = String(locked);
            button.setAttribute('aria-pressed', String(visible && !locked));
            button.title = label;
            button.setAttribute('aria-label', label);
        }
    };

    const readUiStrings = () => ({
        emptyIdleTitle: folium.i18n.text('desktopEmptyIdleTitle'),
        emptyIdleSub: folium.i18n.text('desktopEmptyIdleSub'),
        emptyWaitingSub: folium.i18n.text('desktopEmptyWaitingSub'),
        emptyNoLyricsSub: folium.i18n.text('desktopEmptyNoLyricsSub'),
        unlockLabel: folium.i18n.text('desktopUnlockLabel'),
        toolPrev: folium.i18n.text('desktopToolPrev'),
        toolToggle: folium.i18n.text('desktopToolToggle'),
        toolNext: folium.i18n.text('desktopToolNext'),
        toolFontDown: folium.i18n.text('desktopToolFontDown'),
        toolFontUp: folium.i18n.text('desktopToolFontUp'),
        toolSurface: folium.i18n.text('desktopToolSurface'),
        toolLock: folium.i18n.text('desktopToolLock'),
        toolUnlock: folium.i18n.text('desktopToolUnlock'),
        toolFocusApp: folium.i18n.text('desktopToolFocusApp'),
        toolHide: folium.i18n.text('desktopToolHide'),
    });

    const pushConfigToMain = () => {
        if (disposed) return;
        const config = readSettingsConfig(settingsHandle.settings.get());
        void folium.rpc.call('desktop-lyric.config', {
            surface: config.surface,
            lines: config.lines,
            fontSize: config.fontSize,
            width: config.width,
            opacity: config.opacity,
            themeMode: config.themeMode,
            showTranslation: config.showTranslation,
            alwaysOnTop: config.alwaysOnTop,
            strings: readUiStrings(),
        }).catch(() => {});
    };

    const syncNow = (forceLines = false) => {
        if (disposed) return;
        const playback = folium.playback.getState();
        const song = playback.song ?? null;
        const songKey = songIdentity(song);
        if (songKey !== lastSongKey) {
            lastSongKey = songKey;
            currentOffsetSec = 0;
            cachedLines = null;
        }
        const lines = cachedLines ?? folium.lyrics.getLines();
        const revision = trackRevisionOf(song, lines);
        const includeLines = forceLines || revision !== lastSentRevision;
        if (includeLines) lastSentRevision = revision;
        const theme = folium.theme.getCurrent();
        void folium.rpc.call('desktop-lyric.sync', {
            trackRevision: revision,
            ...(includeLines ? { lines } : {}),
            song: song ? { id: song.id, title: song.title, artist: song.artist, album: song.album, source: song.source, kind: song.kind } : null,
            state: playback.state,
            position: playback.position,
            duration: playback.duration,
            offsetSec: currentOffsetSec,
            capturedAt: Date.now(),
            theme: buildThemePayload(folium, theme),
        }).catch(() => {});
    };

    const scheduleSync = (forceLines = false, delayMs = 24) => {
        if (disposed) return;
        pendingForceLines = pendingForceLines || forceLines;
        if (syncTimer) window.clearTimeout(syncTimer);
        syncTimer = window.setTimeout(() => {
            const force = pendingForceLines;
            pendingForceLines = false;
            syncTimer = 0;
            syncNow(force);
        }, delayMs);
    };

    disposers.push(settingsHandle.settings.onChange(() => {
        if (applyingRemoteConfig) return;
        pushConfigToMain();
    }));

    disposers.push(folium.events.on('playback.songChanged', () => {
        cachedLines = null;
        scheduleSync(true, 20);
    }));
    disposers.push(folium.events.on('lyrics.loaded', event => {
        cachedLines = event?.lines ?? null;
        scheduleSync(true, 16);
    }));
    disposers.push(folium.events.on('playback.stateChanged', () => scheduleSync(false, 12)));
    disposers.push(folium.events.on('playback.seeked', () => scheduleSync(false, 12)));
    disposers.push(folium.events.on('theme.changed', () => scheduleSync(false, 16)));

    disposers.push(folium.rpc.on('desktop-lyric.playback', payload => {
        if (disposed) return;
        const action = payload?.action;
        if (action === 'prev') folium.playback.previous();
        else if (action === 'next') folium.playback.next();
        else if (action === 'toggle') folium.playback.toggle();
    }));

    disposers.push(folium.rpc.on('desktop-lyric.state', payload => {
        if (disposed || !payload || typeof payload !== 'object') return;
        if (typeof payload.visible === 'boolean') visible = payload.visible;
        if (typeof payload.locked === 'boolean') locked = payload.locked;
        renderButtons();
        if (payload.configPatch && typeof payload.configPatch === 'object') {
            applyingRemoteConfig = true;
            try {
                settingsHandle.settings.set(payload.configPatch);
            } finally {
                applyingRemoteConfig = false;
            }
        }
    }));

    disposers.push(folium.rpc.on('desktop-lyric.request-sync', () => {
        pushConfigToMain();
        syncNow(true);
    }));

    const toggleDesktopLyrics = async () => {
        const result = await folium.rpc.call('desktop-lyric.toggle').catch(() => null);
        if (result && typeof result === 'object') {
            visible = Boolean(result.visible);
            locked = Boolean(result.locked);
            renderButtons();
        }
        return result;
    };

    const progressBtn = folium.registries.progressButtons.register({
        id: 'desktop-lyrics-toggle',
        slot: 'progress.leading',
        order: 22,
        hideWhenCollapsed: false,
        mount: container => {
            const style = document.createElement('style');
            style.textContent = BUTTON_STYLE;
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'libretto-dl-btn';
            const dot = document.createElement('span');
            dot.className = 'libretto-dl-dot';
            button.append(dot);
            void folium.ui.icon('captions', { size: 15 }).then(svg => {
                if (svg && button.isConnected) {
                    button.prepend(svg);
                }
            }, () => {});
            const onClick = event => {
                event.preventDefault();
                event.stopPropagation();
                void toggleDesktopLyrics();
            };
            button.addEventListener('click', onClick);
            container.replaceChildren(style, button);
            buttons.add(button);
            renderButtons();
            return () => {
                button.removeEventListener('click', onClick);
                buttons.delete(button);
                style.remove();
                button.remove();
            };
        },
    });
    disposers.push(() => progressBtn.unregister());

    const offsetProbe = folium.registries.stageLayers.register({
        id: 'desktop-lyric-offset-probe',
        slot: 'player.stage.back',
        order: 999,
        interactive: false,
        mount: (container, ctx) => {
            container.style.width = '0';
            container.style.height = '0';
            container.style.overflow = 'hidden';
            container.style.pointerEvents = 'none';
            if (ctx.isPreview || ctx.staticMode) return undefined;
            return ctx.onLyricTime(lyricSec => {
                if (ctx.isPaused()) return;
                const playback = folium.playback.getState();
                if (playback.state !== 'playing') return;
                const sample = computeLyricOffsetSample(lyricSec, playback.position);
                if (sample === null) return;
                if (Math.abs(sample - currentOffsetSec) >= 0.04) {
                    currentOffsetSec = sample;
                    scheduleSync(false, 40);
                }
            });
        },
    });
    disposers.push(() => offsetProbe.unregister());

    const commands = [
        {
            id: 'desktop-lyrics-toggle',
            globalShortcut: true,
            label: {
                'zh-CN': '台本桌面歌词：显示 / 隐藏',
                'zh-TW': '台本桌面歌詞：顯示 / 隱藏',
                en: 'Libretto Desktop Lyrics: Show / Hide',
                in: 'Lirik Desktop Naskah: Tampil / Sembunyikan',
            },
            keywords: ['桌面歌词', '台本', '悬浮', 'desktop', 'lyric', 'script'],
            run: async () => {
                const state = await toggleDesktopLyrics();
                if (state) {
                    folium.ui.toast(
                        folium.i18n.text(state.visible ? 'desktopShown' : 'desktopHidden'),
                        { durationMs: 1200 },
                    );
                }
            },
        },
        {
            id: 'desktop-lyrics-lock',
            globalShortcut: true,
            label: {
                'zh-CN': '台本桌面歌词：锁定 / 解锁鼠标穿透',
                'zh-TW': '台本桌面歌詞：鎖定 / 解鎖滑鼠穿透',
                en: 'Libretto Desktop Lyrics: Toggle Lock',
                in: 'Lirik Desktop Naskah: Kunci / Buka Klik-Tembus',
            },
            keywords: ['桌面歌词', '锁定', '穿透', 'lock', 'unlock'],
            run: async () => {
                const state = await folium.rpc.call('desktop-lyric.toggle-lock').catch(() => null);
                if (state && typeof state === 'object') {
                    visible = Boolean(state.visible);
                    locked = Boolean(state.locked);
                    renderButtons();
                    folium.ui.toast(
                        folium.i18n.text(locked ? 'desktopLockedToast' : 'desktopUnlockedToast'),
                        { durationMs: 1200 },
                    );
                }
            },
        },
        {
            id: 'desktop-lyrics-reset-position',
            globalShortcut: true,
            label: {
                'zh-CN': '台本桌面歌词：重置窗口位置',
                'zh-TW': '台本桌面歌詞：重置視窗位置',
                en: 'Libretto Desktop Lyrics: Reset Position',
                in: 'Lirik Desktop Naskah: Reset Posisi',
            },
            keywords: ['桌面歌词', '重置', '位置', 'reset', 'position'],
            run: async () => {
                const state = await folium.rpc.call('desktop-lyric.reset-position').catch(() => null);
                if (state && typeof state === 'object') {
                    visible = Boolean(state.visible);
                    locked = Boolean(state.locked);
                    renderButtons();
                }
                folium.ui.toast(folium.i18n.text('desktopResetToast'), { durationMs: 1200 });
            },
        },
    ];
    for (const def of commands) {
        const reg = folium.registries.commands.register(def);
        disposers.push(() => reg.unregister());
    }

    pushConfigToMain();
    void folium.rpc.call('desktop-lyric.get-state').then(state => {
        if (disposed || !state || typeof state !== 'object') return;
        visible = Boolean(state.visible);
        locked = Boolean(state.locked);
        renderButtons();
        if (visible) syncNow(true);
    }, () => {});

    return () => {
        disposed = true;
        if (syncTimer) window.clearTimeout(syncTimer);
        syncTimer = 0;
        buttons.clear();
        for (const dispose of disposers.splice(0).reverse()) {
            try {
                dispose();
            } catch { /* ignore */ }
        }
    };
}
