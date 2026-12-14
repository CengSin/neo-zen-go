import test from 'node:test'
import assert from 'node:assert/strict'
import {start,play,groups,chooseMove,score,group,settled,legalPoints,trappedStones,verdict,PASS,BLACK,WHITE} from '../public/go.js'

function setup(black,white) {
  const s=start()
  for(const p of black) s.board[p]=BLACK
  for(const p of white) s.board[p]=WHITE
  return s
}

test('Opening diagram and counters',()=>{
  const s=start(true)
  assert.equal(s.move,84)
  assert.deepEqual(s.taken,[0,12,8])
  assert.equal(s.board.filter(Boolean).length,34)
  for(const g of groups(s.board)) assert.ok(g.air.size)
})
test('Remove connected chain, no mutation, count liberties only once',()=>{
  const s=setup([2,13],[0,1])
  const n=play(s,14,[s])
  assert.equal(n.taken[1],2)
  assert.equal(n.board[0],0)
  assert.equal(n.board[1],0)
  assert.equal(s.board[0],2)
  assert.deepEqual(group(n.board,14).air,new Set([0,1,15,26,27]))
})
test('Suicide, occupation, corner capture',()=>{
  const s=setup([],[1,13])
  assert.ok(play(s,0,[s]).error)
  assert.ok(play(s,13,[s]).error)
  const t=setup([2,14,26],[1,13])
  assert.equal(play(t,0,[t]).removed.length,2)
})
test('Ko cannot immediately recapture',()=>{
  const s=setup([1,13,27],[14,2,16,28])
  const t=play(s,15,[s])
  assert.deepEqual(t.removed,[14])
  assert.match(play(t,14,[s,t]).error,/打劫/)
  const u=play(t,130,[s,t]),v=play(u,140,[s,t,u])
  assert.deepEqual(play(v,14,[s,t,u,v]).removed,[15])
})
test('Area and dead stones, komi, passes',()=>{
  const s=setup([1,13],[168])
  assert.deepEqual(score(s.board).total,[165,3,7.5])
  assert.deepEqual(score(s.board,new Set([168])).total,[0,169,6.5])
  const t=play(s,PASS,[s])
  assert.equal(play(t,PASS,[s,t]).passes,2)
  assert.equal(play(t,14,[s,t]).passes,0)
})
test('Computer can take an exposed chain and play a complete legal game',()=>{
  const s=setup([2,13],[0,1])
  assert.equal(chooseMove([s]),14)
  let seed=280
  const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
  const h=[start()]
  while(h.length<350&&h.at(-1).passes<2) {
    const next=play(h.at(-1),chooseMove(h,random),h)
    assert.ok(!next.error)
    h.push(next)
  }
  assert.equal(h.at(-1).passes,2)
})

test('Legal highlights track the side to play, passes, captures, suicide and ko history',()=>{
  const s=setup([1,13,27],[14,2,16,28])
  const t=play(s,15,[s])
  assert.ok(legalPoints([s]).includes(15))
  assert.ok(!legalPoints([s,t]).includes(14))
  assert.ok(legalPoints([t]).includes(14))
  assert.ok(!legalPoints([s,t]).includes(15))
  assert.ok(!legalPoints([setup([],[1,13])]).includes(0))
  const pass=play(t,PASS,[s,t])
  assert.ok(legalPoints([s,t,pass]).includes(14))
  assert.deepEqual(legalPoints([s,t,pass,play(pass,PASS,[s,t,pass])]),[])
})

test('Auto scoring detects trapped groups but preserves escapes and ko',()=>{
  const trapped=setup([2,13,14],[0])
  assert.deepEqual(trappedStones([trapped]),new Set([0]))
  assert.deepEqual(trappedStones([setup([13],[0])]),new Set())
  const ko=setup([1,13,27],[14,2,16,28])
  assert.deepEqual(trappedStones([ko]),new Set())
  assert.deepEqual(trappedStones([ko,play(ko,15,[ko])]),new Set())
})

test('The calligraphy uses the black player perspective, including equal scores',()=>{
  assert.deepEqual(verdict([0,87,80.5]),{glyph:'赢',result:'黑胜 6.5 目'})
  assert.deepEqual(verdict([0,78,78.5]),{glyph:'输',result:'白胜 0.5 目'})
  assert.deepEqual(verdict([0,76,76]),{glyph:'和',result:'和棋'})
})

test('No automatic finish until all chains have two vital eyes and no open fight remains',()=>{
  const board=start().board.map((_,p)=>p%13<6?BLACK:WHITE)
  for(const p of [0,1,26,12,38]) board[p]=0
  assert.ok(settled(board))
  assert.ok(!settled(start(true).board))
  const oneEye=board.slice()
  oneEye[26]=BLACK
  assert.ok(!settled(oneEye),'a two-point eye is only one region')
  const dame=board.slice()
  dame[5]=0
  assert.ok(!settled(dame),'a shared point still has value')
  const large=board.slice()
  large[2]=0
  assert.ok(!settled(large),'larger regions require agreement')
})
