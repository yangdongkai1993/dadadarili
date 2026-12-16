import { WEEK_SHORT, WEEK_TEXT, getBeijingParts, type BeijingParts } from './time'
import { getDayInfo, getFestivalToken, type DayInfo } from './lunar'

export interface TemplateContext {
  parts: BeijingParts
  info: DayInfo
}

export function getTemplateContext(epochMs: number): TemplateContext {
  const parts = getBeijingParts(epochMs)
  const info = getDayInfo(parts.y, parts.m, parts.d)
  return { parts, info }
}

/** 格式化任务栏时钟模板，返回按换行拆分的各行文本 */
export function formatTaskbarTemplate(template: string, ctx: TemplateContext): string[] {
  const { parts, info } = ctx
  const map: Record<string, string> = {
    '{HH}': parts.HH,
    '{H}': String(parts.H),
    '{mm}': parts.mm,
    '{m}': String(parts.M),
    '{ss}': parts.ss,
    '{s}': String(parts.S),
    '{week}': WEEK_TEXT[parts.weekday],
    '{weekShort}': WEEK_SHORT[parts.weekday],
    '{festival}': getFestivalToken(info),
    '{YYYY}': parts.YYYY,
    '{YY}': parts.YYYY.slice(2),
    '{MM}': parts.MM,
    '{M}': String(parts.m),
    '{DD}': parts.DD,
    '{D}': String(parts.d),
    '{lunar}': info.lunarText,
    '{lunarMonth}': info.lunarMonth,
    '{lunarDay}': info.lunarDayOnly,
    '{ganzhi}': `${info.ganzhiYear}年 ${info.ganzhiDay}日`,
    '{shengxiao}': info.shengXiao
  }
  const lines = template
    .replace(/\{[A-Za-z]+\}/g, (token) => (token in map ? map[token] : token))
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, '').replace(/^[ \t]+/g, ''))
    .slice(0, 4)
  return lines.length > 0 ? lines : ['']
}
