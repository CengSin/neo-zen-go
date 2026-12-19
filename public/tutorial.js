import {start,play,coord,N,BLACK,WHITE} from './go.js'

const key='neo-zen-tutorial-v1'
const center=(N*N-1)/2
const patch=Array.from({length:25},(_,i)=>center+(Math.floor(i/5)-2)*N+i%5-2)
const lessons=[
  {
    title:'围出一块地',
    setup(board) {
      for(const p of [center-N,center-1,center+1]) board[p]=BLACK
    },
    instruction:()=> '围棋要争地盘。请落一颗黑子，围住三颗黑子之间的空点，让它上下左右都有黑子。',
    target:()=>center+N,
    hint:'留出正中央的空点，在它正下方的金圈落子。',
    wrong:'这里围不住中央的空点。看看上下左右还缺哪一边。',
    success:'围好了！中间的空点被黑棋围住了。接下来试试黑白轮流下。'
  },
  {
    title:'黑先，白后',
    moves:2,
    instruction:s=>s.turn===BLACK
      ? '棋子下在线与线的交叉点上。请先执黑，点正中央落子。'
      : '现在轮到白棋。请换执白，在任意一个空交叉点落子。',
    target:s=>s.turn===BLACK?center:null,
    hint:'金圈标出了可以完成这一步的位置，点其中一个即可。',
    wrong:'这也是交叉点。这次请先把黑子放在正中央。',
    success:'黑白各下一手，接下来又轮到黑棋。入门练习已完成，可以返回原局了。'
  }
]

const $=id=>document.getElementById(id)
let completed=0
function remember(count) {
  completed=count
  try { localStorage.setItem(key,String(count)) } catch {}
}

export function openTutorial(openPanel) {
  try {
    const count=Number(localStorage.getItem(key))
    if(Number.isInteger(count)&&count>=0&&count<=lessons.length) completed=count
  } catch {}
  openPanel('新手教学')
  $('content').append($('lessonTemplate').content.cloneNode(true))
  $('leave').onclick=()=>$('panel').close()
  if(!completed) return begin(0)
  const done=completed===lessons.length
  $('lessonProgress').textContent='原局已暂停 · 已完成 '+completed+' / '+lessons.length+' 步'
  $('instruction').textContent=done?'入门练习已完成。':'下一步 · '+lessons[completed].title
  $('practiceBoard').hidden=$('feedback').hidden=$('hint').hidden=true
  $('advance').hidden=done
  $('advance').textContent='继续学习'
  $('advance').onclick=()=>begin(completed)
  $('retry').textContent='从头学习'
  $('retry').onclick=()=>{remember(0);begin(0)}
}

function begin(index) {
  const lesson=lessons[index], history=[start()]
  lesson.setup?.(history[0].board)
  const board=$('practiceBoard'), feedback=$('feedback')
  const hint=$('hint'),retry=$('retry'),advance=$('advance')
  $('panelTitle').textContent=lesson.title
  $('lessonProgress').textContent='原局已暂停 · 第 '+(index+1)+' / '+lessons.length+' 步'
  board.hidden=feedback.hidden=hint.hidden=false
  advance.hidden=true
  retry.textContent='重试'
  retry.onclick=()=>begin(index)
  const cells=patch.map(p=>{
    const cell=document.createElement('button')
    cell.onclick=()=>choose(p)
    return cell
  })
  board.replaceChildren(...cells)
  function render(message,showHint=false,done=false) {
    const s=history.at(-1),target=lesson.target(s)
    $('instruction').textContent=done?'本步完成':lesson.instruction(s)
    feedback.textContent=message
    cells.forEach((cell,i)=>{
      const p=patch[i],stone=s.board[p]
      const marked=showHint&&!stone&&(target===null||p===target)
      cell.className=stone===BLACK?'black':stone===WHITE?'white':marked?'marked':''
      cell.setAttribute('aria-label',coord(p)+' '+['空点','黑子','白子'][stone]+(marked?' 提示位置':''))
      cell.disabled=done
    })
  }
  function choose(p) {
    const s=history.at(-1),target=lesson.target(s)
    const next=play(s,p,history)
    if(next.error) return render(next.error+'，请换个空点。')
    if(target!==null&&target!==p) return render(lesson.wrong)
    history.push(next)
    if(next.move<(lesson.moves??1)) return render('黑棋已落子，试试换个位置。')
    remember(index+1)
    render(lesson.success,false,true)
    hint.hidden=true
    if(index+1<lessons.length) {
      advance.hidden=false
      advance.textContent='下一步'
      advance.onclick=()=>begin(index+1)
      advance.focus()
    } else $('leave').focus()
  }
  hint.onclick=()=>render(lesson.hint,true)
  render('这是十三路棋盘的中央部分。')
}
