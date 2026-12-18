import test from 'node:test'
import assert from 'node:assert/strict'
import {
  start, play, score, verdict, PlayoutBoard, BLACK, WHITE, PASS, N
} from '../public/go.js'
import {
  chooseAiMove, isSnapbackCapture, TIERS, TIER_IDS, RESIGN, OPENING_BOOK_POINTS
} from '../public/ai.js'

function makeRng(seed) {
  let s = seed >>> 0
  return () => ((s = (Math.imul(1664525, s) + 1013904223) >>> 0) / 4294967296)
}

function setup(black, white, turn = BLACK, move = 0) {
  const s = start()
  s.turn = turn
  s.move = move
  for (const p of black) s.board[p] = BLACK
  for (const p of white) s.board[p] = WHITE
  return s
}

test('verdict supports White perspective while keeping default Black perspective unchanged', () => {
  assert.deepEqual(verdict([0, 87, 80.5]), { glyph: '赢', result: '黑胜 6.5 目' })
  assert.deepEqual(verdict([0, 87, 80.5], WHITE), { glyph: '输', result: '黑胜 6.5 目' })
  assert.deepEqual(verdict([0, 78, 78.5], WHITE), { glyph: '赢', result: '白胜 0.5 目' })
  assert.deepEqual(verdict([0, 76, 76], WHITE), { glyph: '和', result: '和棋' })
})

test('Empty-board AI opening places stones on canonical star or 3-4 points', () => {
  const empty = start()
  for (const tier of TIER_IDS) {
    for (let seed = 1; seed <= 12; seed++) {
      const res = chooseAiMove({ history: [empty], tier }, makeRng(seed * 97))
      assert.equal(res.resign, false)
      assert.ok(OPENING_BOOK_POINTS.has(res.move), `tier=${tier} seed=${seed} opened at non-book point ${res.move}`)
    }
  }
})

test('Intermediate and Advanced reject the 3-stone corner snapback trap 100% of the time', () => {
  // Corner snapback: Black(0) is in atari at B13(1); capturing it connects White(1,13,14)
  // into a 3-stone group with only 1 liberty at A13(0) where Black immediately recaptures all 3.
  const snap = setup([0, 2, 15, 26, 27], [13, 14], WHITE, 12)
  const pb = new PlayoutBoard()
  pb.loadHistory([snap])
  assert.equal(isSnapbackCapture(pb, 1, WHITE), true, 'isSnapbackCapture must detect the 3-stone corner snapback')

  for (const tier of ['intermediate', 'advanced']) {
    for (let i = 0; i < 12; i++) {
      const res = chooseAiMove({ history: [snap], tier }, makeRng(500 + i))
      assert.notEqual(res.move, 1, `${tier} fell into 3-stone corner snapback on seed ${500 + i}`)
      assert.ok(!play(snap, res.move, [snap]).error)
    }
  }
})

test('All three tiers respect bounded latency caps and return legal moves', () => {
  const diag = start(true)
  const caps = { novice: 400, intermediate: 900, advanced: 1800 }
  for (const tier of TIER_IDS) {
    const res = chooseAiMove({ history: [diag], tier }, makeRng(2026))
    assert.ok(res.elapsedMs < caps[tier], `${tier} exceeded latency cap: ${res.elapsedMs.toFixed(1)}ms >= ${caps[tier]}ms`)
    assert.equal(res.resign, false)
    assert.ok(res.move === PASS || (res.move >= 0 && res.move < N * N))
    assert.ok(!play(diag, res.move, [diag]).error)
  }
})

test('Calibrated resignation only triggers after move 50 across consecutive low win-rate turns', () => {
  // Construct a heavily losing position for White (Black dominates almost the entire board)
  const lost = start()
  lost.turn = WHITE
  for (let p = 0; p < N * N; p++) {
    const r = (p / N) | 0, c = p % N
    if (r < 10 && (r + c) % 2 === 0) lost.board[p] = BLACK
  }
  lost.board[168] = WHITE
  lost.board[167] = WHITE

  // Before move 50: must NOT resign even with prior streak
  lost.move = 45
  const early = chooseAiMove({ history: [lost], tier: 'advanced', lowWinRateStreak: 5 }, makeRng(7))
  assert.equal(early.resign, false, 'AI must not resign before move 50')
  assert.equal(early.lowWinRateStreak, 0)

  // At/after move 50: builds streak then resigns cleanly once consecutive threshold is reached
  lost.move = 60
  const turn1 = chooseAiMove({ history: [lost], tier: 'advanced', lowWinRateStreak: 0 }, makeRng(8))
  assert.ok(turn1.winRate < TIERS.advanced.resignThreshold, `expected low winRate, got ${turn1.winRate}`)
  assert.equal(turn1.resign, false, 'should not resign on first low-winrate turn')
  assert.equal(turn1.lowWinRateStreak, 1)

  const turn2 = chooseAiMove({ history: [lost], tier: 'advanced', lowWinRateStreak: turn1.lowWinRateStreak }, makeRng(9))
  assert.equal(turn2.resign, true, 'advanced should resign after 2 consecutive low-winrate turns')
  assert.equal(turn2.move, RESIGN)
  assert.equal(turn2.lowWinRateStreak, 2)

  // Winning position resets lowWinRateStreak to 0
  lost.turn = BLACK
  const winning = chooseAiMove({ history: [lost], tier: 'advanced', lowWinRateStreak: 1 }, makeRng(10))
  assert.equal(winning.resign, false)
  assert.equal(winning.lowWinRateStreak, 0)
})

test('Seeded self-play calibration confirms monotonic tier separation (Novice < Intermediate < Advanced) and <160 mean plies', () => {
  // Proportionally scaled playouts (>=32 so resignation is active) preserve tier ratios while keeping unit test fast
  const playoutMap = { novice: 36, intermediate: 120, advanced: 340 }

  function playMatch(blackTier, whiteTier, seed) {
    const rng = makeRng(seed)
    const h = [start()]
    const streaks = { [BLACK]: 0, [WHITE]: 0 }
    let resigned = 0
    while (h.length < 220 && h.at(-1).passes < 2) {
      const s = h.at(-1)
      const tier = s.turn === BLACK ? blackTier : whiteTier
      const res = chooseAiMove({
        history: h,
        tier,
        lowWinRateStreak: streaks[s.turn],
        maxPlayouts: playoutMap[tier],
      }, rng)
      streaks[s.turn] = res.lowWinRateStreak
      if (res.resign || res.move === RESIGN) {
        resigned = s.turn
        break
      }
      const next = play(s, res.move, h)
      assert.ok(!next.error, `illegal move ${res.move}: ${next.error}`)
      h.push(next)
    }
    const plies = h.length - 1
    if (resigned) return { winner: 3 - resigned, plies }
    const { total } = score(h.at(-1).board)
    return { winner: total[BLACK] > total[WHITE] ? BLACK : WHITE, plies }
  }

  for (const [stronger, weaker] of [['intermediate', 'novice'], ['advanced', 'intermediate']]) {
    let wins = 0, total = 0, totalPlies = 0
    for (const seed of [17, 29, 43]) {
      const r1 = playMatch(stronger, weaker, seed)
      total++; totalPlies += r1.plies
      if (r1.winner === BLACK) wins++

      const r2 = playMatch(weaker, stronger, seed + 500)
      total++; totalPlies += r2.plies
      if (r2.winner === WHITE) wins++
    }
    const winRate = wins / total
    const meanPlies = totalPlies / total
    assert.ok(winRate > 0.5, `expected ${stronger} to beat ${weaker}, got ${wins}/${total}`)
    assert.ok(meanPlies < 160, `expected mean plies < 160 for ${stronger} vs ${weaker}, got ${meanPlies.toFixed(1)}`)
  }
})
