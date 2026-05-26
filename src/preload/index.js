import { contextBridge, ipcRenderer } from 'electron'
import { electronAPI } from '@electron-toolkit/preload'

const api = {
  startScrape: (payload) => ipcRenderer.invoke('scrape:start', payload),
  stopScrape: () => ipcRenderer.invoke('scrape:stop'),
  exportData: (format, data) => ipcRenderer.invoke('export:data', { format, data }),
  exportCustom: (format, items) => ipcRenderer.invoke('export:custom', { format, items }),
  downloadMedia: (items) => ipcRenderer.invoke('download:media', { items }),
  downloadMediaBatch: (items) => ipcRenderer.invoke('download:media', { items }),
  downloadMediaZip: (items, label) => ipcRenderer.invoke('download:media:zip', { items, label }),
  importCookies: () => ipcRenderer.invoke('auth:cookies:import'),
  settingsGet: () => ipcRenderer.invoke('settings:get'),
  settingsSet: (data) => ipcRenderer.invoke('settings:set', data),
  settingsReset: () => ipcRenderer.invoke('settings:reset'),
  onScrapeProgress: (cb) => {
    const listener = (_e, msg) => cb(msg)
    ipcRenderer.on('scrape:progress', listener)
    return () => ipcRenderer.removeListener('scrape:progress', listener)
  },
  onScrapeResult: (cb) => {
    const listener = (_e, data) => cb(data)
    ipcRenderer.on('scrape:result', listener)
    return () => ipcRenderer.removeListener('scrape:result', listener)
  },
  onScrapeError: (cb) => {
    const listener = (_e, err) => cb(err)
    ipcRenderer.on('scrape:error', listener)
    return () => ipcRenderer.removeListener('scrape:error', listener)
  },
  onLog: (cb) => {
    const listener = (_e, line) => cb(line)
    ipcRenderer.on('log:line', listener)
    return () => ipcRenderer.removeListener('log:line', listener)
  },
  openExternal: (url) => electronAPI?.shell?.openExternal?.(url),
  historyAdd: (entry) => ipcRenderer.invoke('history:add', entry),
  historyList: (opts) => ipcRenderer.invoke('history:list', opts),
  historyUpdate: (payload) => ipcRenderer.invoke('history:update', payload),
  historyDelete: (payload) => ipcRenderer.invoke('history:delete', payload),
  historyInit: () => ipcRenderer.invoke('history:init'),
  agentPlan: (payload) => ipcRenderer.invoke('agent:plan', payload),
  agentSuper: (payload) => ipcRenderer.invoke('agent:super', payload),
  saveFile: (payload) => ipcRenderer.invoke('file:save', payload),
  pickStart: () => ipcRenderer.invoke('picker:start'),
  pickStop: () => ipcRenderer.invoke('picker:stop'),
  openCustomWindow: (state) => ipcRenderer.invoke('custom:open', state || {}),
  customScrapeStart: (payload) => ipcRenderer.invoke('custom-scrape:start', payload),
  customScrapeStop: () => ipcRenderer.invoke('custom-scrape:stop'),
  onCustomState: (cb) => {
    const listener = (_e, data) => cb(data || {})
    ipcRenderer.on('custom:state', listener)
    return () => ipcRenderer.removeListener('custom:state', listener)
  },

  windowMinimize: () => ipcRenderer.invoke('window:minimize'),
  windowMaximize: () => ipcRenderer.invoke('window:maximize'),
  windowUnmaximize: () => ipcRenderer.invoke('window:unmaximize'),
  windowClose: () => ipcRenderer.invoke('window:close'),
  windowIsMaximized: () => ipcRenderer.invoke('window:is-maximized')
}

if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('electron', electronAPI)
    contextBridge.exposeInMainWorld('api', api)
  } catch (error) {
    console.error(error)
  }
} else {
  window.electron = electronAPI
  window.api = api
}
