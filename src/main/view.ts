import type { BrowserWindow } from 'electron'
import { join } from 'node:path'

export type ViewName = 'main' | 'widget' | 'taskbar' | 'settings' | 'detail'

export function preloadPath(): string {
  return join(__dirname, '../preload/index.js')
}

export function rendererUrl(view: ViewName): string | null {
  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (!devUrl) return null
  const separator = devUrl.includes('?') ? '&' : '?'
  return `${devUrl}${separator}view=${view}`
}

export function loadView(win: BrowserWindow, view: ViewName): void {
  const url = rendererUrl(view)
  if (url) {
    void win.loadURL(url)
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'), { query: { view } })
  }
}
