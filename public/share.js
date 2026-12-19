import {invitationUrl} from './invitation.js'

async function loadImage(src) {
  const image=new Image()
  image.src=src
  await image.decode()
  return image
}

async function poster() {
  // Fixed invitationUrl('invite'), QR level H, five white modules on each edge.
  const [mountains,qr]=await Promise.all([loadImage('mountains.webp'),loadImage('invite-qr.png')])
  const canvas=document.createElement('canvas')
  canvas.width=1080
  canvas.height=1620
  const ctx=canvas.getContext('2d')
  const paper='#f6f0df',ink='#203435'
  ctx.fillStyle=paper
  ctx.fillRect(0,0,1080,1620)
  ctx.drawImage(mountains,-160,0,1400,788)
  const wash=ctx.createLinearGradient(0,0,0,788)
  wash.addColorStop(0,'#10222488')
  wash.addColorStop(.45,'#102224ca')
  wash.addColorStop(1,paper)
  ctx.fillStyle=wash
  ctx.fillRect(0,0,1080,788)
  function title(text,size,x,y,color) {
    ctx.fillStyle=color
    ctx.textAlign='center'
    ctx.font=size+'px "Songti SC", SimSun, serif'
    ctx.fillText(text,x,y)
  }
  title('云 墨 道 场',52,540,143,'#ffe2ad')
  title('十三路围棋',126,540,326,paper)
  title('邀你来下一盘',54,540,435,paper)

  // A decorative opening, independent of the player's board.
  ctx.save()
  ctx.translate(540,840)
  ctx.fillStyle='#ead5aa'
  ctx.shadowColor='#27160355'
  ctx.shadowBlur=35
  ctx.shadowOffsetY=12
  ctx.fillRect(-292,-292,584,584)
  ctx.shadowColor='transparent'
  ctx.strokeStyle='#705432'
  ctx.lineWidth=2
  ctx.beginPath()
  for(let i=-252;i<=252;i+=42) {
    ctx.moveTo(i,-252);ctx.lineTo(i,252)
    ctx.moveTo(-252,i);ctx.lineTo(252,i)
  }
  ctx.stroke()
  function dot(x,y,r,fill) {
    ctx.beginPath()
    ctx.arc(x*42,y*42,r,0,Math.PI*2)
    ctx.fillStyle=fill
    ctx.fill()
  }
  for(const [x,y] of [[0,0],[-3,-3],[3,-3],[-3,3],[3,3]]) dot(x,y,6,ink)
  ctx.shadowColor='#27160388'
  ctx.shadowBlur=6
  ctx.shadowOffsetY=4
  for(const [x,y] of [[3,-3],[-4,3],[2,4]]) dot(x,y,20,'#161b1c')
  for(const [x,y] of [[-3,-3],[3,3],[-2,4]]) dot(x,y,20,'#fffefa')
  ctx.restore()

  title('扫码入道场',70,335,1360,ink)
  title('从第一手开始学围棋',46,335,1460,'#924633')
  ctx.drawImage(qr,630,1190)
  return loadImage(canvas.toDataURL('image/png'))
}

export function showInvitation(openPanel) {
  openPanel('邀请朋友')
  const content=document.getElementById('content')
  content.innerHTML=`
    <section id="share">
      <div class="preview"></div>
      <button class="primary" hidden>保存图片</button>
      <p role="status"></p>
      <label>邀请链接<textarea rows="2" readonly></textarea></label>
      <button>复制链接</button>
      <label>配文（可编辑）<textarea rows="3">来下一盘十三路围棋吧，没学过也可以从第一手开始。</textarea></label>
      <button>复制配文</button>
      <p>可长按图片保存，选中文字手动复制，再自行发布到朋友圈。</p>
      <button>返回棋盘</button>
    </section>`
  const share=content.firstElementChild
  const [save,copyLink,copyCaption,back]=share.querySelectorAll('button')
  const [link,caption]=share.querySelectorAll('textarea')
  const status=share.querySelector('[role=status]')
  const preview=share.querySelector('.preview')
  const panel=content.closest('dialog')
  link.value=invitationUrl('invite')
  back.onclick=()=>panel.close()
  function copy(field,label,button) {
    button.onclick=async()=>{
      if(!field.value.trim()) {
        field.focus()
        status.textContent='请先填写配文'
        return
      }
      try {
        await navigator.clipboard.writeText(field.value)
        status.textContent=label+'已复制'
      } catch {
        if(!share.isConnected||!panel.open) return
        field.focus()
        field.select()
        status.textContent='无法自动复制，请选中'+label+'手动复制'
      }
      status.scrollIntoView({block:'nearest'})
    }
  }
  copy(link,'链接',copyLink)
  copy(caption,'配文',copyCaption)
  async function generate() {
    save.hidden=true
    preview.textContent='正在绘制海报…'
    try {
      const image=await poster()
      image.alt='云墨道场 · 十三路围棋邀请海报，扫码从第一手开始学围棋'
      preview.replaceChildren(image)
      save.textContent='保存图片'
      save.onclick=()=>{
        const a=document.createElement('a')
        a.href=image.src
        try {
          if(!('download' in a)) throw new Error()
          a.download='云墨道场-十三路围棋.png'
          a.click()
          status.textContent='已请求下载，如未保存请长按或右键另存图片'
        } catch {
          status.textContent='无法下载，请长按或右键另存图片'
        }
      }
    } catch {
      preview.textContent='海报生成失败，仍可使用链接和配文。'
      save.textContent='重试生成海报'
      save.onclick=generate
    }
    save.hidden=false
  }
  generate()
}
