'use strict';
/**
 * 运行时错误窗口（独立 BrowserWindow）的预加载脚本。
 * 只暴露三个能力：读取主进程记录的错误数据 / 通知播放器重新开始 / 监听错误更新。
 */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('k4pErrView', {
  init: () => ipcRenderer.invoke('k4p-errview-init'),
  restart: () => ipcRenderer.invoke('k4p-errview-restart'),
  onUpdate: (cb) => {
    if (typeof cb !== 'function') return () => {};
    const h = (_e, payload) => cb(payload);
    ipcRenderer.on('k4p-err-update', h);
    return () => ipcRenderer.removeListener('k4p-err-update', h);
  },
});
