import { getMonthMatrix, weekdayHeaders } from '../utils/calendar'
import { getDayInfo } from '../utils/lunar'

interface MonthGridProps {
  year: number
  month: number
  weekStart: 0 | 1
  todayKey: string
  selectedKey: string
  variant: 'main' | 'widget'
  onSelect: (y: number, m: number, d: number) => void
}

export default function MonthGrid({
  year,
  month,
  weekStart,
  todayKey,
  selectedKey,
  variant,
  onSelect
}: MonthGridProps): JSX.Element {
  const cells = getMonthMatrix(year, month, weekStart)
  const rows = Math.ceil(cells.length / 7)
  const headers = weekdayHeaders(weekStart)

  return (
    <div className={`month-grid variant-${variant}`}>
      <div className="month-grid-head">
        {headers.map((header) => (
          <div
            key={header.weekday}
            className={`weekday-head${header.weekday === 0 || header.weekday === 6 ? ' weekend' : ''}`}
          >
            {header.text}
          </div>
        ))}
      </div>
      <div
        className="month-grid-body"
        style={{ gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))` }}
      >
        {cells.map((cell) => {
          const info = getDayInfo(cell.y, cell.m, cell.d)
          const key = info.dateKey
          const isToday = key === todayKey
          const isSelected = key === selectedKey
          const isWeekend = info.weekday === 0 || info.weekday === 6
          const bottomLabel =
            info.festivalLabel ?? (info.lunarDayOnly === '初一' ? info.lunarMonth : info.lunarDayOnly)
          const labelClass = info.festivalLabel
            ? info.festivalLabelType === 'jieqi'
              ? ' is-jieqi'
              : ' is-festival'
            : ''
          const classes = [
            'day-cell',
            !cell.inMonth ? 'out-month' : '',
            isToday ? 'today' : '',
            isSelected ? 'selected' : '',
            isWeekend ? 'weekend' : ''
          ]
            .filter(Boolean)
            .join(' ')

          return (
            <button
              key={key}
              type="button"
              className={classes}
              onClick={() => onSelect(cell.y, cell.m, cell.d)}
            >
              <span className="day-cell-top">
                <span className="solar-day">{cell.d}</span>
                {info.holiday ? (
                  <span className={`holiday-badge ${info.holiday.type}`}>
                    {info.holiday.type === 'rest' ? '休' : '班'}
                  </span>
                ) : null}
              </span>
              <span className={`cell-label${labelClass}`}>{bottomLabel}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
