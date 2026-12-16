import SettingsPanel from './SettingsPanel'
import { useSettings, useTimeState } from '../hooks/useAppData'

export default function SettingsApp(): JSX.Element {
  const [settings, patchSettings] = useSettings()
  const { timeState, syncNow, syncSystemNow } = useTimeState()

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
