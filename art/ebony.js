// Bake orthographic ebony once, outside the browser. Pipe the PPM into cwebp.
const wood=295,w=wood*4,h=wood*4,rgb=Buffer.alloc(w*h*3)
let seed=2991
const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
const lut=Float32Array.from({length:65536},()=>rand()-.5)
const smooth=t=>t*t*(3-2*t)
function noise(x,y) {
  const i=Math.floor(x),j=Math.floor(y),a=smooth(x-i),b=smooth(y-j),p=i+257*j
  return (lut[p&65535]*(1-a)+lut[(p+1)&65535]*a)*(1-b)
     +(lut[(p+257)&65535]*(1-a)+lut[(p+258)&65535]*a)*b
}
const knots=[[-184,-64,21],[148,106,17],[58,-128,12],[-74,151,12],[221,-22,10]]
const byte=n=>Math.round(Math.max(0,Math.min(n,255)))
for(let j=0,k=0;j<h;j++){
  const v=(j/2-wood)*.515
  for(let i=0;i<w;i++){
    const u=i/2-wood
    let x=u+noise(u*.008,v*.011)*13+noise(u*.018,v*.025)*3
    for(const [cx,cy,r] of knots) {
      const dx=u-cx,dy=(v-cy)*.4,d2=(dx*dx+dy*dy)/(r*r)
      x-=dx*.76*Math.exp(-d2)
    }
    const growth=x+noise(.04*x,.016*v)*3.4+noise(.085*x,.034*v)*.78
    const rings=Math.sin(.97*growth+noise(.022*x,.005*v)*15)
    const stria=noise(growth*.28,.008*v)
    const pores=noise(growth*1.13,v*.062)
    const fibre=noise(growth*.78,v*.02)
    const band=noise(.051*x,.012*v)
    const grain=band*14+stria*24+pores*22+fibre*14+rings*3.2-11*Math.pow((1+rings)/2,12)
    const gloss=Math.exp(-((u+.23*v)**2/56000+(v+96)**2/50000))
    const light=72+5*gloss+2*Math.cos(v*.014)-2*(u/310)**2-1.2*(v/180)**2
    const value=light+grain*.54+(rand()-.5)*4+noise(.5*u,.4*v)*4
    const warm=band*5+stria*3
    rgb[k++]=byte(value*1.36+12+warm)
    rgb[k++]=byte(value*1.04+4+warm*.36)
    rgb[k++]=byte(value*.56-1-warm*.18+gloss*1.2)
  }
}
process.stdout.write('P6\n'+w+' '+h+'\n255\n')
process.stdout.write(rgb)
