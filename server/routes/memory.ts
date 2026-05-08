import { Router } from 'express'
import fs from 'fs'
import path from 'path'
import { MEMORY_DIR } from '../paths.js'

export const memoryRouter = Router()

interface MemoryItem {
  id: string
  category: 'decision' | 'preference' | 'rule' | 'error' | 'prompt' | 'stack'
  content: string
  source: string
  project?: string
  createdAt: string
  pinned: boolean
}

function getMemoryFile() {
  return path.join(MEMORY_DIR, 'items.json')
}

function loadMemory(): MemoryItem[] {
  const file = getMemoryFile()
  if (!fs.existsSync(file)) return []
  try {
    return JSON.parse(fs.readFileSync(file, 'utf-8'))
  } catch {
    return []
  }
}

function saveMemory(items: MemoryItem[]) {
  fs.writeFileSync(getMemoryFile(), JSON.stringify(items, null, 2))
}

// Get all memory items
memoryRouter.get('/', (req, res) => {
  const items = loadMemory()
  const category = req.query.category as string
  const search = req.query.search as string
  const project = req.query.project as string

  let filtered = items

  if (category && category !== 'all') {
    filtered = filtered.filter(i => i.category === category)
  }
  if (search) {
    const lower = search.toLowerCase()
    filtered = filtered.filter(i => i.content.toLowerCase().includes(lower))
  }
  if (project) {
    filtered = filtered.filter(i => i.project === project)
  }

  // Sort: pinned first, then by date
  filtered.sort((a, b) => {
    if (a.pinned && !b.pinned) return -1
    if (!a.pinned && b.pinned) return 1
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  })

  res.json(filtered)
})

// Add a memory item
memoryRouter.post('/', (req, res) => {
  const items = loadMemory()
  const { category, content, source, project, pinned = false } = req.body

  if (!category || !content || !source) {
    return res.status(400).json({ error: 'category, content, and source are required' })
  }

  const item: MemoryItem = {
    id: `mem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    category,
    content,
    source,
    project,
    createdAt: new Date().toISOString(),
    pinned,
  }

  items.push(item)
  saveMemory(items)
  res.json(item)
})

// Update a memory item
memoryRouter.patch('/:id', (req, res) => {
  const items = loadMemory()
  const idx = items.findIndex(i => i.id === req.params.id)
  if (idx === -1) return res.status(404).json({ error: 'Not found' })

  const { content, category, pinned, source, project } = req.body
  if (content !== undefined) items[idx].content = content
  if (category !== undefined) items[idx].category = category
  if (pinned !== undefined) items[idx].pinned = pinned
  if (source !== undefined) items[idx].source = source
  if (project !== undefined) items[idx].project = project

  saveMemory(items)
  res.json(items[idx])
})

// Delete a memory item
memoryRouter.delete('/:id', (req, res) => {
  const items = loadMemory()
  const filtered = items.filter(i => i.id !== req.params.id)

  if (filtered.length === items.length) {
    return res.status(404).json({ error: 'Not found' })
  }

  saveMemory(filtered)
  res.json({ ok: true })
})
