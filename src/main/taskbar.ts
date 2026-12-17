import { app, BrowserWindow, screen } from 'electron'
import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import readline from 'node:readline'
import { IPC } from '@shared/ipc'
import type { Rect, TaskbarRenderState } from '@shared/types'
import { loadView, preloadPath } from './view'

interface PhysRect {
  x: number
  y: number
  w: number
  h: number
}

interface HelperMessage {
  t: number
  clock: PhysRect | null
  offscreen: boolean
  bg: [number, number, number] | null
  tray?: PhysRect | null
  freeEnd?: number | null
  bgFree?: [number, number, number] | null
}

let overlayWin: BrowserWindow | null = null
let helper: ChildProcess | null = null
let enabled = false
let quitting = false
let retryTimer: NodeJS.Timeout | null = null
let raiseTimer: NodeJS.Timeout | null = null
let hideTimer: NodeJS.Timeout | null = null
let lastOverlayBounds: Rect | null = null
let lastMessage: HelperMessage | null = null
let renderState: TaskbarRenderState = { visible: false, bg: null }
let listeners: ((state: TaskbarRenderState) => void)[] = []

export function getTaskbarState(): TaskbarRenderState {
  return { ...renderState, bg: renderState.bg ? ([...renderState.bg] as [number, number, number]) : null }
}

export function getOverlayWindow(): BrowserWindow | null {
  return overlayWin && !overlayWin.isDestroyed() ? overlayWin : null
}

export function onTaskbarState(listener: (state: TaskbarRenderState) => void): () => void {
  listeners.push(listener)
  return () => {
    listeners = listeners.filter((l) => l !== listener)
  }
}

function sameState(a: TaskbarRenderState, b: TaskbarRenderState): boolean {
  if (a.visible !== b.visible) return false
  if (a.bg === null || b.bg === null) return a.bg === b.bg
  return (
    Math.abs(a.bg[0] - b.bg[0]) <= 1 && Math.abs(a.bg[1] - b.bg[1]) <= 1 && Math.abs(a.bg[2] - b.bg[2]) <= 1
  )
}

function emitState(next: TaskbarRenderState): void {
  if (sameState(renderState, next)) return
  renderState = {
    visible: next.visible,
    bg: next.bg ? [next.bg[0], next.bg[1], next.bg[2]] : null
  }
  const snapshot = getTaskbarState()
  for (const listener of listeners) listener(snapshot)
}

function sameRect(a: Rect, b: Rect): boolean {
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height
}

function physicalToDip(rect: PhysRect): Rect {
  const physical = {
    x: Math.round(rect.x),
    y: Math.round(rect.y),
    width: Math.max(1, Math.round(rect.w)),
    height: Math.max(1, Math.round(rect.h))
  }
  try {
    const dip = screen.screenToDipRect(null as unknown as BrowserWindow, physical)
    if (dip && dip.width > 0 && dip.height > 0) {
      return {
        x: Math.round(dip.x),
        y: Math.round(dip.y),
        width: Math.round(dip.width),
        height: Math.round(dip.height)
      }
    }
  } catch {
    // fall through
  }
  const scale = screen.getPrimaryDisplay().scaleFactor || 1
  return {
    x: Math.round(physical.x / scale),
    y: Math.round(physical.y / scale),
    width: Math.max(20, Math.round(physical.width / scale)),
    height: Math.max(16, Math.round(physical.height / scale))
  }
}

function ensureOverlay(): BrowserWindow {
  if (overlayWin && !overlayWin.isDestroyed()) return overlayWin
  overlayWin = new BrowserWindow({
    x: -32000,
    y: -32000,
    width: 136,
    height: 48,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    focusable: true,
    hasShadow: false,
    roundedCorners: false,
    thickFrame: false,
    show: false,
    webPreferences: {
      preload: preloadPath(),
      sandbox: false,
      contextIsolation: true,
      backgroundThrottling: false
    }
  })
  overlayWin.setAlwaysOnTop(true, 'screen-saver')
  try {
    overlayWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
  } catch {
    // ignore
  }
  overlayWin.webContents.on('did-finish-load', () => {
    if (overlayWin && !overlayWin.isDestroyed()) {
      overlayWin.webContents.send(IPC.taskbarStateChanged, getTaskbarState())
    }
  })
  overlayWin.on('closed', () => {
    overlayWin = null
  })
  loadView(overlayWin, 'taskbar')
  return overlayWin
}

function clearHideTimer(): void {
  if (hideTimer) {
    clearTimeout(hideTimer)
    hideTimer = null
  }
}

function hideAllWindows(): void {
  clearHideTimer()
  lastOverlayBounds = null
  if (overlayWin && !overlayWin.isDestroyed() && overlayWin.isVisible()) overlayWin.hide()
  emitState({ visible: false, bg: null })
}

function handleHelperMessage(msg: HelperMessage | null): void {
  if (!enabled) return
  if (!msg || !msg.clock || msg.offscreen || msg.clock.w <= 0 || msg.clock.h <= 0) {
    // 短暂异常先不立即隐藏，避免点击系统托盘图标/任务栏刷新时闪烁一下系统时钟
    if (!hideTimer && (overlayWin ? overlayWin.isVisible() : renderState.visible)) {
      hideTimer = setTimeout(() => {
        hideTimer = null
        if (enabled) hideAllWindows()
      }, 450)
    }
    return
  }
  clearHideTimer()
  try {
    const clockDip = physicalToDip(msg.clock)
    try {
      const b = screen.getDisplayMatching(clockDip).bounds
      const outside =
        clockDip.x + clockDip.width <= b.x ||
        clockDip.x >= b.x + b.width ||
        clockDip.y + clockDip.height <= b.y ||
        clockDip.y >= b.y + b.height
      if (outside) {
        hideAllWindows()
        return
      }
    } catch {
      // 忽略显示器查询失败
    }

    // 始终覆盖在系统任务栏时钟原位置
    const overlay = ensureOverlay()
    if (!lastOverlayBounds || !sameRect(lastOverlayBounds, clockDip)) {
      lastOverlayBounds = clockDip
      overlay.setBounds(clockDip)
    }
    if (!overlay.isVisible()) overlay.showInactive()
    overlay.moveTop()

    emitState({ visible: true, bg: msg.bg ?? null })
  } catch (err) {
    console.error('[taskbar] 处理时钟位置消息失败', err)
  }
}

function scriptPath(): string {
  return app.isPackaged
    ? join(process.resourcesPath, 'scripts', 'clock-rect.ps1')
    : join(app.getAppPath(), 'scripts', 'clock-rect.ps1')
}

function startRaiseTimer(): void {
  if (raiseTimer) return
  // 任务栏会周期性把自身提到最顶层，这里持续把覆盖层重新置顶，防止被压到任务栏下面
  raiseTimer = setInterval(() => {
    if (!enabled) return
    if (overlayWin && !overlayWin.isDestroyed() && overlayWin.isVisible()) overlayWin.moveTop()
  }, 50)
}

function stopRaiseTimer(): void {
  if (raiseTimer) {
    clearInterval(raiseTimer)
    raiseTimer = null
  }
}

function startHelper(): void {
  if (helper || quitting) return
  const script = scriptPath()
  if (!existsSync(script)) {
    console.warn('[taskbar] 找不到时钟位置脚本:', script)
    return
  }
  if (process.env.RILI_TASKBAR_DEBUG === '1') {
    console.log('[taskbar] 启动时钟位置脚本:', script)
  }
  const child = spawn(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script],
    { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }
  )
  child.on('error', (err) => {
    console.warn('[taskbar] 时钟定位脚本启动失败:', err)
  })
  helper = child
  if (!child.stdout) {
    console.warn('[taskbar] 时钟定位脚本没有标准输出')
    helper = null
    try {
      child.kill()
    } catch {
      // ignore
    }
    return
  }
  const rl = readline.createInterface({ input: child.stdout })
  rl.on('line', (line) => {
    if (process.env.RILI_TASKBAR_DEBUG === '1') {
      console.log('[taskbar] line:', line.slice(0, 200))
    }
    try {
      const msg = JSON.parse(line) as HelperMessage
      lastMessage = msg
      handleHelperMessage(msg)
    } catch {
      // 忽略非 JSON 输出
    }
  })
  child.stderr?.on('data', (chunk: Buffer) => {
    const text = chunk.toString('utf8').trim()
    if (text) console.warn('[taskbar-helper]', text.slice(0, 300))
  })
  child.on('exit', () => {
    if (helper === child) helper = null
    if (enabled && !quitting) {
      if (retryTimer) clearTimeout(retryTimer)
      retryTimer = setTimeout(() => {
        retryTimer = null
        if (enabled && !quitting) startHelper()
      }, 1500)
    }
  })
}

function stopHelper(): void {
  if (retryTimer) {
    clearTimeout(retryTimer)
    retryTimer = null
  }
  if (helper) {
    const child = helper
    helper = null
    try {
      child.kill()
    } catch {
      // ignore
    }
  }
}

function destroyWindows(): void {
  lastOverlayBounds = null
  if (overlayWin && !overlayWin.isDestroyed()) overlayWin.destroy()
  overlayWin = null
}

export function setTaskbarEnabled(on: boolean): void {
  if (on === enabled) {
    if (on && !helper && !quitting) {
      startRaiseTimer()
      startHelper()
    }
    return
  }
  enabled = on
  if (on) {
    startRaiseTimer()
    startHelper()
  } else {
    stopRaiseTimer()
    stopHelper()
    lastMessage = null
    hideAllWindows()
  }
}

export function stopTaskbar(): void {
  quitting = true
  enabled = false
  lastMessage = null
  clearHideTimer()
  stopRaiseTimer()
  stopHelper()
  destroyWindows()
}

/** 休眠/锁屏恢复后重建透明点击层与时钟定位脚本，避免点击层失效导致无法点击任务栏时钟 */
export function restartTaskbarOverlay(): void {
  if (!enabled || quitting) return
  clearHideTimer()
  destroyWindows()
  lastMessage = null
  stopHelper()
  startRaiseTimer()
  startHelper()
}



