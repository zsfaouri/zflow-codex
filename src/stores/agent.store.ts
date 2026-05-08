import { create } from 'zustand'
import { agentApi } from '@/lib/api'

interface AgentState {
  id: string
  name: string
  role: string
  color: string
  status: string
  currentTask?: string
  lastOutput?: string
  installed: boolean
}

interface AgentStore {
  agents: AgentState[]
  loading: boolean
  taskOutput: string
  taskRunning: boolean

  fetchAgents: () => Promise<void>
  detectAgents: () => Promise<void>
  sendTask: (prompt: string, model?: string) => Promise<void>
  stopTask: () => Promise<void>
  appendOutput: (text: string) => void
  updateAgent: (id: string, updates: Partial<AgentState>) => void
  clearOutput: () => void
}

export const useAgentStore = create<AgentStore>((set, get) => ({
  agents: [],
  loading: false,
  taskOutput: '',
  taskRunning: false,

  fetchAgents: async () => {
    set({ loading: true })
    try {
      const agents = await agentApi.list()
      set({ agents, loading: false })
    } catch {
      set({ loading: false })
    }
  },

  detectAgents: async () => {
    try {
      const agents = await agentApi.detect()
      set({ agents })
    } catch {}
  },

  sendTask: async (prompt: string, model = 'claude-code') => {
    set({ taskRunning: true, taskOutput: '' })
    try {
      await agentApi.sendTask(prompt, model)
    } catch (err: any) {
      set({ taskRunning: false })
      throw err
    }
  },

  stopTask: async () => {
    try {
      await agentApi.stopTask()
    } finally {
      set({ taskRunning: false })
    }
  },

  appendOutput: (text: string) => {
    set(s => ({ taskOutput: s.taskOutput + text }))
  },

  updateAgent: (id: string, updates: Partial<AgentState>) => {
    set(s => ({
      agents: s.agents.map(a => a.id === id ? { ...a, ...updates } : a),
    }))
  },

  clearOutput: () => set({ taskOutput: '' }),
}))
