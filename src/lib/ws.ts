type WSHandler = (data: any) => void

class ZflowWebSocket {
  private ws: WebSocket | null = null
  private handlers = new Map<string, Set<WSHandler>>()
  private reconnectTimer: any = null
  private reconnectDelay = 1000
  private maxReconnectDelay = 10000
  private url: string

  constructor() {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    this.url = `${proto}//${window.location.host}/ws`
  }

  connect() {
    if (this.ws?.readyState === WebSocket.OPEN) return

    try {
      this.ws = new WebSocket(this.url)

      this.ws.onopen = () => {
        console.log('[ws] Connected')
        this.reconnectDelay = 1000
        this.emit('connection', { status: 'connected' })
      }

      this.ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data)
          this.emit(msg.type, msg)
        } catch {
          console.warn('[ws] Invalid message:', event.data)
        }
      }

      this.ws.onclose = () => {
        console.log('[ws] Disconnected — reconnecting...')
        this.emit('connection', { status: 'disconnected' })
        this.scheduleReconnect()
      }

      this.ws.onerror = () => {
        // onclose will fire after this
      }
    } catch {
      this.scheduleReconnect()
    }
  }

  private scheduleReconnect() {
    if (this.reconnectTimer) return
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null
      this.connect()
      this.reconnectDelay = Math.min(this.reconnectDelay * 1.5, this.maxReconnectDelay)
    }, this.reconnectDelay)
  }

  send(data: any) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(data))
    }
  }

  on(type: string, handler: WSHandler) {
    if (!this.handlers.has(type)) {
      this.handlers.set(type, new Set())
    }
    this.handlers.get(type)!.add(handler)
    return () => this.off(type, handler)
  }

  off(type: string, handler: WSHandler) {
    this.handlers.get(type)?.delete(handler)
  }

  private emit(type: string, data: any) {
    this.handlers.get(type)?.forEach(h => h(data))
    // Also emit to wildcard listeners
    this.handlers.get('*')?.forEach(h => h({ type, ...data }))
  }

  disconnect() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
    this.ws?.close()
    this.ws = null
  }

  get connected() {
    return this.ws?.readyState === WebSocket.OPEN
  }
}

// Singleton
export const zflowWS = new ZflowWebSocket()
