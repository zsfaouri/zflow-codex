import { WebSocketServer, WebSocket } from 'ws'
// terminal.ts has no index.ts dependency — self-contained
import os from 'os'

// node-pty is a native module — loaded lazily and gracefully degraded
let pty: any = null
function getPty() {
  if (pty !== null) return pty
  try {
    // @ts-ignore
    pty = require('node-pty')
  } catch {
    console.warn('[terminal] node-pty not available — using fallback child_process mode')
    pty = undefined
  }
  return pty
}

import { spawn, ChildProcess } from 'child_process'

interface TerminalSession {
  id: string
  process: any // IPty or ChildProcess
  ws: WebSocket
  cwd: string
  mode: 'pty' | 'exec'
}

const sessions = new Map<string, TerminalSession>()
let sessionCounter = 0

export function setupTerminalWS(wss: WebSocketServer) {
  wss.on('connection', (ws) => {
    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString())
        switch (msg.type) {
          case 'terminal:spawn':
            spawnTerminal(ws, msg.cwd || os.homedir(), msg.id)
            break
          case 'terminal:input':
            writeToTerminal(msg.id, msg.data)
            break
          case 'terminal:resize':
            resizeTerminal(msg.id, msg.cols, msg.rows)
            break
          case 'terminal:kill':
            killTerminal(msg.id)
            break
          case 'terminal:exec':
            execCommand(ws, msg.command, msg.cwd || os.homedir(), msg.id)
            break
        }
      } catch {
        // non-terminal messages handled elsewhere
      }
    })

    ws.on('close', () => {
      // Clean up any terminals owned by this connection
      for (const [id, session] of sessions.entries()) {
        if (session.ws === ws) {
          killTerminal(id)
        }
      }
    })
  })
}

function spawnTerminal(ws: WebSocket, cwd: string, requestId?: string) {
  const id = requestId || `term-${++sessionCounter}`
  const shell = os.platform() === 'win32' ? 'powershell.exe' : (process.env.SHELL || '/bin/bash')

  const ptyMod = getPty()
  if (ptyMod) {
    // Full PTY mode
    const term = ptyMod.spawn(shell, [], {
      name: 'xterm-256color',
      cols: 120,
      rows: 30,
      cwd,
      env: { ...process.env, TERM: 'xterm-256color' },
    })

    term.onData((data: string) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'terminal:output', id, data }))
      }
    })

    term.onExit(({ exitCode }: { exitCode: number }) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'terminal:exit', id, exitCode }))
      }
      sessions.delete(id)
    })

    sessions.set(id, { id, process: term, ws, cwd, mode: 'pty' })
  } else {
    // Fallback: spawn shell without PTY
    const proc = spawn(shell, [], {
      cwd,
      env: { ...process.env, TERM: 'dumb' },
      shell: false,
    })

    proc.stdout?.on('data', (data: Buffer) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'terminal:output', id, data: data.toString() }))
      }
    })

    proc.stderr?.on('data', (data: Buffer) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'terminal:output', id, data: data.toString() }))
      }
    })

    proc.on('exit', (code) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'terminal:exit', id, exitCode: code }))
      }
      sessions.delete(id)
    })

    sessions.set(id, { id, process: proc, ws, cwd, mode: 'exec' })
  }

  ws.send(JSON.stringify({ type: 'terminal:ready', id, cwd, mode: ptyMod ? 'pty' : 'exec' }))
}

function writeToTerminal(id: string, data: string) {
  const session = sessions.get(id)
  if (!session) return

  if (session.mode === 'pty') {
    session.process.write(data)
  } else {
    session.process.stdin?.write(data)
  }
}

function resizeTerminal(id: string, cols: number, rows: number) {
  const session = sessions.get(id)
  if (!session || session.mode !== 'pty') return
  try {
    session.process.resize(cols, rows)
  } catch {
    // Ignore resize errors
  }
}

function killTerminal(id: string) {
  const session = sessions.get(id)
  if (!session) return

  try {
    if (session.mode === 'pty') {
      session.process.kill()
    } else {
      session.process.kill('SIGTERM')
    }
  } catch {
    // Already dead
  }
  sessions.delete(id)
}

/** Execute a single command and stream output back */
function execCommand(ws: WebSocket, command: string, cwd: string, requestId?: string) {
  const id = requestId || `exec-${++sessionCounter}`
  const isWin = os.platform() === 'win32'
  const shell = isWin ? 'powershell.exe' : '/bin/bash'
  const args = isWin ? ['-Command', command] : ['-c', command]

  const proc = spawn(shell, args, { cwd, env: process.env })

  ws.send(JSON.stringify({ type: 'exec:start', id, command, cwd }))

  proc.stdout?.on('data', (data: Buffer) => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'exec:output', id, stream: 'stdout', data: data.toString() }))
    }
  })

  proc.stderr?.on('data', (data: Buffer) => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'exec:output', id, stream: 'stderr', data: data.toString() }))
    }
  })

  proc.on('exit', (code) => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'exec:exit', id, exitCode: code }))
    }
  })
}

export { sessions as terminalSessions }
