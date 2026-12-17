import { BrowserWindow, screen, type WebContents } from 'electron'
import { IPC } from '@shared/ipc'
import { WIDGET_PRESETS } from '@shared/defaults'
import type { AppSettings, Rect, WidgetSizePreset } from '@shared/types'
import { loadView, preloadPath } from './view'

let widgetWin: BrowserWindow | null = null
let settingsWin: BrowserWindow | null = null
let detailWin: BrowserWindow | null = null
let quitting = false
let widgetShouldShow = false
let widgetLocked = false
let widgetPinned = false
let boundsTimer: NodeJS.Timeout | null = null
let widgetBoundsHandler: ((bounds: Rect) => void) | null = null
let widgetAutoHideHandler: (() => void) | null = null
let detailDate = ''
let detailReady = false
let detailPendingShow = false
let detailRevealTimer: NodeJS.Timeout | null = null
let settingsReady = false
let settingsPendingShow = false

const DETAIL_WIDTH = 344
const DETAIL_HEIGHT = 620

export function setWidgetAutoHideHandler(handler: () => void): void {
  widgetAutoHideHandler = handler
}

export function setQuitting(value: boolean): void {
  quitting = value
}

export function setBoundsHandlers(handlers: {
  onMainBounds?: (bounds: Rect) => void
  onWidgetBounds?: (bounds: Rect) => void
}): void {
  if (handlers.onWidgetBounds) widgetBoundsHandler = handlers.onWidgetBounds
}

/** 兼容旧的开发自检接口（主窗口已取消） */
export function getMainWindow(): BrowserWindow | null {
  return null
}

export function getWidgetWindow(): BrowserWindow | null {
  return widgetWin && !widgetWin.isDestroyed() ? widgetWin : null
}

export function getSettingsWindow(): BrowserWindow | null {
  return settingsWin && !settingsWin.isDestroyed() ? settingsWin : null
}

export function getDetailWindow(): BrowserWindow | null {
  return detailWin && !detailWin.isDestroyed() ? detailWin : null
}

function clampToDisplay(rect: Rect): Rect {
  try {
    const displays = screen.getAllDisplays()
    const visible = displays.some((d) => {
      const a = d.workArea
      return (
        rect.x + rect.width > a.x + 60 &&
        rect.x < a.x + a.width - 60 &&
        rect.y + rect.height > a.y + 60 &&
        rect.y < a.y + a.height - 60
      )
    })
    if (visible) return rect
    const primary = screen.getPrimaryDisplay().workArea
    return {
      ...rect,
      x: primary.x + Math.round((primary.width - rect.width) / 2),
      y: primary.y + Math.round((primary.height - rect.height) / 2)
    }
  } catch {
    return rect
  }
}

function anyAppWindowFocused(): boolean {
  for (const win of [widgetWin, detailWin, settingsWin]) {
    if (win && !win.isDestroyed() && win.isFocused()) return true
  }
  return false
}

function requestAutoHide(): void {
  // 点击桌面/其他应用导致失去焦点时自动关闭挂件；如果焦点转移到本软件的其他窗口则保留
  setTimeout(() => {
    if (anyAppWindowFocused()) return
    widgetAutoHideHandler?.()
  }, 120)
}

function scheduleBoundsEmit(): void {
  if (boundsTimer) clearTimeout(boundsTimer)
  boundsTimer = setTimeout(() => {
    boundsTimer = null
    if (widgetBoundsHandler && widgetWin && !widgetWin.isDestroyed()) {
      widgetBoundsHandler(widgetWin.getBounds())
    }
    positionDetailWindow()
  }, 300)
}

// ---------------- 桌面挂件 ----------------

export function ensureWidget(settings?: AppSettings): BrowserWindow {
  if (widgetWin && !widgetWin.isDestroyed()) return widgetWin
  const fallback = {
    widget: {
      visible: true,
      pinned: false,
      locked: false,
      bgColor: '#eef4ff',
      opacity: 0.96,
      preset: 'medium' as WidgetSizePreset,
      bounds: { x: 80, y: 120, width: 400, height: 480 }
    }
  } as AppSettings
  const current = settings ?? fallback
  const bounds = clampToDisplay(current.widget.bounds)
  widgetPinned = current.widget.pinned
  widgetWin = new BrowserWindow({
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    minWidth: 300,
    minHeight: 320,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: true,
    movable: true,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    roundedCorners: false,
    thickFrame: false,
    show: false,
    webPreferences: {
      preload: preloadPath(),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  })
  loadView(widgetWin, 'widget')
  widgetLocked = current.widget.locked

  widgetWin.once('ready-to-show', () => {
    if (!widgetWin || widgetWin.isDestroyed()) return
    if (widgetShouldShow || current.widget.visible) widgetWin.showInactive()
    if (current.widget.pinned) widgetWin.setAlwaysOnTop(true, 'screen-saver')
    if (widgetLocked) {
      widgetWin.setIgnoreMouseEvents(true)
      widgetWin.setMovable(false)
      widgetWin.setResizable(false)
    }
  })
  widgetWin.on('moved', () => scheduleBoundsEmit())
  widgetWin.on('resized', () => scheduleBoundsEmit())
  widgetWin.on('blur', () => requestAutoHide())
  widgetWin.on('closed', () => {
    widgetWin = null
  })
  return widgetWin
}

/** 将挂件显示并聚焦（用于点击任务栏时钟/右键菜单显示挂件后，点击桌面可自动关闭） */
export function focusWidgetWindow(): void {
  const win = widgetWin && !widgetWin.isDestroyed() ? widgetWin : null
  if (!win) return
  if (!win.isVisible()) win.show()
  win.focus()
}

export function setWidgetVisible(visible: boolean, settings?: AppSettings): void {
  widgetShouldShow = visible
  if (visible) {
    const win = ensureWidget(settings)
    const reveal = (): void => {
      if (widgetShouldShow && widgetWin && !widgetWin.isDestroyed() && !widgetWin.isVisible()) {
        widgetWin.showInactive()
      }
    }
    if (win.isVisible()) {
      // 已经显示
    } else if (win.webContents.isLoadingMainFrame()) {
      win.once('ready-to-show', reveal)
      win.webContents.once('did-finish-load', reveal)
      setTimeout(reveal, 400)
      setTimeout(reveal, 1200)
      setTimeout(reveal, 2500)
    } else {
      reveal()
      setTimeout(reveal, 400)
    }
  } else {
    hideDayDetail()
    if (widgetWin && !widgetWin.isDestroyed()) widgetWin.hide()
  }
}

export function setWidgetPinned(pinned: boolean): void {
  widgetPinned = pinned
  const win = widgetWin && !widgetWin.isDestroyed() ? widgetWin : null
  if (win) {
    if (pinned) win.setAlwaysOnTop(true, 'screen-saver')
    else win.setAlwaysOnTop(false)
  }
  const detail = detailWin && !detailWin.isDestroyed() ? detailWin : null
  if (detail) {
    if (pinned) detail.setAlwaysOnTop(true, 'screen-saver')
    else detail.setAlwaysOnTop(false)
  }
}

export function setWidgetLocked(locked: boolean): void {
  widgetLocked = locked
  const win = widgetWin && !widgetWin.isDestroyed() ? widgetWin : null
  if (!win) return
  win.setIgnoreMouseEvents(locked)
  win.setMovable(!locked)
  win.setResizable(!locked)
}

/** 应用尺寸档位（保持左上角位置，并约束在显示器工作区内），返回新的 bounds */
export function applyWidgetPreset(preset: WidgetSizePreset): Rect | null {
  const win = widgetWin && !widgetWin.isDestroyed() ? widgetWin : null
  if (!win) return null
  const size = WIDGET_PRESETS[preset]
  const current = win.getBounds()
  const workArea = screen.getDisplayMatching(current).workArea
  const width = Math.min(size.width, workArea.width)
  const height = Math.min(size.height, workArea.height)
  const x = Math.min(Math.max(current.x, workArea.x), workArea.x + workArea.width - width)
  const y = Math.min(Math.max(current.y, workArea.y), workArea.y + workArea.height - height)
  const next: Rect = { x, y, width, height }
  win.setBounds(next)
  positionDetailWindow()
  return next
}

export function getWidgetBounds(): Rect | null {
  const win = widgetWin && !widgetWin.isDestroyed() ? widgetWin : null
  return win ? win.getBounds() : null
}

// ---------------- 日期详情弹出卡片（挂件左侧） ----------------

function clearDetailRevealTimer(): void {
  if (detailRevealTimer) {
    clearTimeout(detailRevealTimer)
    detailRevealTimer = null
  }
}

function applyDetailLayer(): void {
  if (!detailWin || detailWin.isDestroyed()) return
  // 与挂件保持同一置顶层，避免被其他桌面窗口遮盖
  if (widgetPinned) detailWin.setAlwaysOnTop(true, 'screen-saver')
  else detailWin.setAlwaysOnTop(false)
  detailWin.moveTop()
}

function revealDetailWindow(): void {
  clearDetailRevealTimer()
  detailPendingShow = false
  if (!detailWin || detailWin.isDestroyed()) return
  positionDetailWindow()
  if (!detailWin.isVisible()) detailWin.showInactive()
  // 必须在窗口显示之后再设置置顶，Windows 下对隐藏窗口设置可能不生效
  applyDetailLayer()
}

/** 渲染进程内容首帧就绪后调用，控制详情/设置窗口显示时机，避免先出现空白窗口 */
export function handleRendererReady(sender: WebContents): void {
  if (detailWin && !detailWin.isDestroyed() && detailWin.webContents.id === sender.id) {
    detailReady = true
    if (detailPendingShow) {
      detailWin.webContents.send(IPC.detailDateChanged, detailDate)
      revealDetailWindow()
    }
  }
  if (settingsWin && !settingsWin.isDestroyed() && settingsWin.webContents.id === sender.id) {
    settingsReady = true
    if (settingsPendingShow) {
      settingsPendingShow = false
      settingsWin.show()
      settingsWin.focus()
    }
  }
}

function ensureDetailWindow(): BrowserWindow {
  if (detailWin && !detailWin.isDestroyed()) return detailWin
  detailReady = false
  detailPendingShow = false
  clearDetailRevealTimer()
  detailWin = new BrowserWindow({
    width: DETAIL_WIDTH,
    height: DETAIL_HEIGHT,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    roundedCorners: false,
    thickFrame: false,
    show: false,
    webPreferences: {
      preload: preloadPath(),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  })
  loadView(detailWin, 'detail')
  detailWin.webContents.on('did-finish-load', () => {
    if (!detailWin || detailWin.isDestroyed()) return
    detailWin.webContents.send(IPC.detailDateChanged, detailDate)
    positionDetailWindow()
  })
  detailWin.on('blur', () => requestAutoHide())
  detailWin.on('closed', () => {
    detailWin = null
    detailReady = false
    detailPendingShow = false
    clearDetailRevealTimer()
  })
  return detailWin
}

function positionDetailWindow(): void {
  const widget = widgetWin && !widgetWin.isDestroyed() ? widgetWin : null
  const detail = detailWin && !detailWin.isDestroyed() ? detailWin : null
  if (!widget || !detail) return
  const wb = widget.getBounds()
  const workArea = screen.getDisplayMatching(wb).workArea
  const width = Math.min(DETAIL_WIDTH, workArea.width)
  const height = Math.max(260, Math.min(DETAIL_HEIGHT, workArea.height - 16))
  let x = wb.x - width - 10
  if (x < workArea.x) x = wb.x + wb.width + 10
  x = Math.min(Math.max(x, workArea.x), workArea.x + workArea.width - width)
  const y = Math.min(Math.max(wb.y, workArea.y), workArea.y + workArea.height - height)
  const next: Rect = { x: Math.round(x), y: Math.round(y), width, height }
  const current = detail.getBounds()
  if (current.x !== next.x || current.y !== next.y || current.width !== next.width || current.height !== next.height) {
    detail.setBounds(next)
  }
}

/** 在挂件左侧弹出日期详情卡片 */
export function showDayDetail(dateKey: string): void {
  if (!dateKey) return
  // 再次点击当前已展示详情的同一天时，收起详情卡片
  const existing = detailWin && !detailWin.isDestroyed() ? detailWin : null
  if (existing && existing.isVisible() && detailDate === dateKey) {
    existing.hide()
    return
  }
  const prevDate = detailDate
  detailDate = dateKey
  const widget = widgetWin && !widgetWin.isDestroyed() ? widgetWin : null
  if (!widget || !widget.isVisible()) return
  ensureDetailWindow()
  const detail = detailWin && !detailWin.isDestroyed() ? detailWin : null
  if (!detail) return

  if (!detailReady) {
    // 首次创建窗口：等渲染进程内容渲染完成后由 handleRendererReady 显示
    detailPendingShow = true
    return
  }
  if (detail.isVisible()) {
    detail.webContents.send(IPC.detailDateChanged, detailDate)
    revealDetailWindow()
    return
  }
  if (prevDate === dateKey) {
    revealDetailWindow()
    return
  }
  // 隐藏状态下切换到新日期：等渲染进程按新日期完成一次渲染后再显示，同时设置兜底定时器
  detail.webContents.send(IPC.detailDateChanged, detailDate)
  detailPendingShow = true
  clearDetailRevealTimer()
  detailRevealTimer = setTimeout(() => {
    detailRevealTimer = null
    if (detailPendingShow) revealDetailWindow()
  }, 150)
}

export function hideDayDetail(): void {
  detailPendingShow = false
  clearDetailRevealTimer()
  const detail = detailWin && !detailWin.isDestroyed() ? detailWin : null
  if (detail && detail.isVisible()) detail.hide()
}

export function getDetailDate(): string {
  return detailDate
}

// ---------------- 设置窗口 ----------------

function ensureSettingsWindow(): BrowserWindow {
  if (settingsWin && !settingsWin.isDestroyed()) return settingsWin
  settingsReady = false
  settingsPendingShow = false
  settingsWin = new BrowserWindow({
    width: 500,
    height: 760,
    minWidth: 440,
    minHeight: 560,
    frame: false,
    show: false,
    title: '设置 - 哒哒哒日历',
    backgroundColor: '#eef1f6',
    webPreferences: {
      preload: preloadPath(),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  })
  loadView(settingsWin, 'settings')
  settingsWin.on('blur', () => requestAutoHide())
  settingsWin.on('close', (event) => {
    if (!quitting) {
      event.preventDefault()
      settingsWin?.hide()
    }
  })
  settingsWin.on('closed', () => {
    settingsWin = null
    settingsReady = false
    settingsPendingShow = false
  })
  return settingsWin
}

export function showSettingsWindow(): void {
  const win = ensureSettingsWindow()
  if (win.isMinimized()) win.restore()
  if (settingsReady) {
    win.show()
    win.focus()
  } else {
    // 等渲染进程设置内容首帧渲染完成后由 handleRendererReady 显示
    settingsPendingShow = true
  }
}

export function hideSettingsWindow(): void {
  settingsPendingShow = false
  const win = settingsWin && !settingsWin.isDestroyed() ? settingsWin : null
  if (win) win.hide()
}

export function destroyWindows(): void {
  if (boundsTimer) {
    clearTimeout(boundsTimer)
    boundsTimer = null
  }
  clearDetailRevealTimer()
  detailReady = false
  detailPendingShow = false
  settingsReady = false
  settingsPendingShow = false
  for (const win of [detailWin, widgetWin, settingsWin]) {
    if (win && !win.isDestroyed()) win.destroy()
  }
  detailWin = null
  widgetWin = null
  settingsWin = null
}



