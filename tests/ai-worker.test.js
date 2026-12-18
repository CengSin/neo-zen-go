import test from 'node:test'
import assert from 'node:assert/strict'
import {
  start, play, boardKeys, chooseMove, chooseMoveCompact, moveOptions,
  PlayoutBoard, zobristHash, historyZobristHashes, PASS, BLACK, WHITE, N
} from '../public/go.js'
import { handleAiMessage } from '../public/ai-worker.js'

function makeRng(seed) {
  let s = seed >>> 0
  return () => ((s = (Math.imul(1664525, s) + 1013904223) >>> 0) / 4294967296)
}

test('PlayoutBoard legality (suicide, capture, superko) matches play() across randomized 13x13 games', () => {
  const playout = new PlayoutBoard()
  for (const seed of [7, 42, 1337]) {
    const rng = makeRng(seed)
    const history = [start()]
    for (let ply = 0; ply < 90 && history.at(-1).passes < 2; ply++) {
      const state = history.at(-1)
      const seen = boardKeys(history)
      playout.loadHistory(history)
      const initialHi = playout.hi, initialLo = playout.lo
      const legalFromPlay = [], koFromPlay = []
      const legalFromPlayout = [], koFromPlayout = []

      for (let p = 0; p < N * N; p++) {
        if (state.board[p] !== 0) {
          assert.equal(playout.tryMove(p, state.turn), 0)
          continue
        }
        const ref = play(state, p, history, seen)
        const status = playout.tryMove(p, state.turn)
        if (ref.ko) {
          koFromPlay.push(p)
          assert.equal(status, -1, `seed=${seed} ply=${ply} p=${p} expected ko`)
        } else if (ref.error) {
          assert.equal(status, 0, `seed=${seed} ply=${ply} p=${p} expected illegal/suicide`)
        } else {
          legalFromPlay.push(p)
          assert.equal(status, 1, `seed=${seed} ply=${ply} p=${p} expected legal`)
          assert.equal(playout.lastCapCount, ref.removed.length)
          // Verify incremental Zobrist hash matches fresh hash of ref.board
          const expectedHash = zobristHash(ref.board)
          const actualHash = (BigInt(playout.hi) << 32n) | BigInt(playout.lo)
          assert.equal(actualHash, expectedHash, `seed=${seed} ply=${ply} p=${p} zobrist mismatch`)
          playout.undoTrial()
          assert.equal(playout.hi, initialHi)
          assert.equal(playout.lo, initialLo)
        }
        if (status === -1) koFromPlayout.push(p)
        else if (status === 1) legalFromPlayout.push(p)
      }

      const opts = moveOptions(history)
      assert.deepEqual(opts.legal, legalFromPlay)
      assert.deepEqual(opts.ko, koFromPlay)
      assert.deepEqual(legalFromPlayout, legalFromPlay)
      assert.deepEqual(koFromPlayout, koFromPlay)

      // Pick a random legal move (or pass if none) to advance the game
      const chosen = legalFromPlay.length ? legalFromPlay[Math.floor(rng() * legalFromPlay.length)] : PASS
      const next = play(state, chosen, history, seen)
      assert.ok(!next.error)
      history.push(next)
    }
  }
})

test('chooseMoveCompact with Uint8Array and BigUint64Array history matches chooseMove deterministically', () => {
  const rng1 = makeRng(280)
  const rng2 = makeRng(280)
  const h = [start()]
  for (let ply = 0; ply < 80 && h.at(-1).passes < 2; ply++) {
    const s = h.at(-1)
    const refMove = chooseMove(h, rng1)
    const compactMove = chooseMoveCompact({
      board: Uint8Array.from(s.board),
      turn: s.turn,
      move: s.move,
      passes: s.passes,
      historyHashes: historyZobristHashes(h),
      tier: { level: 'default' }
    }, rng2)
    assert.equal(compactMove, refMove, `mismatch at ply ${ply}`)
    const next = play(s, refMove, h)
    assert.ok(!next.error)
    h.push(next)
  }
})

test('ai-worker handleAiMessage responds to search, accepts tier, and drops cancelled/stale requests', () => {
  const replies = []
  const post = msg => replies.push(msg)
  const h = [start(true)]
  const s = h[0]

  // Valid search request
  handleAiMessage({
    type: 'search',
    requestId: 10,
    board: Uint8Array.from(s.board),
    turn: s.turn,
    move: s.move,
    passes: s.passes,
    historyHashes: historyZobristHashes(h),
    tier: { level: 'default', depth: 1 }
  }, post)
  assert.equal(replies.length, 1)
  assert.equal(replies[0].type, 'move')
  assert.equal(replies[0].requestId, 10)
  assert.ok(replies[0].move === PASS || (replies[0].move >= 0 && replies[0].move < N * N))
  assert.equal(typeof replies[0].elapsedMs, 'number')
  assert.ok(!play(s, replies[0].move, h).error)

  // Stale requestId (<= latestRequestId) is ignored
  handleAiMessage({
    type: 'search',
    requestId: 9,
    board: Uint8Array.from(s.board),
    turn: s.turn,
    move: s.move,
    passes: s.passes,
    historyHashes: historyZobristHashes(h),
    tier: { level: 'default' }
  }, post)
  assert.equal(replies.length, 1)

  // Pre-cancelled requestId is ignored
  handleAiMessage({ type: 'cancel', requestId: 11 }, post)
  handleAiMessage({
    type: 'search',
    requestId: 11,
    board: Uint8Array.from(s.board),
    turn: s.turn,
    move: s.move,
    passes: s.passes,
    historyHashes: historyZobristHashes(h),
    tier: { level: 'default' }
  }, post)
  assert.equal(replies.length, 1)

  // Next requestId succeeds normally
  handleAiMessage({
    type: 'search',
    requestId: 12,
    board: Uint8Array.from(s.board),
    turn: s.turn,
    move: s.move,
    passes: s.passes,
    historyHashes: historyZobristHashes(h),
    tier: { level: 'default' }
  }, post)
  assert.equal(replies.length, 2)
  assert.equal(replies[1].requestId, 12)
})
