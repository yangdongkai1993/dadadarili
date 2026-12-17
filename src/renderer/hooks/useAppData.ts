import { useCallback, useEffect, useState } from 'react'
import type {
  AppSettings,
  HolidayData,
  SettingsPatch,
  TaskbarRenderState,
  TimeSyncState
} from '@shared/types'
import { setHolidayOverrides } from '@shared/utils/lunar'

export const INITIAL_TIME_STATE: TimeSyncState = {
  status: 'idle',
  offsetMs: 0,
  syncedAt: null,
  server: null,
  roundTripMs: null,
  error: null,
  triedServers: [],
  systemSyncedAt: null,
  systemError: null
}

export const INITIAL_TASKBAR_STATE: TaskbarRenderState = { visible: false, bg: null }

export function useNowTick(intervalMs = 500): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs)
    return () => clearInterval(timer)
  }, [intervalMs])
  return now
}

export function useSettings(): [AppSettings | null, (patch: SettingsPatch) => Promise<void>] {
  const [settings, setSettings] = useState<AppSettings | null>(
    () => window.api.initialSettings ?? null
  )
  useEffect(() => {
    let mounted = true
    if (!window.api.initialSettings) {
      window.api
        .getSettings()
        .then((value) => {
          if (mounted) setSettings(value)
        })
        .catch(() => undefined)
    }
    const off = window.api.onSettingsChanged((value) => setSettings(value))
    return () => {
      mounted = false
      off()
    }
  }, [])
  const patchSettings = useCallback(async (patch: SettingsPatch) => {
    await window.api.patchSettings(patch)
  }, [])
  return [settings, patchSettings]
}

export function useTimeState(): {
  timeState: TimeSyncState
  syncNow: () => Promise<void>
  syncSystemNow: () => Promise<void>
} {
  const [timeState, setTimeState] = useState<TimeSyncState>(
    () => window.api.initialTimeState ?? INITIAL_TIME_STATE
  )
  useEffect(() => {
    let mounted = true
    if (!window.api.initialTimeState) {
      window.api
        .getTimeState()
        .then((value) => {
          if (mounted) setTimeState(value)
        })
        .catch(() => undefined)
    }
    const off = window.api.onTimeState((value) => setTimeState(value))
    return () => {
      mounted = false
      off()
    }
  }, [])
  const syncNow = useCallback(async () => {
    await window.api.syncTimeNow()
  }, [])
  const syncSystemNow = useCallback(async () => {
    await window.api.syncSystemTimeNow()
  }, [])
  return { timeState, syncNow, syncSystemNow }
}

/**
 * 加载联网更新的节假日调休数据，并订阅更新广播；
 * 更新后自动覆盖共享黄历查询结果并触发当前组件重新渲染。
 */
export function useHolidayData(): HolidayData | null {
  const [data, setData] = useState<HolidayData | null>(null)
  useEffect(() => {
    let mounted = true
    window.api
      .getHolidayData()
      .then((value) => {
        setHolidayOverrides(value.days)
        if (mounted) setData(value)
      })
      .catch(() => undefined)
    const off = window.api.onHolidayUpdated((value) => {
      setHolidayOverrides(value.days)
      if (mounted) setData(value)
    })
    return () => {
      mounted = false
      off()
    }
  }, [])
  return data
}

export function useTaskbarState(): TaskbarRenderState {
  const [state, setState] = useState<TaskbarRenderState>(INITIAL_TASKBAR_STATE)
  useEffect(() => {
    let mounted = true
    window.api
      .getTaskbarState()
      .then((value) => {
        if (mounted) setState(value)
      })
      .catch(() => undefined)
    const off = window.api.onTaskbarState((value) => setState(value))
    return () => {
      mounted = false
      off()
    }
  }, [])
  return state
}

export function timeStatusText(state: TimeSyncState): string {
  switch (state.status) {
    case 'syncing':
      return '正在同步北京时间…'
    case 'synced': {
      const sign = state.offsetMs >= 0 ? '+' : ''
      const rtt = state.roundTripMs !== null ? ` · 延迟 ${state.roundTripMs}ms` : ''
      return `已同步 · 偏差 ${sign}${state.offsetMs.toFixed(1)}ms${rtt}${state.server ? ` · ${state.server}` : ''}`
    }
    case 'error':
      return state.error ?? '同步失败'
    default:
      return '尚未同步'
  }
}
