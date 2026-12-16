// Bake orthographic slate borders from public/dojo.jpg once, outside the browser.
// Pipe the resulting PPM into cwebp (e.g. `node art/slate.js > /tmp/neo-slate.ppm`).
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {dirname,resolve} from 'node:path'

const here=dirname(fileURLToPath(import.meta.url))
const srcPath=process.argv[2]?resolve(process.argv[2]):resolve(here,'../public/dojo.jpg')

// Decode source image to raw RGB via Python Pillow.
const raw=execFileSync('python3',[
  '-c',
  'import sys; from PIL import Image; im=Image.open(sys.argv[1]).convert("RGB"); sys.stdout.buffer.write(f"{im.width} {im.height}\\n".encode()); sys.stdout.buffer.write(im.tobytes())',
  srcPath,
],{maxBuffer:32*1024*1024})

const nl=raw.indexOf(10)
const [sw,sh]=raw.subarray(0,nl).toString('ascii').split(' ').map(Number)
const src=raw.subarray(nl+1)

const slab=406,frame=322,band=slab-frame+28
const size=slab*2
const rgb=Buffer.alloc(size*size*3)

function sample(sx,sy,out,idx) {
  const x=Math.max(0,Math.min(sw-1,sx))
  const y=Math.max(0,Math.min(sh-1,sy))
  const x0=Math.floor(x),y0=Math.floor(y)
  const x1=Math.min(sw-1,x0+1),y1=Math.min(sh-1,y0+1)
  const fx=x-x0,fy=y-y0
  const i00=(y0*sw+x0)*3,i10=(y0*sw+x1)*3
  const i01=(y1*sw+x0)*3,i11=(y1*sw+x1)*3
  const w00=(1-fx)*(1-fy),w10=fx*(1-fy),w01=(1-fx)*fy,w11=fx*fy
  out[idx]=Math.round(src[i00]*w00+src[i10]*w10+src[i01]*w01+src[i11]*w11)
  out[idx+1]=Math.round(src[i00+1]*w00+src[i10+1]*w10+src[i01+1]*w01+src[i11+1]*w11)
  out[idx+2]=Math.round(src[i00+2]*w00+src[i10+2]*w10+src[i01+2]*w01+src[i11+2]*w11)
}

for(let py=0,k=0;py<size;py++) {
  const wy=py+.5-slab
  for(let px=0;px<size;px++,k+=3) {
    const wx=px+.5-slab
    // Default dark slate fill (#191a1c) inside the frame footprint.
    rgb[k]=0x19;rgb[k+1]=0x1a;rgb[k+2]=0x1c

    // Determine which of the four mitred border trapezoids contains (wx, wy).
    let border=-1,lx=0,ly=0
    if(wy>=slab-band && Math.abs(wx)<=wy) {border=0;lx=wx;ly=wy}
    else if(wx<=-(slab-band) && Math.abs(wy)<=-wx) {border=1;lx=wy;ly=-wx}
    else if(wy<=-(slab-band) && Math.abs(wx)<=-wy) {border=2;lx=-wx;ly=-wy}
    else if(wx>=slab-band && Math.abs(wy)<=wx) {border=3;lx=-wy;ly=wx}
    if(border<0) continue

    if(border===0) {
      const j=slab-ly
      const sy=632-j*61/band
      const half=485-(632-sy)*.35
      const sx=640+(lx/slab)*half
      sample(sx,sy,rgb,k)
    } else {
      const f=(lx+slab)/(2*slab)
      const sy=225+407*(border===3?1-f:f)
      const outer=342+(sy-223)*.35
      const inner=sy<570?277+(sy-198)*.29:378
      const w=outer-inner
      const t=(slab-ly)/band
      const sx=border!==3?(640-outer)+t*w:(640+outer)-t*w
      sample(sx,sy,rgb,k)
    }
  }
}

process.stdout.write('P6\n'+size+' '+size+'\n255\n')
process.stdout.write(rgb)
