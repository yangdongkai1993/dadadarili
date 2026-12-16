import type {
  AppSettings,
  HolidayData,
  HolidayUpdateResult,
  SettingsPatch,
  TaskbarRenderState,
  TimeSyncState
} from './types'

export interface AppApi {
  platform: string
  isMainView: boolean
  isWidgetView: boolean
  isTaskbarView: boolean
  isSettingsView: boolean
  isDetailView: boolean

  getSettings(): Promise<AppSettings>
  patchSettings(patch: SettingsPatch): Promise<AppSettings>
  onSettingsChanged(cb: (settings: AppSettings) => void): () => void

  getTimeState(): Promise<TimeSyncState>
  /** 同步北京时间（仅更新软件内时间显示，不修改系统时间、不需要 UAC） */
  syncTimeNow(): Promise<TimeSyncState>
  /** 将 Windows 系统时间修改为当前软件显示时间（需要 UAC 授权） */
  syncSystemTimeNow(): Promise<TimeSyncState>
  onTimeState(cb: (state: TimeSyncState) => void): () => void

  getTaskbarState(): Promise<TaskbarRenderState>
  onTaskbarState(cb: (state: TaskbarRenderState) => void): () => void

  getHolidayData(): Promise<HolidayData>
  updateHolidayData(): Promise<HolidayUpdateResult>
  onHolidayUpdated(cb: (data: HolidayData) => void): () => void

  openSettings(): void
  hideSettingsWindow(): void
  onOpenSettings(cb: () => void): () => void

  toggleWidget(): void
  taskbarSystemClick(): void
  showTaskbarMenu(): void

  showDayDetail(dateKey: string): void
  hideDayDetail(): void
  getDetailDate(): Promise<string>
  onDetailDate(cb: (dateKey: string) => void): () => void
}
