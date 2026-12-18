export const N = 13, BLACK = 1, WHITE = 2, PASS = -1, KOMI = 6.5
export const points = Array.from({length:N*N}, (_, i) => i)
export const adjacent = points.map(i => [
  i>=N && i-N, i<N*(N-1) && i+N, i%N>0 && i-1, i%N<N-1 && i+1
].filter(v => v !== false))
const shapeNeighbors = points.map(p => points.filter(n => {
  const d = (p%N - n%N)**2 + (Math.floor(p/N) - Math.floor(n/N))**2
  return d===2 || d===4 || d===5
}))
export const boardKey = board => board.join('')
export function boardKeys(history) {
  const seen = new Set()
  for (const s of history) seen.add(boardKey(s.board))
  return seen
}
export const coord = p => p===PASS ? '停一手' : 'ABCDEFGHJKLMN'[p%N]+(N-Math.floor(p/N))

// The supplied scene is a starting diagram, with its own move and capture counters.
export function start(diagram = false) {
  const board = points.map(() => 0)
  if (diagram) [
    '.............',
    '..O....X.X...',
    '.....OX.X....',
    '.O....O..X...',
    '.......O...X.',
    '.X.O....O.X..',
    '.....O...O...',
    '..OX.......O.',
    '..O.O....X...',
    '.O.OX..O.....',
    '...OOX.....X.',
    '..O.O....X...',
    '.............'
  ].forEach((row,r) => [...row].forEach((v,c)=> board[r*N+c]='.XO'.indexOf(v)))
  return {board, turn:BLACK, move:diagram?84:0, taken:diagram?[0,12,8]:[0,0,0], passes:0,
    clocks: diagram?[0,522,675]:[0,0,0], last:null, removed:[], diagram}
}

export function group(board, p) {
  const stones = new Set([p]), air = new Set()
  for (const s of stones) for (const n of adjacent[s]) {
    if (!board[n]) air.add(n)
    else if (board[n]===board[p]) stones.add(n)
  }
  return {stones,air}
}

export function groups(board) {
  const seen = new Set(), list = []
  for (const p of points) if (board[p] && !seen.has(p)) {
    const g=group(board,p)
    g.stones.forEach(i=>seen.add(i))
    list.push({...g,color:board[p]})
  }
  return list
}

export function play(state,p,history,seen) {
  const {turn,board}=state
  const next={...state, turn:3-turn, move:state.move+1, last:p, removed:[], clocks:[...state.clocks]}
  if (p===PASS) return {...next,passes:state.passes+1}
  if (board[p]!==0) return {error:'此处已有棋子'}
  const grid=board.slice()
  grid[p]=turn
  for (const n of adjacent[p]) if (grid[n]===3-turn) {
    const g=group(grid,n)
    if (!g.air.size) for (const s of g.stones) {
      grid[s]=0
      next.removed.push(s)
    }
  }
  if (!group(grid,p).air.size) return {error:'此处无气，禁入'}
  if (seen ? seen.has(boardKey(grid)) : history.some(s=>s.board.every((v,i)=>grid[i]===v))) return {error:'打劫，不能还原先前局面',ko:true}
  const taken=state.taken.slice()
  taken[turn]+=next.removed.length
  return {...next,board:grid,taken,passes:0}
}

export function* emptyRegions(board) {
  const seen=new Set()
  for (const p of points) if (!board[p] && !seen.has(p)) {
    const area=new Set([p]), border=new Set()
    for (const q of area) {
      seen.add(q)
      for (const n of adjacent[q]) {
        if (board[n]) border.add(board[n])
        else area.add(n)
      }
    }
    yield {area,color:border.size===1?[...border][0]:0}
  }
}

// A sufficient condition for a settled board. Each chain has two separate
// regions where every point is its liberty. No open dame, ko or room to live
// inside a larger territory is allowed to end play without both passes.
export function settled(board) {
  const eyes=[]
  for(const {area,color} of emptyRegions(board)) {
    if(!color || area.size>2) return false
    eyes.push([...area])
  }
  return eyes.length>=2 && groups(board).every(g=>
    eyes.filter(eye=>eye.every(p=>g.air.has(p))).length>=2)
}

// Chinese area scoring. Neutral empty regions have more than one boundary colour or none.
export function score(board,dead=new Set()) {
  const owner=board.map((v,i)=>dead.has(i)?0:v)
  for(const {area,color} of emptyRegions(owner))
    for(const p of area) owner[p]=color
  const total=[0,0,KOMI]
  for (const c of owner) total[c]++
  return {owner,total}
}

const BOARD_SIZE = N * N
const ZOBRIST_HI = new Uint32Array(BOARD_SIZE * 2)
const ZOBRIST_LO = new Uint32Array(BOARD_SIZE * 2)
{
  let z = 0x9e3779b97f4a7c15n
  const mask64 = 0xffffffffffffffffn
  for (let i = 0; i < BOARD_SIZE * 2; i++) {
    z = (z + 0x9e3779b97f4a7c15n) & mask64
    let x = z
    x = ((x ^ (x >> 30n)) * 0xbf58476d1ce4e5b9n) & mask64
    x = ((x ^ (x >> 27n)) * 0x94d049bb133111ebn) & mask64
    x = x ^ (x >> 31n)
    ZOBRIST_HI[i] = Number((x >> 32n) & 0xffffffffn)
    ZOBRIST_LO[i] = Number(x & 0xffffffffn)
  }
}

const EDGE_BONUS = [-2.2, -.45, 1.3, 1.5, .7, .55, .45]
const EDGE_BONUS_BY_POINT = new Float64Array(BOARD_SIZE)
for (let p = 0; p < BOARD_SIZE; p++) {
  const r = (p / N) | 0, c = p % N
  EDGE_BONUS_BY_POINT[p] = EDGE_BONUS[Math.min(c, N - 1 - c, r, N - 1 - r)]
}

class ZobristSet {
  constructor(cap = 512) {
    this._alloc(cap)
  }
  _alloc(cap) {
    this.cap = cap
    this.mask = cap - 1
    this.hi = new Uint32Array(cap)
    this.lo = new Uint32Array(cap)
    this.stamp = new Int32Array(cap)
    this.gen = 1
    this.size = 0
  }
  reset(expectedCount) {
    const needed = Math.max(512, 1 << (32 - Math.clz32(Math.max(1, expectedCount * 2))))
    if (needed > this.cap) {
      this._alloc(needed)
    } else {
      this.gen++
      if (this.gen >= 0x7fffffff) {
        this.stamp.fill(0)
        this.gen = 1
      }
      this.size = 0
    }
  }
  add(hi, lo) {
    hi >>>= 0
    lo >>>= 0
    const { mask, stamp, hi: thi, lo: tlo, gen } = this
    let idx = (lo ^ (hi >>> 16)) & mask
    while (stamp[idx] === gen) {
      if (thi[idx] === hi && tlo[idx] === lo) return
      idx = (idx + 1) & mask
    }
    stamp[idx] = gen
    thi[idx] = hi
    tlo[idx] = lo
    this.size++
  }
  has(hi, lo) {
    hi >>>= 0
    lo >>>= 0
    const { mask, stamp, hi: thi, lo: tlo, gen } = this
    let idx = (lo ^ (hi >>> 16)) & mask
    while (stamp[idx] === gen) {
      if (thi[idx] === hi && tlo[idx] === lo) return true
      idx = (idx + 1) & mask
    }
    return false
  }
}

export function zobristHash(board) {
  let hi = 0, lo = 0
  for (let p = 0; p < BOARD_SIZE; p++) {
    const c = board[p]
    if (c) {
      const idx = (c - 1) * BOARD_SIZE + p
      hi ^= ZOBRIST_HI[idx]
      lo ^= ZOBRIST_LO[idx]
    }
  }
  return (BigInt(hi >>> 0) << 32n) | BigInt(lo >>> 0)
}

export function historyZobristHashes(history) {
  const out = new BigUint64Array(history.length)
  for (let i = 0; i < history.length; i++) {
    out[i] = zobristHash(history[i].board)
  }
  return out
}

export class PlayoutBoard {
  constructor() {
    this.board = new Uint8Array(BOARD_SIZE)
    this.visit = new Int32Array(BOARD_SIZE)
    this.visitMark = 0
    this.libVisit = new Int32Array(BOARD_SIZE)
    this.libMark = 0
    this.queue = new Int32Array(BOARD_SIZE)
    this.captured = new Int32Array(BOARD_SIZE)
    this.chainId = new Int32Array(BOARD_SIZE)
    this.chainColor = new Uint8Array(BOARD_SIZE)
    this.chainSize = new Int32Array(BOARD_SIZE)
    this.chainLibs = new Int32Array(BOARD_SIZE)
    this.owner = new Uint8Array(BOARD_SIZE)
    this.seen = new ZobristSet()
    this.hi = 0
    this.lo = 0
    this.lastP = PASS
    this.lastTurn = 0
    this.lastPrevHi = 0
    this.lastPrevLo = 0
    this.lastCapCount = 0
    this.lastLibs = 0
    this.lastSize = 0
  }

  _nextVisit() {
    this.visitMark++
    if (this.visitMark >= 0x7fffffff) {
      this.visit.fill(0)
      this.visitMark = 1
    }
    return this.visitMark
  }

  _nextLib() {
    this.libMark++
    if (this.libMark >= 0x7fffffff) {
      this.libVisit.fill(0)
      this.libMark = 1
    }
    return this.libMark
  }

  loadBoard(srcBoard) {
    const b = this.board
    let hi = 0, lo = 0
    for (let p = 0; p < BOARD_SIZE; p++) {
      const c = srcBoard[p] | 0
      b[p] = c
      if (c) {
        const idx = (c - 1) * BOARD_SIZE + p
        hi ^= ZOBRIST_HI[idx]
        lo ^= ZOBRIST_LO[idx]
      }
    }
    this.hi = hi >>> 0
    this.lo = lo >>> 0
  }

  loadHistory(history) {
    const len = history.length
    this.seen.reset(len)
    for (let i = 0; i < len; i++) {
      const sb = history[i].board
      let hi = 0, lo = 0
      for (let p = 0; p < BOARD_SIZE; p++) {
        const c = sb[p]
        if (c) {
          const idx = (c - 1) * BOARD_SIZE + p
          hi ^= ZOBRIST_HI[idx]
          lo ^= ZOBRIST_LO[idx]
        }
      }
      this.seen.add(hi >>> 0, lo >>> 0)
    }
    this.loadBoard(history[len - 1].board)
  }

  loadCompact(srcBoard, historyHashes) {
    this.loadBoard(srcBoard)
    const len = historyHashes ? historyHashes.length : 0
    this.seen.reset(len + 1)
    if (historyHashes) {
      for (let i = 0; i < len; i++) {
        const h = historyHashes[i]
        this.seen.add(Number((h >> 32n) & 0xffffffffn), Number(h & 0xffffffffn))
      }
    } else {
      this.seen.add(this.hi, this.lo)
    }
  }

  analyzeChains() {
    const { board, visit, libVisit, queue, chainId, chainColor, chainSize, chainLibs } = this
    const vMark = this._nextVisit()
    let count = 0
    for (let p = 0; p < BOARD_SIZE; p++) {
      const c = board[p]
      if (!c) {
        chainId[p] = -1
        continue
      }
      if (visit[p] === vMark) continue
      const id = count++
      const lMark = this._nextLib()
      let qHead = 0, qTail = 0, libs = 0
      visit[p] = vMark
      queue[qTail++] = p
      while (qHead < qTail) {
        const s = queue[qHead++]
        chainId[s] = id
        const adj = adjacent[s]
        for (let k = 0; k < adj.length; k++) {
          const n = adj[k]
          const nc = board[n]
          if (nc === 0) {
            if (libVisit[n] !== lMark) {
              libVisit[n] = lMark
              libs++
            }
          } else if (nc === c && visit[n] !== vMark) {
            visit[n] = vMark
            queue[qTail++] = n
          }
        }
      }
      chainColor[id] = c
      chainSize[id] = qTail
      chainLibs[id] = libs
    }
    return count
  }

  computeOwner() {
    const { board, owner, visit, queue } = this
    owner.set(board)
    const vMark = this._nextVisit()
    for (let p = 0; p < BOARD_SIZE; p++) {
      if (owner[p] !== 0 || visit[p] === vMark) continue
      let qHead = 0, qTail = 0, border = 0
      visit[p] = vMark
      queue[qTail++] = p
      while (qHead < qTail) {
        const s = queue[qHead++]
        const adj = adjacent[s]
        for (let k = 0; k < adj.length; k++) {
          const n = adj[k]
          const nc = board[n]
          if (nc !== 0) {
            border |= nc
          } else if (visit[n] !== vMark) {
            visit[n] = vMark
            queue[qTail++] = n
          }
        }
      }
      const fill = border === BLACK ? BLACK : border === WHITE ? WHITE : 0
      if (fill !== 0) {
        for (let i = 0; i < qTail; i++) owner[queue[i]] = fill
      }
    }
    return owner
  }

  // Returns: 1 = legal (leaves trial applied; call undoTrial()), 0 = occupied/suicide, -1 = ko
  tryMove(p, turn) {
    const { board, visit, libVisit, queue, captured } = this
    if (board[p] !== 0) return 0
    const opp = 3 - turn
    const prevHi = this.hi, prevLo = this.lo
    const turnOff = (turn - 1) * BOARD_SIZE
    const oppOff = (opp - 1) * BOARD_SIZE

    board[p] = turn
    let hi = (prevHi ^ ZOBRIST_HI[turnOff + p]) >>> 0
    let lo = (prevLo ^ ZOBRIST_LO[turnOff + p]) >>> 0
    let capCount = 0

    const pAdj = adjacent[p]
    for (let k = 0; k < pAdj.length; k++) {
      const n = pAdj[k]
      if (board[n] !== opp) continue
      const enemyMark = this._nextVisit()
      let qHead = 0, qTail = 0, hasLib = false
      visit[n] = enemyMark
      queue[qTail++] = n
      while (qHead < qTail) {
        const s = queue[qHead++]
        const adj = adjacent[s]
        for (let j = 0; j < adj.length; j++) {
          const m = adj[j]
          const mc = board[m]
          if (mc === 0) {
            hasLib = true
            break
          }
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
          hi = (hi ^ ZOBRIST_HI[oppOff + s]) >>> 0
          lo = (lo ^ ZOBRIST_LO[oppOff + s]) >>> 0
          captured[capCount++] = s
        }
      }
    }

    // Measure own group liberties and size
    const ownMark = this._nextVisit()
    const lMark = this._nextLib()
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
          }
        } else if (mc === turn && visit[m] !== ownMark) {
          visit[m] = ownMark
          queue[qTail++] = m
        }
      }
    }

    if (libs === 0) {
      board[p] = 0
      for (let i = 0; i < capCount; i++) board[captured[i]] = opp
      return 0
    }

    if (this.seen.has(hi, lo)) {
      board[p] = 0
      for (let i = 0; i < capCount; i++) board[captured[i]] = opp
      return -1
    }

    this.hi = hi
    this.lo = lo
    this.lastP = p
    this.lastTurn = turn
    this.lastPrevHi = prevHi
    this.lastPrevLo = prevLo
    this.lastCapCount = capCount
    this.lastLibs = libs
    this.lastSize = qTail
    return 1
  }

  undoTrial() {
    const { board, captured, lastP, lastTurn, lastCapCount } = this
    const opp = 3 - lastTurn
    board[lastP] = 0
    for (let i = 0; i < lastCapCount; i++) board[captured[i]] = opp
    this.hi = this.lastPrevHi
    this.lo = this.lastPrevLo
  }
}

const sharedPlayout = new PlayoutBoard()

function evaluateCandidates(playout, turn, move, passes, random) {
  const { board, chainId, chainColor, chainSize, chainLibs } = playout
  playout.analyzeChains()
  const owner = playout.computeOwner()
  const opp = 3 - turn
  let contested = false
  for (let p = 0; p < BOARD_SIZE; p++) {
    if (board[p] === opp) {
      contested = true
      break
    }
  }
  let best = PASS, value = 0
  for (let p = 0; p < BOARD_SIZE; p++) {
    if (board[p] !== 0) continue
    if (playout.tryMove(p, turn) !== 1) continue
    const libs = playout.lastLibs
    const mineSize = playout.lastSize
    const removedCount = playout.lastCapCount
    playout.undoTrial()

    let v = 1 + random() * 1.6 + EDGE_BONUS_BY_POINT[p]
    let urgent = false, enemy = false
    const adj = adjacent[p]
    let c0 = -1, c1 = -1, c2 = -1, c3 = -1, cLen = 0
    let allFriendly = true
    for (let k = 0; k < adj.length; k++) {
      const nb = adj[k]
      if (board[nb] !== turn) allFriendly = false
      const id = chainId[nb]
      if (id < 0) continue
      if (id === c0 || id === c1 || id === c2 || id === c3) continue
      if (cLen === 0) c0 = id
      else if (cLen === 1) c1 = id
      else if (cLen === 2) c2 = id
      else c3 = id
      cLen++

      const size = chainSize[id]
      const gLibs = chainLibs[id]
      if (chainColor[id] !== turn) {
        enemy = true
        if (gLibs === 1) { v += 32 + size * 29; urgent = true }
        else if (gLibs === 2 && libs > 1) { v += 5 + Math.min(6, size); urgent = true }
        else if (gLibs === 3) v += 1
      } else {
        if (gLibs === 1 && libs > 1) { v += 30 + size * 22; urgent = true }
        else if (gLibs === 2 && libs > 2) { v += 5 + Math.min(size, 6); urgent = true }
        else v -= 1.3
      }
    }
    if (!urgent && owner[p] === turn && contested) v -= 8
    if (!removedCount && libs === 1) v -= 35 + mineSize * 7
    if (libs === 2 && !urgent) v -= 1.5
    if (allFriendly && !urgent) continue
    if (!enemy && !urgent && owner[p] === opp && move > 65) v -= 7
    const shapes = shapeNeighbors[p]
    for (let k = 0; k < shapes.length; k++) {
      const sc = board[shapes[k]]
      if (sc) v += sc === turn ? .24 : .33
    }
    if (passes && !urgent && owner[p] !== 0 && move > 60) continue
    if (v > value) { value = v; best = p }
  }
  return best
}

// Compact worker-friendly entry point accepting Uint8Array(169) and BigUint64Array history hashes.
export function chooseMoveCompact({ board, turn, move = 0, passes = 0, historyHashes, tier }, random = Math.random) {
  void tier
  sharedPlayout.loadCompact(board, historyHashes)
  return evaluateCandidates(sharedPlayout, turn, move, passes, random)
}

// Local opponent. Rank legal candidates by threats, escape routes, and nearby influence.
export function chooseMove(history, random = Math.random) {
  const state = history.at(-1)
  sharedPlayout.loadHistory(history)
  return evaluateCandidates(sharedPlayout, state.turn, state.move, state.passes, random)
}

// Use the same history as a real move, including positions before a pass.
export function moveOptions(history) {
  const s = history.at(-1), legal = [], ko = []
  if (s.passes < 2) {
    sharedPlayout.loadHistory(history)
    const { board } = sharedPlayout
    for (let p = 0; p < BOARD_SIZE; p++) {
      if (board[p] !== 0) continue
      const status = sharedPlayout.tryMove(p, s.turn)
      if (status === -1) ko.push(p)
      else if (status === 1) {
        sharedPlayout.undoTrial()
        legal.push(p)
      }
    }
  }
  return { legal, ko }
}

export const legalPoints=history=>moveOptions(history).legal

// Only remove trapped chains when a clean capture is available and neither
// extending nor capturing an adjacent enemy can save the chain. Leave ko,
// shared liberties and unsettled fights to the players for review.
export function trappedStones(history) {
  const s=history.at(-1),dead=new Set(),seen=boardKeys(history)
  for(const g of groups(s.board)) {
    if(g.air.size!==1) continue
    const [liberty]=g.air
    const take=play({...s,turn:3-g.color},liberty,history,seen)
    if(take.error || group(take.board,liberty).air.size<2) continue
    const defend={...s,turn:g.color}
    const extension=play(defend,liberty,history,seen)
    if(!extension.error && (extension.removed.length || group(extension.board,liberty).air.size>1)) continue
    const enemies=new Set()
    for(const p of g.stones) for(const q of adjacent[p])
      if(s.board[q]===3-g.color) enemies.add(q)
    if([...enemies].some(q=>group(s.board,q).air.size===1)) continue
    for(const p of g.stones) dead.add(p)
  }
  return dead
}

export function verdict(total,perspective=BLACK) {
  const margin=total[BLACK]-total[WHITE]
  const signed=perspective===WHITE?-margin:margin
  return {glyph:signed>0?'赢':signed<0?'输':'和',
    result:margin===0?'和棋':(margin>0?'黑':'白')+'胜 '+Math.abs(margin)+' 目'}
}
