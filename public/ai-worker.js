import { chooseAiMove } from './ai.js'

let latestRequestId = 0
const cancelled = new Set()

function pruneCancelled() {
  if (cancelled.size <= 64) return
  for (const id of cancelled) {
    if (id < latestRequestId) cancelled.delete(id)
  }
}

export function handleAiMessage(data, post) {
  if (!data || typeof data !== 'object') return
  if (data.type === 'cancel') {
    if (Number.isInteger(data.requestId)) {
      cancelled.add(data.requestId)
      pruneCancelled()
    }
    return
  }
  if (data.type !== 'search') return
  const { requestId, board, turn, move, passes, last, historyHashes, tier, lowWinRateStreak } = data
  if (!Number.isInteger(requestId) || requestId <= latestRequestId || cancelled.has(requestId)) {
    cancelled.delete(requestId)
    return
  }
  latestRequestId = requestId
  try {
    const result = chooseAiMove({ board, turn, move, passes, last, historyHashes, tier, lowWinRateStreak })
    if (cancelled.has(requestId)) {
      cancelled.delete(requestId)
      return
    }
    post({
      type: 'move',
      requestId,
      move: result.move,
      resign: result.resign,
      winRate: result.winRate,
      playouts: result.playouts,
      lowWinRateStreak: result.lowWinRateStreak,
      elapsedMs: result.elapsedMs,
    })
  } catch (err) {
    post({ type: 'error', requestId, message: err?.message || String(err) })
  }
}

if (typeof self !== 'undefined' && typeof self.postMessage === 'function') {
  self.onmessage = event => handleAiMessage(event.data, msg => self.postMessage(msg))
}
