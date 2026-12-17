import { contextBridge, ipcRenderer } from 'electron'
import { IPC } from '@shared/ipc'
import type { AppApi } from '@shared/api'
import type {
  AppSettings,
  HolidayData,
  HolidayUpdateResult,
  SettingsPatch,
  TaskbarRenderState,
  TimeSyncState
} from '@shared/types'

function subscribe<T>(channel: string, callback: (payload: T) => void): () => void {
  const listener = (_event: Electron.IpcRendererEvent, payload: T): void => {
    callback(payload)
  }
  ipcRenderer.on(channel, listener)
  return () => {
    ipcRenderer.removeListener(channel, listener)
  }
}

declare const location: { search: string } | undefined

const view = (() => {
  try {
    const search = typeof location !== 'undefined' && location ? location.search : ''
    return new URLSearchParams(search).get('view') ?? 'main'
  } catch {
    return 'main'
  }
})()

const api: AppApi = {
  platform: process.platform,
  isMainView: view === 'main',
  isWidgetView: view === 'widget',
  isTaskbarView: view === 'taskbar',
  isSettingsView: view === 'settings',
  isDetailView: view === 'detail',

  initialSettings: (() => {
    if (view !== 'widget' && view !== 'settings') return null
    try {
      return (ipcRenderer.sendSync(IPC.settingsGetSync) as AppSettings | null) ?? null
    } catch {
      return null
    }
  })(),
  initialTimeState: (() => {
    if (view === 'taskbar') return null
    try {
      return (ipcRenderer.sendSync(IPC.timeGetStateSync) as TimeSyncState | null) ?? null
    } catch {
      return null
    }
  })(),
  initialDetailDate: (() => {
    if (view !== 'detail') return ''
    try {
      return (ipcRenderer.sendSync(IPC.detailGetDateSync) as string) ?? ''
    } catch {
      return ''
    }
  })(),
  notifyReady: () => ipcRenderer.send(IPC.uiReady),

  getSettings: () => ipcRenderer.invoke(IPC.settingsGet) as Promise<AppSettings>,
  patchSettings: (patch: SettingsPatch) =>
    ipcRenderer.invoke(IPC.settingsPatch, patch) as Promise<AppSettings>,
  onSettingsChanged: (callback) => subscribe<AppSettings>(IPC.settingsChanged, callback),

  getTimeState: () => ipcRenderer.invoke(IPC.timeGetState) as Promise<TimeSyncState>,
  syncTimeNow: () => ipcRenderer.invoke(IPC.timeSyncNow) as Promise<TimeSyncState>,
  syncSystemTimeNow: () => ipcRenderer.invoke(IPC.timeSyncSystem) as Promise<TimeSyncState>,
  onTimeState: (callback) => subscribe<TimeSyncState>(IPC.timeStateChanged, callback),

  getTaskbarState: () => ipcRenderer.invoke(IPC.taskbarGetState) as Promise<TaskbarRenderState>,
  onTaskbarState: (callback) => subscribe<TaskbarRenderState>(IPC.taskbarStateChanged, callback),

  getHolidayData: () => ipcRenderer.invoke(IPC.holidayGetData) as Promise<HolidayData>,
  updateHolidayData: () => ipcRenderer.invoke(IPC.holidayUpdate) as Promise<HolidayUpdateResult>,
  onHolidayUpdated: (callback) => subscribe<HolidayData>(IPC.holidayUpdated, callback),

  openSettings: () => ipcRenderer.send(IPC.windowOpenSettings),
  hideSettingsWindow: () => ipcRenderer.send(IPC.settingsWindowHide),
  onOpenSettings: (callback) => subscribe<null>(IPC.openSettingsRequest, () => callback()),

  toggleWidget: () => ipcRenderer.send(IPC.widgetToggle),
  taskbarSystemClick: () => ipcRenderer.send(IPC.taskbarSystemClick),
  showTaskbarMenu: () => ipcRenderer.send(IPC.taskbarContextMenu),

  showDayDetail: (dateKey) => ipcRenderer.send(IPC.detailShow, dateKey),
  hideDayDetail: () => ipcRenderer.send(IPC.detailHide),
  getDetailDate: () => ipcRenderer.invoke(IPC.detailGetDate) as Promise<string>,
  onDetailDate: (callback) => subscribe<string>(IPC.detailDateChanged, callback)
}

contextBridge.exposeInMainWorld('api', api)
