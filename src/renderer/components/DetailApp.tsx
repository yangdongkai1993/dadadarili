import { useEffect, useState } from 'react'
import DayDetail from './DayDetail'
import { useHolidayData, useNowTick, useTimeState } from '../hooks/useAppData'
import { getDayInfo } from '../utils/lunar'
import { dateKey, getBeijingParts, parseDateKey } from '../utils/time'

export default function DetailApp(): JSX.Element {
  const [dateStr, setDateStr] = useState('')
  const { timeState } = useTimeState()
  // 订阅节假日调休更新，更新后详情卡片自动刷新
  useHolidayData()
  const tick = useNowTick(1000)

  useEffect(() => {
    let mounted = true
    window.api
      .getDetailDate()
      .then((value) => {
        if (mounted) setDateStr(value)
      })
      .catch(() => undefined)
    const off = window.api.onDetailDate((value) => setDateStr(value))
    return () => {
      mounted = false
      off()
    }
  }, [])

  const parts = getBeijingParts(tick + timeState.offsetMs)
  const todayKey = dateKey(parts.y, parts.m, parts.d)

  if (!dateStr) {
    return <div className="detail-window-root" />
  }

  const sel = parseDateKey(dateStr)
  const info = getDayInfo(sel.y, sel.m, sel.d)
  return (
    <div className="detail-window-root">
      <div className="detail-window-card">
        <DayDetail info={info} isToday={dateStr === todayKey} />
        <footer className="detail-copyright">
          <div>哒哒哒日历</div>
          <div>联系作者：81561868@qq.com</div>
        </footer>
      </div>
    </div>
  )
}
