import {test} from 'node:test'
import assert from 'node:assert/strict'
import {camera,side,overhead,frame,step} from '../public/camera.js'

test('the same intersections and raised stones remain selectable throughout the orbit',()=>{
  for(let i=0;i<=40;i++) {
    const {grid,hit}=camera(i/40)
    for(const [p,a] of grid.entries()) {
      for(const point of [a,a.center]) assert.equal(hit(point.x,point.y),p)
    }
    assert.equal(hit(0,0),-1)
  }
})

test('the CSS surface, front edge and projected objects share the same perspective divide',()=>{
  for(const view of [side,camera(.25),camera(.5),camera(.75),overhead]) {
    for(const front of [undefined,frame]) {
      const m=view.matrix(-7,front).slice(9,-1).split(',').map(Number)
      for(const x of [-frame,0,frame]) for(const y of [0,15,30]) {
        const a=view.project(x,front??y,front?-7-y:-7)
        const w=m[7]*y+m[15]
        assert.ok(Math.abs(640+x*m[0]/w-a.x)<1e-6)
        assert.ok(Math.abs(360+(y*m[5]+m[13])/w-a.y)<1e-6)
      }
    }
  }
})

test('the overhead view has square cells, round stones and no parallax',()=>{
  assert.ok(side.grid[0].scale<side.grid[168].scale)
  for(const [p,a] of overhead.grid.entries()) {
    assert.equal(a.x,a.center.x)
    assert.equal(a.y,a.center.y)
    assert.equal(a.roundness,1)
    if(p%13) assert.equal(a.x-overhead.grid[p-1].x,42)
    if(p>=13) assert.equal(a.y-overhead.grid[p-13].y,42)
  }
  const outside=overhead.project(6.51*step,0)
  assert.equal(overhead.hit(outside.x,outside.y),-1)
})
