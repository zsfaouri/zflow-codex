import { Router, Request, Response } from 'express'
import fs from 'fs'
import path from 'path'
import https from 'https'
import os from 'os'

export const chatRouter = Router()

// ── Compute paths locally to avoid circular import ───────────────
const ZFLOW_HOME = path.join(os.homedir(), '.zflow-brain')
const CONFIG_PATH = path.join(ZFLOW_HOME, 'config.json')

function loadConfig(): Record<string, any> {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf-8'))
    }
  } catch {}
  return {}
}

function saveConfig(config: Record<string, any>) {
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2), 'utf-8')
}

// ── Chat history persistence ─────────────────────────────────────
const CHATS_DIR = path.join(ZFLOW_HOME, 'chats')
fs.mkdirSync(CHATS_DIR, { recursive: true })

interface ChatMessage {
  role: 'user' | 'assistant' | 'system'
  content: string
  timestamp: string
}

interface ChatSession {
  id: string
  title: string
  messages: ChatMessage[]
  model: string
  created: string
  updated: string
}

function getChatPath(id: string) {
  return path.join(CHATS_DIR, `${id}.json`)
}

// ── Routes ──────────────────────────────────────────────────────

// Check if API key is configured
chatRouter.get('/status', (_req: Request, res: Response) => {
  const config = loadConfig()
  res.json({
    hasApiKey: !!config.openaiApiKey,
    defaultModel: config.chatModel || 'gpt-4o',
  })
})

// Save API key
chatRouter.post('/api-key', (req: Request, res: Response) => {
  const { apiKey } = req.body
  if (!apiKey) {
    return res.status(400).json({ error: 'API key required' })
  }
  const config = loadConfig()
  config.openaiApiKey = apiKey
  saveConfig(config)
  res.json({ success: true })
})

// Set model preference
chatRouter.post('/model', (req: Request, res: Response) => {
  const { model } = req.body
  const config = loadConfig()
  config.chatModel = model || 'gpt-4o'
  saveConfig(config)
  res.json({ success: true, model: config.chatModel })
})

// List chat sessions
chatRouter.get('/sessions', (_req: Request, res: Response) => {
  try {
    const files = fs.readdirSync(CHATS_DIR).filter(f => f.endsWith('.json'))
    const sessions = files.map(f => {
      const data = JSON.parse(fs.readFileSync(path.join(CHATS_DIR, f), 'utf-8'))
      return { id: data.id, title: data.title, model: data.model, updated: data.updated, messageCount: data.messages.length }
    }).sort((a, b) => new Date(b.updated).getTime() - new Date(a.updated).getTime())
    res.json(sessions)
  } catch {
    res.json([])
  }
})

// Get a chat session
chatRouter.get('/sessions/:id', (req: Request, res: Response) => {
  const chatPath = getChatPath(req.params.id)
  if (!fs.existsSync(chatPath)) {
    return res.status(404).json({ error: 'Chat not found' })
  }
  const session = JSON.parse(fs.readFileSync(chatPath, 'utf-8'))
  res.json(session)
})

// Create new chat session
chatRouter.post('/sessions', (req: Request, res: Response) => {
  const config = loadConfig()
  const id = `chat_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
  const session: ChatSession = {
    id,
    title: req.body.title || 'New Chat',
    messages: [],
    model: req.body.model || config.chatModel || 'gpt-4o',
    created: new Date().toISOString(),
    updated: new Date().toISOString(),
  }
  // Add system prompt if provided
  if (req.body.systemPrompt) {
    session.messages.push({ role: 'system', content: req.body.systemPrompt, timestamp: new Date().toISOString() })
  }
  fs.writeFileSync(getChatPath(id), JSON.stringify(session, null, 2), 'utf-8')
  res.json(session)
})

// Delete chat session
chatRouter.delete('/sessions/:id', (req: Request, res: Response) => {
  const chatPath = getChatPath(req.params.id)
  if (fs.existsSync(chatPath)) {
    fs.unlinkSync(chatPath)
  }
  res.json({ success: true })
})

// Send message and get ChatGPT response
chatRouter.post('/sessions/:id/message', async (req: Request, res: Response) => {
  const config = loadConfig()
  const apiKey = config.openaiApiKey

  if (!apiKey) {
    return res.status(400).json({ error: 'OpenAI API key not configured. Go to Settings to add it.' })
  }

  const chatPath = getChatPath(req.params.id)
  if (!fs.existsSync(chatPath)) {
    return res.status(404).json({ error: 'Chat session not found' })
  }

  const session: ChatSession = JSON.parse(fs.readFileSync(chatPath, 'utf-8'))
  const userMessage: ChatMessage = {
    role: 'user',
    content: req.body.message,
    timestamp: new Date().toISOString(),
  }
  session.messages.push(userMessage)

  // Build messages array for API
  const apiMessages = session.messages.map(m => ({ role: m.role, content: m.content }))

  try {
    const responseText = await callOpenAI(apiKey, apiMessages, session.model)

    const assistantMessage: ChatMessage = {
      role: 'assistant',
      content: responseText,
      timestamp: new Date().toISOString(),
    }
    session.messages.push(assistantMessage)

    // Auto-title from first message
    if (session.title === 'New Chat' && session.messages.filter(m => m.role === 'user').length === 1) {
      session.title = userMessage.content.slice(0, 60) + (userMessage.content.length > 60 ? '...' : '')
    }

    session.updated = new Date().toISOString()
    fs.writeFileSync(chatPath, JSON.stringify(session, null, 2), 'utf-8')

    res.json({ message: assistantMessage, session: { id: session.id, title: session.title } })
  } catch (err: any) {
    // Remove the user message we added since it failed
    session.messages.pop()
    fs.writeFileSync(chatPath, JSON.stringify(session, null, 2), 'utf-8')
    res.status(500).json({ error: err.message || 'Failed to get response from ChatGPT' })
  }
})

// ── OpenAI API call ──────────────────────────────────────────────
function callOpenAI(apiKey: string, messages: { role: string; content: string }[], model: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify({
      model,
      messages,
      max_tokens: 4096,
    })

    const options = {
      hostname: 'api.openai.com',
      port: 443,
      path: '/v1/chat/completions',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
        'Content-Length': Buffer.byteLength(body),
      },
    }

    const req = https.request(options, (res) => {
      let data = ''
      res.on('data', chunk => { data += chunk })
      res.on('end', () => {
        try {
          const parsed = JSON.parse(data)
          if (parsed.error) {
            reject(new Error(parsed.error.message || 'OpenAI API error'))
          } else if (parsed.choices?.[0]?.message?.content) {
            resolve(parsed.choices[0].message.content)
          } else {
            reject(new Error('Unexpected API response format'))
          }
        } catch {
          reject(new Error('Failed to parse API response'))
        }
      })
    })

    req.on('error', (err) => reject(err))
    req.setTimeout(60000, () => { req.destroy(); reject(new Error('Request timed out')) })
    req.write(body)
    req.end()
  })
}
