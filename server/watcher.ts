import chokidar from 'chokidar'
import path from 'path'
import { broadcast } from './broadcaster.js'

let currentWatcher: chokidar.FSWatcher | null = null

const IGNORED = [
  '**/node_modules/**',
  '**/.git/**',
  '**/dist/**',
  '**/build/**',
  '**/.next/**',
  '**/.cache/**',
  '**/coverage/**',
  '**/.DS_Store',
  '**/Thumbs.db',
]

export function setupFilesystemWatcher() {
  // No-op on startup — started per project
}

export function startWatching(projectPath: string) {
  stopWatching()

  console.log(`[watcher] Watching: ${projectPath}`)

  currentWatcher = chokidar.watch(projectPath, {
    ignored: IGNORED,
    persistent: true,
    ignoreInitial: true,
    awaitWriteFinish: { stabilityThreshold: 300, pollInterval: 100 },
  })

  currentWatcher.on('add', (filePath) => {
    broadcast({
      type: 'fs:change',
      event: 'add',
      path: path.relative(projectPath, filePath),
      absolute: filePath,
    })
  })

  currentWatcher.on('change', (filePath) => {
    broadcast({
      type: 'fs:change',
      event: 'change',
      path: path.relative(projectPath, filePath),
      absolute: filePath,
    })
  })

  currentWatcher.on('unlink', (filePath) => {
    broadcast({
      type: 'fs:change',
      event: 'unlink',
      path: path.relative(projectPath, filePath),
      absolute: filePath,
    })
  })

  currentWatcher.on('addDir', (filePath) => {
    broadcast({
      type: 'fs:change',
      event: 'addDir',
      path: path.relative(projectPath, filePath),
      absolute: filePath,
    })
  })

  currentWatcher.on('unlinkDir', (filePath) => {
    broadcast({
      type: 'fs:change',
      event: 'unlinkDir',
      path: path.relative(projectPath, filePath),
      absolute: filePath,
    })
  })

  return currentWatcher
}

export function stopWatching() {
  if (currentWatcher) {
    currentWatcher.close()
    currentWatcher = null
    console.log('[watcher] Stopped watching')
  }
}
