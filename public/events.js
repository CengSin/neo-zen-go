import {adjacent,emptyRegions,group,groups,play,N} from './go.js'

function index(chains) {
  const map=[]
  for(const g of chains) for(const p of g.stones) map[p]=g
  return map
}

// Conservative unconditional life: a region must be vital to its chain.
// Prune any regions relying on chains that cannot themselves prove life.
export function living(board,chains=groups(board)) {
  const map=index(chains), candidates=new Map()
  for(const {area,color} of emptyRegions(board)) {
    if(!color) continue
    const border=new Set()
    for(const p of area) for(const q of adjacent[p]) if(map[q]) border.add(map[q])
    const cells=[...area]
    for(const g of border) if(cells.every(p=>g.air.has(p))) {
      if(!candidates.has(g)) candidates.set(g,[])
      candidates.get(g).push({border,p:cells[Math.floor(cells.length/2)]})
    }
  }
  let changed
  do {
    changed=false
    for(const [g,regions] of candidates) {
      const valid=regions.filter(r=>[...r.border].every(b=>candidates.has(b)))
      if(valid.length<2) {candidates.delete(g);changed=true}
      else candidates.set(g,valid)
    }
  } while(changed)
  return new Map([...candidates].map(([g,list])=>[g,list.slice(0,2).map(r=>r.p)]))
}

// A forcing exchange elsewhere: the threat puts a chain in atari, the reply
// frees it, and the original recapture must now actually be possible.
export function koReply(history) {
  const [capture,threat,reply]=history.slice(-3)
  if(!reply || capture.removed.length!==1 || threat.last==null || reply.last==null || threat.last<0 || reply.last<0) return null
  const p=capture.removed[0], t=threat.last
  if(Math.max(Math.abs(t%N-p%N),Math.abs(Math.floor(t/N)-Math.floor(p/N)))<2) return null
  if(!play(capture,p,history.slice(0,-2)).ko || reply.board[p]) return null
  if(!play(reply,p,history).removed?.includes(capture.last)) return null
  for(const q of adjacent[t]) if(threat.board[q]===threat.turn && reply.board[q]===threat.turn) {
    if(group(capture.board,q).air.size>1 && group(threat.board,q).air.size===1 &&
      group(reply.board,q).air.size>1) return {from:t,to:p}
  }
  return null
}

export function tension(chains,ko) {
  if(ko.length) return 1
  if(chains.some(g=>g.air.size===1)) return .8
  return chains.some(g=>g.stones.size>=4&&g.air.size<=2)?.62:0
}

export function moveEvents(history,chains=groups(history.at(-1).board)) {
  const s=history.at(-1), prev=history.at(-2), p=s.last
  if(!prev || p===null || p<0) return null
  const old=groups(prev.board), before=index(old), now=index(chains)
  const mine=now[p], allies=new Set(), foes=new Set()
  for(const q of adjacent[p]) if(before[q])
    (before[q].color===mine.color?allies:foes).add(before[q])
  const eyes=[], dragons=new Map()
  const alive=living(s.board,chains)
  if(alive.size) {
    const was=living(prev.board,old)
    for(const [g,pair] of alive)
      if(![...g.stones].some(q=>was.has(before[q]))) eyes.push({chain:g,pair})
  }
  if(mine.stones.size>=4) {
    if(allies.size>1) dragons.set(mine,'join')
    else if(mine.stones.size===4) dragons.set(mine,'form')
  }
  // Orthogonally connected chains cannot split. A cut occupies the last
  // common connecting liberty of two enemy strings, or captures the chain.
  const enemies=[...foes]
  for(const a of enemies) {
    const next=now[[...a.stones][0]]
    if(!next && a.stones.size>=4) dragons.set(a,'capture')
    if(!next) continue
    for(const b of enemies) {
      if(a===b || !now[[...b.stones][0]] || a.stones.size+b.stones.size<4) continue
      if(![...a.air].some(q=>q!==p && b.air.has(q))) dragons.set(next,'cut')
    }
  }
  let atari=false
  for(const g of chains) {
    if(g.air.size>2) continue
    const previous=g===mine?[...allies]:[before[g.stones.values().next().value]]
    if(previous.length && previous.every(a=>a.air.size<=g.air.size)) continue
    if(g.air.size===1) atari=true
    if(g.stones.size>=4) dragons.set(g,'tight')
  }
  const battle=[...dragons].some(([g,kind])=>kind==='tight' &&
    [...g.air].some(q=>adjacent[q].some(i=>now[i] && now[i].color!==g.color &&
      now[i].stones.size>=4 && now[i].air.size<=2)))
  return {p,color:mine.color,libs:mine.air.size,removed:s.removed,big:s.removed.length>=4,
    eyes,atari,battle,thread:koReply(history),
    dragons:[...dragons].map(([chain,kind])=>({chain,kind}))}
}
