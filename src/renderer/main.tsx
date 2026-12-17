import { StrictMode, createElement, type ComponentType } from 'react'
import { createRoot } from 'react-dom/client'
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

// 按视图动态加载对应组件，减少每个窗口首次需要解析执行的 JS
async function bootstrap(): Promise<void> {
  let App: ComponentType
  if (api?.isTaskbarView) {
    App = (await import('./components/TaskbarClockApp')).default
  } else if (api?.isSettingsView) {
    App = (await import('./components/SettingsApp')).default
  } else if (api?.isDetailView) {
    App = (await import('./components/DetailApp')).default
  } else {
    App = (await import('./components/WidgetApp')).default
  }
  root.render(<StrictMode>{createElement(App)}</StrictMode>)
}

void bootstrap()
