import { app } from 'electron'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { createDefaultSettings, DEFAULT_TEMPLATE } from '@shared/defaults'
import type {
  AppSettings,
  Rect,
  SettingsPatch,
  TaskbarClockSettings,
  TimeSyncSettings,
  WidgetSettings,
  WidgetSizePreset
} from '@shared/types'

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n))
}

function isNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v)
}

function asBool(v: unknown, fallback: boolean): boolean {
  return typeof v === 'boolean' ? v : fallback
}

export function sanitizeRect(value: unknown): Rect | null {
  if (!value || typeof value !== 'object') return null
  const r = value as Record<string, unknown>
  if (!isNum(r.x) || !isNum(r.y) || !isNum(r.width) || !isNum(r.height)) return null
  return {
    x: Math.round(r.x),
    y: Math.round(r.y),
    width: Math.round(clamp(r.width, 120, 6000)),
    height: Math.round(clamp(r.height, 60, 4000))
  }
}

function normalizePreset(value: unknown, fallback: WidgetSizePreset): WidgetSizePreset {
  return value === 'small' || value === 'medium' || value === 'large' ? value : fallback
}

function normalizeTemplate(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback
  const normalized = value.replace(/\r\n/g, '\n')
  if (normalized.trim().length === 0) return fallback
  return normalized.slice(0, 240)
}

function normalizeSettings(raw: unknown): AppSettings {
  const def = createDefaultSettings()
  const src = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const w = (src.widget && typeof src.widget === 'object' ? src.widget : {}) as Record<string, unknown>
  const tc = (src.taskbarClock && typeof src.taskbarClock === 'object'
    ? src.taskbarClock
    : {}) as Record<string, unknown>
  const ts = (src.timeSync && typeof src.timeSync === 'object'
    ? src.timeSync
    : {}) as Record<string, unknown>
  const gr = (src.grid && typeof src.grid === 'object' ? src.grid : {}) as Record<string, unknown>
  return {
    weekStart: src.weekStart === 0 ? 0 : src.weekStart === 1 ? 1 : def.weekStart,
    autoStart: asBool(src.autoStart, def.autoStart),
    widget: {
      visible: asBool(w.visible, def.widget.visible),
      pinned: asBool(w.pinned, def.widget.pinned),
      locked: asBool(w.locked, def.widget.locked),
      bgColor:
        typeof w.bgColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(w.bgColor)
          ? w.bgColor.toLowerCase()
          : def.widget.bgColor,
      opacity: isNum(w.opacity) ? clamp(w.opacity, 0.3, 1) : def.widget.opacity,
      preset: normalizePreset(w.preset, def.widget.preset),
      bounds: sanitizeRect(w.bounds) ?? { ...def.widget.bounds }
    },
    taskbarClock: {
      enabled: asBool(tc.enabled, def.taskbarClock.enabled),
      template: normalizeTemplate(tc.template, DEFAULT_TEMPLATE),
      fontSize: isNum(tc.fontSize) ? clamp(Math.round(tc.fontSize), 8, 20) : def.taskbarClock.fontSize,
      colorMode:
        tc.colorMode === 'light' || tc.colorMode === 'dark' || tc.colorMode === 'auto'
          ? tc.colorMode
          : 'auto'
    },
    timeSync: {
      auto: asBool(ts.auto, def.timeSync.auto),
      intervalMinutes: isNum(ts.intervalMinutes)
        ? clamp(Math.round(ts.intervalMinutes), 1, 1440)
        : def.timeSync.intervalMinutes
    },
    mainBounds: sanitizeRect(src.mainBounds),
    grid: {
      visible: asBool(gr.visible, def.grid.visible),
      color:
        typeof gr.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(gr.color)
          ? gr.color.toLowerCase()
          : def.grid.color,
      opacity: isNum(gr.opacity) ? clamp(gr.opacity, 0.05, 0.6) : def.grid.opacity
    },
    originalShortDate:
      typeof src.originalShortDate === 'string' && src.originalShortDate.length > 0
        ? src.originalShortDate.slice(0, 80)
        : null
  }
}

let settingsPath = ''
let settings: AppSettings = createDefaultSettings()
let saveTimer: NodeJS.Timeout | null = null

export function initStore(): AppSettings {
  settingsPath = join(app.getPath('userData'), 'settings.json')
  try {
    if (existsSync(settingsPath)) {
      const raw = JSON.parse(readFileSync(settingsPath, 'utf8'))
      settings = normalizeSettings(raw)
    } else {
      settings = createDefaultSettings()
    }
  } catch (err) {
    console.warn('[store] 读取设置失败，使用默认设置', err)
    settings = createDefaultSettings()
  }
  return getSettingsSnapshot()
}

export function getSettingsSnapshot(): AppSettings {
  return {
    ...settings,
    widget: { ...settings.widget, bounds: { ...settings.widget.bounds } },
    taskbarClock: { ...settings.taskbarClock },
    timeSync: { ...settings.timeSync },
    mainBounds: settings.mainBounds ? { ...settings.mainBounds } : null,
    grid: { ...settings.grid }
  }
}

export function getSettings(): AppSettings {
  return settings
}

function scheduleSave(): void {
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    saveTimer = null
    flushStore()
  }, 200)
}

export function flushStore(): void {
  if (!settingsPath) return
  if (saveTimer) {
    clearTimeout(saveTimer)
    saveTimer = null
  }
  try {
    mkdirSync(dirname(settingsPath), { recursive: true })
    const tmp = `${settingsPath}.tmp`
    writeFileSync(tmp, JSON.stringify(settings, null, 2), 'utf8')
    renameSync(tmp, settingsPath)
  } catch (err) {
    console.warn('[store] 保存设置失败', err)
  }
}

export function patchSettings(patch: SettingsPatch): AppSettings {
  const current = settings
  const nextWidget: WidgetSettings = { ...current.widget }
  const nextTaskbar: TaskbarClockSettings = { ...current.taskbarClock }
  const nextTimeSync: TimeSyncSettings = { ...current.timeSync }
  const nextGrid = { ...current.grid }

  if (patch.widget) {
    const p = patch.widget
    if (typeof p.visible === 'boolean') nextWidget.visible = p.visible
    if (typeof p.pinned === 'boolean') nextWidget.pinned = p.pinned
    if (typeof p.locked === 'boolean') nextWidget.locked = p.locked
    if (typeof p.bgColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(p.bgColor)) {
      nextWidget.bgColor = p.bgColor.toLowerCase()
    }
    if (isNum(p.opacity)) nextWidget.opacity = clamp(p.opacity, 0.3, 1)
    if (p.preset !== undefined) nextWidget.preset = normalizePreset(p.preset, nextWidget.preset)
    if (p.bounds !== undefined) {
      const rect = sanitizeRect(p.bounds)
      if (rect) nextWidget.bounds = rect
    }
  }

  if (patch.taskbarClock) {
    const p = patch.taskbarClock
    if (typeof p.enabled === 'boolean') nextTaskbar.enabled = p.enabled
    if (p.template !== undefined) nextTaskbar.template = normalizeTemplate(p.template, nextTaskbar.template)
    if (isNum(p.fontSize)) nextTaskbar.fontSize = clamp(Math.round(p.fontSize), 8, 20)
    if (p.colorMode === 'auto' || p.colorMode === 'light' || p.colorMode === 'dark') {
      nextTaskbar.colorMode = p.colorMode
    }
  }

  if (patch.timeSync) {
    const p = patch.timeSync
    if (typeof p.auto === 'boolean') nextTimeSync.auto = p.auto
    if (isNum(p.intervalMinutes)) nextTimeSync.intervalMinutes = clamp(Math.round(p.intervalMinutes), 1, 1440)
  }

  if (patch.grid) {
    const p = patch.grid
    if (typeof p.visible === 'boolean') nextGrid.visible = p.visible
    if (typeof p.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(p.color)) {
      nextGrid.color = p.color.toLowerCase()
    }
    if (isNum(p.opacity)) nextGrid.opacity = clamp(p.opacity, 0.05, 0.6)
  }

  settings = {
    weekStart: patch.weekStart === 0 || patch.weekStart === 1 ? patch.weekStart : current.weekStart,
    autoStart: typeof patch.autoStart === 'boolean' ? patch.autoStart : current.autoStart,
    widget: nextWidget,
    taskbarClock: nextTaskbar,
    timeSync: nextTimeSync,
    mainBounds: patch.mainBounds === undefined ? current.mainBounds : sanitizeRect(patch.mainBounds),
    grid: nextGrid,
    originalShortDate:
      patch.originalShortDate === undefined
        ? current.originalShortDate
        : typeof patch.originalShortDate === 'string' && patch.originalShortDate.length > 0
          ? patch.originalShortDate.slice(0, 80)
          : null
  }

  scheduleSave()
  return getSettingsSnapshot()
}

