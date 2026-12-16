export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export type WidgetSizePreset = 'small' | 'medium' | 'large'

export interface WidgetSettings {
  visible: boolean
  pinned: boolean
  locked: boolean
  /** 挂件卡片背景颜色 #rrggbb */
  bgColor: string
  /** 挂件卡片背景不透明度 0.3 - 1 */
  opacity: number
  preset: WidgetSizePreset
  bounds: Rect
}

export interface TaskbarClockSettings {
  enabled: boolean
  /** 支持 {HH} {mm} {ss} {week} 等占位符，\n 表示换行 */
  template: string
  fontSize: number
  colorMode: 'auto' | 'light' | 'dark'
}

export interface TimeSyncSettings {
  auto: boolean
  intervalMinutes: number
}

export interface GridSettings {
  visible: boolean
  /** 网格线颜色，十六进制如 #8b94a6 */
  color: string
  /** 网格亮度（不透明度）0.05 - 0.6 */
  opacity: number
}

export interface AppSettings {
  weekStart: 0 | 1
  autoStart: boolean
  widget: WidgetSettings
  taskbarClock: TaskbarClockSettings
  timeSync: TimeSyncSettings
  mainBounds: Rect | null
  grid: GridSettings
  /** 启用任务栏时钟前备份的系统短日期格式（sShortDate），用于恢复 */
  originalShortDate: string | null
}

export type TimeSyncStatus = 'idle' | 'syncing' | 'synced' | 'error'

export interface TimeSyncState {
  status: TimeSyncStatus
  /** 北京时间 = 本机时间 + offsetMs */
  offsetMs: number
  syncedAt: number | null
  server: string | null
  roundTripMs: number | null
  error: string | null
  /** 最近一次失败的服务器名（用于界面展示） */
  triedServers: string[]
  /** 上次成功校准 Windows 系统时间的时间戳 */
  systemSyncedAt: number | null
  /** 校准系统时间失败时的原因（如取消 UAC 授权） */
  systemError: string | null
}

export interface TaskbarRenderState {
  visible: boolean
  /** 从任务栏采样得到的背景色 RGB */
  bg: [number, number, number] | null
}

export type HolidayType = 'rest' | 'work'

export interface HolidayOverrideDay {
  name: string
  type: HolidayType
}

/** 日期键 YYYY-MM-DD -> 休/班覆盖信息 */
export type HolidayOverrideMap = Record<string, HolidayOverrideDay>

/** 联网更新的节假日调休数据 */
export interface HolidayData {
  /** 上次更新时间 ISO 字符串 */
  updatedAt: string | null
  /** 已包含数据的年份 */
  years: number[]
  /** 扁平化的日期覆盖表 */
  days: HolidayOverrideMap
}

export interface HolidayUpdateResult {
  ok: boolean
  message: string
  data: HolidayData
}

export type SettingsPatch = {
  weekStart?: 0 | 1
  autoStart?: boolean
  widget?: Partial<WidgetSettings>
  taskbarClock?: Partial<TaskbarClockSettings>
  timeSync?: Partial<TimeSyncSettings>
  mainBounds?: Rect | null
  grid?: Partial<GridSettings>
  originalShortDate?: string | null
}
