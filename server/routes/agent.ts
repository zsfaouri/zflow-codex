import { Router } from 'express'
import { spawn, ChildProcess, execSync, spawnSync } from 'child_process'
import os from 'os'
import path from 'path'
import fs from 'fs'
import { getActiveProject } from './project.js'
import { broadcast } from '../broadcaster.js'

export const agentRouter = Router()

interface AgentState {
  id: string
  name: string
  role: string
  strengths: string[]
  color: string
  status: 'idle' | 'planning' | 'coding' | 'reviewing' | 'blocked' | 'done' | 'error' | 'not_connected'
  currentTask?: string
  lastOutput?: string
  installed: boolean
  cliPath?: string
  installCmd: string
}

// ── Model registry ───────────────────────────────────────────────
export const agents: Map<string, AgentState> = new Map([
  ['claude-code', {
    id: 'claude-code',
    name: 'Claude Code',
    role: 'Full-stack apps, React, Node.js, Python, CLI tools, debugging, refactoring',
    strengths: ['React', 'Next.js', 'Node.js', 'Python', 'TypeScript', 'APIs', 'Debugging', 'Full-stack'],
    color: '#D97706',
    status: 'not_connected',
    installed: false,
    installCmd: 'npm install -g @anthropic-ai/claude-code',
  }],
  ['codex', {
    id: 'codex',
    name: 'Codex',
    role: 'Complex multi-file codebases, OpenAI ecosystem, autonomous problem-solving',
    strengths: ['Complex reasoning', 'Multi-file edits', 'OpenAI stack', 'Autonomous fixes'],
    color: '#06B6D4',
    status: 'not_connected',
    installed: false,
    installCmd: 'npm install -g @openai/codex',
  }],
  ['gemini', {
    id: 'gemini',
    name: 'Gemini',
    role: 'Multi-modal projects, long context, Google ecosystem, data analysis',
    strengths: ['Multi-modal', 'Long context', 'Google APIs', 'Data analysis', 'Research'],
    color: '#4285F4',
    status: 'not_connected',
    installed: false,
    installCmd: 'npm install -g @google/gemini-cli',
  }],
  ['opencode', {
    id: 'opencode',
    name: 'OpenCode',
    role: 'Open-source stack, privacy-first, local models, versatile coding',
    strengths: ['Open-source', 'Local models', 'Privacy', 'Flexible routing'],
    color: '#EC4899',
    status: 'not_connected',
    installed: false,
    installCmd: 'npm install -g opencode-ai',
  }],
  ['gemma', {
    id: 'gemma',
    name: 'Gemma 4',
    role: 'Lightweight local inference, fast prototyping, offline, privacy-first',
    strengths: ['Local inference', 'Fast', 'Offline', 'Privacy', 'Small projects'],
    color: '#10B981',
    status: 'not_connected',
    installed: false,
    installCmd: 'Install Ollama from ollama.ai then run: ollama pull gemma3',
  }],
])

// ── Active running process ───────────────────────────────────────
export let activeProcess: ChildProcess | null = null
export let activeModel: string | null = null

// ── CLI detection ────────────────────────────────────────────────
function tryFind(cmd: string): string | null {
  try {
    const isWin = os.platform() === 'win32'
    const result = execSync(isWin ? `where ${cmd}` : `which ${cmd}`, { timeout: 4000 })
      .toString().trim().split('\n')[0].trim()
    return result || null
  } catch { return null }
}

// Candidate paths to check when PATH-based detection fails (common on Windows)
const FALLBACK_PATHS: Record<string, string[]> = {
  'claude-code': [
    path.join(os.homedir(), '.local', 'bin', 'claude.exe'),
    path.join(os.homedir(), '.local', 'bin', 'claude'),
    path.join(os.homedir(), 'AppData', 'Local', 'Programs', 'claude', 'claude.exe'),
    path.join(os.homedir(), 'AppData', 'Roaming', 'npm', 'claude.cmd'),
  ],
  'codex': [
    path.join(os.homedir(), 'AppData', 'Roaming', 'npm', 'codex.cmd'),
    path.join(os.homedir(), '.local', 'bin', 'codex'),
  ],
  'gemini': [
    path.join(os.homedir(), 'AppData', 'Roaming', 'npm', 'gemini.cmd'),
    path.join(os.homedir(), '.local', 'bin', 'gemini'),
  ],
}

function detectAllAgents() {
  const checks: { id: string; cmds: string[] }[] = [
    { id: 'claude-code', cmds: ['claude'] },
    { id: 'codex',       cmds: ['codex'] },
    { id: 'gemini',      cmds: ['gemini'] },
    { id: 'opencode',    cmds: ['opencode'] },
    { id: 'gemma',       cmds: ['ollama'] },
  ]

  for (const { id, cmds } of checks) {
    const agent = agents.get(id)!
    let found: string | null = null

    // 1. Try PATH-based detection
    for (const cmd of cmds) {
      found = tryFind(cmd)
      if (found) break
    }

    // 2. Fallback: check known installation paths directly
    if (!found && FALLBACK_PATHS[id]) {
      for (const p of FALLBACK_PATHS[id]) {
        if (fs.existsSync(p)) { found = p; break }
      }
    }

    if (found) {
      agent.installed = true
      agent.cliPath = found
      agent.status = 'idle'
      console.log(`[agent] ${agent.name} found at: ${found}`)
    } else {
      agent.installed = false
      agent.status = 'not_connected'
      console.log(`[agent] ${agent.name} not found`)
    }
  }
}

detectAllAgents()

// ── Build the spawn args for each model ─────────────────────────
// stdinData: pass prompt via stdin to avoid shell quoting/length limits on Windows
function buildSpawnArgs(model: string, prompt: string, cliPath?: string): { cmd: string; args: string[]; stdinData?: string } {
  switch (model) {
    case 'claude-code':
      return {
        cmd: cliPath || 'claude',
        args: ['--print', '--dangerously-skip-permissions'],
        stdinData: prompt,
      }

    case 'codex':
      return {
        cmd: cliPath || 'codex',
        args: ['--approval-mode', 'full-auto', '--quiet'],
        stdinData: prompt,
      }

    case 'gemini':
      return {
        cmd: cliPath || 'gemini',
        args: ['--yolo'],
        stdinData: prompt,
      }

    case 'opencode':
      return {
        cmd: cliPath || 'opencode',
        args: ['--yes'],
        stdinData: prompt,
      }

    case 'gemma':
      return {
        cmd: cliPath || 'ollama',
        args: ['run', 'gemma3:27b'],
        stdinData: prompt,
      }

    default:
      return { cmd: cliPath || 'claude', args: ['--print', '--dangerously-skip-permissions'], stdinData: prompt }
  }
}

// ── Shared spawn function ────────────────────────────────────────
export async function spawnTask(model: string, prompt: string): Promise<{ taskId: string }> {
  const agent = agents.get(model)
  if (!agent) throw new Error(`Unknown model: ${model}`)
  if (!agent.installed) throw new Error(`${agent.name} is not installed. ${agent.installCmd}`)

  const project = getActiveProject()
  if (!project) throw new Error('No active project — open a project directory first')

  // Kill any running process
  if (activeProcess) {
    try { activeProcess.kill() } catch {}
    activeProcess = null
  }

  const taskId = `task-${Date.now()}`
  activeModel = model

  agent.status = 'coding'
  agent.currentTask = prompt.substring(0, 120)
  broadcast({ type: 'agent:status', agent: { ...agent } })
  broadcast({ type: 'agent:started', agentId: model, taskId })

  const { cmd, args, stdinData } = buildSpawnArgs(model, prompt, agent.cliPath)

  // Ensure the CLI binary's directory is in PATH so it can find helpers
  const cliDir = agent.cliPath ? path.dirname(agent.cliPath) : null
  const sep = os.platform() === 'win32' ? ';' : ':'
  const envPATH = cliDir && !process.env.PATH?.includes(cliDir)
    ? `${cliDir}${sep}${process.env.PATH ?? ''}`
    : (process.env.PATH ?? '')

  // .cmd/.bat files require shell:true on Windows — .exe files don't
  const needsShell = os.platform() === 'win32' && /\.(cmd|bat)$/i.test(cmd)

  const proc = spawn(cmd, args, {
    cwd: project.path,
    env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1', PATH: envPATH },
    shell: needsShell,
    stdio: ['pipe', 'pipe', 'pipe'],
  })

  // Write prompt via stdin then close — avoids Windows shell command-line length limits
  if (stdinData) {
    proc.stdin?.end(stdinData, 'utf8')
  } else {
    proc.stdin?.end()
  }

  activeProcess = proc
  let output = ''

  proc.stdout?.on('data', (data: Buffer) => {
    const text = data.toString()
    output += text
    broadcast({ type: 'agent:output', agentId: model, taskId, data: text, stream: 'stdout' })
  })

  proc.stderr?.on('data', (data: Buffer) => {
    const text = data.toString()
    // Suppress noise lines (progress bars, spinners)
    if (!text.match(/^\s*[\-\|\\\/]\s*$/)) {
      broadcast({ type: 'agent:output', agentId: model, taskId, data: text, stream: 'stderr' })
    }
  })

  proc.on('exit', (code) => {
    agent.status = code === 0 ? 'done' : 'error'
    agent.currentTask = undefined
    agent.lastOutput = output.substring(0, 200)
    activeProcess = null
    activeModel = null
    broadcast({ type: 'agent:task-complete', agentId: model, taskId, exitCode: code, output: output.substring(0, 1000) })
    broadcast({ type: 'agent:status', agent: { ...agent } })
  })

  return { taskId }
}

// Alias for backward compat
export const spawnClaudeTask = (prompt: string) => spawnTask('claude-code', prompt)

export function stopActiveTask() {
  if (activeProcess) {
    try { activeProcess.kill() } catch {}
    activeProcess = null
  }
  if (activeModel) {
    const agent = agents.get(activeModel)
    if (agent) {
      agent.status = 'idle'
      agent.currentTask = undefined
      broadcast({ type: 'agent:status', agent: { ...agent } })
    }
    activeModel = null
  }
}

// ── Routes ───────────────────────────────────────────────────────

agentRouter.get('/', (_req, res) => {
  res.json(Array.from(agents.values()))
})

agentRouter.get('/:id', (req, res) => {
  const agent = agents.get(req.params.id)
  if (!agent) return res.status(404).json({ error: 'Agent not found' })
  res.json(agent)
})

agentRouter.post('/detect', (_req, res) => {
  detectAllAgents()
  res.json(Array.from(agents.values()))
})

// Generic task endpoint: POST /agent/task { model, prompt }
agentRouter.post('/task', async (req, res) => {
  const { model = 'claude-code', prompt } = req.body
  if (!prompt) return res.status(400).json({ error: 'prompt is required' })
  try {
    const result = await spawnTask(model, prompt)
    res.json(result)
  } catch (err: any) {
    res.status(400).json({ error: err.message })
  }
})

// Legacy claude-code endpoints
agentRouter.post('/claude-code/task', async (req, res) => {
  const { prompt } = req.body
  if (!prompt) return res.status(400).json({ error: 'prompt is required' })
  try {
    const result = await spawnTask('claude-code', prompt)
    res.json(result)
  } catch (err: any) {
    res.status(400).json({ error: err.message })
  }
})

agentRouter.post('/claude-code/stop', (_req, res) => {
  stopActiveTask()
  res.json({ ok: true })
})

agentRouter.post('/stop', (_req, res) => {
  stopActiveTask()
  res.json({ ok: true })
})
