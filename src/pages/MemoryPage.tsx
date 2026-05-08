import { useEffect, useState } from 'react'
import { Search, Pin, Trash2, Brain, Plus } from 'lucide-react'
import { useMemoryStore } from '@/stores/memory.store'
import { useProjectStore } from '@/stores/project.store'
import { cn } from '@/lib/cn'
import type { MemoryItem } from '@/types'

const categories = ['all', 'decision', 'preference', 'rule', 'error', 'prompt', 'stack'] as const

export function MemoryPage() {
  const { items, fetchItems, addItem, updateItem, deleteItem, loading } = useMemoryStore()
  const { activeProject } = useProjectStore()
  const [activeCategory, setActiveCategory] = useState<string>('all')
  const [search, setSearch] = useState('')
  const [showAdd, setShowAdd] = useState(false)
  const [newContent, setNewContent] = useState('')
  const [newCategory, setNewCategory] = useState<string>('decision')

  useEffect(() => {
    fetchItems({
      category: activeCategory === 'all' ? undefined : activeCategory,
      search: search || undefined,
      project: activeProject?.name,
    })
  }, [activeCategory, activeProject?.id])

  // Debounced search
  useEffect(() => {
    const timer = setTimeout(() => {
      fetchItems({
        category: activeCategory === 'all' ? undefined : activeCategory,
        search: search || undefined,
      })
    }, 300)
    return () => clearTimeout(timer)
  }, [search])

  function handleAdd() {
    if (!newContent.trim()) return
    addItem({
      category: newCategory,
      content: newContent,
      source: 'user',
      project: activeProject?.name,
      pinned: false,
    })
    setNewContent('')
    setShowAdd(false)
  }

  return (
    <div className="max-w-[800px] mx-auto flex flex-col gap-5">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold text-text-primary">Memory</h1>
        <button
          onClick={() => setShowAdd(!showAdd)}
          className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-md bg-accent/10 border border-accent/30 text-accent hover:bg-accent/20 transition-colors"
        >
          <Plus className="w-3 h-3" /> Add Memory
        </button>
      </div>

      {/* Add Form */}
      {showAdd && (
        <div className="bg-bg-2 border border-border-default rounded-lg p-4">
          <div className="flex gap-2 mb-3">
            <select
              value={newCategory}
              onChange={e => setNewCategory(e.target.value)}
              className="bg-bg-3 border border-border-default rounded-md px-2 py-1.5 text-xs text-text-secondary outline-none"
            >
              {categories.filter(c => c !== 'all').map(cat => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>
          </div>
          <textarea
            className="w-full bg-bg-0 border border-border-default rounded-md px-3 py-2 text-sm text-text-primary placeholder:text-text-muted outline-none focus:border-border-focus resize-none"
            rows={3}
            placeholder="What should the brain remember?"
            value={newContent}
            onChange={e => setNewContent(e.target.value)}
          />
          <div className="flex gap-2 mt-2">
            <button
              onClick={handleAdd}
              disabled={!newContent.trim()}
              className="text-xs px-3 py-1.5 rounded-md bg-accent/10 border border-accent/30 text-accent hover:bg-accent/20 disabled:opacity-40 transition-colors"
            >
              Save
            </button>
            <button
              onClick={() => setShowAdd(false)}
              className="text-xs px-3 py-1.5 rounded-md text-text-tertiary hover:text-text-secondary transition-colors"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Search */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-text-muted" />
        <input
          type="text"
          placeholder="Search memory..."
          className="w-full bg-bg-2 border border-border-default rounded-md pl-9 pr-3 py-2 text-sm text-text-primary placeholder:text-text-muted outline-none focus:border-border-focus transition-colors"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {/* Category Filter */}
      <div className="flex gap-1.5 flex-wrap">
        {categories.map(cat => (
          <button
            key={cat}
            onClick={() => setActiveCategory(cat)}
            className={cn(
              'text-xs px-2.5 py-1 rounded-md transition-colors capitalize',
              activeCategory === cat
                ? 'bg-accent/10 text-accent border border-accent/30'
                : 'bg-bg-3 text-text-tertiary border border-border-default hover:text-text-secondary'
            )}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Memory Items */}
      <div className="flex flex-col gap-3">
        {loading && items.length === 0 && (
          <div className="bg-bg-2 border border-border-default rounded-lg p-8 flex flex-col items-center gap-2">
            <p className="text-sm text-text-tertiary">Loading...</p>
          </div>
        )}
        {!loading && items.length === 0 && (
          <div className="bg-bg-2 border border-border-default rounded-lg p-8 flex flex-col items-center gap-2">
            <Brain className="w-6 h-6 text-text-muted" />
            <p className="text-sm text-text-tertiary">No memory items found</p>
            <p className="text-xs text-text-muted">Add memories to help the brain remember decisions and preferences.</p>
          </div>
        )}
        {items.map(item => (
          <MemoryCard
            key={item.id}
            item={item}
            onPin={() => updateItem(item.id, { pinned: !item.pinned })}
            onDelete={() => deleteItem(item.id)}
          />
        ))}
      </div>
    </div>
  )
}

function MemoryCard({ item, onPin, onDelete }: { item: MemoryItem; onPin: () => void; onDelete: () => void }) {
  const categoryColors: Record<string, string> = {
    decision: 'bg-accent/10 text-accent',
    preference: 'bg-info/10 text-info',
    rule: 'bg-warning/10 text-warning',
    error: 'bg-error/10 text-error',
    prompt: 'bg-purple-500/10 text-purple-400',
    stack: 'bg-success/10 text-success',
  }

  return (
    <div className="bg-bg-2 border border-border-default rounded-lg p-4 hover:bg-bg-2/80 transition-colors">
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1">
          <div className="flex items-center gap-2 mb-2">
            <span className={cn('text-xs px-2 py-0.5 rounded-sm capitalize', categoryColors[item.category])}>
              {item.category}
            </span>
            <button onClick={onPin} title={item.pinned ? 'Unpin' : 'Pin'}>
              <Pin className={cn('w-3 h-3', item.pinned ? 'text-accent' : 'text-text-muted hover:text-text-tertiary')} />
            </button>
            {item.project && (
              <span className="text-xs text-text-muted">#{item.project}</span>
            )}
          </div>
          <p className="text-sm text-text-primary leading-relaxed">{item.content}</p>
          <div className="flex items-center gap-3 mt-2">
            <span className="text-xs text-text-tertiary">From: {item.source}</span>
            <span className="text-xs text-text-muted">{item.createdAt}</span>
          </div>
        </div>
        <button
          onClick={onDelete}
          className="p-1.5 text-text-muted hover:text-error rounded transition-colors"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  )
}
