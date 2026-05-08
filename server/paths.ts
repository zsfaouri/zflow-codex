import path from 'path'
import os from 'os'
import fs from 'fs'

export const ZFLOW_HOME = path.join(os.homedir(), '.zflow-brain')
export const PROJECTS_DIR = path.join(ZFLOW_HOME, 'projects')
export const MEMORY_DIR = path.join(ZFLOW_HOME, 'memory')
export const LOGS_DIR = path.join(ZFLOW_HOME, 'logs')
export const BUILDS_DIR = path.join(ZFLOW_HOME, 'builds')
export const CHATS_DIR = path.join(ZFLOW_HOME, 'chats')

for (const dir of [ZFLOW_HOME, PROJECTS_DIR, MEMORY_DIR, LOGS_DIR, BUILDS_DIR, CHATS_DIR]) {
  fs.mkdirSync(dir, { recursive: true })
}
