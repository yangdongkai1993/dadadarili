import { useLayoutEffect } from 'react'
import SettingsPanel from './SettingsPanel'
import { useSettings, useTimeState } from '../hooks/useAppData'

export default function SettingsApp(): JSX.Element {
  const [settings, patchSettings] = useSettings()
  const { timeState, syncNow, syncSystemNow } = useTimeState()

  // 设置内容完成首次渲染后通知主进程显示窗口，避免空白页
  useLayoutEffect(() => {
    if (settings) window.api.notifyReady()
  }, [settings])

  if (!settings) {
    return <div className="settings-window-root" />
  }

  return (
    <SettingsPanel
      settings={settings}
      timeState={timeState}
      onPatch={patchSettings}
      onSyncNow={syncNow}
      onSyncSystemNow={syncSystemNow}
      onClose={() => window.api.hideSettingsWindow()}
      windowMode
    />
  )
}
