import { Router } from 'express'
import fs from 'fs'
import path from 'path'
import { getActiveProject } from './project.js'

export const filesystemRouter = Router()

interface FileNode {
  name: string
  path: string
  type: 'file' | 'directory'
  size?: number
  children?: FileNode[]
}

const IGNORED_DIRS = new Set([
  'node_modules', '.git', 'dist', 'build', '.next', '.cache',
  'coverage', '.turbo', '.parcel-cache', '__pycache__', '.venv',
  'venv', '.idea', '.vscode',
])

const IGNORED_FILES = new Set([
  '.DS_Store', 'Thumbs.db', 'desktop.ini',
])

// Get file tree
filesystemRouter.get('/tree', (req, res) => {
  const project = getActiveProject()
  if (!project) return res.status(400).json({ error: 'No active project' })

  const depth = parseInt(req.query.depth as string) || 3

  try {
    const tree = buildTree(project.path, '', depth)
    res.json(tree)
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
})

function buildTree(basePath: string, relativePath: string, maxDepth: number, currentDepth = 0): FileNode[] {
  if (currentDepth >= maxDepth) return []

  const fullPath = path.join(basePath, relativePath)
  let entries: fs.Dirent[]

  try {
    entries = fs.readdirSync(fullPath, { withFileTypes: true })
  } catch {
    return []
  }

  const nodes: FileNode[] = []

  // Sort: directories first, then files, alphabetical within each
  const sorted = entries.sort((a, b) => {
    if (a.isDirectory() && !b.isDirectory()) return -1
    if (!a.isDirectory() && b.isDirectory()) return 1
    return a.name.localeCompare(b.name)
  })

  for (const entry of sorted) {
    if (entry.isDirectory() && IGNORED_DIRS.has(entry.name)) continue
    if (entry.isFile() && IGNORED_FILES.has(entry.name)) continue
    if (entry.name.startsWith('.') && entry.name !== '.env' && entry.name !== '.env.local') continue

    const entryRelPath = path.join(relativePath, entry.name)

    if (entry.isDirectory()) {
      nodes.push({
        name: entry.name,
        path: entryRelPath,
        type: 'directory',
        children: buildTree(basePath, entryRelPath, maxDepth, currentDepth + 1),
      })
    } else {
      const stat = fs.statSync(path.join(fullPath, entry.name))
      nodes.push({
        name: entry.name,
        path: entryRelPath,
        type: 'file',
        size: stat.size,
      })
    }
  }

  return nodes
}

// Read a file
filesystemRouter.get('/read', (req, res) => {
  const project = getActiveProject()
  if (!project) return res.status(400).json({ error: 'No active project' })

  const filePath = req.query.path as string
  if (!filePath) return res.status(400).json({ error: 'path query param required' })

  const projectRoot = path.resolve(project.path)
  const fullPath = path.resolve(projectRoot, filePath)

  // Security: ensure the path is within the project
  const relative = path.relative(projectRoot, fullPath)
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    return res.status(403).json({ error: 'Path traversal not allowed' })
  }

  try {
    const content = fs.readFileSync(fullPath, 'utf-8')
    const stat = fs.statSync(fullPath)
    res.json({
      path: filePath,
      content,
      size: stat.size,
      modified: stat.mtime.toISOString(),
    })
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
})

// Get project stats
filesystemRouter.get('/stats', (req, res) => {
  const project = getActiveProject()
  if (!project) return res.status(400).json({ error: 'No active project' })

  try {
    const stats = countFiles(project.path)
    res.json(stats)
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
})

function countFiles(dir: string, stats = { files: 0, directories: 0, totalSize: 0 }): { files: number; directories: number; totalSize: number } {
  let entries: fs.Dirent[]
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true })
  } catch {
    return stats
  }

  for (const entry of entries) {
    if (IGNORED_DIRS.has(entry.name)) continue
    if (entry.name.startsWith('.')) continue

    const fullPath = path.join(dir, entry.name)

    if (entry.isDirectory()) {
      stats.directories++
      countFiles(fullPath, stats)
    } else if (entry.isFile()) {
      stats.files++
      try {
        stats.totalSize += fs.statSync(fullPath).size
      } catch {}
    }
  }

  return stats
}
