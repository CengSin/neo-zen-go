import {start,play,coord,N,BLACK,WHITE,KOMI} from './go.js'

const key='neo-zen-tutorial-v1'
const center=(N*N-1)/2
const patch=Array.from({length:25},(_,i)=>center+(Math.floor(i/5)-2)*N+i%5-2)
const lessons=[
  {
    title:'围出一块地',
    setup(board) {
      for(const p of [center-N,center-1,center+1]) board[p]=BLACK
    },
    instruction:()=> '终局数各自的棋子和围住的空点，白棋再加 '+KOMI+' 目，总分高的赢。点金圈落黑子，围住正中央。',
    target:()=>center+N,
    hint:()=> '让中央空着，在它正下方的交叉点补上第四颗黑子。',
    wrong:()=> '要让中央空着，上下左右都有黑子。再找找还缺哪一边。',
    territory:center,
    success:'围好了！方块标出围住的空点。这里有 4 颗黑子和 1 个空点，共 5 目。下一步学轮流落子。'
  },
  {
    title:'黑先，白后',
    reply:center+1,
    instruction:s=>[
      '黑先白后，每次下一颗。棋子放在横竖线相交的地方。你执黑，这次先点中央金圈。',
      '现在轮到白棋。点「白棋应手」，看对方下一颗。',
      '白棋下在右边，又轮到你执黑。点第一颗黑子正下方的金圈，再下一颗。'
    ][s.move],
    target:s=>s.move===0?center:center+N,
    hint:s=>s.move===0?'找到从上数第三条横线和从左数第三条竖线的交叉点。':'从黑子向下沿竖线走一格，点下一个交叉点。',
    wrong:s=>s.move===0?'这里也是空交叉点。这次请先下在正中央。':'这里是空点。这次请紧挨着第一颗黑子，下在它正下方。',
    success:'你下了两颗黑子，中间白棋应了一手。接下来该白棋了。入门练习完成，退出教学可回到原局。'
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
  function render(message,done=false) {
    const s=history.at(-1),waiting=s.turn===WHITE&&!done
    $('instruction').textContent=done?'本步完成':lesson.instruction(s)
    feedback.textContent=message
    hint.hidden=waiting||done
    cells.forEach((cell,i)=>{
      const p=patch[i],stone=s.board[p]
      const marked=!waiting&&!done&&p===lesson.target(s)
      const enclosed=done&&p===lesson.territory
      cell.className=stone===BLACK?'black':stone===WHITE?'white':marked?'marked':enclosed?'enclosed':''
      cell.setAttribute('aria-label',coord(p)+' '+['空点','黑子','白子'][stone]+(marked?' 提示位置':enclosed?' 黑棋围住的空点':''))
      cell.disabled=done
    })
  }
  function choose(p) {
    const s=history.at(-1)
    if(s.board[p]) return render('这里已有棋子，不能重复落子。'+(s.turn===WHITE?'请先看白棋应手。':'请换个空交叉点。'))
    if(s.turn===WHITE) return render('黑棋不能连下两颗。点「白棋应手」，等白棋下完再试。')
    if(lesson.target(s)!==p) return render(lesson.wrong(s))
    const next=play(s,p,history)
    if(next.error) return render(next.error+'，请换个空点。')
    history.push(next)
    if(lesson.reply!==undefined&&next.move===1) {
      render('黑棋已落子，不能接着再下。')
      advance.hidden=false
      advance.textContent='白棋应手'
      advance.onclick=()=>{
        const reply=play(next,lesson.reply,history)
        if(reply.error) return render(reply.error)
        history.push(reply)
        advance.hidden=true
        render('每个交叉点只能放一颗棋子。请选择空点。')
        cells[patch.indexOf(lesson.target(reply))].focus()
      }
      advance.focus()
      return
    }
    remember(index+1)
    render(lesson.success,true)
    if(index+1<lessons.length) {
      advance.hidden=false
      advance.textContent='下一步'
      advance.onclick=()=>begin(index+1)
      advance.focus()
    } else $('leave').focus()
  }
  hint.onclick=()=>render(lesson.hint(history.at(-1)))
  render('这是十三路棋盘的中央部分。')
}
