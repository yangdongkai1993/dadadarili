import type { AppSettings, Rect, WidgetSizePreset } from './types'

/** 默认任务栏时间样式：时:分:秒 星期 节日 \n 年-月-日 农历月日 */
export const DEFAULT_TEMPLATE = '{HH}:{mm}:{ss} {week} {festival}\n{YYYY}-{MM}-{DD} {lunar}'

export interface TemplateToken {
  token: string
  label: string
  example: string
}

export const TEMPLATE_TOKENS: TemplateToken[] = [
  { token: '{HH}', label: '时(24h)', example: '15' },
  { token: '{mm}', label: '分', example: '37' },
  { token: '{ss}', label: '秒', example: '21' },
  { token: '{week}', label: '星期', example: '星期二' },
  { token: '{weekShort}', label: '周', example: '周二' },
  { token: '{festival}', label: '节日/节气', example: '元旦' },
  { token: '{YYYY}', label: '年', example: '2026' },
  { token: '{MM}', label: '月', example: '12' },
  { token: '{DD}', label: '日', example: '15' },
  { token: '{lunar}', label: '农历月日', example: '冬月初七' },
  { token: '{lunarMonth}', label: '农历月', example: '冬月' },
  { token: '{lunarDay}', label: '农历日', example: '初七' }
]

export const WIDGET_PRESETS: Record<WidgetSizePreset, { width: number; height: number; label: string }> = {
  small: { width: 320, height: 380, label: '小' },
  medium: { width: 400, height: 480, label: '中' },
  large: { width: 500, height: 620, label: '大' }
}

export const DEFAULT_WIDGET_BOUNDS: Rect = { x: 80, y: 120, width: 400, height: 480 }

export const DEFAULT_WIDGET_BG = '#eef4ff'
export const DEFAULT_GRID_COLOR = '#8b94a6'
export const DEFAULT_GRID_OPACITY = 0.24

export function createDefaultSettings(): AppSettings {
  return {
    weekStart: 1,
    autoStart: false,
    widget: {
      visible: true,
      pinned: false,
      locked: false,
      bgColor: DEFAULT_WIDGET_BG,
      opacity: 0.96,
      preset: 'medium',
      bounds: { ...DEFAULT_WIDGET_BOUNDS }
    },
    taskbarClock: {
      enabled: true,
      template: DEFAULT_TEMPLATE,
      fontSize: 12,
      colorMode: 'auto'
    },
    timeSync: {
      auto: true,
      intervalMinutes: 30
    },
    mainBounds: null,
    grid: {
      visible: true,
      color: DEFAULT_GRID_COLOR,
      opacity: DEFAULT_GRID_OPACITY
    },
    originalShortDate: null
  }
}
