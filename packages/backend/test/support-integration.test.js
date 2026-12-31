
import {test} from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import jwt from 'jsonwebtoken'
import 'dotenv/config'
import {createPool,databaseOptions} from '../src/db.js'
import {createApp} from '../src/app.js'

test('真实数据库留言清理仅影响目标用户与指定范围', {skip:process.env.CYM_INTEGRATION!=='1'}, async t=>{
  assert.equal(databaseOptions().host,'127.0.0.1')
  assert.equal(databaseOptions().port,33317)
  const db=createPool(), users=[]
  const server=createApp({db,secret:process.env.JWT_SECRET}).listen(0,'127.0.0.1')
  await new Promise(resolve=>server.once('listening',resolve))
  t.after(async()=>{server.close();if(users.length){await db.query('DELETE FROM support_messages WHERE user_id IN (?)',[users]);await db.query('DELETE FROM users WHERE id IN (?)',[users])}await db.end()})
  const [[admin]]=await db.query('SELECT id FROM admins LIMIT 1')
  const tag=String(Date.now()).slice(-8)
  for(const n of [1,2]){
    const [row]=await db.query('INSERT INTO users(phone,username,password_hash,invite_code) VALUES(?,?,?,?)',['17'+tag+n,'support_'+tag+'_'+n,'unused',crypto.randomUUID().slice(0,12)])
    users.push(row.insertId)
  }
  const token=(id,role)=>jwt.sign({id,role},process.env.JWT_SECRET)
  const call=async(path,role,id,method='GET',body)=>{
    const r=await fetch(`http://127.0.0.1:${server.address().port}/api${path}`,{method,headers:{'Content-Type':'application/json',Authorization:'Bearer '+token(id,role)},...(body?{body:JSON.stringify(body)}:{})})
    return [r.status,await r.json()]
  }
  const [old]=await db.query("INSERT INTO support_messages(user_id,sender,content) VALUES (?,'user','one'),(?,'admin','two')",[users[0],users[0]])
  const last=old.insertId+1
  await db.query("INSERT INTO support_messages(user_id,sender,content) VALUES (?,'user','new'),(?,'admin','other')",[users[0],users[1]])
  assert.equal((await call('/admin/support/'+users[0],'user',users[0],'DELETE',{last_id:last}))[0],403)
  assert.equal((await call('/admin/support/'+users[0],'admin',admin.id,'DELETE',{last_id:last}))[1].data.deleted,2)
  const [status,body]=await call('/support/messages','user',users[0])
  assert.equal(status,200);assert.deepEqual(body.data.map(x=>x.content),['new'])
  assert.equal((await call('/support/unread-count','user',users[0]))[1].data.count,0)
  assert.equal((await call('/support/unread-count','user',users[1]))[1].data.count,1)
})
