'use strict';

// 「台本浮签」桌面歌词窗口预加载桥接：仅暴露受限的定向 IPC 通道。
const { contextBridge, ipcRenderer } = require('electron');

const listen = (channel, callback) => {
    if (typeof callback !== 'function') {
        return () => {};
    }
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on(channel, listener);
    return () => ipcRenderer.removeListener(channel, listener);
};

contextBridge.exposeInMainWorld('librettoDesktopLyric', {
    onState: (callback) => listen('libretto-desktop-lyric:state', callback),
    onConfig: (callback) => listen('libretto-desktop-lyric:config', callback),
    onLockHover: (callback) => listen('libretto-desktop-lyric:lock-hover', callback),
    send: (name, payload) => ipcRenderer.send('libretto-desktop-lyric:command', name, payload),
    ready: () => ipcRenderer.send('libretto-desktop-lyric:ready'),
});
