import {wood,step} from './camera.js'

// Render in wood coordinates so the same plane carries the inlay and ink.
const vertex=`
attribute vec2 corner;
varying vec2 p;
void main(){
  gl_Position=vec4(corner,0.,1.);
  p=6.+corner*vec2(1.,-1.)*${wood/step};
}`
const fragment=`
precision highp float;
uniform sampler2D influence;
uniform float opacity;
varying vec2 p;
float hash(vec2 v){
  vec3 z=fract(v.xyx*vec3(.1031,.103,.0973));
  z+=dot(z,z.yzx+33.33);
  return fract((z.x+z.y)*z.z);
}
float noise(vec2 v){
  vec2 i=floor(v),u=fract(v);
  u=u*u*(3.-2.*u);
  return mix(mix(hash(i),hash(i+vec2(1,0)),u.x),
             mix(hash(i+vec2(0,1)),hash(i+vec2(1)),u.x),u.y);
}
void main(){
  vec4 color=vec4(0.);
  vec2 uv=p;
  if(opacity>0.){
    float rim=max(abs(uv.x-6.),abs(uv.y-6.));
    if(rim<6.46){
      float n=noise(uv*1.7)+.43*noise(uv*4.1)+.18*noise(uv*10.);
      float v=texture2D(influence,(uv+.5)/13.).r*2.-1.;
      float f=abs(v)+.21*(n-.82);
      float vein=1.-smoothstep(.0,.057,abs(f-.63));
      vec3 ink=mix(vec3(.025,.054,.064),vec3(.81,.93,.94),step(v,0.));
      vec3 tint=mix(ink,vec3(1.,.805,.48),vein*.72);
      float a=smoothstep(.06,1.,f)*(.36+.12*n)+.22*vein;
      color=vec4(tint,opacity*(1.-smoothstep(6.14,6.46,rim))*a);
    }
  }
  gl_FragColor=color;
}`

function program(gl) {
  const prog=gl.createProgram()
  for(const [kind,text] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]) {
    const s=gl.createShader(kind)
    gl.shaderSource(s,text);gl.compileShader(s)
    if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s))
    gl.attachShader(prog,s);gl.deleteShader(s)
  }
  gl.linkProgram(prog)
  if(!gl.getProgramParameter(prog,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(prog))
  gl.useProgram(prog)
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW)
  const a=gl.getAttribLocation(prog,'corner')
  gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,2,gl.FLOAT,false,0,0)
  gl.bindTexture(gl.TEXTURE_2D,gl.createTexture())
  for(const key of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D,key,gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR)
  gl.pixelStorei(gl.UNPACK_ALIGNMENT,1)
  return gl.getUniformLocation(prog,'opacity')
}

export class Influence {
  constructor(canvas,onRestore=null) {
    this.canvas=canvas
    this.onRestore=onRestore
    this.texels=new Uint8Array(169)
    this.ember=document.getElementById('ember')
    this.phase=0
    this.last=0
    this.quality='high'
    this.emberEnabled=true
    this.gl=canvas.getContext('webgl',{alpha:true,antialias:false,premultipliedAlpha:false,depth:false})
    if(this.gl) {
      try {this.opacity=program(this.gl)} catch {
        // A canvas committed to WebGL cannot be reused for Canvas 2D.
        this.canvas=canvas.cloneNode()
        canvas.replaceWith(this.canvas)
        canvas=this.canvas
        this.gl=null
      }
    }
    if(this.gl) {
      canvas.addEventListener('webglcontextlost',e=>e.preventDefault())
      canvas.addEventListener('webglcontextrestored',()=>{
        this.opacity=program(this.gl)
        this.gl.viewport(0,0,this.canvas.width,this.canvas.height)
        this.upload();this.dirty=true
        this.onRestore?.()
      })
    } else this.c=canvas.getContext('2d')
    canvas.dataset.renderer=this.gl?'webgl':'canvas'
  }
  setQuality(quality) {
    this.quality=quality
    const scale={high:1,standard:.75,eco:.5}[quality]??1
    const size=Math.round(720*scale)
    if(this.canvas.width!==size||this.canvas.height!==size) {
      this.canvas.width=size
      this.canvas.height=size
    }
    if(this.gl&&!this.gl.isContextLost()) this.gl.viewport(0,0,size,size)
    this.emberEnabled=quality!=='eco'
    if(!this.emberEnabled) {
      this.emberOpacity=0
      this.ember.style.opacity=0
    }
    this.dirty=true
  }
  upload() {
    const gl=this.gl
    if(gl) gl.texImage2D(gl.TEXTURE_2D,0,gl.LUMINANCE,13,13,0,gl.LUMINANCE,gl.UNSIGNED_BYTE,this.texels)
  }
  update(base,visible) {
    this.visible=visible
    this.canvas.dataset.active=String(visible)
    if(this.base!==base) {
      this.base=base
      for(let i=0;i<169;i++) this.texels[i]=Math.round(127.5*(1+Math.tanh(base.field[i]*.59)))
      this.upload()
    }
    this.dirty=true
  }
  render(now,level,tension,motion,skipDraw=false) {
    // Only the narrow light under the plinth pulses. Cache the expensive
    // surface shader until the influence or state of play changes.
    if(motion) this.phase+=Math.min(200,now-this.last)*(.00125+tension*.0054)
    this.last=now
    this.emberOpacity=this.emberEnabled?level*(.14+(.098-.05*tension)*Math.sin(this.phase)):0
    this.ember.style.opacity=this.emberOpacity
    if(!this.dirty && Math.abs(this.heat-tension)<.12 && (tension || !this.heat)) return
    this.heat=tension
    document.getElementById('room').style.setProperty('--strain',tension*level)
    this.dirty=false
    if(skipDraw) return
    const gl=this.gl,opacity=this.visible?.42+level*.51:0
    if(gl) {
      gl.uniform1f(this.opacity,opacity)
      gl.drawArrays(gl.TRIANGLES,0,3)
    } else {
      const c=this.c
      const k=this.canvas.width/(2*wood)
      c.setTransform(k,0,0,k,k*wood,k*wood)
      c.clearRect(-wood,-wood,2*wood,2*wood)
      if(!this.visible) return
      for(let i=0;i<169;i++) {
        const x=(i%13-6)*step,y=(Math.floor(i/13)-6)*step,v=this.texels[i]/127.5-1
        c.globalAlpha=Math.abs(v)*opacity*.35
        c.fillStyle=v>0?'#081315':'#d4eced'
        c.beginPath();c.arc(x,y,28,0,Math.PI*2);c.fill()
      }
    }
  }
}
