const { app, BrowserWindow, shell, Tray, Menu, nativeImage, powerSaveBlocker } = require('electron')
const path = require('path')
const fs = require('fs')
const { spawn } = require('child_process')

// Single instance lock
if (!app.requestSingleInstanceLock()) {
  app.quit()
  process.exit(0)
}

let mainWindow = null
let backendProcess = null
let backendRestartTimer = null
let tray = null
let quitting = false
let backendStopping = false
let powerSaveBlockerId = null
const PORT = parseInt(process.env.ZFLOW_PORT || '3001', 10)
const isDev = !app.isPackaged

if (process.platform === 'win32') {
  app.setAppUserModelId('com.zflow.brain')
}

function configureAlwaysOn() {
  if (!isDev) {
    app.setLoginItemSettings({
      openAtLogin: true,
      openAsHidden: false,
      path: process.execPath,
    })
  }

  if (powerSaveBlockerId === null) {
    powerSaveBlockerId = powerSaveBlocker.start('prevent-app-suspension')
  }
}

function showMainWindow() {
  if (!mainWindow) {
    createWindow()
    return
  }
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
  mainWindow.focus()
}

function createTray() {
  if (tray) return

  const svg = [
    '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">',
    '<rect width="32" height="32" rx="8" fill="#e84a2b"/>',
    '<path d="M18.8 4 9.5 17h5.6l-1.9 11L23 14.5h-5.9L18.8 4Z" fill="#fff7ed"/>',
    '</svg>',
  ].join('')
  const icon = nativeImage.createFromDataURL(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`)

  tray = new Tray(icon)
  tray.setToolTip('ZFLOW Brain is live')
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Show ZFLOW Brain', click: showMainWindow },
    { label: 'Restart Backend', click: restartBackend },
    { type: 'separator' },
    {
      label: 'Quit',
      click: () => {
        quitting = true
        stopBackend()
        app.quit()
      },
    },
  ]))
  tray.on('double-click', showMainWindow)
}

// ── Start backend ─────────────────────────────────────────────────
function startBackend() {
  if (backendProcess) return

  backendStopping = false
  if (backendRestartTimer) {
    clearTimeout(backendRestartTimer)
    backendRestartTimer = null
  }

  const root = path.join(__dirname, '..')
  const workspaceRoot = path.join(app.getPath('documents'), 'ZFLOW Brain Workspace')
  fs.mkdirSync(workspaceRoot, { recursive: true })

  if (isDev) {
    const serverFile = path.join(root, 'server', 'index.ts')
    backendProcess = spawn('npx', ['tsx', serverFile], {
      cwd: root,
      env: {
        ...process.env,
        ZFLOW_PORT: String(PORT),
        ZFLOW_WORKSPACE_ROOT: process.env.ZFLOW_WORKSPACE_ROOT || root,
        ZFLOW_PREVIEW_URL: 'http://127.0.0.1:5173',
      },
      shell: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    })
  } else {
    const serverFile = path.join(process.resourcesPath, 'server', 'index.cjs')
    const distPath   = path.join(process.resourcesPath, 'dist')
    backendProcess = spawn(process.execPath, [serverFile], {
      cwd: process.resourcesPath,
      env: {
        ...process.env,
        ELECTRON_RUN_AS_NODE: '1',
        ZFLOW_PORT: String(PORT),
        ZFLOW_DIST_PATH: distPath,
        ZFLOW_WORKSPACE_ROOT: workspaceRoot,
        ZFLOW_PREVIEW_URL: `http://127.0.0.1:${PORT}`,
      },
      stdio: ['pipe', 'pipe', 'pipe'],
    })
  }

  const child = backendProcess
  child.stdout?.on('data', d => console.log('[server]', d.toString().trimEnd()))
  child.stderr?.on('data', d => console.error('[server]', d.toString().trimEnd()))
  child.on('error', err => console.error('[server] Failed to start:', err.message))
  child.on('exit', code => {
    console.log('[server] exited:', code)
    if (backendProcess === child) backendProcess = null
    if (!backendStopping && !quitting) scheduleBackendRestart()
  })
}

function scheduleBackendRestart() {
  if (backendRestartTimer || quitting) return
  backendRestartTimer = setTimeout(() => {
    backendRestartTimer = null
    console.log('[electron] Restarting backend watchdog')
    startBackend()
  }, 2000)
}

function restartBackend() {
  stopBackend()
  backendStopping = false
  scheduleBackendRestart()
}

function stopBackend() {
  backendStopping = true
  if (backendRestartTimer) {
    clearTimeout(backendRestartTimer)
    backendRestartTimer = null
  }
  if (backendProcess) { backendProcess.kill(); backendProcess = null }
}

// ── Poll until backend is ready ───────────────────────────────────
async function waitForBackend(retries = 40) {
  const http = require('http')
  for (let i = 0; i < retries; i++) {
    const ok = await new Promise(resolve => {
      const req = http.get(`http://localhost:${PORT}/api/health`, res => {
        resolve(res.statusCode === 200)
      })
      req.on('error', () => resolve(false))
      req.setTimeout(600, () => { req.destroy(); resolve(false) })
    })
    if (ok) { console.log('[electron] Backend ready'); return true }
    await new Promise(r => setTimeout(r, 500))
  }
  console.error('[electron] Backend did not start in time — opening anyway')
  return false
}

// ── Create window ─────────────────────────────────────────────────
function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1000,
    minHeight: 640,
    title: 'ZFLOW Brain',
    backgroundColor: '#0a0a0b',
    show: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: true,
    },
  })

  mainWindow.setMenuBarVisibility(false)

  // Show only after content is painted — eliminates white flash
  mainWindow.once('ready-to-show', () => mainWindow.show())

  const url = isDev
    ? 'http://127.0.0.1:5173'
    : `http://localhost:${PORT}`

  mainWindow.loadURL(url)

  if (isDev) mainWindow.webContents.openDevTools({ mode: 'detach' })

  // Open external links in the OS browser
  mainWindow.webContents.setWindowOpenHandler(({ url: href }) => {
    shell.openExternal(href)
    return { action: 'deny' }
  })

  mainWindow.on('close', event => {
    if (!quitting) {
      event.preventDefault()
      mainWindow.hide()
    }
  })

  mainWindow.on('closed', () => { mainWindow = null })
}

// ── App lifecycle ─────────────────────────────────────────────────
app.on('second-instance', () => {
  showMainWindow()
})

app.on('ready', async () => {
  console.log('[electron] Starting ZFLOW Brain...')
  configureAlwaysOn()
  createTray()
  startBackend()
  await waitForBackend()
  createWindow()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && quitting) app.quit()
})

app.on('before-quit', () => {
  quitting = true
  if (powerSaveBlockerId !== null && powerSaveBlocker.isStarted(powerSaveBlockerId)) {
    powerSaveBlocker.stop(powerSaveBlockerId)
  }
  powerSaveBlockerId = null
  stopBackend()
})

app.on('activate', showMainWindow)
