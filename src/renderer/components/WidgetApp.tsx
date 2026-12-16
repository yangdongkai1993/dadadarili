import { useRef, useState, type CSSProperties, type WheelEvent as ReactWheelEvent } from 'react'
import { gridLineColor } from '@shared/utils/grid'
import { widgetBackground } from '@shared/utils/widget'
import MonthGrid from './MonthGrid'
import { useHolidayData, useNowTick, useSettings, useTimeState } from '../hooks/useAppData'
import { daysInMonth, shiftMonth } from '../utils/calendar'
import { getDayInfo } from '../utils/lunar'
import { dateKey, getBeijingParts, parseDateKey, WEEK_TEXT } from '../utils/time'

export default function WidgetApp(): JSX.Element {
  const [settings, patch] = useSettings()
  const { timeState } = useTimeState()
  // 订阅节假日调休更新，更新后自动刷新月历中的“休/班”角标
  useHolidayData()
  const tick = useNowTick(500)
  const epoch = tick + timeState.offsetMs
  const parts = getBeijingParts(epoch)
  const todayKey = dateKey(parts.y, parts.m, parts.d)
  const [view, setView] = useState(() => ({
    year: parts.y,
    month: parts.m,
    selectedKey: todayKey
  }))
  const wheelLockRef = useRef(0)

  if (!settings) {
    return (
      <div className="widget-root">
        <div className="widget-card widget-loading">正在加载…</div>
      </div>
    )
  }

  const todayInfo = getDayInfo(parts.y, parts.m, parts.d)
  const sel = parseDateKey(view.selectedKey)
  const selInfo = getDayInfo(sel.y, sel.m, sel.d)
  const locked = settings.widget.locked
  const widgetLook = widgetBackground(settings.widget.bgColor, settings.widget.opacity)

  const stepMonth = (delta: number): void => {
    window.api.hideDayDetail()
    setView((prev) => {
      const next = shiftMonth(prev.year, prev.month, delta)
      const current = parseDateKey(prev.selectedKey)
      const day = Math.min(current.d, daysInMonth(next.year, next.month))
      return {
        year: next.year,
        month: next.month,
        selectedKey: dateKey(next.year, next.month, day)
      }
    })
  }

  const goToday = (): void => {
    window.api.hideDayDetail()
    setView({ year: parts.y, month: parts.m, selectedKey: todayKey })
  }

  const handleSelect = (y: number, m: number, d: number): void => {
    const key = dateKey(y, m, d)
    setView((prev) =>
      m === prev.month && y === prev.year
        ? { ...prev, selectedKey: key }
        : { year: y, month: m, selectedKey: key }
    )
    window.api.showDayDetail(key)
  }

  const handleWheel = (event: ReactWheelEvent<HTMLDivElement>): void => {
    if (Math.abs(event.deltaY) < 8) return
    const now = Date.now()
    if (now - wheelLockRef.current < 160) return
    wheelLockRef.current = now
    stepMonth(event.deltaY > 0 ? 1 : -1)
  }

  const summary =
    selInfo.ji.length > 0
      ? `宜 ${selInfo.yi.slice(0, 3).join(' ')} · 忌 ${selInfo.ji.slice(0, 2).join(' ')}`
      : `宜 ${selInfo.yi.slice(0, 4).join(' ')}`

  return (
    <div className="widget-root">
      <div
        className="widget-card"
        data-locked={locked}
        data-tone={widgetLook.tone}
        style={
          {
            '--widget-bg': widgetLook.bg,
            '--grid-line': gridLineColor(settings.grid)
          } as CSSProperties
        }
        onWheel={handleWheel}
      >
        <header className={`widget-header${locked ? '' : ' drag'}`}>
          <div className="widget-time-row">
            <div className="widget-clock">
              {parts.HH}:{parts.mm}:{parts.ss}
            </div>
          </div>
          <div className="widget-date">
            {parts.YYYY}年{parts.MM}月{parts.DD}日 {WEEK_TEXT[parts.weekday]}
          </div>
          <div className="widget-lunar">
            农历{todayInfo.lunarText}
            {todayInfo.festivalLabel ? ` · ${todayInfo.festivalLabel}` : ''}
          </div>
        </header>

        <div className="widget-nav">
          <button type="button" className="widget-month" onClick={goToday} title="回到今天">
            {view.year}年{view.month}月
          </button>
          <div className="widget-nav-btns">
            <button type="button" className="nav-btn" onClick={() => stepMonth(-1)} title="上一月">
              ‹
            </button>
            <button type="button" className="nav-btn" onClick={() => stepMonth(1)} title="下一月">
              ›
            </button>
          </div>
          <button type="button" className="widget-today-btn" onClick={goToday} title="回到今天">
            回到今天
          </button>
        </div>

        <div className="widget-grid-wrap">
          <MonthGrid
            year={view.year}
            month={view.month}
            weekStart={settings.weekStart}
            todayKey={todayKey}
            selectedKey={view.selectedKey}
            variant="widget"
            onSelect={handleSelect}
          />
        </div>

        <footer className="widget-footer">
          <div className="widget-summary">
            <span className="widget-selected-date">
              {selInfo.m === parts.m && selInfo.d === parts.d
                ? '今天'
                : `${selInfo.m}月${selInfo.d}日`}{' '}
              {selInfo.lunarText}
            </span>
            <span className="widget-summary-text">{summary}</span>
          </div>
          <div className="widget-actions">
            <button
              type="button"
              className={settings.widget.pinned ? 'active' : ''}
              onClick={() => void patch({ widget: { pinned: !settings.widget.pinned } })}
            >
              置顶
            </button>
            <button
              type="button"
              className={locked ? 'active' : ''}
              onClick={() => void patch({ widget: { locked: !locked } })}
            >
              {locked ? '解锁' : '锁定'}
            </button>
            <button type="button" onClick={() => window.api.openSettings()}>
              设置
            </button>
          </div>
        </footer>
      </div>
    </div>
  )
}
