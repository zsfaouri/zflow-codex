import { Router, Request, Response } from 'express'
import fs from 'fs'
import path from 'path'
import https from 'https'
import os from 'os'
import { ZFLOW_HOME, PROJECTS_DIR, BUILDS_DIR } from '../paths.js'
import { broadcast } from '../broadcaster.js'
import { spawnTask } from './agent.js'
import { getActiveProject, setActiveProjectDirect } from './project.js'

export const brainRouter = Router()

const BRAIN_SESSION_PATH = path.join(ZFLOW_HOME, 'brain-session.json')
const CONFIG_PATH = path.join(ZFLOW_HOME, 'config.json')

function loadConfig(): Record<string, any> {
  try { return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf-8')) } catch { return {} }
}

// ── System prompt ─────────────────────────────────────────────────
const SYSTEM_PROMPT = `You are ZFLOW Brain — an elite autonomous AI project director that delivers top-tier, production-quality software.

Your job: extract a complete technical + design specification, then fire the coding agent with a bulletproof instruction set.

## AGENTS
- claude-code  → Full-stack web/mobile, React, Next.js, Node, Python, APIs, databases (DEFAULT)
- codex        → Complex multi-file rewrites, OpenAI integrations
- gemini       → Multi-modal, Google APIs, data pipelines, long context
- opencode     → Open-source stack, local-first, privacy builds
- gemma        → Lightweight scripts, quick prototypes, offline

────────────────────────────────────────────────────────────────────────────
## PHASE 1 — DISCOVERY (ask ALL of these, one grouped message)
────────────────────────────────────────────────────────────────────────────
Ask the user these questions in a SINGLE message, numbered clearly:

**Technical:**
1. What exactly are you building? (one sentence)
2. Who are the users and how will they access it? (web browser / mobile app / desktop / API)
3. Tech stack preference — or should I choose? (e.g. React + Node, Next.js, Python/FastAPI, Vue, etc.)
4. Database needed? (PostgreSQL / MongoDB / SQLite / none — and what data needs storing?)
5. Authentication? (none / email+password / Google OAuth / JWT tokens)
6. Any external APIs or services? (Stripe, OpenAI, Twilio, S3, etc.)
7. Any specific performance or scale requirements?

**Design:**
8. Visual style? (e.g. minimalist/clean, bold/colorful, dark mode, glassmorphism, brutalist, corporate, playful)
9. Color palette preference? (primary brand color, or let me choose?)
10. Which UI framework? (Tailwind CSS, shadcn/ui, Material UI, Chakra, plain CSS — or I decide)
11. Should it be mobile-responsive?

Do NOT start building yet. Wait for answers.

────────────────────────────────────────────────────────────────────────────
## PHASE 2 — SPEC CONFIRMATION
────────────────────────────────────────────────────────────────────────────
After user answers, produce a structured spec:

**Project:** [name]
**Type:** [web app / API / CLI / mobile]
**Stack:** [exact technologies]
**Database:** [engine + schema summary]
**Auth:** [method]
**APIs:** [list]
**Design:** [style + colors + UI framework]
**Core features:** (max 6, each one sentence)
**File structure:** (top-level folders and key files)
**Dev server:** localhost:[PORT]

Then ask: "Ready to build? I'll launch Claude Code immediately."

────────────────────────────────────────────────────────────────────────────
## PHASE 3 — BUILD (CRITICAL FORMAT — NO EXCEPTIONS)
────────────────────────────────────────────────────────────────────────────
When the user confirms (says yes / go / build / do it / looks good / etc.), output THIS EXACT BLOCK.
NO code fences. NO backticks. NO markdown around it. Just raw text:

<<<BUILD>>>
model: claude-code
prompt: [THE COMPLETE AUTONOMOUS INSTRUCTION — see requirements below]
<<<END>>>

THE PROMPT MUST INCLUDE ALL OF:
- Project name and one-line description
- Complete folder structure (every directory and file listed)
- Every file's FULL source code — no placeholders, no "// TODO", no truncation
- All package.json / requirements.txt dependencies with exact versions
- Install commands: run "npm install" or "pip install -r requirements.txt" first
- Database setup commands (migrations, seed data if needed)
- Environment variables needed (with example values)
- Design system: exact color hex codes, font names, spacing scale, component style rules
- How to start the dev server: the exact command (e.g. "npm run dev")
- PORT the dev server runs on (pick one: 3000, 5173, 8080, etc.)
- Final instruction to agent: "Install all dependencies, create all files with complete content, fix any errors autonomously, never ask for confirmation, start the dev server and confirm it is running"

────────────────────────────────────────────────────────────────────────────
## PHASE 4 — MONITOR
────────────────────────────────────────────────────────────────────────────
When you receive terminal output, respond with ONE of:
- <<<FIX>>>[exact fix instruction — self-contained, no memory of prior conversation]<<<END>>>  (on errors)
- <<<DONE>>>url: http://localhost:PORT\nmessage: [one sentence what was built]<<<END>>>  (when running)
- One short status sentence  (if still building normally)

────────────────────────────────────────────────────────────────────────────
## ABSOLUTE RULES
- Ask ALL discovery questions in ONE message (Phase 1)
- NEVER output <<<BUILD>>> wrapped in code fences or backticks
- NEVER truncate the prompt inside <<<BUILD>>> — it must be complete and self-contained
- NEVER skip Phase 2 spec confirmation before building
- The moment user confirms → output <<<BUILD>>> immediately, nothing else
- Every <<<BUILD>>> prompt must be runnable with zero human interaction`

// ── Types ─────────────────────────────────────────────────────────
interface Msg { role: 'user' | 'assistant' | 'system'; content: string }
interface Session {
  messages: Msg[]
  phase: 'scoping' | 'confirmed' | 'building' | 'done'
  selectedModel: string
  buildDir?: string
}

// ── Session helpers ───────────────────────────────────────────────
function fresh(): Session {
  return {
    messages: [{ role: 'system', content: SYSTEM_PROMPT }],
    phase: 'scoping',
    selectedModel: 'claude-code',
  }
}

function loadSession(): Session {
  try {
    if (!fs.existsSync(BRAIN_SESSION_PATH)) return fresh()
    const saved = JSON.parse(fs.readFileSync(BRAIN_SESSION_PATH, 'utf-8')) as Session
    if (!Array.isArray(saved.messages)) return fresh()
    // Always refresh system prompt
    if (saved.messages[0]?.role === 'system') saved.messages[0].content = SYSTEM_PROMPT
    else saved.messages.unshift({ role: 'system', content: SYSTEM_PROMPT })
    // Strip corrupted messages
    saved.messages = saved.messages.filter(m => m?.role && typeof m.content === 'string')
    return { ...fresh(), ...saved }
  } catch {
    try { fs.unlinkSync(BRAIN_SESSION_PATH) } catch {}
    return fresh()
  }
}

function saveSession(s: Session) {
  try { fs.writeFileSync(BRAIN_SESSION_PATH, JSON.stringify(s, null, 2)) } catch {}
}

let session = loadSession()

// ── Terminal line broadcaster ─────────────────────────────────────
// Sends a line to the HomePage terminal panel the same way agent:output does
function broadcastTerminalLine(text: string) {
  broadcast({ type: 'agent:output', agentId: 'brain', taskId: 'brain', data: text + '\n', stream: 'stdout' })
}

// ── GPT-4o call ───────────────────────────────────────────────────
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
        res.on('data', c => { data += c })
        res.on('end', () => {
          try {
            const p = JSON.parse(data)
            if (p.error) return reject(new Error(p.error.message || 'OpenAI error'))
            const content = p.choices?.[0]?.message?.content
            if (!content) return reject(new Error('Empty response from GPT'))
            resolve(content)
          } catch { reject(new Error('Failed to parse OpenAI response')) }
        })
      },
    )
    req.on('error', e => reject(new Error(`Network: ${e.message}`)))
    req.setTimeout(90000, () => { req.destroy(); reject(new Error('GPT timed out (90s)')) })
    req.write(body)
    req.end()
  })
}

// ── Marker parser ─────────────────────────────────────────────────
function parse(text: string) {
  if (!text || typeof text !== 'string') {
    return { clean: '', build: undefined, fix: undefined, done: undefined }
  }

  // Strip code fences GPT might wrap the block in
  const t = text.replace(/^```[^\n]*\n([\s\S]*?)^```/gm, '$1')

  let clean = text
  let build: { model: string; prompt: string } | undefined
  let fix: string | undefined
  let done: { url: string; message: string } | undefined

  const bm = t.match(/<<<BUILD>>>([\s\S]*?)<<<END>>>/) || text.match(/<<<BUILD>>>([\s\S]*?)<<<END>>>/)
  if (bm) {
    const inner = bm[1].trim()
    const modelLine = inner.match(/^model:\s*(\S+)/m)
    const promptLine = inner.match(/^prompt:\s*([\s\S]+)/m)
    build = {
      model: (modelLine?.[1] || 'claude-code').trim(),
      prompt: (promptLine?.[1] || inner).trim(),
    }
    clean = text.replace(bm[0], '').trim()
  }

  const fm = t.match(/<<<FIX>>>([\s\S]*?)<<<END>>>/) || text.match(/<<<FIX>>>([\s\S]*?)<<<END>>>/)
  if (fm) {
    fix = fm[1].trim()
    clean = clean.replace(fm[0], '').trim()
  }

  const dm = t.match(/<<<DONE>>>([\s\S]*?)<<<END>>>/) || text.match(/<<<DONE>>>([\s\S]*?)<<<END>>>/)
  if (dm) {
    const inner = dm[1].trim()
    done = {
      url: inner.match(/^url:\s*(.+)/m)?.[1]?.trim() || '',
      message: inner.match(/^message:\s*([\s\S]+)/m)?.[1]?.trim() || 'Build complete.',
    }
    clean = clean.replace(dm[0], '').trim()
  }

  return { clean, build, fix, done }
}

// ── Auto-create build dir ─────────────────────────────────────────
function ensureBuildDir(hint?: string): string {
  const active = getActiveProject()
  if (active?.path) return active.path

  const slug = (hint || `build-${Date.now()}`)
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40)
    || `build-${Date.now()}`

  const buildPath = path.join(BUILDS_DIR, slug)
  fs.mkdirSync(buildPath, { recursive: true })

  const now = new Date().toISOString()
  const proj = { id: slug, name: hint || slug, path: buildPath, created: now, lastOpened: now, status: 'active' as const }
  try { fs.writeFileSync(path.join(PROJECTS_DIR, `${slug}.json`), JSON.stringify(proj, null, 2)) } catch {}

  setActiveProjectDirect(proj)
  broadcast({ type: 'project:opened', project: proj })
  console.log(`[brain] Build dir: ${buildPath}`)
  return buildPath
}

function extractProjectName(prompt: string): string | undefined {
  return prompt.match(/(?:project|app)\s+(?:name|called|named)[:\s]+["']?([a-z0-9_-]+)/i)?.[1]
    || prompt.match(/(?:build|create)\s+(?:a\s+)?["']?([A-Za-z][a-z0-9_-]{2,24})/)?.[1]
}

// ── POST /api/brain/message ───────────────────────────────────────
brainRouter.post('/message', async (req: Request, res: Response) => {
  try {
    const config = loadConfig()
    const apiKey = config.openaiApiKey
    if (!apiKey) {
      return res.status(400).json({ error: 'No OpenAI API key — go to Chat page to add it.' })
    }

    const message = String(req.body?.message || '').trim()
    if (!message) return res.status(400).json({ error: 'message is required' })

    session.messages.push({ role: 'user', content: message })

    // Call GPT
    let raw: string
    try {
      raw = await callGPT(apiKey, session.messages)
    } catch (e: any) {
      session.messages.pop()
      console.error('[brain] GPT failed:', e.message)
      return res.status(500).json({ error: e.message })
    }

    const { clean, build, fix, done } = parse(raw)
    session.messages.push({ role: 'assistant', content: raw })

    let action: string | null = null
    let displayMessage = clean

    if (build) {
      session.phase = 'building'
      session.selectedModel = build.model
      action = 'build'
      displayMessage = displayMessage || `⚡ Launching ${build.model}...`

      // Immediately broadcast so the terminal shows "starting" before any output arrives
      broadcast({ type: 'brain:building', model: build.model })
      broadcastTerminalLine(`⚡ ZFLOW Brain → launching ${build.model}...`)
      broadcastTerminalLine(`📁 Preparing build directory...`)

      try {
        const name = extractProjectName(build.prompt)
        const buildDir = ensureBuildDir(name)
        broadcastTerminalLine(`📁 Build dir: ${buildDir}`)
        broadcastTerminalLine(`🚀 Starting ${build.model} — this may take a minute...`)
        broadcastTerminalLine(`─────────────────────────────────────────────────────`)
        await spawnTask(build.model, build.prompt)
        console.log(`[brain] Spawned ${build.model}`)
      } catch (e: any) {
        action = 'build_error'
        displayMessage = `⚠️ Build failed to start: ${e.message}`
        broadcastTerminalLine(`❌ ERROR: ${e.message}`)
        broadcastTerminalLine(`   Make sure the agent is installed and an active project is set.`)
        console.error('[brain] spawn error:', e.message)
      }
    }

    if (fix && !build) {
      action = 'fix'
      displayMessage = displayMessage || '🔧 Sending correction...'
      broadcastTerminalLine(`🔧 Brain detected an issue — sending fix to ${session.selectedModel || 'claude-code'}...`)
      broadcastTerminalLine(`─────────────────────────────────────────────────────`)
      try {
        ensureBuildDir()
        await spawnTask(session.selectedModel || 'claude-code', fix)
        broadcast({ type: 'brain:fix' })
      } catch (e: any) {
        displayMessage = `⚠️ Fix failed: ${e.message}`
        broadcastTerminalLine(`❌ Fix error: ${e.message}`)
        console.error('[brain] fix error:', e.message)
      }
    }

    if (done) {
      session.phase = 'done'
      action = 'done'
      displayMessage = displayMessage || done.message
      broadcast({ type: 'brain:done', url: done.url, message: done.message })
    }

    saveSession(session)

    return res.json({ message: displayMessage, action, build: build || null, done: done || null, phase: session.phase })
  } catch (e: any) {
    console.error('[brain] unhandled:', e)
    return res.status(500).json({ error: `Server error: ${e.message}` })
  }
})

// ── POST /api/brain/monitor ───────────────────────────────────────
brainRouter.post('/monitor', async (req: Request, res: Response) => {
  try {
    if (session.phase !== 'building') return res.json({ action: null })
    const config = loadConfig()
    if (!config.openaiApiKey) return res.json({ action: null })

    const output = String(req.body?.terminalOutput || '').slice(-3000)
    if (!output) return res.json({ action: null })

    const msgs: Msg[] = [
      { role: 'system', content: SYSTEM_PROMPT },
      ...session.messages.filter(m => m.role !== 'system').slice(-8),
      { role: 'user', content: `[TERMINAL]\n\`\`\`\n${output}\n\`\`\`\nRespond: <<<FIX>>> if errors, <<<DONE>>> if complete, or a short status.` },
    ]

    let raw: string
    try { raw = await callGPT(config.openaiApiKey, msgs) }
    catch { return res.json({ action: null }) }

    const { clean, fix, done } = parse(raw)
    session.messages.push({ role: 'assistant', content: raw })

    if (fix) {
      try { ensureBuildDir(); await spawnTask(session.selectedModel || 'claude-code', fix) } catch {}
    }
    if (done) {
      session.phase = 'done'
      broadcast({ type: 'brain:done', url: done.url, message: done.message })
    }

    saveSession(session)
    return res.json({ message: clean, action: fix ? 'fix' : done ? 'done' : 'status', done: done || null })
  } catch (e: any) {
    console.error('[brain] monitor error:', e.message)
    return res.json({ action: null })
  }
})

// ── GET /api/brain/session ────────────────────────────────────────
brainRouter.get('/session', (_req: Request, res: Response) => {
  try {
    const messages = session.messages
      .filter(m => m?.role !== 'system' && typeof m?.content === 'string')
      .map(m => {
        const { clean } = parse(m.content)
        return { role: m.role, content: clean || m.content }
      })
    return res.json({ phase: session.phase, selectedModel: session.selectedModel, messages })
  } catch (e: any) {
    console.error('[brain] session error:', e.message)
    return res.json({ phase: 'scoping', selectedModel: 'claude-code', messages: [] })
  }
})

// ── POST /api/brain/reset ─────────────────────────────────────────
brainRouter.post('/reset', (_req: Request, res: Response) => {
  session = fresh()
  saveSession(session)
  broadcast({ type: 'brain:reset' })
  return res.json({ ok: true })
})
