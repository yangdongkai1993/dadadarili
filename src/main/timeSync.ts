import dgram from 'node:dgram'
import { spawn } from 'node:child_process'
import { app } from 'electron'
import { join } from 'node:path'
import type { TimeSyncSettings, TimeSyncState } from '@shared/types'

function setTimeScriptPath(): string {
  return app.isPackaged
    ? join(process.resourcesPath, 'scripts', 'set-time.ps1')
    : join(app.getAppPath(), 'scripts', 'set-time.ps1')
}

/**
 * 通过管理员权限（UAC）调用 PowerShell Set-Date 校准 Windows 系统时间。
 * 传入的是“标准时间 - 本机时间”的偏差毫秒数，由提权脚本在执行瞬间换算目标时间，
 * 避免等待 UAC 授权期间时间流逝导致设置出的系统时间变旧。
 */
function applySystemTime(offsetMs: number): Promise<{ ok: boolean; error?: string }> {
  return new Promise((resolve) => {
    const script = setTimeScriptPath().replace(/'/g, "''")
    // 用 P/N 前缀编码正负偏移，避免负数参数（如 -123.4）被 PowerShell -File 当作参数名解析
    const safeOffset = Number.isFinite(offsetMs) ? offsetMs : 0
    const offsetArg =
      (safeOffset < 0 ? 'N' : 'P') + Math.abs(safeOffset).toFixed(1)
    const command =
      `try { $p = Start-Process -FilePath 'powershell.exe' -Verb RunAs -WindowStyle Hidden -Wait -PassThru ` +
      `-ArgumentList @('-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File','${script}','${offsetArg}'); ` +
      `exit $p.ExitCode } catch { exit 1 }`
    let stderr = ''
    let finished = false
    const child = spawn(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', command],
      { windowsHide: true }
    )
    const finish = (result: { ok: boolean; error?: string }): void => {
      if (finished) return
      finished = true
      clearTimeout(timer)
      resolve(result)
    }
    const timer = setTimeout(() => {
      try {
        child.kill()
      } catch {
        // ignore
      }
      finish({ ok: false, error: '等待管理员授权超时' })
    }, 90000)
    child.on('error', (err) => finish({ ok: false, error: err.message }))
    child.stderr?.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8')
    })
    child.on('exit', (code) => {
      if (code === 0) finish({ ok: true })
      else {
        finish({
          ok: false,
          error: stderr.trim().slice(0, 200) || '需要管理员权限（UAC 未确认或已取消）'
        })
      }
    })
  })
}

/** NTP 服务器（按优先级尝试） */
export const NTP_SERVERS = [
  'ntp.aliyun.com',
  'ntp1.aliyun.com',
  'ntp.ntsc.ac.cn',
  'cn.pool.ntp.org',
  'time.apple.com',
  'time.windows.com'
]

const NTP_PORT = 123
const NTP_TIMEOUT_MS = 3000
const AUTO_RETRY_MS = 30000
/** 1900-01-01 到 1970-01-01 的秒数 */
const NTP_EPOCH_DELTA = 2208988800

let state: TimeSyncState = {
  status: 'idle',
  offsetMs: 0,
  syncedAt: null,
  server: null,
  roundTripMs: null,
  error: null,
  triedServers: [],
  systemSyncedAt: null,
  systemError: null
}

let listeners: ((state: TimeSyncState) => void)[] = []
let config: TimeSyncSettings = { auto: true, intervalMinutes: 30 }
let autoTimer: NodeJS.Timeout | null = null
let retryTimer: NodeJS.Timeout | null = null
let syncing = false
let systemCalibrating = false
let started = false

export function getTimeState(): TimeSyncState {
  return { ...state, triedServers: [...state.triedServers] }
}

export function onTimeState(listener: (state: TimeSyncState) => void): () => void {
  listeners.push(listener)
  return () => {
    listeners = listeners.filter((l) => l !== listener)
  }
}

function setState(patch: Partial<TimeSyncState>): void {
  state = { ...state, ...patch }
  const snapshot = getTimeState()
  for (const listener of listeners) listener(snapshot)
}

function readNtpTimestampMs(buf: Buffer, offset: number): number {
  const seconds = buf.readUInt32BE(offset)
  const fraction = buf.readUInt32BE(offset + 4)
  if (seconds === 0 && fraction === 0) return 0
  return (seconds - NTP_EPOCH_DELTA) * 1000 + Math.round((fraction * 1000) / 4294967296)
}

function queryServer(host: string, timeoutMs = NTP_TIMEOUT_MS): Promise<{ offsetMs: number; delayMs: number }> {
  return new Promise((resolve, reject) => {
    const socket = dgram.createSocket('udp4')
    let finished = false
    const t0 = Date.now()

    const finish = (err: Error | null, result?: { offsetMs: number; delayMs: number }): void => {
      if (finished) return
      finished = true
      clearTimeout(timer)
      try {
        socket.close()
      } catch {
        // ignore
      }
      if (err) reject(err)
      else resolve(result as { offsetMs: number; delayMs: number })
    }

    const timer = setTimeout(() => finish(new Error(`${host} 响应超时`)), timeoutMs)

    socket.on('error', (err) => finish(err))
    socket.on('message', (msg) => {
      try {
        if (msg.length < 48) throw new Error('NTP 响应长度不足')
        const mode = msg[0] & 0x07
        const stratum = msg[1]
        if (mode !== 4) throw new Error('非 NTP 服务器响应')
        if (stratum === 0) throw new Error('NTP 服务器拒绝服务')
        const t1 = readNtpTimestampMs(msg, 32)
        const t2 = readNtpTimestampMs(msg, 40)
        if (t1 === 0 || t2 === 0) throw new Error('NTP 时间戳为空')
        const t3 = Date.now()
        const offsetMs = (t1 - t0 + (t2 - t3)) / 2
        const delayMs = t3 - t0 - (t2 - t1)
        finish(null, { offsetMs, delayMs })
      } catch (err) {
        finish(err instanceof Error ? err : new Error(String(err)))
      }
    })

    const packet = Buffer.alloc(48)
    packet[0] = 0x1b // LI=0, VN=3, Mode=3 (client)
    socket.send(packet, 0, packet.length, NTP_PORT, host, (err) => {
      if (err) finish(err)
    })
  })
}

function clearRetryTimer(): void {
  if (retryTimer) {
    clearTimeout(retryTimer)
    retryTimer = null
  }
}

function scheduleAutoSync(): void {
  if (autoTimer) {
    clearInterval(autoTimer)
    autoTimer = null
  }
  clearRetryTimer()
  if (!config.auto) return
  const intervalMs = Math.max(1, config.intervalMinutes) * 60 * 1000
  autoTimer = setInterval(() => {
    void syncNow()
  }, intervalMs)
}

/** 并行请求多个 NTP 服务器，取最先成功的响应，避免单个服务器超时拖慢同步 */
function raceServers(hosts: string[]): Promise<{ host: string; offsetMs: number; delayMs: number } | null> {
  return new Promise((resolve) => {
    let pending = hosts.length
    let settled = false
    if (pending === 0) {
      resolve(null)
      return
    }
    for (const host of hosts) {
      queryServer(host)
        .then((result) => {
          if (settled) return
          settled = true
          resolve({ host, ...result })
        })
        .catch(() => {
          pending -= 1
          if (pending === 0 && !settled) {
            settled = true
            resolve(null)
          }
        })
    }
  })
}

export function configureTimeSync(next: TimeSyncSettings): void {
  const changed = config.auto !== next.auto || config.intervalMinutes !== next.intervalMinutes
  config = { ...next }
  if (changed) scheduleAutoSync()
}

/** 启动：配置自动同步并立即尝试一次同步 */
export function startTimeSync(initial: TimeSyncSettings): void {
  config = { ...initial }
  if (started) {
    scheduleAutoSync()
    return
  }
  started = true
  scheduleAutoSync()
  void syncNow()
}

export function stopTimeSync(): void {
  if (autoTimer) {
    clearInterval(autoTimer)
    autoTimer = null
  }
  clearRetryTimer()
  started = false
}

/** 同步北京时间：仅通过 NTP 计算偏差并更新软件内时间显示，不修改系统时间、不触发 UAC */
export async function syncNow(): Promise<TimeSyncState> {
  if (syncing) return getTimeState()
  syncing = true
  const tried = [...NTP_SERVERS]
  setState({ status: 'syncing', error: null, systemError: null, triedServers: tried })

  const winner = await raceServers(NTP_SERVERS)
  syncing = false
  if (winner) {
    clearRetryTimer()
    const measuredOffset = Math.round(winner.offsetMs * 10) / 10
    const roundTripMs = Math.max(0, Math.round(winner.delayMs))
    setState({
      status: 'synced',
      offsetMs: measuredOffset,
      syncedAt: Date.now(),
      server: winner.host,
      roundTripMs,
      error: null,
      systemError: null,
      triedServers: tried
    })
    return getTimeState()
  }

  setState({
    status: 'error',
    error: '所有 NTP 服务器均无法连接，请检查网络后重试',
    triedServers: tried
  })
  // 自动模式下，失败后 30 秒自动重试一次（网络刚启动时偶发超时）
  if (config.auto && started && !retryTimer) {
    retryTimer = setTimeout(() => {
      retryTimer = null
      if (config.auto && started) void syncNow()
    }, AUTO_RETRY_MS)
  }
  return getTimeState()
}

/**
 * 将 Windows 系统时间修改为当前软件显示时间（软件时间 = 本机时间 + offsetMs）。
 * 传入的是相对偏差，由提权脚本在执行瞬间换算目标时间，等待 UAC 授权期间不会产生时间误差。
 */
export async function syncSystemNow(): Promise<TimeSyncState> {
  if (systemCalibrating) return getTimeState()
  systemCalibrating = true
  setState({ systemError: null })
  try {
    const offsetMs = state.offsetMs
    const result = await applySystemTime(offsetMs)
    if (result.ok) {
      const now = Date.now()
      setState({
        offsetMs: 0,
        systemSyncedAt: now,
        systemError: null,
        status: state.status === 'idle' || state.status === 'error' ? state.status : 'synced'
      })
    } else {
      setState({ systemError: result.error ?? '校准系统时间失败（UAC 未确认/已取消或执行脚本出错）' })
    }
    return getTimeState()
  } finally {
    systemCalibrating = false
  }
}
