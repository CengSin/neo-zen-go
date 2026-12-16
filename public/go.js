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

// Local opponent. Rank legal candidates by threats, escape routes, and nearby influence.
export function chooseMove(history, random=Math.random) {
  const state=history.at(-1), {turn,board}=state, seen=boardKeys(history)
  const chains=groups(board), byStone=[]
  for (const g of chains) g.stones.forEach(n=>byStone[n]=g)
  const {owner}=score(board), contested=board.includes(3-turn)
  let best=PASS, value=0
  for (const p of points) if (!board[p]) {
    const next=play(state,p,history,seen)
    if (next.error) continue
    const mine=group(next.board,p), libs=mine.air.size
    const nearby=new Set(adjacent[p].map(i=>byStone[i]).filter(Boolean))
    const edge=Math.min(p%N,N-1-p%N,Math.floor(p/N),N-1-Math.floor(p/N))
    let v=1+random()*1.6 + [-2.2,-.45,1.3,1.5,.7,.55,.45][edge]
    let urgent=false, enemy=false
    for (const g of nearby) {
      const size=g.stones.size
      if (g.color!==turn) {
        enemy=true
        if (g.air.size===1) { v+=32+size*29; urgent=true }
        else if (g.air.size===2 && libs>1) {v+=5+Math.min(6,size); urgent=true}
        else if (g.air.size===3) v+=1
      } else {
        if (g.air.size===1 && libs>1) {v+=30+size*22; urgent=true}
        else if (g.air.size===2 && libs>2) {v+=5+Math.min(size,6); urgent=true}
        else v-=1.3
      }
    }
    if (!urgent && owner[p]===turn && contested) v-=8
    if (!next.removed.length && libs===1) v-=35+mine.stones.size*7
    if (libs===2 && !urgent) v-=1.5
    if (adjacent[p].every(i=>board[i]===turn) && !urgent) continue
    if (!enemy && !urgent && owner[p]===3-turn && state.move>65) v-=7
    for (const n of shapeNeighbors[p]) if (board[n])
      v+=board[n]===turn?.24:.33
    if (state.passes && !urgent && owner[p]!==0 && state.move>60) continue
    if (v>value) {value=v; best=p}
  }
  return best
}

// Use the same history as a real move, including positions before a pass.
export function moveOptions(history) {
  const s=history.at(-1), legal=[], ko=[]
  if(s.passes<2) {
    const seen=boardKeys(history)
    for(const p of points) if(!s.board[p]) {
      const next=play(s,p,history,seen)
      if(next.ko) ko.push(p)
      else if(!next.error) legal.push(p)
    }
  }
  return {legal,ko}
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

export function verdict(total) {
  const margin=total[BLACK]-total[WHITE]
  return {glyph:margin>0?'赢':margin<0?'输':'和',
    result:margin===0?'和棋':(margin>0?'黑':'白')+'胜 '+Math.abs(margin)+' 目'}
}
