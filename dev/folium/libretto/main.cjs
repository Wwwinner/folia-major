'use strict';

const path = require('node:path');
const { pathToFileURL } = require('node:url');
// 「台本浮签」广播剧桌面歌词主进程入口：管理独立透明置顶窗口、拖动与穿透解锁，并与客户端事件同步。

const IPC_STATE = 'libretto-desktop-lyric:state';
const IPC_CONFIG = 'libretto-desktop-lyric:config';
const IPC_LOCK_HOVER = 'libretto-desktop-lyric:lock-hover';
const IPC_COMMAND = 'libretto-desktop-lyric:command';
const IPC_READY = 'libretto-desktop-lyric:ready';

const STORAGE_WINDOW_KEY = 'desktopLyricWindow';
const STORAGE_BOUNDS_KEY = 'desktopLyricBounds';
const HOST_EMPTY_GRACE_MS = 350;
const BOUNDS_SAVE_DEBOUNCE_MS = 250;
const LOCK_POLL_MS = 60;
const DRAG_POLL_MS = 16;
// 与 desktopLyric.css 中 .script-float-shell 的外留白保持一致，使贴边钳制对齐可见卡片边缘。
const SHELL_INSET = Object.freeze({ top: 16, right: 22, bottom: 26, left: 22 });

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

const pointInRect = (x, y, rect, pad = 6) => Boolean(
    rect
    && x >= rect.x - pad
    && x <= rect.x + rect.width + pad
    && y >= rect.y - pad
    && y <= rect.y + rect.height + pad,
);

module.exports = function activate(api) {
    const { app, BrowserWindow, screen, ipcMain } = require('electron');

    let model = null;
    let disposed = false;
    let win = null;
    let creatingWin = false;
    let config = {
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
    };
    let persistedBounds = null;
    let currentStrings = null;
    let currentTrackRevision = '';
    let currentTrack = { starts: [], cues: [] };
    let currentMeta = {
        song: null,
        state: 'stopped',
        position: 0,
        duration: 0,
        offsetSec: 0,
        capturedAt: Date.now(),
        theme: { isDaylight: false, fontStyle: 'sans' },
    };

    let dragOrigin = null;
    let dragWindowOrigin = null;
    let dragFrozenSize = null;
    let dragTimer = null;
    let pendingLayoutHeight = null;
    let layoutTimer = null;
    let boundsSaveTimer = null;
    let lockPollTimer = null;
    let topmostTimer = null;
    let hostEmptyTimer = null;
    let unlockRect = null;
    let lastLockHover = false;
    const hostWindows = new Set();

    const isAlive = (target) => Boolean(target && !target.isDestroyed());

    const loadModel = async () => {
        if (model) return model;
        const modelUrl = `${pathToFileURL(path.join(__dirname, 'desktopLyricModel.mjs')).href}?v=${Date.now()}`;
        model = await import(modelUrl);
        return model;
    };

    const sendToWin = (channel, payload) => {
        if (!isAlive(win)) return false;
        try {
            win.webContents.send(channel, payload);
            return true;
        } catch (error) {
            api.log.warn(`[libretto:desktop] 发送 ${channel} 失败`, error);
            return false;
        }
    };

    const readCursorPoint = () => {
        try {
            const point = screen.getCursorScreenPoint();
            return Number.isFinite(point?.x) && Number.isFinite(point?.y)
                ? { x: point.x, y: point.y }
                : null;
        } catch {
            return null;
        }
    };

    const displayForPoint = (x, y) => {
        try {
            return screen.getDisplayNearestPoint({ x: Math.round(x), y: Math.round(y) });
        } catch {
            return screen.getPrimaryDisplay();
        }
    };

    const clampBounds = (raw) => {
        const targetWidth = clamp(Math.round(Number(raw.width) || config.width || 660), 360, 1120);
        const targetHeight = clamp(Math.round(Number(raw.height) || 168), 88, 420);
        const rawX = Number(raw.x);
        const rawY = Number(raw.y);
        const centerX = (Number.isFinite(rawX) ? rawX : 0) + targetWidth / 2;
        const centerY = (Number.isFinite(rawY) ? rawY : 0) + targetHeight / 2;
        const area = displayForPoint(centerX, centerY).workArea;
        const width = Math.min(targetWidth, Math.max(320, area.width + SHELL_INSET.left + SHELL_INSET.right));
        const height = Math.min(targetHeight, Math.max(88, area.height + SHELL_INSET.top + SHELL_INSET.bottom));
        const minX = area.x - SHELL_INSET.left;
        const minY = area.y - SHELL_INSET.top;
        const maxX = Math.max(minX, area.x + area.width - width + SHELL_INSET.right);
        const maxY = Math.max(minY, area.y + area.height - height + SHELL_INSET.bottom);
        return {
            x: Math.round(clamp(Number.isFinite(rawX) ? rawX : area.x + (area.width - width) / 2, minX, maxX)),
            y: Math.round(clamp(Number.isFinite(rawY) ? rawY : area.y + area.height - height - 56, minY, maxY)),
            width: Math.round(width),
            height: Math.round(height),
        };
    };

    const resolveInitialBounds = () => {
        const area = screen.getPrimaryDisplay().workArea;
        const width = Math.min(config.width, Math.max(320, area.width + SHELL_INSET.left + SHELL_INSET.right));
        const height = 168;
        if (persistedBounds && Number.isFinite(persistedBounds.x) && Number.isFinite(persistedBounds.y)) {
            return clampBounds({ x: persistedBounds.x, y: persistedBounds.y, width, height });
        }
        return clampBounds({
            x: area.x + (area.width - width) / 2,
            y: area.y + area.height - height - 56,
            width,
            height,
        });
    };

    const persistWindowFlags = () => {
        void api.storage.set(STORAGE_WINDOW_KEY, {
            visible: Boolean(config.visible),
            locked: Boolean(config.locked),
        }).catch((error) => api.log.warn('[libretto:desktop] 保存窗口状态失败', error));
    };

    const scheduleSaveBounds = () => {
        if (!isAlive(win)) return;
        if (boundsSaveTimer) clearTimeout(boundsSaveTimer);
        boundsSaveTimer = setTimeout(() => {
            boundsSaveTimer = null;
            if (!isAlive(win) || disposed) return;
            const bounds = win.getBounds();
            persistedBounds = { x: bounds.x, y: bounds.y };
            void api.storage.set(STORAGE_BOUNDS_KEY, persistedBounds)
                .catch((error) => api.log.warn('[libretto:desktop] 保存窗口位置失败', error));
        }, BOUNDS_SAVE_DEBOUNCE_MS);
    };

    const notifyClientState = (configPatch = null) => {
        api.rpc.send('desktop-lyric.state', {
            visible: Boolean(config.visible),
            locked: Boolean(config.locked),
            ...(configPatch ? { configPatch } : {}),
        });
    };

    const buildPalettePayload = () => {
        if (!model) return null;
        return model.resolveDesktopPalette(
            Boolean(currentMeta.theme?.isDaylight),
            config.themeMode,
            config.surface,
            config.opacity,
        );
    };

    const pushConfigToWin = () => {
        if (!isAlive(win)) return;
        sendToWin(IPC_CONFIG, {
            config,
            palette: buildPalettePayload(),
            ...(currentStrings ? { strings: currentStrings } : {}),
        });
    };

    const pushStateToWin = () => {
        if (!isAlive(win) || !config.visible) return;
        const now = Date.now();
        const elapsedSec = currentMeta.state === 'playing'
            ? Math.max(0, now - (Number(currentMeta.capturedAt) || now)) / 1000
            : 0;
        const livePosition = currentMeta.position + elapsedSec;
        sendToWin(IPC_STATE, {
            trackRevision: currentTrackRevision,
            starts: currentTrack.starts,
            cues: currentTrack.cues,
            song: currentMeta.song,
            state: currentMeta.state,
            position: livePosition,
            duration: currentMeta.duration,
            offsetSec: currentMeta.offsetSec,
            capturedAt: now,
            theme: currentMeta.theme,
            palette: buildPalettePayload(),
        });
    };

    const applyAlwaysOnTop = () => {
        if (!isAlive(win)) return;
        try {
            win.setAlwaysOnTop(Boolean(config.alwaysOnTop), config.alwaysOnTop ? 'screen-saver' : 'normal');
            win.setVisibleOnAllWorkspaces(Boolean(config.alwaysOnTop), { visibleOnFullScreen: true });
        } catch (error) {
            api.log.warn('[libretto:desktop] 设置置顶状态失败', error);
        }
    };

    const stopTopmostTimer = () => {
        if (topmostTimer) clearInterval(topmostTimer);
        topmostTimer = null;
    };

    const syncTopmostTimer = () => {
        stopTopmostTimer();
        if (disposed || !config.visible || !config.alwaysOnTop) return;
        topmostTimer = setInterval(() => {
            if (!disposed && config.visible && config.alwaysOnTop && isAlive(win)) {
                applyAlwaysOnTop();
            }
        }, 3000);
    };

    const stopLockPoll = () => {
        if (lockPollTimer) clearInterval(lockPollTimer);
        lockPollTimer = null;
    };

    const updateLockPassthrough = () => {
        if (!isAlive(win) || !config.locked || !config.visible) return;
        const cursor = readCursorPoint();
        if (!cursor) return;
        const bounds = win.getBounds();
        const overUnlock = pointInRect(cursor.x - bounds.x, cursor.y - bounds.y, unlockRect, 6);
        try {
            win.setIgnoreMouseEvents(!overUnlock, { forward: true });
        } catch (error) {
            api.log.warn('[libretto:desktop] 更新鼠标穿透失败', error);
        }
        if (overUnlock !== lastLockHover) {
            lastLockHover = overUnlock;
            sendToWin(IPC_LOCK_HOVER, { hover: overUnlock });
        }
    };

    const applyLockState = () => {
        stopLockPoll();
        lastLockHover = false;
        if (!isAlive(win)) return;
        try {
            win.setIgnoreMouseEvents(Boolean(config.locked), { forward: true });
        } catch (error) {
            api.log.warn('[libretto:desktop] 设置鼠标穿透失败', error);
        }
        sendToWin(IPC_LOCK_HOVER, { hover: false });
        if (config.locked && config.visible) {
            lockPollTimer = setInterval(updateLockPassthrough, LOCK_POLL_MS);
            updateLockPassthrough();
        }
    };

    const applyWindowWidth = () => {
        if (!isAlive(win) || dragOrigin) return;
        const current = win.getBounds();
        const next = clampBounds({
            x: current.x + (current.width - config.width) / 2,
            y: current.y,
            width: config.width,
            height: current.height,
        });
        if (current.x !== next.x || current.y !== next.y || current.width !== next.width) {
            win.setBounds(next);
            scheduleSaveBounds();
        }
    };

    const scheduleLayoutHeight = (heightValue) => {
        const nextHeight = clamp(Math.round(Number(heightValue) || 0), 88, 420);
        if (!Number.isFinite(nextHeight)) return;
        if (dragOrigin) {
            pendingLayoutHeight = nextHeight;
            return;
        }
        if (layoutTimer) clearTimeout(layoutTimer);
        layoutTimer = setTimeout(() => {
            layoutTimer = null;
            if (!isAlive(win) || disposed || dragOrigin) return;
            const current = win.getBounds();
            if (Math.abs(current.height - nextHeight) < 2) return;
            const next = clampBounds({
                x: current.x,
                y: current.y + current.height - nextHeight,
                width: current.width,
                height: nextHeight,
            });
            win.setBounds(next);
            scheduleSaveBounds();
        }, 24);
    };

    const stepPointerDrag = () => {
        if (!isAlive(win) || !dragOrigin || !dragWindowOrigin || !dragFrozenSize) return;
        const cursor = readCursorPoint();
        if (!cursor) return;
        const safe = clampBounds({
            x: Math.round(dragWindowOrigin.x + (cursor.x - dragOrigin.x)),
            y: Math.round(dragWindowOrigin.y + (cursor.y - dragOrigin.y)),
            width: dragFrozenSize.width,
            height: dragFrozenSize.height,
        });
        const current = win.getBounds();
        if (current.x === safe.x && current.y === safe.y
            && current.width === safe.width && current.height === safe.height) {
            return;
        }
        try {
            win.setBounds(safe);
        } catch (error) {
            api.log.warn('[libretto:desktop] 拖动桌面歌词窗口失败', error);
            endPointerDrag();
        }
    };

    const beginPointerDrag = (payload) => {
        if (!isAlive(win) || config.locked) return;
        const cursor = readCursorPoint() || (
            Number.isFinite(Number(payload?.x)) && Number.isFinite(Number(payload?.y))
                ? { x: Number(payload.x), y: Number(payload.y) }
                : null
        );
        if (!cursor) return;
        const bounds = win.getBounds();
        if (dragTimer) clearInterval(dragTimer);
        dragOrigin = cursor;
        dragWindowOrigin = { x: bounds.x, y: bounds.y };
        dragFrozenSize = { width: bounds.width, height: bounds.height };
        dragTimer = setInterval(stepPointerDrag, DRAG_POLL_MS);
    };

    const endPointerDrag = () => {
        if (dragTimer) clearInterval(dragTimer);
        dragTimer = null;
        const pendingHeight = pendingLayoutHeight;
        pendingLayoutHeight = null;
        dragOrigin = null;
        dragWindowOrigin = null;
        dragFrozenSize = null;
        if (isAlive(win)) {
            scheduleSaveBounds();
            if (pendingHeight !== null) scheduleLayoutHeight(pendingHeight);
        }
    };

    const seedFromRuntimeSnapshot = () => {
        if (currentTrackRevision) return;
        try {
            const snapshot = api.runtime.getPlaybackSnapshot();
            if (!snapshot || !model) return;
            currentTrackRevision = `snap:${snapshot.song?.source || ''}:${snapshot.song?.id || ''}:${snapshot.song?.title || ''}`;
            currentTrack = model.prepareDesktopLyricTrack(snapshot.lines || []);
            currentMeta = {
                song: snapshot.song ?? null,
                state: snapshot.state || 'stopped',
                position: Number(snapshot.position) || 0,
                duration: Number(snapshot.duration) || 0,
                offsetSec: 0,
                capturedAt: Date.now(),
                theme: snapshot.theme ?? currentMeta.theme,
            };
        } catch {
            // 无快照或未就绪时等待客户端主动推送。
        }
    };

    const createWindow = async () => {
        if (disposed || isAlive(win) || creatingWin) return win;
        await loadModel();
        if (disposed || isAlive(win)) return win;
        creatingWin = true;
        const bounds = resolveInitialBounds();
        try {
            win = new BrowserWindow({
                ...bounds,
                frame: false,
                transparent: true,
                backgroundColor: '#00000000',
                hasShadow: false,
                resizable: false,
                movable: true,
                minimizable: false,
                maximizable: false,
                fullscreenable: false,
                skipTaskbar: true,
                alwaysOnTop: Boolean(config.alwaysOnTop),
                acceptFirstMouse: true,
                show: false,
                title: '台本桌面歌词',
                webPreferences: {
                    preload: path.join(__dirname, 'desktopLyricPreload.cjs'),
                    nodeIntegration: false,
                    contextIsolation: true,
                    sandbox: true,
                    backgroundThrottling: false,
                    webSecurity: true,
                },
            });
        } finally {
            creatingWin = false;
        }

        applyAlwaysOnTop();
        win.setMenuBarVisibility(false);

        win.once('ready-to-show', () => {
            if (!isAlive(win) || disposed) return;
            seedFromRuntimeSnapshot();
            pushConfigToWin();
            applyLockState();
            pushStateToWin();
            if (config.visible) {
                win.showInactive();
                syncTopmostTimer();
            }
            api.rpc.send('desktop-lyric.request-sync');
        });

        win.on('moved', scheduleSaveBounds);
        win.on('close', (event) => {
            if (disposed || !isAlive(win)) return;
            event.preventDefault();
            hideWindow();
        });
        win.on('closed', () => {
            win = null;
            stopLockPoll();
            stopTopmostTimer();
        });
        win.webContents.on('render-process-gone', (_event, details) => {
            api.log.warn('[libretto:desktop] 桌面歌词窗口渲染进程异常退出', details);
            if (!disposed && isAlive(win)) {
                try {
                    win.destroy();
                } catch { /* ignore */ }
                win = null;
                if (config.visible && hostWindows.size > 0) {
                    void createWindow();
                }
            }
        });

        await win.loadFile(path.join(__dirname, 'desktopLyric.html'));
        return win;
    };

    const showWindow = async (unlock = false) => {
        if (disposed) return;
        config.visible = true;
        if (unlock) config.locked = false;
        persistWindowFlags();
        await createWindow();
        if (disposed || !isAlive(win) || !config.visible) return;
        seedFromRuntimeSnapshot();
        applyAlwaysOnTop();
        applyLockState();
        pushConfigToWin();
        pushStateToWin();
        win.showInactive();
        try {
            win.moveTop();
        } catch { /* ignore */ }
        syncTopmostTimer();
        notifyClientState();
        api.rpc.send('desktop-lyric.request-sync');
    };

    const hideWindow = () => {
        config.visible = false;
        endPointerDrag();
        stopLockPoll();
        stopTopmostTimer();
        persistWindowFlags();
        if (isAlive(win)) win.hide();
        notifyClientState();
    };

    const focusHostApp = () => {
        const candidates = [...hostWindows].filter(isAlive);
        const target = candidates.find((candidate) => candidate.isVisible())
            || BrowserWindow.getAllWindows().find((candidate) => candidate !== win && isAlive(candidate));
        if (!target) return;
        try {
            if (target.isMinimized()) target.restore();
            target.show();
            target.focus();
        } catch (error) {
            api.log.warn('[libretto:desktop] 切回 Folia 主窗口失败', error);
        }
    };

    const resetPosition = async () => {
        persistedBounds = null;
        void api.storage.delete(STORAGE_BOUNDS_KEY).catch(() => {});
        if (!config.visible) {
            await showWindow(true);
        }
        if (!isAlive(win)) return;
        const area = screen.getPrimaryDisplay().workArea;
        const current = win.getBounds();
        const next = clampBounds({
            x: area.x + (area.width - config.width) / 2,
            y: area.y + area.height - current.height - 56,
            width: config.width,
            height: current.height,
        });
        win.setBounds(next);
        persistedBounds = { x: next.x, y: next.y };
        void api.storage.set(STORAGE_BOUNDS_KEY, persistedBounds).catch(() => {});
    };

    const applyConfigPatch = async (patch, options = {}) => {
        await loadModel();
        if (disposed) return config;
        const previous = config;
        config = model.normalizeDesktopLyricConfig({
            ...config,
            ...(patch && typeof patch === 'object' ? patch : {}),
        });
        if (previous.visible !== config.visible || previous.locked !== config.locked) {
            persistWindowFlags();
        }
        if (previous.width !== config.width) {
            applyWindowWidth();
        }
        if (previous.alwaysOnTop !== config.alwaysOnTop) {
            applyAlwaysOnTop();
            syncTopmostTimer();
        }
        if (previous.locked !== config.locked) {
            applyLockState();
        }
        pushConfigToWin();
        if (options.notifyClient) {
            notifyClientState(options.clientPatch ?? null);
        }
        return config;
    };

    const onWindowCommand = (_event, name, payload) => {
        if (!isAlive(win) || _event.sender !== win.webContents || disposed) return;
        try {
            switch (String(name || '')) {
                case 'playback': {
                    const action = String(payload?.action || '');
                    if (['prev', 'toggle', 'next'].includes(action)) {
                        api.rpc.send('desktop-lyric.playback', { action });
                    }
                    break;
                }
                case 'layout':
                    scheduleLayoutHeight(payload?.height);
                    break;
                case 'regions': {
                    const rect = payload?.unlockRect;
                    unlockRect = rect && [rect.x, rect.y, rect.width, rect.height].every(Number.isFinite)
                        ? { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
                        : null;
                    if (config.locked && config.visible) updateLockPassthrough();
                    break;
                }
                case 'drag-start':
                    beginPointerDrag(payload);
                    break;
                case 'drag-end':
                    endPointerDrag();
                    break;
                case 'lock':
                    void applyConfigPatch({ locked: true }, { notifyClient: true });
                    break;
                case 'unlock':
                    void applyConfigPatch({ locked: false }, { notifyClient: true });
                    break;
                case 'hide':
                    hideWindow();
                    break;
                case 'focus-app':
                    focusHostApp();
                    break;
                case 'font-delta': {
                    const delta = Number(payload?.delta) || 0;
                    const nextFont = clamp(config.fontSize + delta, 16, 40);
                    void applyConfigPatch({ fontSize: nextFont }, {
                        notifyClient: true,
                        clientPatch: { fontSize: nextFont },
                    });
                    break;
                }
                case 'toggle-surface': {
                    const nextSurface = config.surface === 'card' ? 'transparent' : 'card';
                    void applyConfigPatch({ surface: nextSurface }, {
                        notifyClient: true,
                        clientPatch: { surface: nextSurface },
                    });
                    break;
                }
                default:
                    break;
            }
        } catch (error) {
            endPointerDrag();
            api.log.warn(`[libretto:desktop] 处理窗口指令 ${String(name)} 失败`, error);
        }
    };

    const onWindowReady = (event) => {
        if (!isAlive(win) || event.sender !== win.webContents || disposed) return;
        seedFromRuntimeSnapshot();
        pushConfigToWin();
        applyLockState();
        pushStateToWin();
        api.rpc.send('desktop-lyric.request-sync');
    };

    const trackHostWindow = (browserWindow) => {
        if (!browserWindow || browserWindow === win || browserWindow.isDestroyed()) return;
        if (hostWindows.has(browserWindow)) return;
        hostWindows.add(browserWindow);
        browserWindow.once('closed', () => {
            hostWindows.delete(browserWindow);
            if (disposed) return;
            if (hostEmptyTimer) clearTimeout(hostEmptyTimer);
            hostEmptyTimer = setTimeout(() => {
                hostEmptyTimer = null;
                for (const candidate of BrowserWindow.getAllWindows()) {
                    trackHostWindow(candidate);
                }
                if (hostWindows.size === 0 && isAlive(win)) {
                    win.destroy();
                }
            }, HOST_EMPTY_GRACE_MS);
        });
    };

    const onBrowserWindowCreated = (_event, browserWindow) => {
        if (creatingWin || browserWindow === win) return;
        trackHostWindow(browserWindow);
    };

    api.rpc.handle('desktop-lyric.sync', async (payload) => {
        await loadModel();
        if (disposed || !payload || typeof payload !== 'object') return null;
        if (typeof payload.trackRevision === 'string' && payload.trackRevision !== currentTrackRevision) {
            currentTrackRevision = payload.trackRevision;
            currentTrack = model.prepareDesktopLyricTrack(Array.isArray(payload.lines) ? payload.lines : []);
        } else if (Array.isArray(payload.lines) && currentTrack.cues.length === 0 && payload.lines.length > 0) {
            currentTrack = model.prepareDesktopLyricTrack(payload.lines);
        }
        currentMeta = {
            song: payload.song ?? null,
            state: typeof payload.state === 'string' ? payload.state : 'stopped',
            position: Number(payload.position) || 0,
            duration: Number(payload.duration) || 0,
            offsetSec: Number(payload.offsetSec) || 0,
            capturedAt: Number(payload.capturedAt) || Date.now(),
            theme: payload.theme ?? currentMeta.theme,
        };
        pushStateToWin();
        return { ok: true };
    });

    api.rpc.handle('desktop-lyric.config', async (patch) => {
        if (patch && typeof patch === 'object' && patch.strings && typeof patch.strings === 'object') {
            currentStrings = patch.strings;
        }
        const next = await applyConfigPatch(patch, { notifyClient: false });
        return { visible: next.visible, locked: next.locked };
    });

    api.rpc.handle('desktop-lyric.toggle', async () => {
        await loadModel();
        if (!config.visible) {
            await showWindow(true);
        } else if (config.locked) {
            await applyConfigPatch({ locked: false }, { notifyClient: true });
        } else {
            hideWindow();
        }
        return { visible: config.visible, locked: config.locked };
    });

    api.rpc.handle('desktop-lyric.toggle-lock', async () => {
        await loadModel();
        if (!config.visible) {
            await showWindow(true);
        } else {
            await applyConfigPatch({ locked: !config.locked }, { notifyClient: true });
        }
        return { visible: config.visible, locked: config.locked };
    });

    api.rpc.handle('desktop-lyric.reset-position', async () => {
        await loadModel();
        await resetPosition();
        return { visible: config.visible, locked: config.locked };
    });

    api.rpc.handle('desktop-lyric.get-state', () => ({
        visible: Boolean(config.visible),
        locked: Boolean(config.locked),
    }));

    ipcMain.on(IPC_COMMAND, onWindowCommand);
    ipcMain.on(IPC_READY, onWindowReady);
    app.on('browser-window-created', onBrowserWindowCreated);
    for (const candidate of BrowserWindow.getAllWindows()) {
        trackHostWindow(candidate);
    }

    const start = async () => {
        await loadModel();
        if (disposed) return;
        const [savedFlags, savedBounds] = await Promise.all([
            api.storage.get(STORAGE_WINDOW_KEY).catch(() => null),
            api.storage.get(STORAGE_BOUNDS_KEY).catch(() => null),
        ]);
        if (disposed) return;
        if (savedBounds && typeof savedBounds === 'object') {
            persistedBounds = savedBounds;
        }
        if (savedFlags && typeof savedFlags === 'object') {
            config.visible = savedFlags.visible === true;
            config.locked = savedFlags.locked === true;
        }
        if (config.visible) {
            await showWindow(false);
        } else {
            notifyClientState();
        }
    };

    void start().catch((error) => api.log.error('[libretto:desktop] 启动桌面歌词失败', error));

    api.onDispose(() => {
        disposed = true;
        endPointerDrag();
        stopLockPoll();
        stopTopmostTimer();
        if (layoutTimer) clearTimeout(layoutTimer);
        if (boundsSaveTimer) clearTimeout(boundsSaveTimer);
        if (hostEmptyTimer) clearTimeout(hostEmptyTimer);
        layoutTimer = null;
        boundsSaveTimer = null;
        hostEmptyTimer = null;
        try {
            ipcMain.removeListener(IPC_COMMAND, onWindowCommand);
        } catch { /* ignore */ }
        try {
            ipcMain.removeListener(IPC_READY, onWindowReady);
        } catch { /* ignore */ }
        try {
            app.removeListener('browser-window-created', onBrowserWindowCreated);
        } catch { /* ignore */ }
        hostWindows.clear();
        if (isAlive(win)) {
            try {
                win.destroy();
            } catch { /* ignore */ }
        }
        win = null;
    });
};
