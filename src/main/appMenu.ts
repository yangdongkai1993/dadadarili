import { Menu } from 'electron'
import type { AppSettings, SettingsPatch } from '@shared/types'

export interface MenuActions {
  onOpenSettings(): void
  onPatchSettings(patch: SettingsPatch): void
  onSyncNow(): void
  onSyncSystem(): void
  onQuit(): void
}

/** 右键任务栏时钟弹出的菜单（原托盘菜单去掉“显示主窗口”） */
export function buildAppMenu(settings: AppSettings, act: MenuActions): Menu {
  const template: Electron.MenuItemConstructorOptions[] = [
    { label: '设置…', click: () => act.onOpenSettings() },
    { type: 'separator' },
    {
      label: '桌面挂件',
      type: 'checkbox',
      checked: settings.widget.visible,
      click: (item) => act.onPatchSettings({ widget: { visible: item.checked } })
    },
    {
      label: '挂件置顶',
      type: 'checkbox',
      checked: settings.widget.pinned,
      click: (item) => act.onPatchSettings({ widget: { pinned: item.checked } })
    },
    {
      label: '锁定挂件（鼠标穿透）',
      type: 'checkbox',
      checked: settings.widget.locked,
      click: (item) => act.onPatchSettings({ widget: { locked: item.checked } })
    },
    {
      label: '任务栏时钟',
      type: 'checkbox',
      checked: settings.taskbarClock.enabled,
      click: (item) => act.onPatchSettings({ taskbarClock: { enabled: item.checked } })
    },
    { type: 'separator' },
    { label: '同步北京时间', click: () => act.onSyncNow() },
    { label: '同步系统时间', click: () => act.onSyncSystem() },
    {
      label: '开机自启',
      type: 'checkbox',
      checked: settings.autoStart,
      click: (item) => act.onPatchSettings({ autoStart: item.checked })
    },
    { type: 'separator' },
    { label: '退出', click: () => act.onQuit() }
  ]
  return Menu.buildFromTemplate(template)
}
