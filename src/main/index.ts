import { app, BrowserWindow, desktopCapturer, ipcMain, powerMonitor, screen } from 'electron'
import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { IPC } from '@shared/ipc'
import { DEFAULT_TEMPLATE } from '@shared/defaults'
import type { AppSettings, SettingsPatch } from '@shared/types'
import { flushStore, getSettingsSnapshot, initStore, patchSettings } from './store'
import { getHolidayData, initHolidayData, updateHolidayData } from './holidaySync'
import { buildAppMenu } from './appMenu'
import {
  configureTimeSync,
  getTimeState,
  onTimeState,
  startTimeSync,
  stopTimeSync,
  syncNow,
  syncSystemNow
} from './timeSync'
import {
  getOverlayWindow,
  getTaskbarState,
  onTaskbarState,
  restartTaskbarOverlay,
  setTaskbarEnabled,
  stopTaskbar
} from './taskbar'
import {
  applyWidgetPreset,
  destroyWindows,
  ensureWidget,
  focusWidgetWindow,
  getDetailDate,
  getMainWindow,
  getWidgetWindow,
  handleRendererReady,
  hideDayDetail,
  hideSettingsWindow,
  setBoundsHandlers,
  setQuitting,
  setWidgetAutoHideHandler,
  setWidgetLocked,
  setWidgetPinned,
  setWidgetVisible,
  showDayDetail,
  showSettingsWindow
} from './windows'
import { winUtilPath } from './systemFormat'
import {
  initNativeClock,
  refreshNativeClock,
  setNativeClockEnabled,
  stopNativeClock
} from './nativeClock'

let currentSettings: AppSettings = getSettingsSnapshot()
let quitting = false

function broadcast(channel: string, payload: unknown): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send(channel, payload)
  }
}

function applyAutoStart(enabled: boolean): void {
  if (!app.isPackaged) {
    console.log('[autoStart] 开发模式仅保存设置，不写入系统启动项:', enabled)
    return
  }
  try {
    app.setLoginItemSettings({ openAtLogin: enabled, path: process.execPath, args: [] })
  } catch (err) {
    console.warn('[autoStart] 设置开机自启失败', err)
  }
}

function applySettings(next: AppSettings, prev: AppSettings | null): void {
  if (!prev || prev.autoStart !== next.autoStart) {
    applyAutoStart(next.autoStart)
  }

  // 桌面挂件
  if (next.widget.visible) {
    if (!prev || prev.widget.visible !== next.widget.visible) {
      setWidgetVisible(true, next)
    } else {
      ensureWidget(next)
    }
  } else if (prev?.widget.visible) {
    setWidgetVisible(false)
  }
  if (!prev || prev.widget.pinned !== next.widget.pinned) setWidgetPinned(next.widget.pinned)
  if (!prev || prev.widget.locked !== next.widget.locked) setWidgetLocked(next.widget.locked)
  if (prev && prev.widget.preset !== next.widget.preset) {
    applyWidgetPreset(next.widget.preset)
  }

  // 任务栏时钟
  if (!prev || prev.taskbarClock.enabled !== next.taskbarClock.enabled) {
    setTaskbarEnabled(next.taskbarClock.enabled)
    setNativeClockEnabled(next.taskbarClock.enabled)
  }
  if (prev && prev.taskbarClock.template !== next.taskbarClock.template) {
    refreshNativeClock()
  }
}

function updateSettings(patch: SettingsPatch): AppSettings {
  const prev = currentSettings
  const next = patchSettings(patch)
  currentSettings = next
  applySettings(next, prev)
  broadcast(IPC.settingsChanged, next)
  return next
}

function popupTaskbarMenu(window: BrowserWindow | null): void {
  const menu = buildAppMenu(currentSettings, {
    onOpenSettings: () => showSettingsWindow(),
    onPatchSettings: (patch) => {
      updateSettings(patch)
      if (patch.widget?.visible === true) focusWidgetWindow()
    },
    onSyncNow: () => {
      void syncNow()
    },
    onSyncSystem: () => {
      void syncSystemNow()
    },
    onQuit: () => quitApp()
  })
  menu.popup(window ? { window } : undefined)
}

function registerIpc(): void {
  // 同步接口供 preload 在页面脚本执行前注入初始数据，避免首帧空白
  ipcMain.on(IPC.settingsGetSync, (event) => {
    event.returnValue = currentSettings
  })
  ipcMain.on(IPC.timeGetStateSync, (event) => {
    event.returnValue = getTimeState()
  })
  ipcMain.on(IPC.detailGetDateSync, (event) => {
    event.returnValue = getDetailDate()
  })
  ipcMain.on(IPC.uiReady, (event) => handleRendererReady(event.sender))

  ipcMain.handle(IPC.settingsGet, () => currentSettings)
  ipcMain.handle(IPC.settingsPatch, (_event, patch: SettingsPatch) => updateSettings(patch ?? {}))
  ipcMain.handle(IPC.timeGetState, () => getTimeState())
  ipcMain.handle(IPC.timeSyncNow, () => syncNow())
  ipcMain.handle(IPC.timeSyncSystem, () => syncSystemNow())
  ipcMain.handle(IPC.taskbarGetState, () => getTaskbarState())
  ipcMain.handle(IPC.holidayGetData, () => getHolidayData())
  ipcMain.handle(IPC.holidayUpdate, () => updateHolidayData())
  ipcMain.on(IPC.widgetToggle, () => {
    const willShow = !currentSettings.widget.visible
    updateSettings({ widget: { visible: willShow } })
    if (willShow) focusWidgetWindow()
  })

  ipcMain.on(IPC.windowOpenSettings, () => showSettingsWindow())
  ipcMain.on(IPC.settingsWindowHide, () => hideSettingsWindow())
  ipcMain.on(IPC.detailShow, (_event, dateKey: string) => showDayDetail(String(dateKey ?? '')))
  ipcMain.on(IPC.detailHide, () => hideDayDetail())
  ipcMain.handle(IPC.detailGetDate, () => getDetailDate())
  ipcMain.on(IPC.taskbarContextMenu, (event) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    popupTaskbarMenu(win)
  })

  // Ctrl+左键任务栏时钟：临时让覆盖层鼠标穿透，并在当前光标处模拟一次左键点击，
  // 等价于直接点击系统原生任务栏时钟（打开系统日历/通知面板）
  let systemClickBusy = false
  ipcMain.on(IPC.taskbarSystemClick, () => {
    const win = getOverlayWindow()
    if (!win || systemClickBusy) return
    systemClickBusy = true
    win.setIgnoreMouseEvents(true)
    setTimeout(() => {
      try {
        const child = spawn(winUtilPath(), ['mouse-click'], { windowsHide: true, stdio: 'ignore' })
        const restore = (): void => {
          setTimeout(() => {
            const current = getOverlayWindow()
            if (current && !current.isDestroyed()) current.setIgnoreMouseEvents(false)
            systemClickBusy = false
          }, 400)
        }
        child.on('exit', restore)
        child.on('error', restore)
      } catch {
        win.setIgnoreMouseEvents(false)
        systemClickBusy = false
      }
    }, 50)
  })
}

function quitApp(): void {
  if (quitting) return
  quitting = true
  setQuitting(true)
  stopTimeSync()
  stopNativeClock()
  stopTaskbar()
  flushStore()
  destroyWindows()
  app.quit()
}

/** 开发自检：设置 RILI_SELFTEST=1 启动时自动截屏三类窗口并导出状态后退出 */
function startSelfTest(): void {
  const outDir = process.env.RILI_SELFTEST_DIR || join(app.getAppPath(), 'scripts', '_selftest')
  const delay = Number(process.env.RILI_SELFTEST_DELAY || 10000)
  setTimeout(() => {
    void (async () => {
      try {
        mkdirSync(outDir, { recursive: true })
        const mainWin = getMainWindow()
        const widgetWin = getWidgetWindow()
        const overlayWin = getOverlayWindow()
        const domOf = async (win: BrowserWindow | null): Promise<string> => {
          if (!win || win.isDestroyed()) return ''
          try {
            return String(await win.webContents.executeJavaScript('document.body.innerText'))
          } catch {
            return ''
          }
        }
        const info: Record<string, unknown> = {
          mainBounds: mainWin?.getBounds() ?? null,
          mainVisible: mainWin?.isVisible() ?? false,
          widgetBounds: widgetWin?.getBounds() ?? null,
          widgetVisible: widgetWin?.isVisible() ?? false,
          overlayBounds: overlayWin?.getBounds() ?? null,
          overlayVisible: overlayWin?.isVisible() ?? false,
          settings: currentSettings,
          timeState: getTimeState(),
          taskbarState: getTaskbarState(),
          mainDom: await domOf(mainWin),
          widgetDom: await domOf(widgetWin),
          overlayDom: await domOf(overlayWin)
        }

        const display = screen.getPrimaryDisplay()
        const scale = display.scaleFactor || 1
        const physW = Math.round(display.size.width * scale)
        const physH = Math.round(display.size.height * scale)
        const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))
        const grabAndCrop = async (win: BrowserWindow | null, name: string): Promise<boolean> => {
          if (!win || win.isDestroyed()) return false
          const bounds = win.getBounds()
          const sources = await desktopCapturer.getSources({
            types: ['screen'],
            thumbnailSize: { width: physW, height: physH }
          })
          const source = sources.find((s) => s.display_id === String(display.id)) ?? sources[0]
          if (!source) return false
          const image = source.thumbnail
          const size = image.getSize()
          const kx = size.width / physW
          const ky = size.height / physH
          const x = Math.max(0, Math.round(bounds.x * scale * kx))
          const y = Math.max(0, Math.round((bounds.y - display.bounds.y) * scale * ky))
          const width = Math.min(Math.round(bounds.width * scale * kx), size.width - x)
          const height = Math.min(Math.round(bounds.height * scale * ky), size.height - y)
          if (width <= 0 || height <= 0) return false
          writeFileSync(join(outDir, `${name}.png`), image.crop({ x, y, width, height }).toPNG())
          return true
        }

        const shots: Record<string, boolean> = {}
        if (mainWin && !mainWin.isDestroyed()) {
          mainWin.setAlwaysOnTop(true, 'screen-saver')
          mainWin.show()
          mainWin.moveTop()
          await sleep(800)
          shots.main = await grabAndCrop(mainWin, 'main')
          try {
            await mainWin.webContents.executeJavaScript(
              "document.querySelector('.sync-chip')?.click()"
            )
            await sleep(700)
            shots.mainSettings = await grabAndCrop(mainWin, 'main-settings')
            await mainWin.webContents.executeJavaScript(
              "document.querySelector('.settings-header .title-icon-btn')?.click()"
            )
            await sleep(300)
          } catch {
            // 忽略设置面板截图失败
          }
          mainWin.setAlwaysOnTop(false)
        }
        if (widgetWin && !widgetWin.isDestroyed()) {
          widgetWin.setAlwaysOnTop(true, 'screen-saver')
          widgetWin.showInactive()
          widgetWin.moveTop()
          await sleep(800)
          shots.widget = await grabAndCrop(widgetWin, 'widget')
          if (!currentSettings.widget.pinned) widgetWin.setAlwaysOnTop(false)
        }
        if (overlayWin && !overlayWin.isDestroyed()) {
          overlayWin.moveTop()
          await sleep(600)
          shots.taskbar = await grabAndCrop(overlayWin, 'taskbar')
        }
        info.captured = shots
        try {
          const screenSources = await desktopCapturer.getSources({
            types: ['screen'],
            thumbnailSize: { width: physW, height: physH }
          })
          const screenSource = screenSources.find((s) => s.display_id === String(display.id)) ?? screenSources[0]
          if (screenSource) writeFileSync(join(outDir, 'screen.png'), screenSource.thumbnail.toPNG())
        } catch {
          // 忽略全屏截图失败
        }

        // 通过渲染进程真实调用 preload API，验证设置修改与窗口联动
        const interaction: Record<string, unknown> = {}
        if (mainWin && !mainWin.isDestroyed()) {
          try {
            interaction.step1 = await mainWin.webContents.executeJavaScript(`(async () => {
              const s1 = await window.api.patchSettings({ widget: { preset: 'large' } })
              const s2 = await window.api.patchSettings({ taskbarClock: { template: '{HH}:{mm} {weekShort} {festival}\\n{lunar}', fontSize: 12 } })
              const s3 = await window.api.patchSettings({ weekStart: 0 })
              const s4 = await window.api.patchSettings({ widget: { locked: true } })
              return { preset: s1.widget.preset, template: s2.taskbarClock.template, weekStart: s3.weekStart, locked: s4.widget.locked }
            })()`)
            await sleep(1500)
            interaction.widgetBoundsAfterLarge = widgetWin?.getBounds() ?? null
            interaction.widgetMovableWhenLocked = widgetWin?.isMovable() ?? null
            interaction.overlayDomAfterTemplate = await domOf(overlayWin)
            interaction.widgetWeekStartDom = (await domOf(widgetWin)).split('\n').slice(4, 12)
            await mainWin.webContents.executeJavaScript(
              "window.api.patchSettings({ widget: { locked: false }, taskbarClock: { enabled: false } })"
            )
            await sleep(700)
            interaction.overlayVisibleAfterDisable = overlayWin?.isVisible() ?? false
            await mainWin.webContents.executeJavaScript(
              'window.api.patchSettings({ taskbarClock: { enabled: true } })'
            )
            await sleep(6500)
            interaction.overlayVisibleAfterEnable = overlayWin?.isVisible() ?? false
            const timeBefore = Date.now()
            const syncResult = (await mainWin.webContents.executeJavaScript(
              'window.api.syncTimeNow(true)'
            )) as {
              status?: string
              offsetMs?: number
              systemSyncedAt?: number | null
              systemError?: string | null
            } | null
            const timeAfter = Date.now()
            interaction.syncStatus = syncResult?.status ?? null
            interaction.systemSync = {
              before: timeBefore,
              after: timeAfter,
              systemSyncedAt: syncResult?.systemSyncedAt ?? null,
              systemError: syncResult?.systemError ?? null,
              offsetMs: syncResult?.offsetMs ?? null
            }
            await mainWin.webContents.executeJavaScript(
              `window.api.patchSettings({ widget: { preset: 'medium', locked: false }, weekStart: 1, taskbarClock: { template: ${JSON.stringify(
                DEFAULT_TEMPLATE
              )}, fontSize: 12, enabled: true } })`
            )
            await sleep(1200)

            // 验证点击任务栏时钟可切换桌面挂件显示状态
            const liveOverlay = getOverlayWindow()
            if (liveOverlay && liveOverlay.isVisible()) {
              const beforeVisible = currentSettings.widget.visible
              liveOverlay.webContents.sendInputEvent({
                type: 'mouseDown',
                x: 24,
                y: 24,
                button: 'left',
                clickCount: 1
              })
              liveOverlay.webContents.sendInputEvent({
                type: 'mouseUp',
                x: 24,
                y: 24,
                button: 'left',
                clickCount: 1
              })
              await sleep(700)
              interaction.widgetToggleByClock = {
                before: beforeVisible,
                after: currentSettings.widget.visible
              }
              await mainWin.webContents.executeJavaScript(
                `window.api.patchSettings({ widget: { visible: ${beforeVisible} } })`
              )
              await sleep(400)
            }
          } catch (err) {
            interaction.error = String(err)
          }
        }
        info.interaction = interaction

        writeFileSync(join(outDir, 'state.json'), JSON.stringify(info, null, 2), 'utf8')
        console.log(
          '[selftest]',
          JSON.stringify({
            shots,
            mainVisible: info.mainVisible,
            widgetVisible: info.widgetVisible,
            overlayVisible: info.overlayVisible,
            overlayBounds: info.overlayBounds,
            timeStatus: getTimeState().status,
            offsetMs: getTimeState().offsetMs,
            server: getTimeState().server
          })
        )
      } catch (err) {
        console.error('[selftest] failed', err)
      } finally {
        quitApp()
      }
    })()
  }, delay)
}

const gotSingleInstanceLock = app.requestSingleInstanceLock()

if (!gotSingleInstanceLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    showSettingsWindow()
  })

  app.whenReady().then(() => {
    try {
      app.setAppUserModelId('com.dadadacalendar.app')
    } catch {
      // ignore
    }

    currentSettings = initStore()
    if (!currentSettings.widget.visible) {
      // 主窗口已取消，启动时默认显示桌面挂件
      currentSettings = patchSettings({ widget: { visible: true } })
    }
    initHolidayData()
    registerIpc()
    initNativeClock()

    onTimeState((state) => {
      broadcast(IPC.timeStateChanged, state)
    })
    onTaskbarState((state) => {
      broadcast(IPC.taskbarStateChanged, state)
    })
    setBoundsHandlers({
      onWidgetBounds: (bounds) => updateSettings({ widget: { bounds } })
    })
    setWidgetAutoHideHandler(() => {
      if (!currentSettings.widget.visible) return
      if (currentSettings.widget.locked) return
      updateSettings({ widget: { visible: false } })
    })

    applySettings(currentSettings, null)
    configureTimeSync(currentSettings.timeSync)
    startTimeSync(currentSettings.timeSync)
    // 休眠/锁屏恢复后重建任务栏点击层并刷新原生时钟，避免恢复后点击无响应
    powerMonitor.on('resume', () => {
      restartTaskbarOverlay()
      refreshNativeClock()
    })
    powerMonitor.on('unlock-screen', () => {
      restartTaskbarOverlay()
      refreshNativeClock()
    })
    if (process.env.RILI_SELFTEST === '1') startSelfTest()
  })

  app.on('before-quit', () => {
    quitting = true
    setQuitting(true)
  })

  // 关闭窗口后保持后台运行（任务栏时钟/挂件），由右键菜单“退出”结束进程
  app.on('window-all-closed', () => {
    // no-op
  })

  app.on('activate', () => {
    showSettingsWindow()
  })
}

