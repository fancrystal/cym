import { test } from 'node:test'
import assert from 'node:assert/strict'
import jwt from 'jsonwebtoken'
import { createApp } from '../src/app.js'

test('客服接口拒绝空留言并要求登录', async t => {
  const db = { query: async () => [[{id:1}]] }
  const server = createApp({db,secret:'test-secret'}).listen(0,'127.0.0.1')
  t.after(()=>server.close())
  await new Promise(resolve=>server.once('listening',resolve))
  const url=`http://127.0.0.1:${server.address().port}/api/support/messages`
  assert.equal((await fetch(url)).status,401)
  const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${jwt.sign({id:1,role:'user'},'test-secret')}`},body:JSON.stringify({content:' '})})
  assert.equal(response.status,400)
  assert.equal((await response.json()).message, "\u7559\u8a00\u5185\u5bb9\u9700\u4e3a 1 \u81f3 1000 \u5b57")
})


test('管理员按用户和最后可见编号清理，保留并发新消息并更新未读数', async t => {
  const items=[
    {id:1,user_id:10,sender:'user',content:'old',is_read:0},
    {id:2,user_id:10,sender:'admin',content:'reply',is_read:0},
    {id:3,user_id:10,sender:'user',content:'new',is_read:0},
    {id:4,user_id:11,sender:'admin',content:'other',is_read:0},
  ]
  const db={async query(sql,params){
    if(sql.includes('SELECT id FROM admins'))return [[{id:1}]]
    if(sql.includes('SELECT id FROM users') && sql.includes("status"))return [[{id:10}]]
    if(sql.startsWith('DELETE FROM support_messages')){
      const before=items.length
      for(let i=items.length-1;i>=0;i--)if(items[i].user_id===params[0]&&items[i].id<=params[1])items.splice(i,1)
      return [{affectedRows:before-items.length}]
    }
    if(sql.includes("COUNT(*) count FROM support_messages"))return [[{count:items.filter(x=>x.user_id===params[0]&&x.sender==='admin'&&!x.is_read).length}]]
    if(sql.startsWith('SELECT id,sender,content,created_at FROM support_messages'))return [items.filter(x=>x.user_id===params[0]).slice().reverse()]
    throw Error('Unexpected SQL')
  }}
  const server=createApp({db,secret:'test-secret'}).listen(0,'127.0.0.1')
  t.after(()=>server.close())
  await new Promise(resolve=>server.once('listening',resolve))
  const base=`http://127.0.0.1:${server.address().port}/api`
  const auth=role=>({Authorization:'Bearer '+jwt.sign({id:role==='admin'?1:10,role},'test-secret'),'Content-Type':'application/json'})
  const clear=(role,last)=>fetch(base+'/admin/support/10',{method:'DELETE',headers:auth(role),body:JSON.stringify({last_id:last})})
  assert.equal((await clear('user',2)).status,403)
  assert.equal((await clear('admin',0)).status,400)
  const response=await clear('admin',2)
  assert.equal(response.status,200)
  assert.equal((await response.json()).data.deleted,2)
  const messages=await (await fetch(base+'/support/messages',{headers:auth('user')})).json()
  assert.deepEqual(messages.data.map(x=>x.id),[3])
  const unread=await (await fetch(base+'/support/unread-count',{headers:auth('user')})).json()
  assert.equal(unread.data.count,0)
  assert.deepEqual(items.map(x=>x.id),[3,4])
  assert.equal((await (await clear('admin',2)).json()).data.deleted,0)
})
