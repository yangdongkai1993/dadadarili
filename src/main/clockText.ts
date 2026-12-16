import type { AppSettings } from '@shared/types'
import { formatTaskbarTemplate, getTemplateContext } from '@shared/utils/format'
import { getTimeState } from './timeSync'

export interface NativeClockLines {
  timeLine: string
  dateLine: string
}

/** 用与界面一致的任务栏模板计算两行文本（第一行时间、第二行日期/农历），用于原生 hook 注入 */
export function buildClockLines(settings: AppSettings, epochMs: number): NativeClockLines {
  try {
    const lines = formatTaskbarTemplate(settings.taskbarClock.template, getTemplateContext(epochMs))
    return {
      timeLine: lines[0] ?? '',
      dateLine: lines.slice(1).join(' ')
    }
  } catch (err) {
    if (process.env.RILI_NATIVE_DEBUG === '1') {
      console.log('[clockText] build failed:', err)
    }
    return { timeLine: '', dateLine: '' }
  }
}

/** 当前同步后的北京时间戳（毫秒） */
export function currentEpochMs(): number {
  return Date.now() + getTimeState().offsetMs
}
