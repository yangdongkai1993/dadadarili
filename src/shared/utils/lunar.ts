import { Solar, HolidayUtil } from 'lunar-javascript'
import type { HolidayOverrideMap } from '../types'
import { dateKey, WEEK_TEXT } from './time'

export interface HolidayMark {
  type: 'rest' | 'work'
  name: string
}

export interface DayInfo {
  y: number
  m: number
  d: number
  dateKey: string
  /** 0 = 周日 ... 6 = 周六 */
  weekday: number
  weekText: string
  weekShort: string
  lunarMonth: string
  lunarDay: string
  lunarText: string
  lunarDayOnly: string
  ganzhiYear: string
  ganzhiMonth: string
  ganzhiDay: string
  shengXiao: string
  jieQi: string | null
  /** 公历节日 + 农历主要节日 */
  mainFestivals: string[]
  otherFestivals: string[]
  /** 格子里优先展示的节日标签 */
  festivalLabel: string | null
  festivalLabelType: 'festival' | 'jieqi' | null
  yi: string[]
  ji: string[]
  chongDesc: string
  chongShengXiao: string
  sha: string
  tianShen: string
  tianShenType: string
  tianShenLuck: string
  zhiXing: string
  xiu: string
  naYin: string
  pengZu: string
  holiday: HolidayMark | null
}

function safeCall<T>(fn: () => T, fallback: T): T {
  try {
    return fn()
  } catch {
    return fallback
  }
}

function toStrArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((v): v is string => typeof v === 'string' && v.length > 0)
  if (typeof value === 'string' && value.length > 0) return [value]
  return []
}

function uniqueStrings(list: string[]): string[] {
  return Array.from(new Set(list.filter(Boolean)))
}

let holidayOverrides: HolidayOverrideMap = {}
let holidayOverrideYears = new Set<string>()

/** 设置联网更新得到的节假日调休覆盖数据（按整年覆盖内置数据） */
export function setHolidayOverrides(days: HolidayOverrideMap): void {
  holidayOverrides = days && typeof days === 'object' ? days : {}
  holidayOverrideYears = new Set()
  for (const key of Object.keys(holidayOverrides)) {
    holidayOverrideYears.add(key.slice(0, 4))
  }
  cache.clear()
}

function getHolidayMark(y: number, m: number, d: number): HolidayMark | null {
  const key = dateKey(y, m, d)
  if (holidayOverrideYears.has(String(y))) {
    const override = holidayOverrides[key]
    return override ? { type: override.type, name: override.name } : null
  }
  try {
    const holiday = HolidayUtil.getHoliday(y, m, d)
    if (holiday) {
      return { type: holiday.isWork() ? 'work' : 'rest', name: holiday.getName() }
    }
  } catch {
    // 超出内置年份范围时忽略
  }
  return null
}

const cache = new Map<string, DayInfo>()

export function getDayInfo(y: number, m: number, d: number): DayInfo {
  const key = dateKey(y, m, d)
  const cached = cache.get(key)
  if (cached) return cached

  const solar = Solar.fromYmd(y, m, d)
  const lunar = solar.getLunar()

  const monthNum: number = safeCall(() => lunar.getMonth(), m)
  const monthInChinese: string = safeCall(() => lunar.getMonthInChinese(), '')
  const dayInChinese: string = safeCall(() => lunar.getDayInChinese(), '')
  const lunarMonth = `${monthInChinese}月`
  const lunarText = `${lunarMonth}${dayInChinese}`
  const lunarDayOnly = dayInChinese

  const jieQiRaw = safeCall(() => lunar.getJieQi(), '')
  const jieQi = typeof jieQiRaw === 'string' && jieQiRaw.length > 0 ? jieQiRaw : null

  const mainFestivals = uniqueStrings([
    ...toStrArray(safeCall(() => solar.getFestivals(), [])),
    ...toStrArray(safeCall(() => lunar.getFestivals(), []))
  ])
  const otherFestivals = uniqueStrings([
    ...toStrArray(safeCall(() => solar.getOtherFestivals(), [])),
    ...toStrArray(safeCall(() => lunar.getOtherFestivals(), []))
  ])

  let festivalLabel: string | null = null
  let festivalLabelType: 'festival' | 'jieqi' | null = null
  // 格子标签只展示主要节日/节气，避免“国际民航日”等次要纪念日占满格子
  if (mainFestivals.length > 0) {
    festivalLabel = mainFestivals[0]
    festivalLabelType = 'festival'
  } else if (jieQi) {
    festivalLabel = jieQi
    festivalLabelType = 'jieqi'
  }

  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay()
  const pengZu = [
    safeCall(() => lunar.getPengZuGan(), ''),
    safeCall(() => lunar.getPengZuZhi(), '')
  ]
    .filter(Boolean)
    .join(' ')

  const info: DayInfo = {
    y,
    m,
    d,
    dateKey: key,
    weekday,
    weekText: WEEK_TEXT[weekday],
    weekShort: `周${WEEK_TEXT[weekday].slice(2)}`,
    lunarMonth,
    lunarDay: dayInChinese,
    lunarText,
    lunarDayOnly,
    ganzhiYear: safeCall(() => lunar.getYearInGanZhi(), ''),
    ganzhiMonth: safeCall(() => lunar.getMonthInGanZhi(), ''),
    ganzhiDay: safeCall(() => lunar.getDayInGanZhi(), ''),
    shengXiao: safeCall(() => lunar.getYearShengXiao(), ''),
    jieQi,
    mainFestivals,
    otherFestivals,
    festivalLabel,
    festivalLabelType,
    yi: toStrArray(safeCall(() => lunar.getDayYi(), [])),
    ji: toStrArray(safeCall(() => lunar.getDayJi(), [])),
    chongDesc: safeCall(() => lunar.getDayChongDesc(), ''),
    chongShengXiao: safeCall(() => lunar.getDayChongShengXiao(), ''),
    sha: safeCall(() => lunar.getDaySha(), ''),
    tianShen: safeCall(() => lunar.getDayTianShen(), ''),
    tianShenType: safeCall(() => lunar.getDayTianShenType(), ''),
    tianShenLuck: safeCall(() => lunar.getDayTianShenLuck(), ''),
    zhiXing: safeCall(() => lunar.getZhiXing(), ''),
    xiu: safeCall(() => lunar.getXiu(), ''),
    naYin: safeCall(() => lunar.getDayNaYin(), ''),
    pengZu,
    holiday: getHolidayMark(y, m, d)
  }

  if (cache.size > 1500) cache.clear()
  cache.set(key, info)
  return info
}

/** 任务栏时钟的 {festival} 占位符：优先主要节日，其次节气 */
export function getFestivalToken(info: DayInfo): string {
  if (info.mainFestivals.length > 0) return info.mainFestivals[0]
  if (info.jieQi) return info.jieQi
  return ''
}
