import { Router } from 'express'
import fs from 'fs'
import path from 'path'
import { PROJECTS_DIR } from '../paths.js'
import { startWatching, stopWatching } from '../watcher.js'

export const projectRouter = Router()

interface ProjectConfig {
  id: string
  name: string
  path: string
  created: string
  lastOpened: string
  status: 'active' | 'paused' | 'completed'
}

let activeProject: ProjectConfig | null = null

function getProjectFile(id: string) {
  return path.join(PROJECTS_DIR, `${id}.json`)
}

function loadProject(id: string): ProjectConfig | null {
  const file = getProjectFile(id)
  if (!fs.existsSync(file)) return null
  return JSON.parse(fs.readFileSync(file, 'utf-8'))
}

function saveProject(project: ProjectConfig) {
  fs.writeFileSync(getProjectFile(project.id), JSON.stringify(project, null, 2))
}

// List all projects
projectRouter.get('/', (_req, res) => {
  const files = fs.readdirSync(PROJECTS_DIR).filter(f => f.endsWith('.json'))
  const projects = files.map(f => {
    try {
      return JSON.parse(fs.readFileSync(path.join(PROJECTS_DIR, f), 'utf-8'))
    } catch {
      return null
    }
  }).filter(Boolean)

  // Sort by lastOpened
  projects.sort((a, b) => new Date(b.lastOpened).getTime() - new Date(a.lastOpened).getTime())
  res.json(projects)
})

// Get active project
projectRouter.get('/active', (_req, res) => {
  if (!activeProject) {
    return res.json(null)
  }
  res.json(activeProject)
})

// Create a new project
projectRouter.post('/', (req, res) => {
  const { name, path: projectPath } = req.body

  if (!name || !projectPath) {
    return res.status(400).json({ error: 'name and path are required' })
  }

  // Validate path exists
  if (!fs.existsSync(projectPath)) {
    // Try to create it
    try {
      fs.mkdirSync(projectPath, { recursive: true })
    } catch (err: any) {
      return res.status(400).json({ error: `Cannot create directory: ${err.message}` })
    }
  }

  const id = name.toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-')
  const now = new Date().toISOString()

  const project: ProjectConfig = {
    id,
    name,
    path: projectPath,
    created: now,
    lastOpened: now,
    status: 'active',
  }

  saveProject(project)
  res.json(project)
})

// Open/activate a project
projectRouter.post('/:id/open', (req, res) => {
  const project = loadProject(req.params.id)
  if (!project) {
    return res.status(404).json({ error: 'Project not found' })
  }

  // Validate project directory still exists
  if (!fs.existsSync(project.path)) {
    return res.status(400).json({ error: `Project directory no longer exists: ${project.path}` })
  }

  project.lastOpened = new Date().toISOString()
  project.status = 'active'
  saveProject(project)

  activeProject = project

  // Start filesystem watcher
  startWatching(project.path)

  res.json(project)
})

// Close active project
projectRouter.post('/close', (_req, res) => {
  stopWatching()
  activeProject = null
  res.json({ ok: true })
})

// Delete a project (config only, not files)
projectRouter.delete('/:id', (req, res) => {
  const file = getProjectFile(req.params.id)
  if (fs.existsSync(file)) {
    fs.unlinkSync(file)
  }
  if (activeProject?.id === req.params.id) {
    activeProject = null
    stopWatching()
  }
  res.json({ ok: true })
})

// Update project
projectRouter.patch('/:id', (req, res) => {
  const project = loadProject(req.params.id)
  if (!project) {
    return res.status(404).json({ error: 'Project not found' })
  }

  const { name, status } = req.body
  if (name) project.name = name
  if (status) project.status = status

  saveProject(project)

  if (activeProject?.id === project.id) {
    activeProject = project
  }

  res.json(project)
})

export function getActiveProject() {
  return activeProject
}

export function setActiveProjectDirect(project: ProjectConfig) {
  activeProject = project
  startWatching(project.path)
}
