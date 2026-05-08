import { WebSocket } from 'ws'

export const wsClients = new Set<WebSocket>()

export function broadcast(data: any) {
  const payload = JSON.stringify(data)
  for (const client of wsClients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(payload)
    }
  }
}
