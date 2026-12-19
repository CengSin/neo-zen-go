const messages={
  invite:'朋友邀你来下围棋。',
  tutorial:'朋友分享了学棋成果。你也可以从第一手学起。',
  report:'朋友分享了十三路战报。来试试自己的第一局吧。'
}

export function invitationUrl(source) {
  if(typeof source!=='string'||!Object.hasOwn(messages,source)) return null
  return 'https://neo-zen-go.vercel.app/?src='+source
}

export function invitationMessage(search) {
  const sources=new URLSearchParams(search).getAll('src')
  if(sources.length!==1 || !Object.hasOwn(messages,sources[0])) return null
  return messages[sources[0]]
}
