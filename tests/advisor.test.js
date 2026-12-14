import {pressure} from '../public/mist.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import {start,play,PASS,chooseMove} from '../public/go.js'
import {evaluate,advise} from '../public/advisor.js'

test('empty board, coordinate and simulated win rates without playing',()=>{
  const s=start(),base=evaluate(s)
  assert.equal(base.rate,50)
  const star=advise([s],48,base)
  assert.equal(star.label,'K10 · 星位')
  assert.ok(star.rate>advise([s],0,base).rate)
  assert.ok(star.rate===evaluate(play(s,48,[s])).rate)
  assert.deepEqual(s,start())
})
test('capture, self-capture and connected liberty display',()=>{
  const h=[start()]
  for(const p of [1,0]) h.push(play(h.at(-1),p,h))
  const b=evaluate(h.at(-1))
  assert.deepEqual(advise(h,0,b).air,new Set([13]))
  assert.match(advise(h,13,b).text,/提掉对方 1 子/)
  h.push(play(h.at(-1),13,h))
  assert.ok(advise(h,0,evaluate(h.at(-1))).illegal)
})
test('a ko is rejected in the preview before clicking',()=>{
  const s=start()
  for(const p of [1,13,27]) s.board[p]=1
  for(const p of [14,2,16,28]) s.board[p]=2
  const t=play(s,15,[s]),a=advise([s,t],14,evaluate(t))
  assert.ok(a.illegal)
  assert.match(a.text,/打劫/)
})
test('sided positions change the evaluation with the correct sign',()=>{
  for(const color of [1,2]){
    const s=start()
    for(const p of [42,48,120,126]) s.board[p]=color
    const {balance}=evaluate(s)
    assert.equal(Math.sign(balance),color===1?1:-1)
    s.turn=color
    assert.notEqual(chooseMove([s]),PASS)
  }
})

test('Opening, lead and scarcity affect mist independently',()=>{
  assert.equal(pressure(evaluate(start()),0,169),0)
  const mid={occupied:35,rate:50}
  const even=pressure(mid,42,134)
  assert.ok(even>0 && even<pressure({...mid,rate:92},42,134))
  assert.equal(pressure({...mid,rate:92},42,134),pressure({...mid,rate:8},42,134))
  assert.ok(pressure(mid,42,60)>even)
  assert.ok(pressure(evaluate(start(true)),84,135)>.6)
})
