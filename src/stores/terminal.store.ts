import { create } from 'zustand'
import { zflowWS } from '@/lib/ws'

interface TerminalLine {
  id: string
  content: string
  type: 'command' | 'output' | 'success' | 'error' | 'info'
  timestamp: number
}

interface TerminalStore {
  lines: TerminalLine[]
  activeSessionId: string | null
  mode: 'pty' | 'exec' | null
  cwd: string | null
  connected: boolean

  spawnTerminal: (cwd: string) => void
  sendInput: (data: string) => void
  execCommand: (command: string, cwd: string) => void
  resize: (cols: number, rows: number) => void
  killTerminal: () => void
  addLine: (line: Omit<TerminalLine, 'id' | 'timestamp'>) => void
  clear: () => void
  setConnected: (v: boolean) => void
}

let lineCounter = 0

export const useTerminalStore = create<TerminalStore>((set, get) => ({
  lines: [],
  activeSessionId: null,
  mode: null,
  cwd: null,
  connected: false,

  spawnTerminal: (cwd: string) => {
    const id = `term-${Date.now()}`
    set({ activeSessionId: id, cwd })
    zflowWS.send({ type: 'terminal:spawn', cwd, id })
  },

  sendInput: (data: string) => {
    const id = get().activeSessionId
    if (id) {
      zflowWS.send({ type: 'terminal:input', id, data })
    }
  },

  execCommand: (command: string, cwd: string) => {
    const id = `exec-${Date.now()}`
    get().addLine({ content: `$ ${command}`, type: 'command' })
    zflowWS.send({ type: 'terminal:exec', command, cwd, id })
  },

  resize: (cols: number, rows: number) => {
    const id = get().activeSessionId
    if (id) {
      zflowWS.send({ type: 'terminal:resize', id, cols, rows })
    }
  },

  killTerminal: () => {
    const id = get().activeSessionId
    if (id) {
      zflowWS.send({ type: 'terminal:kill', id })
    }
    set({ activeSessionId: null, mode: null })
  },

  addLine: (line) => {
    set(s => ({
      lines: [...s.lines, { ...line, id: `line-${++lineCounter}`, timestamp: Date.now() }],
    }))
  },

  clear: () => set({ lines: [] }),

  setConnected: (connected) => set({ connected }),
}))

// Wire up WebSocket events to terminal store
export function initTerminalWS() {
  zflowWS.on('terminal:ready', (msg) => {
    useTerminalStore.setState({
      activeSessionId: msg.id,
      mode: msg.mode,
      cwd: msg.cwd,
    })
  })

  zflowWS.on('terminal:output', (msg) => {
    // For PTY mode, raw terminal data — we'll pass to xterm
    // For now, add as lines
    const lines = msg.data.split('\n').filter((l: string) => l.length > 0)
    for (const line of lines) {
      useTerminalStore.getState().addLine({ content: line, type: 'output' })
    }
  })

  zflowWS.on('terminal:exit', (msg) => {
    useTerminalStore.getState().addLine({
      content: `Process exited with code ${msg.exitCode}`,
      type: msg.exitCode === 0 ? 'success' : 'error',
    })
  })

  zflowWS.on('exec:output', (msg) => {
    const lines = msg.data.split('\n').filter((l: string) => l.length > 0)
    const type = msg.stream === 'stderr' ? 'error' : 'output'
    for (const line of lines) {
      useTerminalStore.getState().addLine({ content: line, type })
    }
  })

  zflowWS.on('exec:exit', (msg) => {
    useTerminalStore.getState().addLine({
      content: `Command finished (exit ${msg.exitCode})`,
      type: msg.exitCode === 0 ? 'success' : 'error',
    })
  })
}
