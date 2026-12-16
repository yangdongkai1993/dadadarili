import { useEffect, useMemo, useRef, useState } from 'react'
import {
  DEFAULT_GRID_COLOR,
  DEFAULT_TEMPLATE,
  DEFAULT_WIDGET_BG,
  TEMPLATE_TOKENS,
  WIDGET_PRESETS
} from '@shared/defaults'
import type { AppSettings, SettingsPatch, TimeSyncState, WidgetSizePreset } from '@shared/types'
import { timeStatusText, useHolidayData, useNowTick } from '../hooks/useAppData'
import { formatTaskbarTemplate, getTemplateContext } from '../utils/format'
import { getBeijingParts } from '../utils/time'
import { Segmented, Switch } from './Controls'

interface SettingsPanelProps {
  settings: AppSettings
  timeState: TimeSyncState
  onPatch: (patch: SettingsPatch) => Promise<void> | void
  onSyncNow: () => Promise<void> | void
  onSyncSystemNow: () => Promise<void> | void
  onClose: () => void
  windowMode?: boolean
}

const INTERVAL_OPTIONS = [5, 15, 30, 60, 120]

export default function SettingsPanel({
  settings,
  timeState,
  onPatch,
  onSyncNow,
  onSyncSystemNow,
  onClose,
  windowMode = false
}: SettingsPanelProps): JSX.Element {
  const tick = useNowTick(500)
  const epoch = tick + timeState.offsetMs
  const parts = getBeijingParts(epoch)

  const [template, setTemplate] = useState(settings.taskbarClock.template)
  const lastSentRef = useRef(settings.taskbarClock.template)
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const holidayData = useHolidayData()
  const [holidayUpdating, setHolidayUpdating] = useState(false)
  const [holidayMessage, setHolidayMessage] = useState('')
  const [holidayMessageOk, setHolidayMessageOk] = useState(true)
  const [systemBusy, setSystemBusy] = useState(false)

  useEffect(() => {
    if (settings.taskbarClock.template !== lastSentRef.current) {
      lastSentRef.current = settings.taskbarClock.template
      setTemplate(settings.taskbarClock.template)
    }
  }, [settings.taskbarClock.template])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  const commitTemplate = (value: string): void => {
    setTemplate(value)
    lastSentRef.current = value
    void onPatch({ taskbarClock: { template: value } })
  }

  const insertToken = (token: string): void => {
    const el = textareaRef.current
    if (!el) {
      commitTemplate(template + token)
      return
    }
    const start = el.selectionStart ?? template.length
    const end = el.selectionEnd ?? start
    const next = template.slice(0, start) + token + template.slice(end)
    commitTemplate(next)
    requestAnimationFrame(() => {
      el.focus()
      el.setSelectionRange(start + token.length, start + token.length)
    })
  }

  const context = getTemplateContext(epoch)
  const previewLines = useMemo(
    () => formatTaskbarTemplate(template || DEFAULT_TEMPLATE, context),
    [template, parts.ss, parts.mm, parts.YYYY, parts.MM, parts.DD]
  )

  const syncedParts = timeState.syncedAt ? getBeijingParts(timeState.syncedAt) : null

  const patchWidget = (patch: Partial<AppSettings['widget']>): void => {
    void onPatch({ widget: patch })
  }
  const patchTaskbar = (patch: Partial<AppSettings['taskbarClock']>): void => {
    void onPatch({ taskbarClock: patch })
  }

  const holidayUpdatedText = holidayData?.updatedAt
    ? (() => {
        const timestamp = Date.parse(holidayData.updatedAt)
        if (!Number.isFinite(timestamp)) return holidayData.updatedAt
        const p = getBeijingParts(timestamp)
        return `${p.YYYY}-${p.MM}-${p.DD} ${p.HH}:${p.mm}`
      })()
    : null

  const handleUpdateHolidays = async (): Promise<void> => {
    if (holidayUpdating) return
    setHolidayUpdating(true)
    setHolidayMessage('')
    try {
      const result = await window.api.updateHolidayData()
      setHolidayMessage(result.message)
      setHolidayMessageOk(result.ok)
    } catch {
      setHolidayMessage('更新失败：无法获取节假日数据，请检查网络后重试')
      setHolidayMessageOk(false)
    } finally {
      setHolidayUpdating(false)
    }
  }

  const handleSyncSystem = async (): Promise<void> => {
    if (systemBusy) return
    setSystemBusy(true)
    try {
      await onSyncSystemNow()
    } finally {
      setSystemBusy(false)
    }
  }

  return (
    <div
      className={windowMode ? 'settings-window-root' : 'settings-overlay'}
      onClick={windowMode ? undefined : onClose}
    >
      <section
        className={`settings-panel${windowMode ? ' window-mode' : ''}`}
        onClick={(event) => event.stopPropagation()}
      >
        <header className="settings-header">
          <h2>设置</h2>
          <button type="button" className="title-icon-btn" onClick={onClose} title="关闭">
            ✕
          </button>
        </header>
        <div className="settings-scroll">
          <section className="settings-section">
            <h3>北京时间同步</h3>
            <div className="sync-now">
              <div className="sync-now-time">
                {parts.HH}:{parts.mm}:{parts.ss}
              </div>
              <div className="sync-now-date">
                {parts.YYYY}年{parts.MM}月{parts.DD}日
              </div>
            </div>
            <div className={`sync-status sync-${timeState.status}`}>
              {timeStatusText(timeState)}
              {syncedParts
                ? `（上次同步 ${syncedParts.HH}:${syncedParts.mm}:${syncedParts.ss}）`
                : ''}
            </div>
            <div className="settings-row">
              <div className="settings-row-label">
                自动同步
                <span className="row-hint">启动时与设定间隔向 NTP 服务器对时</span>
              </div>
              <Switch
                checked={settings.timeSync.auto}
                onChange={(value) => void onPatch({ timeSync: { auto: value } })}
              />
            </div>
            <div className="settings-row">
              <div className="settings-row-label">同步间隔</div>
              <select
                className="select"
                value={settings.timeSync.intervalMinutes}
                disabled={!settings.timeSync.auto}
                onChange={(event) =>
                  void onPatch({ timeSync: { intervalMinutes: Number(event.target.value) } })
                }
              >
                {INTERVAL_OPTIONS.map((minutes) => (
                  <option key={minutes} value={minutes}>
                    每 {minutes} 分钟
                  </option>
                ))}
              </select>
            </div>
            {timeState.systemSyncedAt ? (
              <div className="sync-status sync-synced">
                系统时间已校准：
                {getBeijingParts(timeState.systemSyncedAt).HH}:
                {getBeijingParts(timeState.systemSyncedAt).mm}:
                {getBeijingParts(timeState.systemSyncedAt).ss}
              </div>
            ) : null}
            {timeState.systemError ? (
              <div className="sync-status sync-error">系统时间未校准：{timeState.systemError}</div>
            ) : null}
            <div className="sync-actions">
              <button
                type="button"
                className="primary-btn"
                disabled={timeState.status === 'syncing'}
                onClick={() => void onSyncNow()}
              >
                {timeState.status === 'syncing' ? '正在同步…' : '同步北京时间'}
              </button>
              <button
                type="button"
                className="primary-btn secondary"
                disabled={systemBusy}
                onClick={() => void handleSyncSystem()}
              >
                {systemBusy ? '等待授权…' : '同步系统时间'}
              </button>
            </div>
            <p className="section-note">
              “同步北京时间”通过 UDP NTP 获取标准北京时间（UTC+8），只校正软件内时间显示（桌面挂件、详情卡片、任务栏时钟），不需要管理员权限、不会卡顿；“同步系统时间”会将 Windows 系统时间修改为当前软件显示时间，需要管理员权限（UAC）。自动同步只校正软件内显示，不会弹出 UAC。
            </p>
          </section>
          <section className="settings-section">
            <h3>节假日调休</h3>
            <div className="settings-row">
              <div className="settings-row-label">
                更新调休信息
                <span className="row-hint">
                  {holidayUpdatedText
                    ? `上次更新：${holidayUpdatedText}${
                        holidayData && holidayData.years.length > 0
                          ? `（已包含 ${holidayData.years.join('、')} 年）`
                          : ''
                      }`
                    : '联网获取最新公布的节假日与调休安排，更新后日历自动刷新“休/班”角标'}
                </span>
              </div>
              <button
                type="button"
                className="primary-btn compact"
                disabled={holidayUpdating}
                onClick={() => void handleUpdateHolidays()}
              >
                {holidayUpdating ? '正在更新…' : '更新调休信息'}
              </button>
            </div>
            {holidayMessage ? (
              <div className={`sync-status ${holidayMessageOk ? 'sync-synced' : 'sync-error'}`}>
                {holidayMessage}
              </div>
            ) : null}
            <p className="section-note">
              联网获取最新节假日调休信息后，桌面挂件与详情卡片中的“休/班”角标会自动同步刷新。
            </p>
          </section>
          <section className="settings-section">
            <h3>任务栏时钟</h3>
            <div className="settings-row">
              <div className="settings-row-label">
                启用任务栏时钟
                <span className="row-hint">
                  在任务栏右下角显示自定义时间格式，点击仍可打开系统日历面板
                </span>
              </div>
              <Switch
                checked={settings.taskbarClock.enabled}
                onChange={(value) => patchTaskbar({ enabled: value })}
              />
            </div>
            <label className="field-label" htmlFor="taskbar-template">
              时间格式（换行表示任务栏第二行）
            </label>
            <textarea
              id="taskbar-template"
              ref={textareaRef}
              className="template-editor"
              rows={3}
              spellCheck={false}
              value={template}
              onChange={(event) => commitTemplate(event.target.value)}
            />
            <div className="token-list">
              {TEMPLATE_TOKENS.map((item) => (
                <button
                  key={item.token}
                  type="button"
                  className="token-chip"
                  title={`${item.label}，示例：${item.example}`}
                  onClick={() => insertToken(item.token)}
                >
                  {item.token}
                  <span>{item.label}</span>
                </button>
              ))}
            </div>
            <button
              type="button"
              className="link-btn"
              onClick={() => commitTemplate(DEFAULT_TEMPLATE)}
            >
              恢复默认样式
            </button>
            <div className="preview-block">
              <div className="preview-label">样式预览（文字由系统任务栏原生渲染，宽度自适应）</div>
              <div className="taskbar-preview">
                <div className="taskbar-preview-item">
                  {previewLines.map((line, index) => (
                    <div key={index}>{line || '\u00a0'}</div>
                  ))}
                </div>
              </div>
            </div>
            <p className="section-note">
              默认样式：{DEFAULT_TEMPLATE.split('\n').join(' ⏎ ')}
              ，即“时:分:秒 星期 节日”换行“年-月-日 农历月日”。{'{festival}'}{' '}
              自动取当天节日或节气，没有时留空。左键点击任务栏时钟显示/隐藏桌面挂件；Ctrl+左键等价于点击系统原生时钟。
            </p>
          </section>
          <section className="settings-section">
            <h3>桌面挂件</h3>
            <div className="settings-row">
              <div className="settings-row-label">置顶显示</div>
              <Switch
                checked={settings.widget.pinned}
                onChange={(value) => patchWidget({ pinned: value })}
              />
            </div>
            <div className="settings-row">
              <div className="settings-row-label">
                锁定挂件
                <span className="row-hint">锁定后鼠标穿透，可在设置或右键任务栏时钟菜单解锁</span>
              </div>
              <Switch
                checked={settings.widget.locked}
                onChange={(value) => patchWidget({ locked: value })}
              />
            </div>
            <div className="settings-row">
              <div className="settings-row-label">尺寸档位</div>
              <Segmented<WidgetSizePreset>
                value={settings.widget.preset}
                options={[
                  { value: 'small', label: WIDGET_PRESETS.small.label },
                  { value: 'medium', label: WIDGET_PRESETS.medium.label },
                  { value: 'large', label: WIDGET_PRESETS.large.label }
                ]}
                onChange={(value) => patchWidget({ preset: value })}
              />
            </div>
            <div className="settings-row">
              <div className="settings-row-label">背景颜色</div>
              <div className="color-row">
                <input
                  type="color"
                  className="color-input"
                  value={settings.widget.bgColor}
                  onChange={(event) => patchWidget({ bgColor: event.target.value })}
                />
                <button
                  type="button"
                  className="link-btn small"
                  onClick={() => patchWidget({ bgColor: DEFAULT_WIDGET_BG })}
                >
                  恢复默认
                </button>
              </div>
            </div>
            <div className="settings-row">
              <div className="settings-row-label">背景透明度</div>
              <div className="range-wrap">
                <input
                  type="range"
                  min={30}
                  max={100}
                  step={1}
                  value={Math.round(settings.widget.opacity * 100)}
                  onChange={(event) =>
                    patchWidget({ opacity: Number(event.target.value) / 100 })
                  }
                />
                <span className="range-value">
                  {Math.round(settings.widget.opacity * 100)}%
                </span>
              </div>
            </div>
          </section>
          <section className="settings-section">
            <h3>日历网格</h3>
            <div className="settings-row">
              <div className="settings-row-label">
                显示网格线
                <span className="row-hint">在桌面挂件的日期格子之间显示浅色网格</span>
              </div>
              <Switch
                checked={settings.grid.visible}
                onChange={(value) => void onPatch({ grid: { visible: value } })}
              />
            </div>
            <div className="settings-row">
              <div className="settings-row-label">网格颜色</div>
              <div className="color-row">
                <input
                  type="color"
                  className="color-input"
                  value={settings.grid.color}
                  disabled={!settings.grid.visible}
                  onChange={(event) => void onPatch({ grid: { color: event.target.value } })}
                />
                <button
                  type="button"
                  className="link-btn small"
                  disabled={!settings.grid.visible}
                  onClick={() => void onPatch({ grid: { color: DEFAULT_GRID_COLOR } })}
                >
                  恢复默认
                </button>
              </div>
            </div>
            <div className="settings-row">
              <div className="settings-row-label">网格亮度</div>
              <div className="range-wrap">
                <input
                  type="range"
                  min={5}
                  max={60}
                  step={1}
                  disabled={!settings.grid.visible}
                  value={Math.round(settings.grid.opacity * 100)}
                  onChange={(event) =>
                    void onPatch({ grid: { opacity: Number(event.target.value) / 100 } })
                  }
                />
                <span className="range-value">{Math.round(settings.grid.opacity * 100)}%</span>
              </div>
            </div>
          </section>
          <section className="settings-section">
            <h3>常规</h3>
            <div className="settings-row">
              <div className="settings-row-label">每周起始日</div>
              <Segmented
                value={settings.weekStart}
                options={[
                  { value: 1, label: '周一' },
                  { value: 0, label: '周日' }
                ]}
                onChange={(value) => void onPatch({ weekStart: value as 0 | 1 })}
              />
            </div>
            <div className="settings-row">
              <div className="settings-row-label">
                开机自启
                <span className="row-hint">登录 Windows 后自动启动（打包安装后生效）</span>
              </div>
              <Switch
                checked={settings.autoStart}
                onChange={(value) => void onPatch({ autoStart: value })}
              />
            </div>
            <p className="section-note">所有设置修改后立即生效，并自动保存到本地。</p>
          </section>
        </div>
        <footer className="settings-copyright">
          <div>哒哒哒日历</div>
          <div>联系作者：81561868@qq.com</div>
        </footer>
      </section>
    </div>
  )
}
