export const WEEK_TEXT = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六']
export const WEEK_SHORT = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

export interface BeijingParts {
  epochMs: number
  y: number
  m: number
  d: number
  H: number
  M: number
  S: number
  /** 0 = 周日 ... 6 = 周六 */
  weekday: number
  YYYY: string
  MM: string
  DD: string
  HH: string
  mm: string
  ss: string
}

const beijingFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23'
})

function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`
}

/** 把任意时间戳换算为北京时间（Asia/Shanghai，UTC+8）各字段，与系统时区无关 */
export function getBeijingParts(epochMs: number): BeijingParts {
  const map: Record<string, string> = {}
  for (const part of beijingFormatter.formatToParts(new Date(epochMs))) {
    if (part.type !== 'literal') map[part.type] = part.value
  }
  const y = Number(map.year)
  const m = Number(map.month)
  const d = Number(map.day)
  const H = Number(map.hour) % 24
  const M = Number(map.minute)
  const S = Number(map.second)
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay()
  return {
    epochMs,
    y,
    m,
    d,
    H,
    M,
    S,
    weekday,
    YYYY: String(y),
    MM: pad2(m),
    DD: pad2(d),
    HH: pad2(H),
    mm: pad2(M),
    ss: pad2(S)
  }
}

export function dateKey(y: number, m: number, d: number): string {
  return `${y}-${pad2(m)}-${pad2(d)}`
}

export function parseDateKey(key: string): { y: number; m: number; d: number } {
  const [y, m, d] = key.split('-').map(Number)
  return { y, m, d }
}
