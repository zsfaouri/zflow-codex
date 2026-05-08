import { create } from 'zustand'
import { chatApi } from '@/lib/api'

interface ChatMessage {
  role: 'user' | 'assistant' | 'system'
  content: string
  timestamp: string
}

interface ChatSessionSummary {
  id: string
  title: string
  model: string
  updated: string
  messageCount: number
}

interface ChatSession {
  id: string
  title: string
  messages: ChatMessage[]
  model: string
  created: string
  updated: string
}

interface ChatStore {
  // State
  sessions: ChatSessionSummary[]
  activeSession: ChatSession | null
  hasApiKey: boolean
  defaultModel: string
  sending: boolean
  error: string | null

  // Actions
  checkStatus: () => Promise<void>
  setApiKey: (key: string) => Promise<void>
  fetchSessions: () => Promise<void>
  createSession: (systemPrompt?: string) => Promise<string>
  openSession: (id: string) => Promise<void>
  deleteSession: (id: string) => Promise<void>
  sendMessage: (message: string) => Promise<void>
  clearError: () => void
}

export const useChatStore = create<ChatStore>((set, get) => ({
  sessions: [],
  activeSession: null,
  hasApiKey: false,
  defaultModel: 'gpt-4o',
  sending: false,
  error: null,

  checkStatus: async () => {
    try {
      const status = await chatApi.status()
      set({ hasApiKey: status.hasApiKey, defaultModel: status.defaultModel })
    } catch {}
  },

  setApiKey: async (key: string) => {
    try {
      await chatApi.setApiKey(key)
      set({ hasApiKey: true, error: null })
    } catch (err: any) {
      set({ error: err.message })
    }
  },

  fetchSessions: async () => {
    try {
      const sessions = await chatApi.listSessions()
      set({ sessions })
    } catch {}
  },

  createSession: async (systemPrompt?: string) => {
    try {
      const session = await chatApi.createSession({
        systemPrompt: systemPrompt || 'You are ChatGPT, a helpful AI assistant integrated into ZFLOW Brain — a local-first AI project commander. Help the user with planning, coding questions, architecture decisions, and any development tasks.',
      })
      set({ activeSession: session })
      await get().fetchSessions()
      return session.id
    } catch (err: any) {
      set({ error: err.message })
      throw err
    }
  },

  openSession: async (id: string) => {
    try {
      const session = await chatApi.getSession(id)
      set({ activeSession: session, error: null })
    } catch (err: any) {
      set({ error: err.message })
    }
  },

  deleteSession: async (id: string) => {
    try {
      await chatApi.deleteSession(id)
      if (get().activeSession?.id === id) {
        set({ activeSession: null })
      }
      await get().fetchSessions()
    } catch {}
  },

  sendMessage: async (message: string) => {
    const { activeSession } = get()
    if (!activeSession) return

    // Optimistically add user message
    const userMsg: ChatMessage = { role: 'user', content: message, timestamp: new Date().toISOString() }
    set(s => ({
      sending: true,
      error: null,
      activeSession: s.activeSession
        ? { ...s.activeSession, messages: [...s.activeSession.messages, userMsg] }
        : null,
    }))

    try {
      const result = await chatApi.sendMessage(activeSession.id, message)
      set(s => ({
        sending: false,
        activeSession: s.activeSession
          ? {
              ...s.activeSession,
              title: result.session?.title || s.activeSession.title,
              messages: [...s.activeSession.messages, result.message],
            }
          : null,
      }))
      // Refresh session list for updated title/timestamp
      get().fetchSessions()
    } catch (err: any) {
      // Remove the optimistic user message on failure
      set(s => ({
        sending: false,
        error: err.message,
        activeSession: s.activeSession
          ? { ...s.activeSession, messages: s.activeSession.messages.slice(0, -1) }
          : null,
      }))
    }
  },

  clearError: () => set({ error: null }),
}))
