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
  win.webContents.on('did-fail-load', (_event, code, description, validatedUrl) => {
    console.warn(`[view] 页面加载失败 view=${view} code=${code} desc=${description} url=${validatedUrl}`)
  })
  if (url) {
    win.loadURL(url).catch((err) => {
      console.warn(`[view] loadURL 失败 view=${view}`, err)
    })
  } else {
    const file = join(__dirname, '../renderer/index.html')
    win.loadFile(file, { query: { view } }).catch((err) => {
      console.warn(`[view] loadFile 失败 view=${view} file=${file}`, err)
    })
  }
}
