export type AgentStatus =
  | 'idle'
  | 'planning'
  | 'coding'
  | 'designing'
  | 'reviewing'
  | 'blocked'
  | 'done'
  | 'error'
  | 'not_connected'

export interface Agent {
  id: string
  name: string
  role: string
  color: string
  status: AgentStatus
  currentTask?: string
  lastOutput?: string
  sessionDuration?: string
  permissions: string[]
}

export interface Project {
  id: string
  name: string
  progress: number
  phase: string
  totalTasks: number
  completedTasks: number
  status: 'active' | 'paused' | 'completed'
  lastActive: string
}

export interface Feature {
  id: string
  name: string
  status: 'done' | 'in_progress' | 'planned'
}

export interface Milestone {
  id: string
  name: string
  status: 'done' | 'current' | 'next' | 'planned'
  date: string
}

export interface ReviewItem {
  id: string
  agent: string
  task: string
  files: ReviewFile[]
  testsPassed: number
  testsFailed: number
  risk: 'low' | 'medium' | 'high'
  submittedAt: string
  notes?: string
}

export interface ReviewFile {
  path: string
  status: 'added' | 'modified' | 'deleted'
  additions: number
  deletions: number
}

export interface MCPTool {
  id: string
  name: string
  description: string
  status: 'connected' | 'disconnected' | 'not_installed'
  permissions: { name: string; granted: boolean }[]
  credentialStatus: 'valid' | 'expiring' | 'expired' | 'missing'
  lastUsed?: string
  lastUsedBy?: string
  requiredByProject: boolean
}

export interface MemoryItem {
  id: string
  category: 'decision' | 'preference' | 'rule' | 'error' | 'prompt' | 'stack'
  content: string
  source: string
  project?: string
  createdAt: string
  pinned: boolean
}

export interface TerminalLine {
  id: string
  content: string
  type: 'command' | 'output' | 'success' | 'error' | 'info'
}
