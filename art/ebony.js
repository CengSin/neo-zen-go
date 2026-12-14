// Bake projected ebony once, outside the browser. Pipe the PPM into cwebp.
const w=1380,h=640,rgb=Buffer.alloc(w*h*3)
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
  const y=j/2+196,s=(236+(y-214)*.243)/270,v=(y-337)/s
  for(let i=0;i<w;i++){
    const u=(i/2-345)/s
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
    const gloss=Math.exp(-((u+.23*v)**2/39000+(v+103)**2/33000))
    const light=34+27*gloss+7*Math.cos(v*.014)-11*(u/310)**2-6*(v/180)**2
    const value=light+grain+(rand()-.5)*9+noise(.5*u,.4*v)*8
    const warm=band*7+stria*5
    rgb[k++]=byte(value+.8+warm)
    rgb[k++]=byte(value)
    rgb[k++]=byte(value+1.7-warm*.58+gloss*2)
  }
}
process.stdout.write('P6\n'+w+' '+h+'\n255\n')
process.stdout.write(rgb)
