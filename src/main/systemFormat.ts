import { spawnSync } from 'node:child_process'
import { app } from 'electron'
import { join } from 'node:path'

/** 预编译系统工具（源码见 tools/winutil.cs），用于模拟鼠标点击等轻量系统操作 */
export function winUtilPath(): string {
  return app.isPackaged
    ? join(process.resourcesPath, 'resources', 'winutil.exe')
    : join(app.getAppPath(), 'resources', 'winutil.exe')
}

export function runWinUtil(args: string[], timeout = 4000): { status: number | null; stdout: string } {
  try {
    const result = spawnSync(winUtilPath(), args, {
      encoding: 'utf8',
      timeout,
      windowsHide: true
    })
    return { status: result.status, stdout: (result.stdout ?? '').trim() }
  } catch {
    return { status: -1, stdout: '' }
  }
}
