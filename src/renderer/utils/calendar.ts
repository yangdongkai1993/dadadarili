export interface CalendarCell {
  y: number
  m: number
  d: number
  inMonth: boolean
}

export function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate()
}

/** 生成月历网格（按周起始日排布，5 或 6 行） */
export function getMonthMatrix(year: number, month: number, weekStart: 0 | 1): CalendarCell[] {
  const firstWeekday = new Date(year, month - 1, 1).getDay()
  const offset = (firstWeekday - weekStart + 7) % 7
  const totalDays = daysInMonth(year, month)
  const rows = Math.ceil((offset + totalDays) / 7)
  const total = rows * 7
  const cells: CalendarCell[] = []
  for (let i = 0; i < total; i++) {
    const dt = new Date(year, month - 1, 1 - offset + i)
    const cy = dt.getFullYear()
    const cm = dt.getMonth() + 1
    const cd = dt.getDate()
    cells.push({ y: cy, m: cm, d: cd, inMonth: cy === year && cm === month })
  }
  return cells
}

export function shiftMonth(year: number, month: number, delta: number): { year: number; month: number } {
  const idx = year * 12 + (month - 1) + delta
  return { year: Math.floor(idx / 12), month: (idx % 12) + 1 }
}

export function weekdayHeaders(weekStart: 0 | 1): { text: string; weekday: number }[] {
  const names = ['日', '一', '二', '三', '四', '五', '六']
  const result: { text: string; weekday: number }[] = []
  for (let i = 0; i < 7; i++) {
    const weekday = (weekStart + i) % 7
    result.push({ text: names[weekday], weekday })
  }
  return result
}
