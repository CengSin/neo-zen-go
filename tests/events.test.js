import test from 'node:test'
import assert from 'node:assert/strict'
import {start,play,groups,moveOptions,PASS} from '../public/go.js'
import {moveEvents,living,tension} from '../public/events.js'

function board(black,white=[]) {
  const s=start()
  for(const p of black) s.board[p]=1
  for(const p of white) s.board[p]=2
  return s
}
function playAt(history,p) {
  const s=play(history.at(-1),p,history)
  assert.equal(s.error,undefined)
  history.push(s)
  return moveEvents(history)
}
const kinds=(s,p)=>playAt([s],p).dragons.map(d=>d.kind)
test('dragon lights at four, on connection, cut or new shortage of liberties only',()=>{
  assert.deepEqual(kinds(board([0,1,2]),3),['form'])
  assert.deepEqual(kinds(board([0,1,2,3]),4),[])
  assert.deepEqual(kinds(board([0,1,3,4]),2),['join'])
  assert.deepEqual(kinds(board([],[0,1,3,4]),2),['cut','cut'])
  const s=board([13,14],[0,1,2,3])
  assert.deepEqual(kinds(s,15),['tight'])
  assert.equal(tension(groups(s.board),[]),0)
  const h=[s]
  assert.equal(playAt(h,15).atari,false)
  assert.equal(tension(groups(h.at(-1).board),[]),.62)
  playAt(h,PASS)
  assert.deepEqual(playAt(h,84).dragons,[])
})
test('two solid eyes produce one event, an unproven border or a single eye does not',()=>{
  const h=[board([1,3,13,14,15,17])]
  assert.equal(living(h[0].board).size,0)
  const e=playAt(h,16)
  assert.deepEqual(e.eyes.map(g=>g.pair),[[0,2]])
  assert.equal(playAt(h,84).eyes.length,0)
  assert.equal(playAt(h,18).eyes.length,0)
  assert.equal(living(board([1,3,13,14,15,17,18]).board).size,0)
})
test('large capture records the captured string, ownership and shock threshold',()=>{
  const h=[board([13,14,15,16],[0,1,2,3])]
  assert.equal(tension(groups(h[0].board),[]),.8)
  const e=playAt(h,4)
  assert.equal(e.big,true)
  assert.equal(e.color,1)
  assert.deepEqual(e.removed,[3,2,1,0])
  assert.equal(e.dragons[0].kind,'capture')
  assert.equal(tension(groups(h.at(-1).board),[]),0)
  assert.equal(playAt([board([13,14,15],[0,1,2])],3).big,false)
})
test('ko seal follows positional superko, only a forcing exchange produces a thread',()=>{
  const h=[board([1,13,27,168],[14,2,16,28])]
  playAt(h,15)
  const {legal,ko}=moveOptions(h)
  assert.deepEqual(ko,[14])
  assert.equal(tension(groups(h.at(-1).board),ko),1)
  assert.equal(legal.includes(14),false)
  assert.equal(play(h.at(-1),14,h).ko,true)
  const quiet=h.slice()
  playAt(quiet,84)
  assert.equal(playAt(quiet,155).thread,null)
  assert.equal(playAt(h,167).atari,true)
  assert.deepEqual(moveOptions(h).ko,[])
  assert.deepEqual(playAt(h,155).thread,{from:167,to:14})
  assert.deepEqual(playAt(h,14).removed,[15])
  assert.deepEqual(moveOptions(h).ko,[15])
})
