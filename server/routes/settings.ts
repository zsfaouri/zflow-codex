import { Router } from 'express'
import fs from 'fs'
import path from 'path'
import os from 'os'

export const settingsRouter = Router()

const ZFLOW_HOME = path.join(os.homedir(), '.zflow-brain')
const CONFIG_PATH = path.join(ZFLOW_HOME, 'config.json')

interface AppSettings {
  // General
  projectName?: string
  autoSave: boolean
  notifications: boolean
  sessionTimeoutMinutes: number
  // Agents
  autoApproveLowRisk: boolean
  parallelAgents: boolean
  maxConcurrentTasks: number
  agentMemorySharing: boolean
  // Security
  requireApprovalForWrites: boolean
  requireApprovalForInstalls: boolean
  networkAccess: boolean
  gitPush: boolean
  // Appearance
  theme: 'dark' | 'light' | 'system'
  fontSize: 'small' | 'medium' | 'large'
  compactMode: boolean
  showInspector: boolean
}

const DEFAULTS: AppSettings = {
  autoSave: true,
  notifications: true,
  sessionTimeoutMinutes: 30,
  autoApproveLowRisk: false,
  parallelAgents: true,
  maxConcurrentTasks: 2,
  agentMemorySharing: true,
  requireApprovalForWrites: true,
  requireApprovalForInstalls: true,
  networkAccess: false,
  gitPush: false,
  theme: 'dark',
  fontSize: 'medium',
  compactMode: false,
  showInspector: true,
}

function loadConfig(): Record<string, any> {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf-8'))
    }
  } catch {}
  return {}
}

function saveConfig(config: Record<string, any>) {
  fs.mkdirSync(ZFLOW_HOME, { recursive: true })
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2), 'utf-8')
}

settingsRouter.get('/', (_req, res) => {
  const config = loadConfig()
  const settings: AppSettings = { ...DEFAULTS, ...config.settings }
  res.json(settings)
})

settingsRouter.patch('/', (req, res) => {
  const config = loadConfig()
  config.settings = { ...(config.settings || {}), ...req.body }
  saveConfig(config)
  res.json({ ...DEFAULTS, ...config.settings })
})
