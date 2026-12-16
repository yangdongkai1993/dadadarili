import { BrowserWindow, app, net } from 'electron'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { IPC } from '@shared/ipc'
import type {
  HolidayData,
  HolidayOverrideDay,
  HolidayOverrideMap,
  HolidayType,
  HolidayUpdateResult
} from '@shared/types'
import { setHolidayOverrides } from '@shared/utils/lunar'

interface HolidayFile {
  updatedAt: string | null
  /** 年份 -> (YYYY-MM-DD -> 休/班信息) */
  years: Record<string, Record<string, HolidayOverrideDay>>
}

interface FetchOk {
  year: number
  status: 'ok'
  days: Record<string, HolidayOverrideDay>
}

interface FetchOther {
  year: number
  status: 'missing' | 'error'
}

type FetchYearResult = FetchOk | FetchOther

const YEAR_PATTERNS = [
  'https://cdn.jsdelivr.net/npm/chinese-days@latest/dist/years/{year}.json',
  'https://unpkg.com/chinese-days@latest/dist/years/{year}.json',
  'https://fastly.jsdelivr.net/npm/chinese-days@latest/dist/years/{year}.json'
]

const REQUEST_TIMEOUT_MS = 6000

let cache: HolidayFile = { updatedAt: null, years: {} }
let initialized = false
let updating = false

function dataFilePath(): string {
  return join(app.getPath('userData'), 'holidays.json')
}

function isValidDateKey(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [y, m, d] = value.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
}

function sanitizeDays(raw: unknown): Record<string, HolidayOverrideDay> {
  const result: Record<string, HolidayOverrideDay> = {}
  if (!raw || typeof raw !== 'object') return result
  for (const [date, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!isValidDateKey(date) || !value || typeof value !== 'object') continue
    const day = value as Record<string, unknown>
    const name = typeof day.name === 'string' ? day.name.trim() : ''
    const type = day.type === 'rest' || day.type === 'work' ? (day.type as HolidayType) : null
    if (!name || !type) continue
    result[date] = { name, type }
  }
  return result
}

function sanitizeFile(raw: unknown): HolidayFile {
  const empty: HolidayFile = { updatedAt: null, years: {} }
  if (!raw || typeof raw !== 'object') return empty
  const src = raw as Record<string, unknown>
  const updatedAt = typeof src.updatedAt === 'string' ? src.updatedAt : null
  const years: Record<string, Record<string, HolidayOverrideDay>> = {}
  if (src.years && typeof src.years === 'object') {
    for (const [year, value] of Object.entries(src.years as Record<string, unknown>)) {
      if (!/^\d{4}$/.test(year)) continue
      const days = sanitizeDays(value)
      if (Object.keys(days).length > 0) years[year] = days
    }
  }
  return { updatedAt, years }
}

function loadFile(): HolidayFile {
  try {
    const file = dataFilePath()
    if (!existsSync(file)) return { updatedAt: null, years: {} }
    const raw = JSON.parse(readFileSync(file, 'utf8')) as unknown
    return sanitizeFile(raw)
  } catch {
    return { updatedAt: null, years: {} }
  }
}

function flatten(file: HolidayFile): HolidayOverrideMap {
  const days: HolidayOverrideMap = {}
  for (const year of Object.keys(file.years)) {
    Object.assign(days, file.years[year])
  }
  return days
}

function toHolidayData(file: HolidayFile): HolidayData {
  const years = Object.keys(file.years)
    .map((value) => Number(value))
    .filter((value) => Number.isFinite(value))
    .sort((a, b) => a - b)
  return {
    updatedAt: file.updatedAt,
    years,
    days: flatten(file)
  }
}

function ensureLoaded(): void {
  if (initialized) return
  initialized = true
  cache = loadFile()
  setHolidayOverrides(flatten(cache))
}

/** 应用启动时加载本地缓存并注入共享黄历查询模块 */
export function initHolidayData(): void {
  initialized = false
  ensureLoaded()
}

export function getHolidayData(): HolidayData {
  ensureLoaded()
  return toHolidayData(cache)
}

function saveFile(file: HolidayFile): void {
  const target = dataFilePath()
  mkdirSync(dirname(target), { recursive: true })
  const temp = `${target}.tmp`
  writeFileSync(temp, JSON.stringify(file, null, 2), 'utf8')
  renameSync(temp, target)
}

function parseDayName(value: unknown): string {
  if (typeof value !== 'string') return ''
  const parts = value.split(',')
  const name = (parts.length >= 2 ? parts[1] : parts[0]) ?? ''
  return name.trim()
}

/** 解析 chinese-days 按年 JSON：holidays(休) / workdays(班)，值形如 "English,中文,n" */
function parseYearPayload(year: number, text: string): Record<string, HolidayOverrideDay> | null {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return null
  }
  if (!raw || typeof raw !== 'object') return null
  const payload = raw as Record<string, unknown>
  const days: Record<string, HolidayOverrideDay> = {}
  const prefix = `${year}-`
  const addGroup = (group: unknown, type: HolidayType): void => {
    if (!group || typeof group !== 'object') return
    for (const [date, value] of Object.entries(group as Record<string, unknown>)) {
      if (!isValidDateKey(date) || !date.startsWith(prefix)) continue
      const name = parseDayName(value)
      if (!name) continue
      days[date] = { name, type }
    }
  }
  addGroup(payload.holidays, 'rest')
  addGroup(payload.workdays, 'work')
  return Object.keys(days).length > 0 ? days : null
}

async function fetchText(url: string): Promise<{ status: number; text: string } | null> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  try {
    const response = await net.fetch(url, { signal: controller.signal })
    const text = await response.text()
    return { status: response.status, text }
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

async function fetchYear(year: number): Promise<FetchYearResult> {
  let sawNotFound = false
  for (const pattern of YEAR_PATTERNS) {
    const url = pattern.replace('{year}', String(year))
    const response = await fetchText(url)
    if (!response) continue
    if (response.status === 404) {
      sawNotFound = true
      continue
    }
    if (response.status < 200 || response.status >= 300) continue
    const days = parseYearPayload(year, response.text)
    if (days) return { year, status: 'ok', days }
  }
  return { year, status: sawNotFound ? 'missing' : 'error' }
}

function currentBeijingYear(): number {
  return new Date(Date.now() + 8 * 60 * 60 * 1000).getUTCFullYear()
}

/** 联网拉取当前年及后两年的节假日调休数据，成功部分会覆盖缓存并通知所有窗口刷新 */
export async function updateHolidayData(): Promise<HolidayUpdateResult> {
  ensureLoaded()
  if (updating) {
    return { ok: false, message: '正在更新中，请稍候…', data: toHolidayData(cache) }
  }
  updating = true
  try {
    const baseYear = currentBeijingYear()
    const targetYears = [baseYear, baseYear + 1, baseYear + 2]
    const results = await Promise.all(targetYears.map((year) => fetchYear(year)))
    const okResults = results.filter((item): item is FetchOk => item.status === 'ok')
    if (okResults.length === 0) {
      const hasNetworkError = results.some((item) => item.status === 'error')
      return {
        ok: false,
        message: hasNetworkError
          ? '更新失败：无法获取节假日数据，请检查网络后重试'
          : '更新失败：暂未获取到可用的节假日数据',
        data: toHolidayData(cache)
      }
    }
    const nextYears: Record<string, Record<string, HolidayOverrideDay>> = { ...cache.years }
    for (const item of okResults) {
      nextYears[String(item.year)] = item.days
    }
    const nextFile: HolidayFile = {
      updatedAt: new Date().toISOString(),
      years: nextYears
    }
    try {
      saveFile(nextFile)
    } catch (err) {
      console.warn('[holidaySync] 保存节假日数据失败', err)
    }
    cache = nextFile
    setHolidayOverrides(flatten(cache))
    const data = toHolidayData(cache)
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed()) win.webContents.send(IPC.holidayUpdated, data)
    }
    const newestYear = Math.max(...okResults.map((item) => item.year))
    return {
      ok: true,
      message: `已更新${newestYear}年节假日调休信息`,
      data
    }
  } finally {
    updating = false
  }
}
