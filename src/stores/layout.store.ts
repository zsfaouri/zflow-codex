import { create } from 'zustand'

interface LayoutState {
  sidebarExpanded: boolean
  inspectorOpen: boolean
  currentRoute: string
  toggleSidebar: () => void
  toggleInspector: () => void
  setRoute: (route: string) => void
}

export const useLayoutStore = create<LayoutState>((set) => ({
  sidebarExpanded: true,
  inspectorOpen: false,
  currentRoute: '/',
  toggleSidebar: () => set((s) => ({ sidebarExpanded: !s.sidebarExpanded })),
  toggleInspector: () => set((s) => ({ inspectorOpen: !s.inspectorOpen })),
  setRoute: (route) => set({ currentRoute: route }),
}))
