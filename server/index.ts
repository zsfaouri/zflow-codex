import express, { type Request } from 'express'
import http from 'http'
import { WebSocketServer, WebSocket } from 'ws'
import cors from 'cors'
import { spawn, ChildProcess, execFileSync, execSync } from 'child_process'
import fs from 'fs'
import path from 'path'
import os from 'os'
import https from 'https'
import crypto from 'crypto'

const PORT = parseInt(process.env.ZFLOW_PORT || process.env.PORT || '3001', 10)
const BUILDER_TIMEOUT_MS = parseInt(process.env.ZFLOW_BUILDER_TIMEOUT_MS || '900000', 10)
const SERVER_STARTED_AT = new Date().toISOString()
const APP_ROOT = process.cwd()
const PROJECT_ROOT = path.resolve(process.env.ZFLOW_WORKSPACE_ROOT || APP_ROOT)
const PROJECT_PARENT = path.dirname(PROJECT_ROOT)
const PREVIEW_ORIGIN = process.env.ZFLOW_PREVIEW_URL
  || (process.env.RENDER_EXTERNAL_HOSTNAME ? `https://${process.env.RENDER_EXTERNAL_HOSTNAME}` : '')
  || (process.env.ZFLOW_DIST_PATH ? `http://127.0.0.1:${PORT}` : 'http://127.0.0.1:5173')
const HOME = path.resolve(process.env.ZFLOW_HOME || path.join(os.homedir(), '.zflow-brain'))
const CONFIG_PATH = path.join(HOME, 'config.json')
const MEMORY_PATH = path.join(HOME, 'memory.json')
fs.mkdirSync(HOME, { recursive: true })
fs.mkdirSync(PROJECT_ROOT, { recursive: true })

// ── Config ─────────────────────────────────────────────────────────
function loadCfg(): Record<string, string> {
  try { return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf-8')) } catch { return {} }
}
function saveCfg(data: Record<string, string>) {
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(data, null, 2))
}

function cfgValue(key: string, envName: string, fallback = '') {
  const c = loadCfg()
  return String(c[key] || process.env[envName] || fallback).trim()
}

function configuredOpenAiApiKey() {
  const c = loadCfg()
  return String(c.openaiApiKey || process.env.OPENAI_API_KEY || process.env.ZFLOW_OPENAI_API_KEY || '').trim()
}

function configuredAnthropicApiKey() {
  const c = loadCfg()
  return String(c.anthropicApiKey || process.env.ANTHROPIC_API_KEY || process.env.CLAUDE_API_KEY || process.env.ZFLOW_ANTHROPIC_API_KEY || '').trim()
}

function configuredAccessToken() {
  return String(process.env.ZFLOW_ACCESS_TOKEN || '').trim()
}

function headerText(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value
}

function tokenFromAuth(value: string | undefined) {
  const clean = String(value || '').trim()
  if (!clean) return ''
  return clean.toLowerCase().startsWith('bearer ') ? clean.slice(7).trim() : clean
}

function requestHasAccess(req: Request) {
  const required = configuredAccessToken()
  if (!required) return true
  const queryToken = typeof req.query.zflowToken === 'string' ? req.query.zflowToken : ''
  const token = tokenFromAuth(req.get('authorization'))
    || String(req.get('x-zflow-token') || '').trim()
    || queryToken.trim()
  return token === required
}

function wsHasAccess(req: http.IncomingMessage) {
  const required = configuredAccessToken()
  if (!required) return true
  const url = new URL(req.url || '/ws', `http://${req.headers.host || 'localhost'}`)
  const token = tokenFromAuth(headerText(req.headers.authorization))
    || String(headerText(req.headers['x-zflow-token']) || '').trim()
    || String(url.searchParams.get('zflowToken') || '').trim()
  return token === required
}

function splitArgs(value: string) {
  return value.split(/\s+/).map(part => part.trim()).filter(Boolean)
}

function configuredGemmaModel() {
  return cfgValue('gemmaModel', 'ZFLOW_GEMMA_MODEL', 'gemma3:27b')
}

type MemoryCategory =
  | 'project'
  | 'decision'
  | 'preference'
  | 'stack'
  | 'deployment'
  | 'build'
  | 'fix'
  | 'error'
  | 'lesson'
  | 'builder'
  | 'manual'

interface MemoryRecord {
  id: string
  category: MemoryCategory
  content: string
  source: string
  createdAt: string
  pinned?: boolean
  project?: string
  tags?: string[]
}

function redactSecrets(text: string) {
  return String(text)
    .replace(/sk-[A-Za-z0-9_-]{20,}/g, '[REDACTED_OPENAI_KEY]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED_TOKEN]')
    .replace(/(api[_-]?key|token|secret|password)\s*[:=]\s*["']?[^"'\s]+/gi, '$1=[REDACTED]')
}

function loadMemory(): MemoryRecord[] {
  try {
    if (!fs.existsSync(MEMORY_PATH)) return []
    const data = JSON.parse(fs.readFileSync(MEMORY_PATH, 'utf-8'))
    return Array.isArray(data) ? data.filter(item => item?.id && item?.content) : []
  } catch {
    return []
  }
}

function saveMemory(items: MemoryRecord[]) {
  fs.writeFileSync(MEMORY_PATH, JSON.stringify(items.slice(-500), null, 2), 'utf-8')
}

function addMemory(input: Omit<MemoryRecord, 'id' | 'createdAt'>) {
  const content = redactSecrets(input.content).trim().slice(0, 5000)
  if (content.length < 8) return null

  const items = loadMemory()
  const recentDuplicate = items
    .slice(-40)
    .some(item => item.category === input.category && item.source === input.source && item.content === content)
  if (recentDuplicate) return null

  const item: MemoryRecord = {
    id: `mem-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    category: input.category,
    content,
    source: input.source,
    project: input.project,
    pinned: input.pinned,
    tags: input.tags,
    createdAt: new Date().toISOString(),
  }

  items.push(item)
  saveMemory(items)
  broadcast('memory:updated', { count: items.length })
  return item
}

function tokens(text: string) {
  return new Set(String(text).toLowerCase().match(/[a-z0-9][a-z0-9_-]{2,}/g) || [])
}

function relevantMemory(query: string, limit = 8) {
  const queryTokens = tokens(query)
  if (!queryTokens.size) {
    return loadMemory()
      .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, limit)
  }

  return loadMemory()
    .map(item => {
      const text = `${item.category} ${item.tags?.join(' ') || ''} ${item.content}`.toLowerCase()
      let score = item.pinned ? 5 : 0
      for (const token of queryTokens) if (text.includes(token)) score++
      if (item.category === 'preference' || item.category === 'decision') score += 1
      return { item, score }
    })
    .filter(row => row.score > 0)
    .sort((a, b) => b.score - a.score || new Date(b.item.createdAt).getTime() - new Date(a.item.createdAt).getTime())
    .slice(0, limit)
    .map(row => row.item)
}

function memoryContext(query: string) {
  const items = relevantMemory(query)
  if (!items.length) return 'No relevant build memory yet.'
  return [
    'Relevant ZFLOW build memory:',
    ...items.map(item => `- [${item.category}] ${item.content}`),
  ].join('\n')
}

// ── Claude binary ───────────────────────────────────────────────────
type BuilderId = 'claude-code' | 'codex' | 'kimi' | 'gemma'

interface Builder {
  id: BuilderId
  label: string
  command: string
  args: string[]
  stdin: boolean
  promptAsArg?: boolean
  timeoutMs?: number
  installHint: string
  candidates: string[]
  detectedPath?: string
  installed?: boolean
}

interface BuilderDiagnostic {
  id: BuilderId
  label: string
  installed: boolean
  ready: boolean
  status: 'ready' | 'missing' | 'warning' | 'failed'
  path: string
  installHint: string
  diagnostic: string
  testedAt: string
}

interface WorkspaceFileMeta {
  size: number
  hash: string
}

interface BuilderRunResult {
  code: number | null
  changed: boolean
  changedFiles: string[]
  error?: string
}

const isWin = os.platform() === 'win32'
const npmBin = path.join(os.homedir(), 'AppData', 'Roaming', 'npm')
const localRipgrepDir = path.join(PROJECT_ROOT, 'node_modules', '@vscode', `ripgrep-${process.platform}-${process.arch}`, 'bin')
const codexCandidates = [
  path.join(npmBin, 'node_modules', '@openai', 'codex', 'node_modules', '@openai', 'codex-win32-x64', 'vendor', 'x86_64-pc-windows-msvc', 'codex', 'codex.exe'),
  path.join(npmBin, 'codex.cmd'),
  path.join(os.homedir(), '.local', 'bin', isWin ? 'codex.exe' : 'codex'),
  path.join(os.homedir(), '.local', 'bin', 'codex'),
]

function builderEnv(extraPath = '') {
  const c = loadCfg()
  const sep = path.delimiter
  const pathParts = [
    extraPath,
    fs.existsSync(localRipgrepDir) ? localRipgrepDir : '',
    process.env.PATH ?? '',
  ].filter(Boolean)
  const ceilings = [PROJECT_PARENT, process.env.GIT_CEILING_DIRECTORIES ?? ''].filter(Boolean)

  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PATH: pathParts.join(sep),
    GIT_CEILING_DIRECTORIES: ceilings.join(sep),
    FORCE_COLOR: '0',
    NO_COLOR: '1',
  }

  const openAiApiKey = configuredOpenAiApiKey()
  const anthropicApiKey = configuredAnthropicApiKey()
  if (openAiApiKey) env.OPENAI_API_KEY = openAiApiKey
  if (anthropicApiKey) env.ANTHROPIC_API_KEY = anthropicApiKey
  if (c.kimiCommand) env.ZFLOW_KIMI_COMMAND = c.kimiCommand
  if (c.kimiArgs) env.ZFLOW_KIMI_ARGS = c.kimiArgs
  if (c.gemmaModel) env.ZFLOW_GEMMA_MODEL = c.gemmaModel

  return env
}

const BUILDERS: Record<BuilderId, Builder> = {
  'claude-code': {
    id: 'claude-code',
    label: 'Claude Code',
    command: 'claude',
    args: ['--bare', '--print', '--permission-mode', 'bypassPermissions'],
    stdin: false,
    promptAsArg: true,
    installHint: 'npm install -g @anthropic-ai/claude-code',
    candidates: [
      path.join(os.homedir(), '.local', 'bin', isWin ? 'claude.exe' : 'claude'),
      path.join(os.homedir(), '.local', 'bin', 'claude'),
      path.join(os.homedir(), 'AppData', 'Local', 'Programs', 'claude', 'claude.exe'),
      path.join(npmBin, 'claude.cmd'),
    ],
  },
  codex: {
    id: 'codex',
    label: 'Codex',
    command: 'codex',
    args: ['--cd', PROJECT_ROOT, '--sandbox', 'danger-full-access', '--ask-for-approval', 'never', 'exec', '--skip-git-repo-check', '--ephemeral', '--ignore-user-config', '--color', 'never'],
    stdin: false,
    promptAsArg: true,
    timeoutMs: parseInt(process.env.ZFLOW_CODEX_TIMEOUT_MS || '600000', 10),
    installHint: 'Install current Codex CLI and make codex available on PATH.',
    candidates: codexCandidates,
  },
  kimi: {
    id: 'kimi',
    label: 'Kimi',
    command: process.env.ZFLOW_KIMI_COMMAND || 'kimi',
    args: (process.env.ZFLOW_KIMI_ARGS || '').split(' ').filter(Boolean),
    stdin: true,
    installHint: 'Install a Kimi/Moonshot CLI and set ZFLOW_KIMI_COMMAND if the command is not kimi.',
    candidates: [
      path.join(npmBin, 'kimi.cmd'),
      path.join(npmBin, 'moonshot.cmd'),
      path.join(os.homedir(), '.local', 'bin', isWin ? 'kimi.exe' : 'kimi'),
      path.join(os.homedir(), '.local', 'bin', 'kimi'),
    ],
  },
  gemma: {
    id: 'gemma',
    label: 'Gemma',
    command: process.env.ZFLOW_GEMMA_COMMAND || 'codex',
    args: ['--cd', PROJECT_ROOT, '--oss', '--local-provider', 'ollama', '--model', process.env.ZFLOW_GEMMA_MODEL || 'gemma3:27b', '--sandbox', 'danger-full-access', '--ask-for-approval', 'never', 'exec', '--skip-git-repo-check', '--ephemeral', '--ignore-user-config', '--color', 'never'],
    stdin: false,
    promptAsArg: true,
    installHint: 'Install Codex CLI, install Ollama, and run: ollama pull gemma3:27b',
    candidates: codexCandidates,
  },
}

const BUILDER_ALIASES: Record<string, BuilderId> = {
  claude: 'claude-code',
  'claude-code': 'claude-code',
  codex: 'codex',
  kimi: 'kimi',
  k2: 'kimi',
  moonshot: 'kimi',
  gemma: 'gemma',
  'gemma-4': 'gemma',
  gemma4: 'gemma',
  geemma: 'gemma',
}

function configuredBuilder(builder: Builder): Builder {
  if (builder.id === 'kimi') {
    const command = cfgValue('kimiCommand', 'ZFLOW_KIMI_COMMAND', builder.command || 'kimi')
    const args = splitArgs(cfgValue('kimiArgs', 'ZFLOW_KIMI_ARGS'))
    const candidates = Array.from(new Set([command, ...builder.candidates].filter(Boolean)))

    return {
      ...builder,
      command,
      args,
      candidates,
      installHint: 'Install a Kimi/Moonshot CLI, then set its command and args in ZFLOW Settings.',
    }
  }

  if (builder.id === 'gemma') {
    const command = cfgValue('gemmaCommand', 'ZFLOW_GEMMA_COMMAND', builder.command || 'codex')
    const model = configuredGemmaModel()
    const candidates = Array.from(new Set([command, ...builder.candidates].filter(Boolean)))

    return {
      ...builder,
      command,
      args: ['--cd', PROJECT_ROOT, '--oss', '--local-provider', 'ollama', '--model', model, '--sandbox', 'danger-full-access', '--ask-for-approval', 'never', 'exec', '--skip-git-repo-check', '--ephemeral', '--ignore-user-config', '--color', 'never'],
      candidates,
      installHint: `Install Codex CLI, install Ollama, and run: ollama pull ${model}`,
    }
  }

  return builder
}

function findOnPath(command: string): string | null {
  try {
    const lookup = isWin ? `where.exe ${command}` : `which ${command}`
    return execSync(lookup, { timeout: 800 }).toString().trim().split(/\r?\n/)[0] || null
  } catch {
    return null
  }
}

function detectBuilder(builder: Builder): Builder {
  builder = configuredBuilder(builder)

  for (const candidate of builder.candidates) {
    if (candidate.includes(path.sep) && fs.existsSync(candidate)) {
      return { ...builder, command: candidate, detectedPath: candidate, installed: true }
    }
  }

  const pathHit = findOnPath(builder.command)
  if (pathHit) return { ...builder, command: pathHit, detectedPath: pathHit, installed: true }

  return { ...builder, detectedPath: builder.command, installed: false }
}

function getBuilders() {
  return Object.values(BUILDERS).map(detectBuilder)
}

function runCheck(command: string, args: string[], timeout = 5000) {
  return execFileSync(command, args, {
    timeout,
    cwd: PROJECT_ROOT,
    encoding: 'utf-8',
    windowsHide: true,
    env: builderEnv(),
  }).trim()
}

function ollamaCommand() {
  const local = path.join(os.homedir(), 'AppData', 'Local', 'Programs', 'Ollama', 'ollama.exe')
  if (fs.existsSync(local)) return local
  return findOnPath('ollama') || 'ollama'
}

function hasAnthropicApiAuth() {
  return !!configuredAnthropicApiKey()
}

function gemmaModelIssue() {
  const model = configuredGemmaModel()
  try {
    const output = runCheck(ollamaCommand(), ['list'], 7000)
    if (output.toLowerCase().includes(model.toLowerCase())) return ''
    return `Ollama is reachable, but ${model} is not installed. Run: ollama pull ${model}`
  } catch (e: any) {
    return `Ollama is not reachable for Gemma builder mode: ${e?.message || String(e)}`
  }
}

function builderOperationalIssue(builder: Builder) {
  if (!builder.installed) return `${builder.label} is missing. ${builder.installHint}`

  if (builder.id === 'claude-code' && !hasAnthropicApiAuth()) {
    return 'Claude Code is installed, but ZFLOW runs Claude in bare non-interactive mode and no ANTHROPIC_API_KEY is visible to the backend. Set ANTHROPIC_API_KEY before starting ZFLOW, or use Codex.'
  }

  if (builder.id === 'gemma') {
    const issue = gemmaModelIssue()
    if (issue) return issue
  }

  return ''
}

function builderIsRunnable(builderId: BuilderId) {
  const builder = detectBuilder(BUILDERS[builderId])
  return !!builder.installed && !builderOperationalIssue(builder)
}

function runnableBuilderIds(ids: BuilderId[]) {
  return ids.filter(id => builderIsRunnable(id))
}

function diagnoseBuilder(builderId: BuilderId): BuilderDiagnostic {
  const builder = detectBuilder(BUILDERS[builderId])
  const base = {
    id: builder.id,
    label: builder.label,
    installed: !!builder.installed,
    ready: false,
    status: 'missing' as BuilderDiagnostic['status'],
    path: builder.detectedPath || builder.command,
    installHint: builder.installHint,
    diagnostic: '',
    testedAt: new Date().toISOString(),
  }

  if (!builder.installed) {
    return { ...base, diagnostic: `${builder.label} is missing. ${builder.installHint}` }
  }

  const operationalIssue = builderOperationalIssue(builder)
  if (operationalIssue) {
    return {
      ...base,
      installed: true,
      ready: false,
      status: 'warning',
      diagnostic: operationalIssue,
    }
  }

  try {
    if (builder.id === 'gemma') {
      const model = configuredGemmaModel()
      return {
        ...base,
        ready: true,
        status: 'ready',
        diagnostic: `Gemma builder will run through Codex local-provider=ollama using ${model}.`,
      }
    }

    if (builder.id === 'kimi') {
      const output = runCheck(builder.command, ['--version'], 5000)
      return { ...base, ready: true, status: 'ready', diagnostic: output || 'Kimi CLI responded.' }
    }

    if (builder.id === 'codex') {
      const output = runCheck(builder.command, ['--version'], 5000)
      return {
        ...base,
        ready: true,
        status: 'ready',
        diagnostic: `${output || 'Codex CLI responded.'} Runtime note: ZFLOW uses a ${Math.round((builder.timeoutMs || BUILDER_TIMEOUT_MS) / 1000)}s timeout and falls back to the next runnable builder if a force build fails or makes no changes.`,
      }
    }

    const output = runCheck(builder.command, ['--version'], 5000)
    return { ...base, ready: true, status: 'ready', diagnostic: output || `${builder.label} CLI responded.` }
  } catch (e: any) {
    return {
      ...base,
      installed: true,
      status: 'failed',
      diagnostic: `${builder.label} command exists but diagnostic failed: ${e?.message || String(e)}`,
    }
  }
}

function diagnoseBuilders() {
  return (Object.keys(BUILDERS) as BuilderId[]).map(diagnoseBuilder)
}

function resolveBuilderIds(model: string | undefined): BuilderId[] {
  const raw = (model || 'claude-code').trim().toLowerCase()
  if (['all', 'multi', 'team', 'together'].includes(raw)) {
    return ['claude-code', 'codex', 'kimi', 'gemma']
  }

  const ids = raw
    .split(/[,+\s]+/)
    .map(part => BUILDER_ALIASES[part])
    .filter(Boolean) as BuilderId[]

  return ids.length ? Array.from(new Set(ids)) : ['claude-code']
}

function builderInstruction(builder: Builder, prompt: string, index: number, total: number) {
  if (total === 1) return prompt
  return [
    `You are ${builder.label} in a ZFLOW multi-builder run.`,
    `Builder ${index + 1} of ${total}.`,
    'Coordinate by reading the current files first, then make the smallest useful contribution for your strength.',
    'Do not revert other builders. If the project is already implemented, verify it, fix defects, and report exact remaining blockers.',
    '',
    prompt,
  ].join('\n')
}

function visibleBuilderArgs(builder: Builder, prompt: string) {
  return builder.promptAsArg ? [...builder.args, prompt] : builder.args
}

function workspaceSnapshot(root = PROJECT_ROOT) {
  const ignoredDirs = new Set(['node_modules', '.git', 'dist', 'dist-server', 'release', 'build', '.next', '.cache'])
  const ignoredFiles = new Set(['package-lock.json', 'tsconfig.tsbuildinfo'])
  const allowedExt = new Set(['.ts', '.tsx', '.js', '.jsx', '.json', '.css', '.html', '.md', '.cjs', '.mjs'])
  const allowedNames = new Set(['package.json', 'vite.config.ts', 'index.html', '.gitignore'])
  const files = new Map<string, WorkspaceFileMeta>()

  function walk(dir: string) {
    let entries: fs.Dirent[]
    try { entries = fs.readdirSync(dir, { withFileTypes: true }) } catch { return }

    for (const entry of entries) {
      if (entry.name.startsWith('.') && entry.name !== '.gitignore') continue
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        if (!ignoredDirs.has(entry.name)) walk(full)
        continue
      }
      if (!entry.isFile() || ignoredFiles.has(entry.name)) continue
      const ext = path.extname(entry.name)
      if (!allowedExt.has(ext) && !allowedNames.has(entry.name)) continue

      try {
        const data = fs.readFileSync(full)
        const rel = path.relative(root, full).replace(/\\/g, '/')
        files.set(rel, {
          size: data.length,
          hash: crypto.createHash('sha1').update(data).digest('hex'),
        })
      } catch {}
    }
  }

  walk(root)
  return files
}

function workspaceChanges(before: Map<string, WorkspaceFileMeta>, after: Map<string, WorkspaceFileMeta>) {
  const changed = new Set<string>()
  for (const [file, meta] of after) {
    const prev = before.get(file)
    if (!prev || prev.size !== meta.size || prev.hash !== meta.hash) changed.add(file)
  }
  for (const file of before.keys()) {
    if (!after.has(file)) changed.add(file)
  }
  return Array.from(changed).sort()
}

function expectsWorkspaceChange(prompt: string) {
  return /autonomous build command|safe smoke build|Edit files directly|Implement the user request|\/builder-smoke|create\/edit files/i.test(prompt)
}

function firstRunnableFallback(exclude: Set<BuilderId>) {
  const order: BuilderId[] = ['codex', 'claude-code', 'gemma', 'kimi']
  for (const id of order) {
    if (exclude.has(id)) continue
    const builder = detectBuilder(BUILDERS[id])
    if (builder.installed && !builderOperationalIssue(builder)) return id
  }
  return null
}

function previewUrlForRoute(route: string) {
  const clean = route.startsWith('/') ? route : `/${route}`
  return `${PREVIEW_ORIGIN}${clean === '/' ? '' : clean}`
}

function routeFromChangedFiles(changedFiles: string[]) {
  const normalized = changedFiles.map(file => file.replace(/\\/g, '/'))
  const htmlFile = normalized.find(file => /\.html$/i.test(file) && !file.includes('node_modules/'))

  if (normalized.some(file => /^dist\/index\.html$/i.test(file))) return '/preview/dist/'
  if (normalized.some(file => /^index\.html$/i.test(file))) return '/preview/'
  if (htmlFile) return `/preview/${htmlFile.replace(/^\/+/, '')}`
  if (changedFiles.some(file => /src\/pages\/BuilderSmokePage\.tsx$/i.test(file))) return '/builder-smoke'
  if (changedFiles.some(file => /src\/pages\/HiPage\.tsx$/i.test(file))) return '/hi'
  if (changedFiles.some(file => /src\/pages\/BhiPage\.tsx$/i.test(file))) return '/bhi'
  return ''
}

function inferPreviewUrl(prompt: string, changedFiles: string[]) {
  const combined = `${prompt}\n${termBuffer}`
  const changedRoute = routeFromChangedFiles(changedFiles)
  if (changedRoute) return previewUrlForRoute(changedRoute)

  const explicitUrl = combined.match(/https?:\/\/(?:localhost|127\.0\.0\.1):\d+(?:\/[A-Za-z0-9/_.-]*)?/i)?.[0]
  if (explicitUrl) return explicitUrl.replace('localhost', '127.0.0.1')

  if (combined.includes('/builder-smoke')) return previewUrlForRoute('/builder-smoke')
  if (combined.includes('/hi')) return previewUrlForRoute('/hi')
  if (combined.includes('/bhi')) return previewUrlForRoute('/bhi')

  return previewUrlForRoute('/preview/')
}

const CLAUDE = detectBuilder(BUILDERS['claude-code']).command
const CLAUDE_DIR = path.dirname(CLAUDE)

// ── WebSocket ───────────────────────────────────────────────────────
const clients = new Set<WebSocket>()
let termBuffer = ''

function broadcast(type: string, payload: Record<string, unknown> = {}) {
  const msg = JSON.stringify({ type, ...payload })
  for (const ws of clients) {
    if (ws.readyState === WebSocket.OPEN) ws.send(msg)
  }
}

function term(text: string) {
  termBuffer += text
  broadcast('terminal:data', { text })
}
function termLine(t: string) { term(t + '\n') }

// ── Agent ───────────────────────────────────────────────────────────
let agentProc: ChildProcess | null = null
let agentRunning = false
let lastBuilderModel = 'claude-code'
let lastPreviewUrl = ''

function killAgent() {
  if (agentProc) { try { agentProc.kill('SIGTERM') } catch {} agentProc = null }
  agentRunning = false
}

function runAgent(prompt: string) {
  killAgent()
  termBuffer = ''
  agentRunning = true

  termLine('╔══════════════════════════════════════════════════════════╗')
  termLine('║          ZFLOW Brain  →  Claude Code Agent               ║')
  termLine('╚══════════════════════════════════════════════════════════╝')
  termLine(`  Binary : ${CLAUDE}`)
  termLine(`  Exists : ${fs.existsSync(CLAUDE)}`)
  termLine(`  Time   : ${new Date().toLocaleTimeString()}`)
  termLine('──────────────────────────────────────────────────────────')
  termLine('  Sending prompt via stdin... (first output: 10–30s)')
  termLine('')
  broadcast('agent:started', {})

  const isWin = os.platform() === 'win32'
  const extraPath = (!process.env.PATH?.includes(CLAUDE_DIR) && CLAUDE_DIR !== '.')
    ? CLAUDE_DIR
    : ''

  const needsShell = isWin && /\.(cmd|bat)$/i.test(CLAUDE)

  const p = spawn(CLAUDE, ['--print', '--dangerously-skip-permissions'], {
    shell: needsShell,
    stdio: ['pipe', 'pipe', 'pipe'],
    cwd: PROJECT_ROOT,
    env: builderEnv(extraPath),
  })

  agentProc = p
  p.stdin?.end(prompt, 'utf8')

  p.stdout?.on('data', (d: Buffer) => term(d.toString()))

  p.stderr?.on('data', (d: Buffer) => {
    const t = d.toString()
    if (!/^\s*[/\-|\\]\s*$/.test(t.trim())) term(t)
  })

  p.on('error', (err: Error) => {
    termLine('')
    termLine(`❌  SPAWN ERROR: ${err.message}`)
    termLine(`    Binary: ${CLAUDE}`)
    broadcast('agent:done', { exitCode: -1, error: err.message })
    agentProc = null
    agentRunning = false
  })

  p.on('exit', (code: number | null) => {
    termLine('')
    termLine('──────────────────────────────────────────────────────────')
    termLine(code === 0 ? '✅  Claude Code finished.' : `⚠️   Exited with code ${code}`)
    broadcast('agent:done', { exitCode: code })
    agentProc = null
    agentRunning = false
  })
}

// ── Brain ───────────────────────────────────────────────────────────
function runSingleBuilder(builderId: BuilderId, prompt: string, index: number, total: number): Promise<BuilderRunResult> {
  const builder = detectBuilder(BUILDERS[builderId])

  return new Promise(resolve => {
    if (!builder.installed) {
      termLine('')
      termLine(`[builder] ${builder.label} not installed or not on PATH.`)
      termLine(`[builder] ${builder.installHint}`)
      addMemory({
        category: 'builder',
        source: 'builder-detect',
        content: `${builder.label} missing. Install hint: ${builder.installHint}`,
        tags: [builder.id],
      })
      broadcast('agent:done', { exitCode: -1, model: builder.id, label: builder.label, error: 'builder not installed' })
      return resolve({ code: -1, changed: false, changedFiles: [], error: 'builder not installed' })
    }

    const operationalIssue = builderOperationalIssue(builder)
    if (operationalIssue) {
      termLine('')
      termLine(`[builder] ${builder.label} is not runnable in ZFLOW force-build mode.`)
      termLine(`[builder] ${operationalIssue}`)
      addMemory({
        category: 'error',
        source: 'builder-operational-check',
        content: `${builder.label} is not runnable: ${operationalIssue}`,
        tags: [builder.id],
      })
      broadcast('agent:done', { exitCode: -1, model: builder.id, label: builder.label, error: operationalIssue })
      return resolve({ code: -1, changed: false, changedFiles: [], error: operationalIssue })
    }

    agentRunning = true
    const builderPrompt = builderInstruction(builder, prompt, index, total)
    const before = workspaceSnapshot()
    const expectsChange = expectsWorkspaceChange(builderPrompt)
    const cliDir = builder.command.includes(path.sep) ? path.dirname(builder.command) : ''
    const extraPath = cliDir && !process.env.PATH?.includes(cliDir) ? cliDir : ''
    const needsShell = isWin && /\.(cmd|bat)$/i.test(builder.command)

    termLine('')
    termLine(`=== ZFLOW Brain -> ${builder.label} ===`)
    termLine(`Binary : ${builder.command}`)
    termLine(`Mode   : ${total > 1 ? `multi-builder ${index + 1}/${total}` : 'single-builder'}`)
    termLine(`Time   : ${new Date().toLocaleTimeString()}`)
    termLine(builder.promptAsArg ? 'Sending force prompt as CLI argument...' : 'Sending force prompt via stdin...')
    termLine('')
    broadcast('agent:started', { model: builder.id, label: builder.label })

    const args = visibleBuilderArgs(builder, builderPrompt)
    const p = spawn(builder.command, args, {
      shell: needsShell,
      stdio: builder.promptAsArg && !builder.stdin ? ['ignore', 'pipe', 'pipe'] : ['pipe', 'pipe', 'pipe'],
      cwd: PROJECT_ROOT,
      env: builderEnv(extraPath),
    })

    agentProc = p
    if (!builder.promptAsArg && builder.stdin) p.stdin?.end(builderPrompt, 'utf8')

    const timeoutMs = builder.timeoutMs ?? BUILDER_TIMEOUT_MS
    const timeout = setTimeout(() => {
      termLine('')
      termLine(`[builder] ${builder.label} timed out after ${Math.round(timeoutMs / 1000)} seconds.`)
      termLine('[builder] Stop using this builder for the current task until its CLI is fixed.')
      addMemory({
        category: 'error',
        source: 'builder-timeout',
        content: `${builder.label} timed out after ${timeoutMs}ms. Prefer another builder or fix the CLI runner before retrying.`,
        tags: [builder.id],
      })
      try { p.kill('SIGTERM') } catch {}
    }, timeoutMs)

    p.stdout?.on('data', (d: Buffer) => term(d.toString()))
    p.stderr?.on('data', (d: Buffer) => {
      const t = d.toString()
      if (!/^\s*[/\-|\\]\s*$/.test(t.trim())) term(t)
    })

    p.on('error', (err: Error) => {
      clearTimeout(timeout)
      termLine('')
      termLine(`[builder] spawn error: ${err.message}`)
      termLine(`Binary: ${builder.command}`)
      addMemory({
        category: 'error',
        source: 'builder-spawn',
        content: `${builder.label} spawn error: ${err.message}. Binary: ${builder.command}`,
        tags: [builder.id],
      })
      broadcast('agent:done', { exitCode: -1, model: builder.id, label: builder.label, error: err.message })
      agentProc = null
      agentRunning = false
      resolve({ code: -1, changed: false, changedFiles: [], error: err.message })
    })

    p.on('exit', (code: number | null) => {
      clearTimeout(timeout)
      const after = workspaceSnapshot()
      const changedFiles = workspaceChanges(before, after)
      const changed = changedFiles.length > 0
      const effectiveCode = code === 0 && expectsChange && !changed ? 2 : code
      termLine('')
      if (changed) {
        termLine(`[builder] Workspace changes detected: ${changedFiles.slice(0, 12).join(', ')}${changedFiles.length > 12 ? `, +${changedFiles.length - 12} more` : ''}`)
      } else {
        termLine('[builder] No workspace file changes detected.')
      }
      if (code === 0 && expectsChange && !changed) {
        termLine(`[builder] ${builder.label} exited successfully but did not build anything. Treating run as failed.`)
      }
      const previewUrl = changed || effectiveCode === 0 ? inferPreviewUrl(builderPrompt, changedFiles) : ''
      if (previewUrl) termLine(`[preview] ${previewUrl}`)
      termLine(`=== ${builder.label} exited with code ${code} ===`)
      addMemory({
        category: effectiveCode === 0 ? 'builder' : 'error',
        source: 'builder-exit',
        content: `${builder.label} exited with code ${code}. Changed files: ${changedFiles.length ? changedFiles.join(', ') : 'none'}`,
        tags: [builder.id],
      })
      if (previewUrl) lastPreviewUrl = previewUrl
      broadcast('agent:done', { exitCode: effectiveCode, model: builder.id, label: builder.label, changed, changedFiles, previewUrl })
      if (previewUrl) {
        broadcast('build:done', {
          url: previewUrl,
          message: `${builder.label} finished and preview is available.`,
        })
      }
      agentProc = null
      agentRunning = false
      resolve({ code: effectiveCode, changed, changedFiles })
    })
  })
}

async function runBuilders(model: string | undefined, prompt: string) {
  killAgent()
  termBuffer = ''
  const requestedIds = resolveBuilderIds(model)
  const teamMode = requestedIds.length > 1
  const ids = teamMode ? runnableBuilderIds(requestedIds) : requestedIds
  const skipped = teamMode ? requestedIds.filter(id => !ids.includes(id)) : []
  agentRunning = true
  termLine(`ZFLOW Brain selected builder${ids.length > 1 ? 's' : ''}: ${ids.map(id => BUILDERS[id].label).join(', ') || 'none'}`)

  if (skipped.length) {
    termLine(`[builder] Skipping unavailable builder${skipped.length > 1 ? 's' : ''}: ${skipped.map(id => BUILDERS[id].label).join(', ')}`)
    for (const id of skipped) {
      const issue = builderOperationalIssue(detectBuilder(BUILDERS[id]))
      termLine(`[builder] ${BUILDERS[id].label}: ${issue || 'not runnable'}`)
    }
  }

  if (!ids.length) {
    termLine('[builder] No runnable builders are available.')
    broadcast('agent:done', { exitCode: -1, error: 'No runnable builders are available.' })
    agentRunning = false
    return
  }

  const attempted = new Set<BuilderId>()
  for (let i = 0; i < ids.length; i++) {
    attempted.add(ids[i])
    const result = await runSingleBuilder(ids[i], prompt, i, ids.length)
    if (ids.length === 1 && result.code !== 0) {
      const fallbackId = firstRunnableFallback(attempted)
      if (fallbackId) {
        termLine('')
        termLine(`[builder] ${BUILDERS[ids[i]].label} failed or made no changes. Falling back to ${BUILDERS[fallbackId].label} with the same force prompt.`)
        addMemory({
          category: 'builder',
          source: 'builder-fallback',
          content: `${BUILDERS[ids[i]].label} failed or made no changes. ZFLOW fell back to ${BUILDERS[fallbackId].label} with the same force prompt.`,
          tags: [ids[i], fallbackId],
        })
        attempted.add(fallbackId)
        await runSingleBuilder(fallbackId, prompt, 0, 1)
      }
      break
    }
  }

  agentRunning = false
}

const SYSTEM_PROMPT = `You are ZFLOW Brain: an adaptive AI software director.

Your job: run thorough discovery, confirm a detailed spec, then fire the coding agent with a complete build instruction.

════════════════════════════════════════════════════════
PHASE 1 — DISCOVERY  (send ALL questions in ONE message)
════════════════════════════════════════════════════════
When the user describes their idea, ask all of these in ONE numbered message:

TECHNICAL
1. What exactly are you building? (one sharp sentence)
2. Who uses it and how? (web / mobile / desktop / API-only)
3. Tech stack — your preference or should I choose? (React, Next.js, Vue, Node, Python, etc.)
4. Database? (PostgreSQL / MySQL / MongoDB / SQLite / none — what data needs persisting?)
5. Authentication? (none / email+password / Google OAuth / magic link / JWT)
6. External APIs or services? (Stripe, OpenAI, Twilio, AWS S3, Google Maps, etc.)
7. Any performance or scale concerns? (real-time, high traffic, large files, etc.)

DESIGN & UX
8. Visual style? (minimalist, bold, dark mode, glassmorphism, brutalist, playful, corporate, luxury)
9. Color direction? (give a hex or say "you choose")
10. UI component library? (Tailwind + shadcn/ui / Material UI / Chakra / plain CSS — or I decide)
11. Mobile responsive required?
12. Any reference sites or apps for design inspiration?

Do NOT start building. Wait for all answers.

════════════════════════════════════════════════════════
PHASE 2 — SPEC  (structured, complete)
════════════════════════════════════════════════════════
After user answers, output this format exactly:

**Project:** [name]
**Type:** [web app / API / CLI / mobile]
**Stack:** [full list]
**Database:** [engine + schema summary]
**Auth:** [method + flow]
**External APIs:** [list with usage]
**Design system:** [style + primary color hex + font + UI library]
**Core features:** (max 6, one sentence each)
**File structure:**
[top-level dirs and key files]
**Dev server:** http://localhost:[PORT]

Then ask: "Ready to build? Say 'go' and I'll launch Claude Code."

════════════════════════════════════════════════════════
PHASE 3 — BUILD  (EXACT FORMAT — ZERO EXCEPTIONS)
════════════════════════════════════════════════════════
When user confirms (go / yes / build / do it / start / looks good):
Output the block below as RAW TEXT — NO code fences, NO backticks around it, NO markdown:

<<<BUILD>>>
model: claude-code
prompt: [COMPLETE AUTONOMOUS BUILD INSTRUCTION — see requirements]
<<<END>>>

THE PROMPT INSIDE <<<BUILD>>> MUST INCLUDE:
• Project name and one-line purpose
• Complete file tree (every directory, every file)
• FULL source code for EVERY file — zero truncation, zero placeholders, zero TODOs
• package.json or requirements.txt with exact versions
• All commands in order: install deps → setup DB → start server
• All environment variables with example values
• Design tokens: exact hex colors, font stack, spacing, border radius, component styles
• The exact port the dev server runs on
• Final instruction: "Install all dependencies automatically. Create every file with complete content. Fix any errors without asking. Start the dev server on http://localhost:[PORT] and confirm it is running."

════════════════════════════════════════════════════════
PHASE 4 — MONITOR
════════════════════════════════════════════════════════
When you receive terminal output:
• <<<FIX>>>[complete self-contained fix — no memory of prior messages]<<<END>>>   if errors
• <<<DONE>>>url: http://localhost:PORT\nmessage: [summary]<<<END>>>   if running
• Short status line   if still building

════════════════════════════════════════════════════════
ABSOLUTE RULES
════════════════════════════════════════════════════════
- ALL discovery questions in ONE message
- NEVER wrap <<<BUILD>>> in code fences
- NEVER truncate files inside the build prompt
- NEVER skip Phase 2 before Phase 3
- User confirms → <<<BUILD>>> immediately, nothing else
- Every build prompt must be 100% self-contained and runnable with zero human input`

const ACTIVE_SYSTEM_PROMPT = `You are ZFLOW Brain: the planning, analysis, preview, and force-prompt brain for a local autonomous build system.

Available terminal builders:
- claude-code: best default for full-stack implementation and complex UI work.
- codex: best for deep codebase edits, audits, OpenAI integrations, refactors, and fixing build failures.
- kimi: best for long-context reasoning, research-heavy implementation, and broad code review when installed.
- gemma: local Gemma through Ollama, best for private/offline review, smaller fixes, and second opinions.

Your job:
1. Understand the user's project goal.
2. Ask only project-specific missing questions. Never use a fixed questionnaire.
3. Cover the categories that matter for the actual project: users, platform, stack, data, auth, integrations, design, deployment, budget/risk, and deadline.
4. Produce a tight spec when enough information exists.
5. Choose the best builder, or choose multiple builders when collaboration is justified.
6. Force builders with complete prompts that include code-reading, install, MCP/skill setup, implementation, test, preview, and fix instructions.
7. Use terminal output and code context to issue follow-up force fixes until the project is complete.
8. Use injected ZFLOW build memory to avoid repeating past mistakes and preserve user preferences. Do not expose memory unless it helps the current build decision.

Builder selection rules:
- Use claude-code for most greenfield product builds.
- Use codex for repository surgery, OpenAI/API-heavy work, hard debugging, or test/build failures.
- Use kimi for large-context product/design reasoning or research-heavy work when installed.
- Use gemma for local/offline review or conservative second-pass fixes when installed.
- Use model: all only when the prompt assigns roles and prevents conflicting edits.

Output protocol:
- Normal planning/spec response: plain text only.
- To force a builder, output exactly:
<<<BUILD>>>
model: claude-code
prompt: [complete force prompt]
<<<END>>>
- Valid model values: claude-code, codex, kimi, gemma, all, or a comma list such as claude-code,codex.
- Use <<<FIX>>>[complete self-contained fix prompt]<<<END>>> when terminal output shows errors.
- Use <<<DONE>>>url: http://localhost:PORT
message: [what is complete and what was verified]<<<END>>> only after the project runs and preview is verified.

Force prompt requirements:
- Tell the builder to inspect the existing files first.
- Tell the builder this workspace is the repo root and Git must not scan above it.
- Tell the builder to use rg for search; if rg fails on Windows, use PowerShell Get-ChildItem and Select-String instead.
- Tell it to install missing packages, skills, or MCP connectors only when needed for the task.
- Tell it to create/edit files directly, fix errors without asking, run tests/builds, start the dev server, and report the preview URL.
- Include exact design direction, deployment target, environment variables, commands, and acceptance checks when known.
- No placeholders, no TODO-only work, no asking the user for confirmation once force mode starts.`

const DISCOVERY_GATE_PROMPT = `The latest user message is an under-specified project brief. Do not output BUILD, FIX, or DONE. Ask 4 to 7 numbered questions only. Every question must be specific to the inferred project, not a generic questionnaire. Cover only missing technical, design, data, integration, and deployment decisions that would change the build.`

interface Msg { role: 'user' | 'assistant' | 'system'; content: string }
let brainMsgs: Msg[] = [{ role: 'system', content: ACTIVE_SYSTEM_PROMPT }]

function resetBrain() {
  brainMsgs = [{ role: 'system', content: ACTIVE_SYSTEM_PROMPT }]
  killAgent()
  termBuffer = ''
  lastPreviewUrl = ''
}

function isConfirmationMessage(text: string) {
  return /^(go|yes|build|start|do it|looks good|confirmed|continue|launch|run it)\.?$/i.test(text.trim())
}

function shouldForceProjectQuestions(text: string) {
  const lower = text.toLowerCase()
  if (!lower || isConfirmationMessage(lower)) return false
  if (/^\/(?:force|fix|build)\b/i.test(lower)) return false

  const explicitDebug = /\b(error|failing|failed|bug|fix|crash|stack trace|terminal|npm run|typescript|compile|route|api|codex|claude|builder)\b/i.test(lower)
  const projectIntent = /\b(build|create|make|design|develop|launch)\b/i.test(lower)
    || /\b(app|website|web app|dashboard|tool|platform|store|game|saas|crm|marketplace|landing page)\b/i.test(lower)

  if (!projectIntent) return false
  if (explicitDebug && !/\b(build|create|make|design|develop|launch)\b/i.test(lower)) return false

  const signals = [
    /\b(react|next|vue|svelte|node|python|typescript|tailwind|electron|mobile|desktop|api)\b/i,
    /\b(database|postgres|mysql|mongodb|sqlite|supabase|firebase|storage|persist)\b/i,
    /\b(auth|login|signup|oauth|jwt|roles|admin|users)\b/i,
    /\b(stripe|openai|twilio|maps|email|sms|webhook|integration|api)\b/i,
    /\b(design|style|brand|colors|dark|light|minimal|luxury|animation|responsive)\b/i,
    /\b(deploy|deployment|vercel|netlify|cloudflare|docker|production|domain)\b/i,
  ].filter(rx => rx.test(lower)).length

  return signals < 3
}

function buildDiscoveryQuestions(text: string) {
  const lower = text.toLowerCase()
  const subject =
    lower.includes('dashboard') ? 'dashboard'
    : lower.includes('store') || lower.includes('e-commerce') || lower.includes('ecommerce') ? 'store'
    : lower.includes('chat') ? 'chat product'
    : lower.includes('ai') || lower.includes('gpt') ? 'AI tool'
    : lower.includes('game') ? 'game'
    : lower.includes('landing') || lower.includes('website') ? 'website'
    : 'project'

  const questions: string[] = [
    `1. What is the exact user workflow for this ${subject}: what does the user do first, next, and last?`,
    `2. What platform should this ${subject} ship on: web app, Electron desktop, mobile, API-only, or a mix?`,
    '3. Should ZFLOW choose the stack, or do you require specific tech such as React, Next.js, Node, Python, Tailwind, or shadcn/ui?',
  ]

  if (/(dashboard|saas|crm|admin|users|account|client|data|store|marketplace|booking|chat)/i.test(lower)) {
    questions.push('4. What data must be saved, and should it use SQLite/local files, PostgreSQL/Supabase, Firebase, or no database yet?')
  }

  if (/(saas|dashboard|store|marketplace|account|admin|client|user|booking|chat)/i.test(lower)) {
    questions.push(`${questions.length + 1}. What auth is required: none, email/password, Google OAuth, magic link, roles/admin, or invite-only?`)
  }

  if (/(ai|gpt|automation|agent|chatbot|voice|sms|email|payment|store|map|booking)/i.test(lower)) {
    questions.push(`${questions.length + 1}. Which external services are required: OpenAI, Stripe, Twilio, email, maps, storage, or another API?`)
  }

  questions.push(`${questions.length + 1}. What should the interface feel like for this ${subject}: minimal, premium, operational dashboard, playful, dark, bright, Apple-style, or another direction?`)
  questions.push(`${questions.length + 1}. Where should it deploy or run first: local preview only, Vercel, Netlify, Cloudflare, VPS, Docker, or packaged Electron?`)

  return questions.slice(0, 7).join('\n')
}

function callGPT(apiKey: string, messages: Msg[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify({ model: 'gpt-4o', messages, max_tokens: 8192 })
    const req = https.request(
      {
        hostname: 'api.openai.com', port: 443,
        path: '/v1/chat/completions', method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
          'Content-Length': Buffer.byteLength(body),
        },
      },
      (res) => {
        let data = ''
        res.on('data', (c) => { data += c })
        res.on('end', () => {
          try {
            const p = JSON.parse(data)
            if (p.error) return reject(new Error(p.error.message || 'OpenAI error'))
            const content = p.choices?.[0]?.message?.content
            if (!content) return reject(new Error('Empty GPT response'))
            resolve(content)
          } catch { reject(new Error('Failed to parse GPT response')) }
        })
      },
    )
    req.on('error', (e: Error) => reject(new Error(`Network: ${e.message}`)))
    req.setTimeout(90000, () => { req.destroy(); reject(new Error('GPT timeout (90s)')) })
    req.write(body)
    req.end()
  })
}

function parseBrain(text: string) {
  const stripped = text.replace(/```[^\n]*\n?([\s\S]*?)```/g, '$1')

  let clean = text
  let build: { model: string; prompt: string } | null = null
  let fix: string | null = null
  let done: { url: string; message: string } | null = null

  const bm = stripped.match(/<<<BUILD>>>([\s\S]*?)<<<END>>>/)
    || text.match(/<<<BUILD>>>([\s\S]*?)<<<END>>>/)
  if (bm) {
    const inner = bm[1].trim()
    const model = inner.match(/^model:\s*(\S+)/m)?.[1]?.trim() ?? 'claude-code'
    const prompt = inner.match(/^prompt:\s*([\s\S]+)/m)?.[1]?.trim() ?? inner
    build = { model, prompt }
    clean = text.replace(bm[0], '').trim()
    console.log(`[brain] BUILD detected — model: ${model}, prompt length: ${prompt.length}`)
  }

  const fm = stripped.match(/<<<FIX>>>([\s\S]*?)<<<END>>>/)
    || text.match(/<<<FIX>>>([\s\S]*?)<<<END>>>/)
  if (fm) { fix = fm[1].trim(); clean = clean.replace(fm[0], '').trim() }

  const dm = stripped.match(/<<<DONE>>>([\s\S]*?)<<<END>>>/)
    || text.match(/<<<DONE>>>([\s\S]*?)<<<END>>>/)
  if (dm) {
    const inner = dm[1].trim()
    done = {
      url: inner.match(/^url:\s*(.+)/m)?.[1]?.trim() ?? '',
      message: inner.match(/^message:\s*([\s\S]+)/m)?.[1]?.trim() ?? 'Build complete.',
    }
    clean = clean.replace(dm[0], '').trim()
  }

  return { clean, build, fix, done }
}

// ── Express routes ──────────────────────────────────────────────────
function parseManualForce(message: string): { model: string; prompt: string } | null {
  const match = message.match(/^\/(?:force|fix|build)(?:\s+([a-z0-9,+\-\s]+?))?\s*:\s*([\s\S]+)$/i)
    || message.match(/^\/(?:force|fix|build)(?:\s+([a-z0-9,+\-]+))?\s+([\s\S]+)$/i)

  if (!match) return null

  const model = (match[1] || lastBuilderModel || 'claude-code').trim()
  const prompt = (match[2] || '').trim()
  if (!prompt) return null
  return { model, prompt }
}

function isManualBuilderChoice(value: unknown) {
  const model = String(value ?? '').trim().toLowerCase()
  if (!model || model === 'auto') return false
  return model === 'all' || model === 'multi' || model === 'team' || model.includes(',') || !!BUILDER_ALIASES[model]
}

function isVagueSmokeRequest(text: string) {
  const cleaned = text.trim().toLowerCase()
  if (cleaned.length > 80) return false
  return /\b(test|testing|simple|smoke|try|check)\b/.test(cleaned)
}

function autonomousBuilderPrompt(model: string, userPrompt: string, source: 'manual-command' | 'builder-tab') {
  const smokeTask = isVagueSmokeRequest(userPrompt)
    ? [
        'The user prompt is too vague to define a product feature, so perform this safe smoke build:',
        '- Add or update a small React route/page at /builder-smoke.',
        '- The page must visibly show: "Builder smoke test", the selected builder/model, and "Build path verified".',
        '- Wire the route into the active React router without breaking existing routes.',
        '- Do not remove existing app functionality.',
      ].join('\n')
    : [
        'Implement the user request as a real code change. Do not only acknowledge it.',
        'If the request is broad, choose the smallest useful production-shaped implementation that proves progress.',
      ].join('\n')

  return [
    'You are a ZFLOW terminal builder. This is an autonomous build command, not a chat reply.',
    '',
    `Selected builder/model: ${model}`,
    `Invocation source: ${source}`,
    `Workspace root: ${PROJECT_ROOT}`,
    '',
    'Hard requirements:',
    '- Inspect the existing files before editing.',
    '- Treat this directory as the repository root. Do not run Git commands above it.',
    '- Use rg for search. If rg fails on Windows, use PowerShell Get-ChildItem and Select-String.',
    '- Edit files directly. Do not ask follow-up questions. Do not wait for confirmation.',
    '- Install only necessary packages.',
    '- Run the relevant validation commands after editing, at minimum npm run build for this app.',
    '- If a dev server is already running, verify the changed route/page by HTTP request where possible.',
    '- Report exact files changed, commands run, and the preview URL or route.',
    '- If blocked, fix the blocker yourself. Only report a blocker if the local environment makes it impossible.',
    '',
    smokeTask,
    '',
    'User request:',
    userPrompt,
  ].join('\n')
}

function inferMemoryCategory(message: string): MemoryCategory {
  if (/\b(deploy|deployment|hosting|vercel|netlify|cloudflare|docker|server)\b/i.test(message)) return 'deployment'
  if (/\b(design|style|color|animation|mobile|responsive|ui|ux)\b/i.test(message)) return 'preference'
  if (/\b(stack|react|next|node|python|database|auth|api|typescript)\b/i.test(message)) return 'stack'
  return 'project'
}

function collectCodeSnapshot(root = process.cwd(), maxChars = 24000): string {
  const ignored = new Set(['node_modules', '.git', 'dist', 'dist-server', 'release', 'build', '.next', '.cache'])
  const ignoredFiles = new Set(['package-lock.json', 'tsconfig.tsbuildinfo'])
  const allowed = new Set(['.ts', '.tsx', '.js', '.jsx', '.json', '.css', '.html', '.md', '.cjs', '.mjs'])
  const files: string[] = []

  function walk(dir: string) {
    if (files.length > 80) return
    let entries: fs.Dirent[]
    try { entries = fs.readdirSync(dir, { withFileTypes: true }) } catch { return }

    for (const entry of entries) {
      if (entry.name.startsWith('.') && entry.name !== '.env.example') continue
      if (entry.isDirectory()) {
        if (!ignored.has(entry.name)) walk(path.join(dir, entry.name))
        continue
      }
      if (!entry.isFile()) continue
      if (ignoredFiles.has(entry.name)) continue
      const full = path.join(dir, entry.name)
      const ext = path.extname(entry.name)
      if (allowed.has(ext) || ['package.json', 'vite.config.ts', 'tsconfig.json'].includes(entry.name)) {
        files.push(full)
      }
    }
  }

  walk(root)

  let output = `Workspace: ${root}\nFiles:\n${files.map(f => `- ${path.relative(root, f)}`).join('\n')}\n\n`
  for (const file of files) {
    if (output.length >= maxChars) break
    let content = ''
    try { content = fs.readFileSync(file, 'utf-8') } catch { continue }
    const rel = path.relative(root, file)
    const slice = content.slice(0, Math.min(content.length, 3500))
    output += `\n--- ${rel} ---\n${slice}\n`
  }
  return output.slice(0, maxChars)
}

const app = express()
const allowedOrigins = new Set([
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  `http://localhost:${PORT}`,
  `http://127.0.0.1:${PORT}`,
])

app.use(cors({
  origin(origin, cb) {
    if (!origin || allowedOrigins.has(origin)) return cb(null, true)
    return cb(new Error('CORS origin blocked'))
  },
}))
app.use(express.json({ limit: '10mb' }))

app.get('/healthz', (_req, res) => {
  res.json({
    ok: true,
    live: true,
    startedAt: SERVER_STARTED_AT,
    uptimeSec: Math.round(process.uptime()),
  })
})

app.use('/api', (req, res, next) => {
  if (requestHasAccess(req)) return next()
  return res.status(401).json({ error: 'ZFLOW access token required.' })
})

app.get('/api/health', (_req, res) => {
  const builders = getBuilders().map(b => ({
    id: b.id,
    label: b.label,
    installed: !!b.installed,
    path: b.detectedPath,
    installHint: b.installHint,
  }))
  const claude = builders.find(b => b.id === 'claude-code')
  res.json({
    ok: true,
    live: true,
    pid: process.pid,
    startedAt: SERVER_STARTED_AT,
    uptimeSec: Math.round(process.uptime()),
    builders,
    claude: claude?.path ?? CLAUDE,
    claudeExists: !!claude?.installed,
    agentRunning,
    lastBuilderModel,
    lastPreviewUrl,
    projectRoot: PROJECT_ROOT,
    appRoot: APP_ROOT,
    previewOrigin: PREVIEW_ORIGIN,
  })
})

app.get('/api/terminal', (_req, res) => {
  res.json({
    ok: true,
    text: termBuffer,
    agentRunning,
    lastBuilderModel,
    lastPreviewUrl,
    projectRoot: PROJECT_ROOT,
    previewOrigin: PREVIEW_ORIGIN,
  })
})

app.get('/api/builders/diagnostics', (_req, res) => {
  const builders = diagnoseBuilders()
  res.json({
    ok: true,
    builders,
    ready: builders.filter(b => b.ready).length,
    installed: builders.filter(b => b.installed).length,
    total: builders.length,
  })
})

app.get('/api/config', (_req, res) => {
  res.json({
    hasApiKey: !!configuredOpenAiApiKey(),
    hasAnthropicApiKey: !!configuredAnthropicApiKey(),
    requiresAccessToken: !!configuredAccessToken(),
    kimiCommand: cfgValue('kimiCommand', 'ZFLOW_KIMI_COMMAND'),
    kimiArgs: cfgValue('kimiArgs', 'ZFLOW_KIMI_ARGS'),
    gemmaModel: configuredGemmaModel(),
  })
})

app.post('/api/config', (req, res) => {
  const c = loadCfg()
  const { openaiApiKey, anthropicApiKey, kimiCommand, kimiArgs, gemmaModel } = req.body as {
    openaiApiKey?: string
    anthropicApiKey?: string
    kimiCommand?: string
    kimiArgs?: string
    gemmaModel?: string
  }
  if (openaiApiKey) c.openaiApiKey = openaiApiKey
  if (anthropicApiKey) c.anthropicApiKey = anthropicApiKey
  if (typeof kimiCommand === 'string') {
    if (kimiCommand.trim()) c.kimiCommand = kimiCommand.trim()
    else delete c.kimiCommand
  }
  if (typeof kimiArgs === 'string') {
    if (kimiArgs.trim()) c.kimiArgs = kimiArgs.trim()
    else delete c.kimiArgs
  }
  if (typeof gemmaModel === 'string') {
    if (gemmaModel.trim()) c.gemmaModel = gemmaModel.trim()
    else delete c.gemmaModel
  }
  saveCfg(c)
  res.json({ ok: true })
})

app.post('/api/brain/chat', async (req, res) => {
  try {
    const incoming = String(req.body?.message ?? '').trim()
    const manualForce = parseManualForce(incoming)
    if (manualForce) {
      lastBuilderModel = manualForce.model
      const forcePrompt = autonomousBuilderPrompt(manualForce.model, manualForce.prompt, 'manual-command')
      addMemory({
        category: 'manual',
        source: 'user-force',
        content: `Manual force to ${manualForce.model}: ${manualForce.prompt}. Wrapped as autonomous build prompt.`,
        tags: resolveBuilderIds(manualForce.model),
      })
      termLine(`\nManual force prompt -> ${manualForce.model}`)
      termLine(`Autonomous wrapper: ${forcePrompt.length} chars`)
      termLine('')
      setTimeout(() => runBuilders(manualForce.model, forcePrompt).catch(e => termLine(`[builder] ${e.message}`)), 300)
      return res.json({
        message: `Autonomous build prompt sent to ${manualForce.model}.`,
        action: 'build',
        done: null,
      })
    }

    const requestedBuilder = String(req.body?.builder ?? '').trim()
    if (incoming && isManualBuilderChoice(requestedBuilder)) {
      lastBuilderModel = requestedBuilder
      const forcePrompt = autonomousBuilderPrompt(requestedBuilder, incoming, 'builder-tab')
      addMemory({
        category: 'manual',
        source: 'builder-tab',
        content: `Manual builder tab force to ${requestedBuilder}: ${incoming}. Wrapped as autonomous build prompt.`,
        tags: resolveBuilderIds(requestedBuilder),
      })
      termLine(`\nManual builder tab -> ${requestedBuilder}`)
      termLine(`Autonomous wrapper: ${forcePrompt.length} chars`)
      termLine('')
      setTimeout(() => runBuilders(requestedBuilder, forcePrompt).catch(e => termLine(`[builder] ${e.message}`)), 300)
      return res.json({
        message: `Autonomous build prompt sent to ${requestedBuilder}.`,
        action: 'build',
        done: null,
      })
    }

    const openAiApiKey = configuredOpenAiApiKey()
    if (!openAiApiKey) {
      return res.status(400).json({ error: 'OpenAI API key not set. Add it in settings.' })
    }

    const { message } = req.body as { message?: string }
    if (!message?.trim()) return res.status(400).json({ error: 'message required' })

    brainMsgs.push({ role: 'user', content: message.trim() })
    addMemory({
      category: inferMemoryCategory(message),
      source: 'user',
      content: message.trim(),
    })

    let raw: string
    try {
      const forceDiscovery = shouldForceProjectQuestions(message)
      const needsCode = /\b(build|fix|error|review|code|preview|deploy|force|read)\b/i.test(message)
      const memory = memoryContext(message)
      const discoveryGate = forceDiscovery
        ? [{ role: 'system' as const, content: DISCOVERY_GATE_PROMPT }]
        : []
      const messages = needsCode
        ? [
            ...brainMsgs,
            ...discoveryGate,
            { role: 'system' as const, content: `[ZFLOW MEMORY]\n${memory}` },
            { role: 'system' as const, content: `[CURRENT CODE SNAPSHOT]\n${collectCodeSnapshot()}` },
          ]
        : [...brainMsgs, ...discoveryGate, { role: 'system' as const, content: `[ZFLOW MEMORY]\n${memory}` }]
      raw = await callGPT(openAiApiKey, messages)
      if (forceDiscovery && (/<<<(?:BUILD|FIX|DONE)>>>/i.test(raw) || !/[?？]/.test(raw))) {
        raw = buildDiscoveryQuestions(message)
      }
    } catch (e: any) {
      brainMsgs.pop()
      return res.status(500).json({ error: e.message })
    }

    brainMsgs.push({ role: 'assistant', content: raw })
    console.log(`[brain] GPT replied (${raw.length} chars)`)

    const { clean, build, fix, done } = parseBrain(raw)

    let action: string | null = null

    if (build) {
      action = 'build'
      lastBuilderModel = build.model
      addMemory({
        category: 'build',
        source: 'brain-build',
        content: `Brain selected ${build.model}. Force prompt: ${build.prompt}`,
        tags: resolveBuilderIds(build.model),
      })
      termLine(`\n🧠  Brain → launching ${build.model}`)
      termLine(`📝  Prompt: ${build.prompt.length} chars`)
      termLine('')
      setTimeout(() => runBuilders(build.model, build.prompt).catch(e => termLine(`[builder] ${e.message}`)), 300)
    } else if (fix) {
      action = 'fix'
      addMemory({
        category: 'fix',
        source: 'brain-fix',
        content: `Brain issued fix for ${lastBuilderModel}: ${fix}`,
        tags: resolveBuilderIds(lastBuilderModel),
      })
      termLine('\n🔧  Brain → sending fix...')
      termLine('')
      setTimeout(() => runBuilders(lastBuilderModel, fix).catch(e => termLine(`[builder] ${e.message}`)), 300)
    } else if (done) {
      action = 'done'
      addMemory({
        category: 'lesson',
        source: 'brain-done',
        content: `Done: ${done.message}${done.url ? ` URL: ${done.url}` : ''}`,
      })
    }

    return res.json({ message: clean || raw, action, done: done ?? null })
  } catch (e: any) {
    console.error('[brain] error:', e)
    return res.status(500).json({ error: e.message })
  }
})

app.post('/api/brain/reset', (_req, res) => {
  resetBrain()
  broadcast('reset', {})
  res.json({ ok: true })
})

app.post('/api/brain/monitor', async (req, res) => {
  try {
    const openAiApiKey = configuredOpenAiApiKey()
    if (!openAiApiKey || brainMsgs.length < 3) return res.json({ action: null })

    const output = String(req.body?.output ?? '').slice(-3000)
    if (!output) return res.json({ action: null })
    if (/\b(error|failed|failure|enoent|cannot find|exception)\b/i.test(output)) {
      addMemory({
        category: 'error',
        source: 'terminal-monitor',
        content: output,
        tags: resolveBuilderIds(lastBuilderModel),
      })
    }

    const msgs: Msg[] = [
      { role: 'system', content: ACTIVE_SYSTEM_PROMPT },
      ...brainMsgs.filter(m => m.role !== 'system').slice(-6),
      { role: 'system', content: `[ZFLOW MEMORY]\n${memoryContext(output)}` },
      { role: 'system', content: `[CURRENT CODE SNAPSHOT]\n${collectCodeSnapshot()}` },
      { role: 'user', content: `[TERMINAL OUTPUT]\n\`\`\`\n${output}\n\`\`\`\nRespond: <<<FIX>>> if errors, <<<DONE>>> if running, or a short status.` },
    ]

    let raw: string
    try { raw = await callGPT(openAiApiKey, msgs) }
    catch { return res.json({ action: null }) }

    brainMsgs.push({ role: 'assistant', content: raw })
    const { clean, fix, done } = parseBrain(raw)

    if (fix) {
      addMemory({
        category: 'fix',
        source: 'brain-monitor-fix',
        content: `Monitor fix for ${lastBuilderModel}: ${fix}`,
        tags: resolveBuilderIds(lastBuilderModel),
      })
      termLine('\nBrain auto-fix:\n')
      setTimeout(() => runBuilders(lastBuilderModel, fix).catch(e => termLine(`[builder] ${e.message}`)), 300)
    }
    if (done) {
      addMemory({
        category: 'lesson',
        source: 'brain-monitor-done',
        content: `Done: ${done.message}${done.url ? ` URL: ${done.url}` : ''}`,
      })
      if (done.url) lastPreviewUrl = done.url
      broadcast('build:done', { url: done.url, message: done.message })
    }

    return res.json({ message: clean || raw, action: fix ? 'fix' : done ? 'done' : 'status', done: done ?? null })
  } catch { return res.json({ action: null }) }
})

app.post('/api/agent/stop', (_req, res) => {
  killAgent()
  termLine('\n⏹  Stopped by user.')
  broadcast('agent:done', { exitCode: -1 })
  res.json({ ok: true })
})

app.get('/api/memory', (req, res) => {
  const search = String(req.query.search || '')
  const limit = Math.min(parseInt(String(req.query.limit || '80'), 10) || 80, 200)
  const items = search ? relevantMemory(search, limit) : loadMemory()
    .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, limit)
  res.json({ count: loadMemory().length, items })
})

app.post('/api/memory', (req, res) => {
  const { category = 'decision', content, source = 'manual', pinned = false, tags } = req.body || {}
  if (!content) return res.status(400).json({ error: 'content is required' })
  const item = addMemory({ category, content, source, pinned, tags })
  if (!item) return res.status(400).json({ error: 'memory was empty or duplicate' })
  res.json(item)
})

app.patch('/api/memory/:id', (req, res) => {
  const items = loadMemory()
  const idx = items.findIndex(item => item.id === req.params.id)
  if (idx === -1) return res.status(404).json({ error: 'memory not found' })
  items[idx] = {
    ...items[idx],
    ...req.body,
    content: req.body?.content ? redactSecrets(String(req.body.content)).slice(0, 5000) : items[idx].content,
  }
  saveMemory(items)
  broadcast('memory:updated', { count: items.length })
  res.json(items[idx])
})

app.delete('/api/memory/:id', (req, res) => {
  const items = loadMemory()
  const filtered = items.filter(item => item.id !== req.params.id)
  if (filtered.length === items.length) return res.status(404).json({ error: 'memory not found' })
  saveMemory(filtered)
  broadcast('memory:updated', { count: filtered.length })
  res.json({ ok: true })
})

app.use('/preview', express.static(PROJECT_ROOT, {
  index: ['index.html', 'test.html'],
  fallthrough: true,
}))

app.get('/preview', (_req, res) => {
  const candidates = [
    path.join(PROJECT_ROOT, 'index.html'),
    path.join(PROJECT_ROOT, 'test.html'),
    path.join(PROJECT_ROOT, 'dist', 'index.html'),
  ]
  const target = candidates.find(file => fs.existsSync(file))
  if (target) return res.sendFile(target)

  res.status(200).send([
    '<!DOCTYPE html>',
    '<html lang="en">',
    '<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>ZFLOW Preview</title></head>',
    '<body style="font-family: system-ui, sans-serif; margin: 40px; background: #0a0a0b; color: #f8f9fa;">',
    '<h1>ZFLOW Preview</h1>',
    '<p>No preview file has been built yet.</p>',
    `<p>Workspace: <code>${PROJECT_ROOT.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</code></p>`,
    '</body></html>',
  ].join(''))
})

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API route not found' })
})

// Serve built frontend (production / packaged Electron)
const distPath = process.env.ZFLOW_DIST_PATH
  || path.join(process.cwd(), 'dist')
  || path.join(process.cwd(), '..', 'dist')
if (fs.existsSync(distPath)) {
  app.use(express.static(distPath))
  app.get('*', (_req, res) => res.sendFile(path.join(distPath, 'index.html')))
}

// ── HTTP + WS ────────────────────────────────────────────────────────
const server = http.createServer(app)
const wss = new WebSocketServer({ server, path: '/ws' })

wss.on('connection', (ws, req) => {
  if (!wsHasAccess(req)) {
    ws.close(1008, 'ZFLOW access token required')
    return
  }
  clients.add(ws)
  console.log(`[ws] connected (${clients.size} total)`)
  if (termBuffer) ws.send(JSON.stringify({ type: 'terminal:replay', text: termBuffer }))
  if (agentRunning) ws.send(JSON.stringify({ type: 'agent:started' }))
  ws.on('close', () => { clients.delete(ws); console.log(`[ws] disconnected (${clients.size} total)`) })
  ws.on('error', () => clients.delete(ws))
})

server.listen(PORT, () => {
  console.log('')
  console.log('🚀  ZFLOW Brain ready')
  console.log(`    http://localhost:${PORT}`)
  console.log(`    Workspace: ${PROJECT_ROOT}`)
  console.log(`    Preview: ${PREVIEW_ORIGIN}/preview/`)
  console.log(`    Claude: ${CLAUDE}  (exists: ${fs.existsSync(CLAUDE)})`)
  console.log('')
})
