import {points,N} from './go.js'

// World coordinates are centred on tengen. +Y runs towards the player,
// +Z is height above the wood. One intersection spans 45 units.
export const step=45, wood=295, frame=322, slab=406
const pitch=Math.asin(.515)
export const overheadScale=42/step
export function camera(t) {
  const angle=pitch+(Math.PI/2-pitch)*t
  const sin=Math.sin(angle),cos=t===1?0:Math.cos(angle)
  // Increase focal length and viewing distance together on the ascent.
  // At the pole the projection is orthographic, including raised objects.
  const inverseDistance=.00063*cos
  const scale=44.3/step*(1-t)+overheadScale*t
  const cy=337+23*t
  function project(x,y,z=0) {
    const k=scale/(1-inverseDistance*(cos*y+sin*z))
    return {x:640+x*k,y:cy+(sin*y-cos*z)*k,scale:k}
  }
  // Use the same perspective divide for each horizontal plane and its
  // vertical front face. CSS applies this matrix about the element origin.
  function matrix(z,front) {
    const vertical=front!==undefined
    const y=front??0
    const w=1-inverseDistance*(cos*y+sin*z)
    const dw=inverseDistance*(vertical?sin:-cos)
    const offset=cy-360
    const dy=scale*(vertical?cos:sin)+offset*dw
    const origin=scale*(sin*y-cos*z)+offset*w
    return 'matrix3d('+[scale,0,0,0, 0,dy,0,dw, 0,0,1,0, 0,origin,0,w].join(',')+')'
  }
  function hit(x,y) {
    const dy=y-cy
    const depth=dy/(scale*sin+dy*inverseDistance*cos)
    const col=Math.round((x-640)*(1-inverseDistance*cos*depth)/(scale*step))+6
    const row=Math.round(depth/step)+6
    return col<0||col>=N||row<0||row>=N?-1:row*N+col
  }
  const grid=points.map(p=>{
    const x=(p%N-6)*step,y=(Math.floor(p/N)-6)*step
    const a=project(x,y),center=project(x,y,5)
    // Local foreshortening of the surface and the oblate stone above it.
    const slope=sin*a.scale/scale
    return {...a,worldX:x,worldY:y,center,slope,roundness:Math.hypot(sin,.47*cos)}
  })
  return {t,cos,sin,scale,project,matrix,hit,grid}
}
export const side=camera(0),overhead=camera(1)
