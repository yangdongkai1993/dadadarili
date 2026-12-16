import { app } from 'electron'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import net from 'node:net'
import { join } from 'node:path'
import { buildClockLines } from './clockText'
import { getSettings } from './store'
import { currentEpochMs } from './clockText'

const PIPE_NAME = '\\\\.\\pipe\\riliClock'
const INJECT_RETRY_MS = 4000

let server: net.Server | null = null
let clients = new Set<net.Socket>()
let tickTimer: NodeJS.Timeout | null = null
let enabled = false
let lastPayload = ''
let lastInjectAt = 0
let injecting = false
let started = false

function log(...args: unknown[]): void {
  console.log('[nativeClock]', ...args)
}

function nativeDir(): string {
  return app.isPackaged ? join(process.resourcesPath, 'native') : join(app.getAppPath(), 'native', 'bin')
}

function injectorPath(): string {
  return join(nativeDir(), 'rili_inject.exe')
}

function hookDllPath(): string {
  return join(nativeDir(), 'rili_hook_x64.dll')
}

function ensureServer(): void {
  if (server) return
  server = net.createServer((socket) => {
    log('hook connected')
    clients.add(socket)
    lastPayload = ''
    sendCurrent(true)
    socket.on('close', () => {
      clients.delete(socket)
      log('hook disconnected')
    })
    socket.on('error', () => {
      clients.delete(socket)
    })
  })
  server.on('error', (err) => {
    log('pipe server error:', err.message)
  })
  server.listen(PIPE_NAME, () => {
    log('pipe server listening')
  })
}

function writeAll(text: string): void {
  if (clients.size === 0) return
  for (const socket of clients) {
    if (!socket.destroyed) {
      try {
        socket.write(text)
      } catch {
        // ignore
      }
    }
  }
}

function sendCurrent(force = false): void {
  if (!enabled) return
  const settings = getSettings()
  const { timeLine, dateLine } = buildClockLines(settings, currentEpochMs())
  const payload = `T${timeLine}\nD${dateLine}\n`
  if (!force && payload === lastPayload) return
  lastPayload = payload
  if (process.env.RILI_NATIVE_DEBUG === '1') {
    log('send clients=', clients.size, JSON.stringify(payload))
  }
  writeAll(payload)
}

function maybeInject(): void {
  if (!enabled || injecting || clients.size > 0) return
  const now = Date.now()
  if (now - lastInjectAt < INJECT_RETRY_MS) return
  lastInjectAt = now
  const exe = injectorPath()
  const dll = hookDllPath()
  if (!existsSync(exe) || !existsSync(dll)) {
    log('native files missing:', exe, dll)
    return
  }
  injecting = true
  try {
    const child = spawn(exe, [dll], { windowsHide: true })
    let out = ''
    let err = ''
    child.stdout?.on('data', (d: Buffer) => {
      out += d.toString('utf8')
    })
    child.stderr?.on('data', (d: Buffer) => {
      err += d.toString('utf8')
    })
    child.on('error', (e) => {
      injecting = false
      log('injector spawn failed:', e.message)
    })
    child.on('exit', (code) => {
      injecting = false
      const text = (out + err).trim()
      if (code === 0) log('injector:', text)
      else log('injector failed code=', code, text)
    })
  } catch (e) {
    injecting = false
    log('injector exception:', e)
  }
}

function tick(): void {
  if (!enabled) return
  sendCurrent()
  maybeInject()
}

export function setNativeClockEnabled(on: boolean): void {
  if (on === enabled) return
  enabled = on
  if (on) {
    lastInjectAt = 0
    lastPayload = ''
    maybeInject()
    sendCurrent(true)
  } else {
    lastPayload = ''
    // 清空 DLL 内缓存的文本，任务栏立即恢复系统原生时钟
    writeAll('T\nD\n')
  }
}

export function refreshNativeClock(): void {
  if (enabled) sendCurrent(true)
}

export function initNativeClock(): void {
  if (started) return
  started = true
  ensureServer()
  tickTimer = setInterval(tick, 250)
}

export function stopNativeClock(): void {
  if (tickTimer) {
    clearInterval(tickTimer)
    tickTimer = null
  }
  writeAll('T\nD\n')
  for (const socket of clients) {
    try {
      socket.end()
    } catch {
      // ignore
    }
  }
  clients.clear()
  if (server) {
    try {
      server.close()
    } catch {
      // ignore
    }
    server = null
  }
  enabled = false
  started = false
}
