import { create } from 'zustand'
import { projectApi } from '@/lib/api'

interface ProjectConfig {
  id: string
  name: string
  path: string
  created: string
  lastOpened: string
  status: 'active' | 'paused' | 'completed'
}

interface ProjectState {
  projects: ProjectConfig[]
  activeProject: ProjectConfig | null
  loading: boolean
  error: string | null

  fetchProjects: () => Promise<void>
  fetchActive: () => Promise<void>
  createProject: (name: string, path: string) => Promise<ProjectConfig>
  openProject: (id: string) => Promise<void>
  closeProject: () => Promise<void>
  deleteProject: (id: string) => Promise<void>
}

export const useProjectStore = create<ProjectState>((set, get) => ({
  projects: [],
  activeProject: null,
  loading: false,
  error: null,

  fetchProjects: async () => {
    set({ loading: true, error: null })
    try {
      const projects = await projectApi.list()
      set({ projects, loading: false })
    } catch (err: any) {
      set({ error: err.message, loading: false })
    }
  },

  fetchActive: async () => {
    try {
      const active = await projectApi.getActive()
      set({ activeProject: active })
    } catch {
      set({ activeProject: null })
    }
  },

  createProject: async (name: string, path: string) => {
    const project = await projectApi.create(name, path)
    await get().fetchProjects()
    return project
  },

  openProject: async (id: string) => {
    set({ loading: true, error: null })
    try {
      const project = await projectApi.open(id)
      set({ activeProject: project, loading: false })
    } catch (err: any) {
      set({ error: err.message, loading: false })
      throw err
    }
  },

  closeProject: async () => {
    await projectApi.close()
    set({ activeProject: null })
  },

  deleteProject: async (id: string) => {
    await projectApi.delete(id)
    await get().fetchProjects()
    if (get().activeProject?.id === id) {
      set({ activeProject: null })
    }
  },
}))
