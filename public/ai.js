import {
  N, BLACK, WHITE, PASS, KOMI, adjacent, PlayoutBoard, historyZobristHashes
} from './go.js'

export const RESIGN = -2
export const TIER_IDS = ['novice', 'intermediate', 'advanced']

export const TIERS = {
  novice: {
    id: 'novice',
    name: '入门',
    maxPlayouts: 55,
    maxTimeMs: 320,
    cPuct: 1.45,
    raveEquiv: 80,
    temperature: 0.72,
    rolloutRandomProb: 0.42,
    rolloutTacticalProb: 0.35,
    priorScale: 0.55,
    checkSnapback: false,
    resignThreshold: 0.06,
    resignConsecutive: 3,
  },
  intermediate: {
    id: 'intermediate',
    name: '进阶',
    maxPlayouts: 280,
    maxTimeMs: 720,
    cPuct: 1.25,
    raveEquiv: 160,
    temperature: 0.24,
    rolloutRandomProb: 0.14,
    rolloutTacticalProb: 0.82,
    priorScale: 1.0,
    checkSnapback: true,
    resignThreshold: 0.08,
    resignConsecutive: 3,
  },
  advanced: {
    id: 'advanced',
    name: '高手',
    maxPlayouts: 1100,
    maxTimeMs: 1500,
    cPuct: 1.15,
    raveEquiv: 260,
    temperature: 0.06,
    rolloutRandomProb: 0.05,
    rolloutTacticalProb: 0.96,
    priorScale: 1.25,
    checkSnapback: true,
    resignThreshold: 0.10,
    resignConsecutive: 2,
  },
}

const BOARD_SIZE = N * N
const RESIGN_MIN_MOVE = 50
const RESIGN_MIN_PLAYOUTS = 32

// Precomputed geometry tables for 13x13
const ROW = new Int8Array(BOARD_SIZE)
const COL = new Int8Array(BOARD_SIZE)
const LINE_DIST = new Int8Array(BOARD_SIZE)
const DIAG_ADJ = Array.from({ length: BOARD_SIZE }, () => [])
const NEIGHBORS_3X3 = Array.from({ length: BOARD_SIZE }, () => [])

for (let p = 0; p < BOARD_SIZE; p++) {
  const r = (p / N) | 0
  const c = p % N
  ROW[p] = r
  COL[p] = c
  LINE_DIST[p] = Math.min(r, N - 1 - r, c, N - 1 - c)
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue
      const nr = r + dr
      const nc = c + dc
      if (nr >= 0 && nr < N && nc >= 0 && nc < N) {
        const q = nr * N + nc
        NEIGHBORS_3X3[p].push(q)
        if (dr !== 0 && dc !== 0) DIAG_ADJ[p].push(q)
      }
    }
  }
}

// Canonical 13x13 opening points:
// 4-4 star points, 3-4 komoku points, 3-3 san-san points, and tengen
export const STAR_POINTS = [
  3 * N + 3, 3 * N + 9, 9 * N + 3, 9 * N + 9, // 42, 48, 120, 126
]
export const KOMOKU_POINTS = [
  2 * N + 3, 3 * N + 2, // 29, 41
  2 * N + 9, 3 * N + 10, // 35, 49
  9 * N + 2, 10 * N + 3, // 119, 133
  9 * N + 10, 10 * N + 9, // 127, 139
]
export const OPENING_BOOK_POINTS = new Set([
  ...STAR_POINTS,
  ...KOMOKU_POINTS,
  6 * N + 6, // 84 (tengen)
])

const OPENING_BONUS = new Float32Array(BOARD_SIZE)
for (const p of STAR_POINTS) OPENING_BONUS[p] = 2.8
for (const p of KOMOKU_POINTS) OPENING_BONUS[p] = 2.35
OPENING_BONUS[6 * N + 6] = 1.4
for (const p of [2 * N + 2, 2 * N + 10, 10 * N + 2, 10 * N + 10]) OPENING_BONUS[p] = 1.15

const LINE_PRIOR = [-1.4, -0.35, 0.7, 0.85, 0.45, 0.3, 0.25]

export function normalizeTier(tier) {
  if (typeof tier === 'string' && TIERS[tier]) return TIERS[tier]
  if (tier && typeof tier === 'object') {
    const key = tier.id || tier.level
    if (typeof key === 'string' && TIERS[key]) return TIERS[key]
  }
  return TIERS.intermediate
}

// Check if point `p` is a true single-point eye for `color` on `board`.
function isTrueEye(board, p, color) {
  const adj = adjacent[p]
  for (let i = 0; i < adj.length; i++) {
    if (board[adj[i]] !== color) return false
  }
  const opp = 3 - color
  const diags = DIAG_ADJ[p]
  let enemyDiags = 0
  const maxAllowed = diags.length === 4 ? 1 : 0
  for (let i = 0; i < diags.length; i++) {
    if (board[diags[i]] === opp) {
      enemyDiags++
      if (enemyDiags > maxAllowed) return false
    }
  }
  return true
}

// Find the single remaining liberty of a 1-liberty group at `p` on `board`.
function findSingleLiberty(board, p, color, visit, mark, queue) {
  let qHead = 0, qTail = 0
  visit[p] = mark
  queue[qTail++] = p
  while (qHead < qTail) {
    const s = queue[qHead++]
    const adj = adjacent[s]
    for (let i = 0; i < adj.length; i++) {
      const n = adj[i]
      const nc = board[n]
      if (nc === 0) return n
      if (nc === color && visit[n] !== mark) {
        visit[n] = mark
        queue[qTail++] = n
      }
    }
  }
  return -1
}

// Snapback-safe capture check:
// Assumes `playout` has NOT yet applied `p`, or uses a scratch PlayoutBoard to test:
// If playing `p` captures `capCount > 0` stones, leaves the capturing group with
// `libs === 1` and `mineSize > capCount`, AND the opponent can immediately legally
// play that single liberty to recapture the capturing group, then `p` is a snapback blunder.
export function isSnapbackCapture(playout, p, turn) {
  if (playout.board[p] !== 0) return false
  if (playout.tryMove(p, turn) !== 1) return false
  const capCount = playout.lastCapCount
  const libs = playout.lastLibs
  const mineSize = playout.lastSize
  if (capCount === 0 || libs !== 1 || mineSize <= capCount) {
    playout.undoTrial()
    return false
  }
  // Find the single remaining liberty of the newly placed group
  const mark = playout._nextVisit()
  const singleLib = findSingleLiberty(playout.board, p, turn, playout.visit, mark, playout.queue)
  if (singleLib < 0) {
    playout.undoTrial()
    return false
  }
  // Save state of the first trial before testing opponent's immediate recapture
  const savedP = playout.lastP
  const savedTurn = playout.lastTurn
  const savedPrevHi = playout.lastPrevHi
  const savedPrevLo = playout.lastPrevLo
  const savedCapCount = playout.lastCapCount
  const savedCaptured = new Int32Array(savedCapCount)
  for (let i = 0; i < savedCapCount; i++) savedCaptured[i] = playout.captured[i]

  // Temporarily test opponent playing at singleLib
  const opp = 3 - turn
  const oppStatus = playout.tryMove(singleLib, opp)
  const oppRecaptured = oppStatus === 1 && playout.lastCapCount >= mineSize
  if (oppStatus === 1) {
    playout.undoTrial()
  }

  // Restore original trial
  const { board } = playout
  board[savedP] = 0
  for (let i = 0; i < savedCapCount; i++) board[savedCaptured[i]] = opp
  playout.hi = savedPrevHi
  playout.lo = savedPrevLo
  playout.lastP = savedP
  playout.lastTurn = savedTurn
  playout.lastCapCount = savedCapCount

  return oppRecaptured
}

// Fast 3x3 local shape bonus around `p` (hane, cut, connect, tiger's mouth, avoid empty triangle)
function local3x3Bonus(board, p, turn, lastMove) {
  const opp = 3 - turn
  const adj = adjacent[p]
  let ownOrth = 0, oppOrth = 0
  for (let i = 0; i < adj.length; i++) {
    const c = board[adj[i]]
    if (c === turn) ownOrth++
    else if (c === opp) oppOrth++
  }
  const diags = DIAG_ADJ[p]
  let ownDiag = 0, oppDiag = 0
  for (let i = 0; i < diags.length; i++) {
    const c = board[diags[i]]
    if (c === turn) ownDiag++
    else if (c === opp) oppDiag++
  }

  let bonus = 0
  // Hane / crosscut / contact fight patterns
  if (oppOrth >= 1 && ownDiag >= 1) bonus += 0.85 // hane / wedge
  if (oppOrth >= 2 && ownOrth === 0) bonus += 0.9 // cutting move
  if (ownOrth >= 2 && oppDiag >= 1) bonus += 0.75 // solid connection against cut
  if (ownOrth === 0 && ownDiag >= 2 && oppOrth >= 1) bonus += 0.7 // tiger's mouth
  // Slight penalty for heavy clump / empty triangle when no enemy nearby
  if (ownOrth >= 2 && ownDiag >= 1 && oppOrth === 0 && oppDiag === 0) bonus -= 0.45

  // Proximity to last move encourages local tactical response
  if (lastMove >= 0 && lastMove < BOARD_SIZE) {
    const dr = Math.abs(ROW[p] - ROW[lastMove])
    const dc = Math.abs(COL[p] - COL[lastMove])
    if (dr <= 1 && dc <= 1) bonus += 1.35
    else if (dr <= 2 && dc <= 2) bonus += 0.45
  }
  return bonus
}

// Compute legal moves and prior probabilities for a position on `playout`.
// Returns { moves: Int16Array, priors: Float32Array, count: number }
function expandCandidates(playout, turn, moveNum, passes, lastMove, cfg) {
  const { board, chainId, chainColor, chainSize, chainLibs } = playout
  playout.analyzeChains()
  const owner = playout.computeOwner()
  const opp = 3 - turn

  let stoneCount = 0
  let oppStones = 0
  for (let p = 0; p < BOARD_SIZE; p++) {
    const c = board[p]
    if (c !== 0) {
      stoneCount++
      if (c === opp) oppStones++
    }
  }
  const openingWeight = stoneCount < 16 ? Math.max(0, 1 - stoneCount / 16) : 0

  const moves = []
  const logits = []
  const scale = cfg.priorScale

  for (let p = 0; p < BOARD_SIZE; p++) {
    if (board[p] !== 0) continue
    // Avoid filling own true eye unless it's somehow needed
    if (isTrueEye(board, p, turn)) continue

    if (playout.tryMove(p, turn) !== 1) continue
    const libs = playout.lastLibs
    const mineSize = playout.lastSize
    const capCount = playout.lastCapCount
    playout.undoTrial()

    let score = LINE_PRIOR[LINE_DIST[p]]
    if (openingWeight > 0) {
      score += OPENING_BONUS[p] * openingWeight * 1.4
      // In the very first 4 moves, prefer unoccupied quadrants
      if (stoneCount < 6 && OPENING_BONUS[p] >= 2.0) {
        let localStones = 0
        const r = ROW[p], c = COL[p]
        for (let rr = Math.max(0, r - 2); rr <= Math.min(N - 1, r + 2); rr++) {
          for (let cc = Math.max(0, c - 2); cc <= Math.min(N - 1, c + 2); cc++) {
            if (board[rr * N + cc] !== 0) localStones++
          }
        }
        if (localStones === 0) score += 1.6 * openingWeight
      }
    }

    let urgent = false
    let isSnapback = false
    if (cfg.checkSnapback && capCount > 0 && libs === 1 && mineSize > capCount) {
      isSnapback = isSnapbackCapture(playout, p, turn)
    }

    const adj = adjacent[p]
    let c0 = -1, c1 = -1, c2 = -1, c3 = -1, cLen = 0
    for (let k = 0; k < adj.length; k++) {
      const id = chainId[adj[k]]
      if (id < 0 || id === c0 || id === c1 || id === c2 || id === c3) continue
      if (cLen === 0) c0 = id
      else if (cLen === 1) c1 = id
      else if (cLen === 2) c2 = id
      else c3 = id
      cLen++

      const size = chainSize[id]
      const gLibs = chainLibs[id]
      if (chainColor[id] === opp) {
        if (gLibs === 1) {
          if (isSnapback) {
            score -= (5.5 + mineSize * 1.2) * scale
          } else {
            score += (3.4 + Math.min(size, 6) * 0.55) * scale
            urgent = true
          }
        } else if (gLibs === 2 && libs > 1) {
          score += (1.35 + Math.min(size, 5) * 0.25) * scale
          urgent = true
        } else if (gLibs === 3) {
          score += 0.35 * scale
        }
      } else {
        if (gLibs === 1 && libs > 1) {
          score += (3.1 + Math.min(size, 6) * 0.5) * scale
          urgent = true
        } else if (gLibs === 2 && libs > 2) {
          score += (1.1 + Math.min(size, 5) * 0.22) * scale
          urgent = true
        }
      }
    }

    // Self-atari penalty (including snapback captures when checkSnapback is enabled)
    if (isSnapback) {
      score -= 4.0 * scale
    } else if (capCount === 0 && libs === 1) {
      score -= (3.6 + mineSize * 0.55) * scale
    } else if (libs === 2 && !urgent && stoneCount > 8) {
      score -= 0.35
    }

    // Don't play inside solidly owned own territory unless urgent
    if (!urgent && owner[p] === turn && oppStones > 0) {
      score -= 2.6
    }

    score += local3x3Bonus(board, p, turn, lastMove) * scale

    // Skip pointless late moves inside own settled area when opponent passed
    if (passes > 0 && !urgent && owner[p] === turn && moveNum > 55) continue

    moves.push(p)
    logits.push(score)
  }

  // Include PASS when no moves exist, or opponent passed, or late game
  if (moves.length === 0 || passes > 0 || moveNum >= 75) {
    moves.push(PASS)
    logits.push(passes > 0 ? 0.5 : -2.2)
  }

  // Convert logits to softmax prior probabilities
  let maxLogit = -Infinity
  for (let i = 0; i < logits.length; i++) {
    if (logits[i] > maxLogit) maxLogit = logits[i]
  }
  const priors = new Float32Array(moves.length)
  let sum = 0
  for (let i = 0; i < logits.length; i++) {
    const w = Math.exp(Math.max(-12, logits[i] - maxLogit))
    priors[i] = w
    sum += w
  }
  const invSum = sum > 0 ? 1 / sum : 1 / moves.length
  for (let i = 0; i < priors.length; i++) priors[i] *= invSum

  return {
    moves: Int16Array.from(moves),
    priors,
    count: moves.length,
  }
}

// Fast Chinese area scoring on a PlayoutBoard (returns Black - White margin)
function fastAreaMargin(playout) {
  const owner = playout.computeOwner()
  let black = 0, white = KOMI
  for (let p = 0; p < BOARD_SIZE; p++) {
    const c = owner[p]
    if (c === BLACK) black++
    else if (c === WHITE) white++
  }
  return black - white
}

// Lightweight rollout board that avoids superko set cloning and tracks empty points
class RolloutEnv {
  constructor() {
    this.playout = new PlayoutBoard()
    this.empties = new Int16Array(BOARD_SIZE)
    this.firstPlayed = new Uint8Array(BOARD_SIZE) // 0=none, 1=BLACK, 2=WHITE for RAVE
    this.koPoint = -1
  }

  copyFrom(srcPlayout) {
    this.playout.board.set(srcPlayout.board)
    this.playout.hi = srcPlayout.hi
    this.playout.lo = srcPlayout.lo
    this.playout.seen.reset(1)
    this.koPoint = -1
    this.firstPlayed.fill(0)
  }

  // Try a move during rollout (fast simple-ko check instead of full superko hash table)
  playRolloutMove(p, turn) {
    if (p === this.koPoint) return false
    const pb = this.playout
    const { board, visit, libVisit, queue, captured } = pb
    if (board[p] !== 0) return false
    const opp = 3 - turn
    board[p] = turn
    let capCount = 0

    const pAdj = adjacent[p]
    for (let k = 0; k < pAdj.length; k++) {
      const n = pAdj[k]
      if (board[n] !== opp) continue
      const enemyMark = pb._nextVisit()
      let qHead = 0, qTail = 0, hasLib = false
      visit[n] = enemyMark
      queue[qTail++] = n
      while (qHead < qTail) {
        const s = queue[qHead++]
        const adj = adjacent[s]
        for (let j = 0; j < adj.length; j++) {
          const m = adj[j]
          const mc = board[m]
          if (mc === 0) { hasLib = true; break }
          if (mc === opp && visit[m] !== enemyMark) {
            visit[m] = enemyMark
            queue[qTail++] = m
          }
        }
        if (hasLib) break
      }
      if (!hasLib) {
        for (let i = 0; i < qTail; i++) {
          const s = queue[i]
          board[s] = 0
          captured[capCount++] = s
        }
      }
    }

    // Check own liberties (only need to know if 0, 1, or >=2)
    const ownMark = pb._nextVisit()
    const lMark = pb._nextLib()
    let qHead = 0, qTail = 0, libs = 0
    visit[p] = ownMark
    queue[qTail++] = p
    while (qHead < qTail) {
      const s = queue[qHead++]
      const adj = adjacent[s]
      for (let j = 0; j < adj.length; j++) {
        const m = adj[j]
        const mc = board[m]
        if (mc === 0) {
          if (libVisit[m] !== lMark) {
            libVisit[m] = lMark
            libs++
            if (libs >= 2 && capCount !== 1) break
          }
        } else if (mc === turn && visit[m] !== ownMark) {
          visit[m] = ownMark
          queue[qTail++] = m
        }
      }
      if (libs >= 2 && capCount !== 1) break
    }

    if (libs === 0) {
      board[p] = 0
      for (let i = 0; i < capCount; i++) board[captured[i]] = opp
      return false
    }

    // Simple ko: captured exactly 1 stone, placed single stone with 1 liberty
    this.koPoint = (capCount === 1 && qTail === 1 && libs === 1) ? captured[0] : -1
    pb.lastCapCount = capCount
    pb.lastLibs = libs
    pb.lastSize = qTail
    return true
  }

  // Check if playing `p` is a self-atari of 2+ stones (without capturing)
  isBadSelfAtari(p, turn) {
    const board = this.playout.board
    const adj = adjacent[p]
    let freeLibs = 0
    const opp = 3 - turn
    for (let i = 0; i < adj.length; i++) {
      const n = adj[i]
      if (board[n] === 0) {
        freeLibs++
        if (freeLibs >= 2) return false
      } else if (board[n] === opp) {
        // Might be a capture; let playRolloutMove handle it
        return false
      }
    }
    return freeLibs === 0
  }

  // Pick a fast tactical reply in the 3x3 neighborhood of `lastMove`
  pickLocalReply(turn, lastMove, random) {
    if (lastMove < 0 || lastMove >= BOARD_SIZE) return PASS
    const board = this.playout.board
    const opp = 3 - turn
    const nb = NEIGHBORS_3X3[lastMove]
    let bestP = PASS
    let bestScore = -1
    for (let i = 0; i < nb.length; i++) {
      const p = nb[i]
      if (board[p] !== 0 || p === this.koPoint || isTrueEye(board, p, turn)) continue
      const adj = adjacent[p]
      let score = 0
      for (let k = 0; k < adj.length; k++) {
        const n = adj[k]
        const c = board[n]
        if (c === opp) score += 2
        else if (c === turn) score += 1
      }
      if (score > 0) {
        score += random() * 1.5
        if (score > bestScore) {
          bestScore = score
          bestP = p
        }
      }
    }
    if (bestP !== PASS && !this.isBadSelfAtari(bestP, turn)) {
      if (this.playRolloutMove(bestP, turn)) return bestP
    }
    return PASS
  }

  simulate(srcPlayout, startTurn, startMove, lastMove, cfg, random) {
    this.copyFrom(srcPlayout)
    const pb = this.playout
    const board = pb.board
    const empties = this.empties
    const firstPlayed = this.firstPlayed

    let turn = startTurn
    let passes = 0
    let prevMove = lastMove
    const maxPlies = Math.min(170, Math.max(70, BOARD_SIZE - startMove + 45))

    for (let ply = 0; ply < maxPlies && passes < 2; ply++) {
      let played = PASS

      // 1. Tactical 3x3 local response around last move
      if (prevMove >= 0 && random() < cfg.rolloutTacticalProb) {
        played = this.pickLocalReply(turn, prevMove, random)
      }

      // 2. Random legal non-eye move from empty points
      if (played === PASS) {
        let emptyCount = 0
        for (let p = 0; p < BOARD_SIZE; p++) {
          if (board[p] === 0) empties[emptyCount++] = p
        }
        // Sample without replacement
        let remaining = emptyCount
        let tries = 0
        const maxTries = Math.min(remaining, 28)
        while (remaining > 0 && tries < maxTries) {
          const idx = (random() * remaining) | 0
          const p = empties[idx]
          empties[idx] = empties[--remaining]
          tries++

          if (p === this.koPoint || isTrueEye(board, p, turn)) continue
          if (random() >= cfg.rolloutRandomProb && this.isBadSelfAtari(p, turn)) continue
          if (this.playRolloutMove(p, turn)) {
            played = p
            break
          }
        }
      }

      if (played === PASS) {
        passes++
        this.koPoint = -1
      } else {
        passes = 0
        if (firstPlayed[played] === 0) firstPlayed[played] = turn
      }
      prevMove = played
      turn = 3 - turn
    }

    const margin = fastAreaMargin(pb)
    return margin > 0 ? BLACK : WHITE
  }
}

class MctsNode {
  constructor(move, turnToPlay, prior) {
    this.move = move             // move that led to this node (PASS for root or pass)
    this.turn = turnToPlay       // color to play FROM this node
    this.prior = prior
    this.visits = 0
    this.wins = 0                // wins for the player who MADE `this.move` (i.e., 3 - this.turn)
    this.raveVisits = 0
    this.raveWins = 0
    this.expanded = false
    this.children = null
  }
}

function selectChild(node, cPuct, raveEquiv) {
  const children = node.children
  const sqrtN = Math.sqrt(node.visits + 1)
  let best = children[0]
  let bestVal = -Infinity

  for (let i = 0; i < children.length; i++) {
    const ch = children[i]
    const n = ch.visits
    const q = n > 0 ? ch.wins / n : 0.5

    let value = q
    if (raveEquiv > 0 && ch.raveVisits > 0) {
      const raveQ = ch.raveWins / ch.raveVisits
      const beta = ch.raveVisits / (n + ch.raveVisits + (n * ch.raveVisits) / raveEquiv)
      value = (1 - beta) * q + beta * raveQ
    }

    const u = cPuct * ch.prior * sqrtN / (1 + n)
    const score = value + u
    if (score > bestVal) {
      bestVal = score
      best = ch
    }
  }
  return best
}

function expandNode(node, playout, moveNum, passes, lastMove, cfg) {
  const { moves, priors, count } = expandCandidates(playout, node.turn, moveNum, passes, lastMove, cfg)
  const nextTurn = 3 - node.turn
  const children = new Array(count)
  for (let i = 0; i < count; i++) {
    children[i] = new MctsNode(moves[i], nextTurn, priors[i])
  }
  node.children = children
  node.expanded = true
}

// Reusable scratch buffers to keep allocations minimal
const sharedRootPlayout = new PlayoutBoard()
const sharedTreePlayout = new PlayoutBoard()
const sharedRollout = new RolloutEnv()

function copyPlayoutState(dst, src) {
  dst.board.set(src.board)
  dst.hi = src.hi
  dst.lo = src.lo
  // Copy seen ZobristSet contents
  dst.seen.reset(src.seen.size + 64)
  const { cap, stamp, hi, lo, gen } = src.seen
  for (let i = 0; i < cap; i++) {
    if (stamp[i] === gen) dst.seen.add(hi[i], lo[i])
  }
}

export function chooseAiMove(input, random = Math.random) {
  const t0 = performance.now()
  let board, turn, moveNum, passes, lastMove, historyHashes, tierInput, lowWinRateStreak, maxPlayoutsOverride, maxTimeMsOverride

  if (Array.isArray(input)) {
    const state = input.at(-1)
    board = state.board
    turn = state.turn
    moveNum = state.move ?? 0
    passes = state.passes ?? 0
    lastMove = state.last ?? PASS
    historyHashes = historyZobristHashes(input)
    tierInput = 'intermediate'
    lowWinRateStreak = 0
  } else {
    if (Array.isArray(input.history)) {
      const state = input.history.at(-1)
      board = state.board
      turn = state.turn
      moveNum = state.move ?? 0
      passes = state.passes ?? 0
      lastMove = state.last ?? PASS
      historyHashes = historyZobristHashes(input.history)
    } else {
      board = input.board
      turn = input.turn
      moveNum = input.move ?? 0
      passes = input.passes ?? 0
      lastMove = input.last ?? PASS
      historyHashes = input.historyHashes
    }
    tierInput = input.tier
    lowWinRateStreak = Number.isInteger(input.lowWinRateStreak) && input.lowWinRateStreak > 0 ? input.lowWinRateStreak : 0
    maxPlayoutsOverride = input.maxPlayouts
    maxTimeMsOverride = input.maxTimeMs
  }

  const cfg = normalizeTier(tierInput)
  const maxPlayouts = Number.isInteger(maxPlayoutsOverride) && maxPlayoutsOverride > 0 ? maxPlayoutsOverride : cfg.maxPlayouts
  const maxTimeMs = Number.isFinite(maxTimeMsOverride) && maxTimeMsOverride > 0 ? maxTimeMsOverride : cfg.maxTimeMs

  sharedRootPlayout.loadCompact(board, historyHashes)

  // Build and expand root node
  const root = new MctsNode(PASS, turn, 1)
  expandNode(root, sharedRootPlayout, moveNum, passes, lastMove, cfg)

  // If only PASS is available, return PASS immediately
  if (root.children.length === 1 && root.children[0].move === PASS) {
    return {
      move: PASS,
      winRate: 0.5,
      visits: 0,
      playouts: 0,
      resign: false,
      lowWinRateStreak: 0,
      elapsedMs: performance.now() - t0,
    }
  }

  // Fast opening book shortcut on empty board (move 0):
  // Ensure clean star-point / 3-4 opening without wasting 1500ms on symmetric empty board
  let stoneCount = 0
  for (let p = 0; p < BOARD_SIZE; p++) if (board[p] !== 0) stoneCount++
  if (stoneCount === 0) {
    const openingPool = cfg.id === 'novice'
      ? [...STAR_POINTS, ...KOMOKU_POINTS, 6 * N + 6]
      : [...STAR_POINTS, ...KOMOKU_POINTS]
    const chosen = openingPool[Math.floor(random() * openingPool.length)]
    return {
      move: chosen,
      winRate: 0.52,
      visits: 1,
      playouts: 1,
      resign: false,
      lowWinRateStreak: 0,
      elapsedMs: performance.now() - t0,
    }
  }

  // Main MCTS loop
  const path = []
  let playouts = 0
  const deadline = t0 + maxTimeMs

  while (playouts < maxPlayouts) {
    if ((playouts & 7) === 0 && playouts > 0 && performance.now() >= deadline) break

    copyPlayoutState(sharedTreePlayout, sharedRootPlayout)
    path.length = 0
    let node = root
    path.push(node)

    let curMoveNum = moveNum
    let curPasses = passes
    let curLast = lastMove

    // 1. Selection
    while (node.expanded && node.children && node.children.length > 0 && curPasses < 2) {
      const child = selectChild(node, cfg.cPuct, cfg.raveEquiv)
      if (child.move === PASS) {
        curPasses++
        curLast = PASS
      } else {
        const status = sharedTreePlayout.tryMove(child.move, node.turn)
        if (status !== 1) {
          // Illegal due to superko along this branch; mark prior 0 and break
          child.prior = 0
          child.visits++
          break
        }
        sharedTreePlayout.seen.add(sharedTreePlayout.hi, sharedTreePlayout.lo)
        curPasses = 0
        curLast = child.move
      }
      curMoveNum++
      node = child
      path.push(node)
      if (node.visits === 0) break
    }

    // 2. Expansion
    if (!node.expanded && curPasses < 2 && node.visits >= 2) {
      expandNode(node, sharedTreePlayout, curMoveNum, curPasses, curLast, cfg)
      if (node.children.length > 0) {
        const child = selectChild(node, cfg.cPuct, cfg.raveEquiv)
        if (child.move === PASS) {
          curPasses++
          curLast = PASS
        } else if (sharedTreePlayout.tryMove(child.move, node.turn) === 1) {
          sharedTreePlayout.seen.add(sharedTreePlayout.hi, sharedTreePlayout.lo)
          curPasses = 0
          curLast = child.move
        }
        curMoveNum++
        node = child
        path.push(node)
      }
    }

    // 3. Simulation (Rollout)
    let winner
    if (curPasses >= 2) {
      winner = fastAreaMargin(sharedTreePlayout) > 0 ? BLACK : WHITE
    } else {
      winner = sharedRollout.simulate(sharedTreePlayout, node.turn, curMoveNum, curLast, cfg, random)
    }

    // 4. Backpropagation (UCT + RAVE)
    const firstPlayed = sharedRollout.firstPlayed
    for (let i = path.length - 1; i >= 0; i--) {
      const n = path[i]
      n.visits++
      // `n.wins` tracks wins for the player who played `n.move` (which is 3 - n.turn)
      if (winner === 3 - n.turn) n.wins++

      // Update RAVE stats on sibling children of `n`
      if (cfg.raveEquiv > 0 && n.children) {
        const moveColor = n.turn
        const raveWin = winner === moveColor ? 1 : 0
        const chList = n.children
        for (let j = 0; j < chList.length; j++) {
          const ch = chList[j]
          if (ch.move >= 0 && firstPlayed[ch.move] === moveColor) {
            ch.raveVisits++
            ch.raveWins += raveWin
          }
        }
      }
    }

    playouts++
  }

  // Root move selection with tier-calibrated temperature
  const children = root.children
  let bestChild = children[0]
  for (let i = 1; i < children.length; i++) {
    if (children[i].visits > bestChild.visits) bestChild = children[i]
  }

  let selected = bestChild
  if (cfg.temperature > 0.08 && playouts >= 8) {
    // Temperature-scaled sampling over top visited children (never picking snapback blunders on intermediate/advanced)
    const invTemp = 1 / cfg.temperature
    let maxV = 0
    for (let i = 0; i < children.length; i++) {
      if (children[i].visits > maxV) maxV = children[i].visits
    }
    const minVisits = Math.max(1, Math.floor(maxV * 0.2))
    const weights = new Float64Array(children.length)
    let wSum = 0
    for (let i = 0; i < children.length; i++) {
      const ch = children[i]
      if (ch.visits < minVisits) continue
      // Don't sample moves with significantly worse win rate than best
      const bestWR = bestChild.visits > 0 ? bestChild.wins / bestChild.visits : 0.5
      const chWR = ch.visits > 0 ? ch.wins / ch.visits : 0.5
      if (cfg.checkSnapback && chWR < bestWR - 0.12) continue
      const w = Math.pow(ch.visits / maxV, invTemp)
      weights[i] = w
      wSum += w
    }
    if (wSum > 0) {
      let r = random() * wSum
      for (let i = 0; i < children.length; i++) {
        r -= weights[i]
        if (r <= 0) {
          selected = children[i]
          break
        }
      }
    }
  }

  // Final snapback guard for Intermediate and Advanced:
  // If selected move is a snapback capture blunder, pick the highest-visited non-snapback move
  if (cfg.checkSnapback && selected.move >= 0 && isSnapbackCapture(sharedRootPlayout, selected.move, turn)) {
    let fallback = null
    for (let i = 0; i < children.length; i++) {
      const ch = children[i]
      if (ch.move === selected.move) continue
      if (ch.move >= 0 && isSnapbackCapture(sharedRootPlayout, ch.move, turn)) continue
      if (!fallback || ch.visits > fallback.visits || (ch.visits === fallback.visits && ch.prior > fallback.prior)) {
        fallback = ch
      }
    }
    if (fallback) selected = fallback
  }

  // Estimate AI win rate from best child (or root average)
  const winRate = bestChild.visits > 0
    ? bestChild.wins / bestChild.visits
    : 0.5

  // Calibrated resignation check: after move 50, consecutive turns below tier threshold
  let nextStreak = 0
  let resign = false
  if (moveNum >= RESIGN_MIN_MOVE && playouts >= RESIGN_MIN_PLAYOUTS && winRate < cfg.resignThreshold) {
    nextStreak = lowWinRateStreak + 1
    if (nextStreak >= cfg.resignConsecutive) {
      resign = true
    }
  }

  return {
    move: resign ? RESIGN : selected.move,
    winRate,
    visits: selected.visits,
    playouts,
    resign,
    lowWinRateStreak: nextStreak,
    elapsedMs: performance.now() - t0,
  }
}
