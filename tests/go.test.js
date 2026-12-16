import test from 'node:test'
import assert from 'node:assert/strict'
import {start,play,groups,chooseMove,score,group,settled,moveOptions,legalPoints,trappedStones,verdict,boardKeys,PASS,BLACK,WHITE} from '../public/go.js'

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

test('Seeded chooseMove produces exact deterministic move sequence and tie-breaking',()=>{
  const expected=[
    94,120,122,106,80,124,113,135,134,136,138,121,133,109,110,123,111,98,97,99,
    108,96,84,95,107,81,93,119,82,68,83,122,55,69,70,67,92,42,54,56,41,29,44,72,
    87,126,30,112,114,57,58,43,31,71,59,85,83,32,125,139,151,46,45,33,110,111,
    140,97,127,152,153,165,164,150,166,139,126,60,152,18,17,16,4,5,19,3,20,101,
    44,45,137,31,149,162,163,161,148,160,147,159,146,158,145,157,144,132,156,35,
    157,28,40,82,61,70,73,84,86,47,100,88,75,89,118,62,74,49,48,105,79,131,117,
    104,36,130,63,50,37,51,64,34,38,49,62,66,50,78,22,91,93,107,80,94,76,102,17,
    30,115,4,103,92,90,79,14,88,101,21,89,23,9,24,53,7,15,6,27,10,25,8,52,141,
    128,154,167,161,155,159,142,26,160,2,158,65,162,1,13,0,39,26,54,55,53,41,40,
    15,27,13,14,39,12,52,40,27,11,53,-1,22,143,-1,-1
  ]
  let seed=280
  const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
  const h=[start()], moves=[]
  while(h.length<350&&h.at(-1).passes<2) {
    const p=chooseMove(h,random)
    moves.push(p)
    const next=play(h.at(-1),p,h)
    assert.ok(!next.error)
    h.push(next)
  }
  assert.deepEqual(moves,expected)
  assert.deepEqual(h.at(-1).taken,[0,27,52])
})

test('Positional superko rejects repeated positions across long histories and mutated boards',()=>{
  const base=setup([1,13,27],[14,2,16,28])
  const afterCapture=play(base,15,[base])
  assert.deepEqual(afterCapture.removed,[14])

  // Build a long history (200+ entries) where the repeated target position appears early
  const filler=[]
  for(let i=0;i<220;i++) {
    const s=start()
    s.board[40+(i%100)]=i%2?BLACK:WHITE
    s.board[168-(i%25)]=i%2?WHITE:BLACK
    filler.push(s)
  }
  const longHistory=[base,...filler,afterCapture]

  const resLinear=play(afterCapture,14,longHistory)
  const resIndexed=play(afterCapture,14,longHistory,boardKeys(longHistory))
  assert.equal(resLinear.ko,true)
  assert.equal(resIndexed.ko,true)
  assert.equal(resIndexed.error,resLinear.error)

  const opts=moveOptions(longHistory)
  assert.ok(opts.ko.includes(14))
  assert.ok(!opts.legal.includes(14))

  // Mutating s.board in place (like setup does) must not suffer from stale cached keys
  const mutable=setup([1,13,27],[14,2,16,28])
  const t=play(mutable,15,[mutable])
  assert.ok(moveOptions([mutable,t]).ko.includes(14))
  mutable.board[168]=BLACK
  assert.ok(!moveOptions([mutable,t]).ko.includes(14))
  assert.ok(moveOptions([mutable,t]).legal.includes(14))
  assert.ok(!play(t,14,[mutable,t]).error)
  assert.ok(!play(t,14,[mutable,t],boardKeys([mutable,t])).error)
})
