import { create } from 'zustand'
import { memoryApi } from '@/lib/api'
import type { MemoryItem } from '@/types'

interface MemoryStore {
  items: MemoryItem[]
  loading: boolean
  error: string | null

  fetchItems: (params?: { category?: string; search?: string; project?: string }) => Promise<void>
  addItem: (item: { category: string; content: string; source: string; project?: string; pinned?: boolean }) => Promise<void>
  updateItem: (id: string, data: Partial<MemoryItem>) => Promise<void>
  deleteItem: (id: string) => Promise<void>
}

export const useMemoryStore = create<MemoryStore>((set, get) => ({
  items: [],
  loading: false,
  error: null,

  fetchItems: async (params) => {
    set({ loading: true, error: null })
    try {
      const items = await memoryApi.list(params)
      set({ items, loading: false })
    } catch (err: any) {
      set({ error: err.message, loading: false })
    }
  },

  addItem: async (item) => {
    try {
      await memoryApi.create(item)
      await get().fetchItems()
    } catch (err: any) {
      set({ error: err.message })
    }
  },

  updateItem: async (id, data) => {
    try {
      await memoryApi.update(id, data)
      await get().fetchItems()
    } catch (err: any) {
      set({ error: err.message })
    }
  },

  deleteItem: async (id) => {
    try {
      await memoryApi.delete(id)
      set(s => ({ items: s.items.filter(i => i.id !== id) }))
    } catch (err: any) {
      set({ error: err.message })
    }
  },
}))
