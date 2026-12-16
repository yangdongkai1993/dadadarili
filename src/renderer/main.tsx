import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import DetailApp from './components/DetailApp'
import SettingsApp from './components/SettingsApp'
import TaskbarClockApp from './components/TaskbarClockApp'
import WidgetApp from './components/WidgetApp'
import './styles/base.css'
import './styles/main.css'
import './styles/settings.css'
import './styles/widget.css'
import './styles/taskbar.css'
import './styles/detail.css'

const container = document.getElementById('root')
if (!container) throw new Error('缺少 #root 挂载点')

const api = window.api
const root = createRoot(container)

let element: JSX.Element
if (api?.isTaskbarView) {
  element = <TaskbarClockApp />
} else if (api?.isSettingsView) {
  element = <SettingsApp />
} else if (api?.isDetailView) {
  element = <DetailApp />
} else {
  element = <WidgetApp />
}

root.render(<StrictMode>{element}</StrictMode>)
