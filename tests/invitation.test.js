import test from 'node:test'
import assert from 'node:assert/strict'
import {invitationUrl,invitationMessage} from '../public/invitation.js'

test('public invitations carry only the scene',()=>{
  for(const source of ['invite','tutorial','report']) {
    const url=invitationUrl(source)
    assert.equal(url,'https://neo-zen-go.vercel.app/?src='+source)
    assert.ok(invitationMessage(new URL(url).search))
  }
  assert.equal(invitationUrl('invite&data=private'),null)
})

test('missing, ambiguous and malformed sources leave ordinary play alone',()=>{
  for(const search of ['','?src','?src=unknown','?src=constructor','?src=%FF','?src=invite%00',
    '?src=invite&src=report','?src=report&src=report','?src=https://example.org']) {
    assert.equal(invitationMessage(search),null,search)
  }
})
