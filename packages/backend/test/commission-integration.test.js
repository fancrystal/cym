import bcrypt from 'bcryptjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import jwt from 'jsonwebtoken'
import 'dotenv/config'
import { createPool } from '../src/db.js'
import { createApp } from '../src/app.js'
process.env.WITHDRAWAL_ENCRYPTION_KEY ||= '11'.repeat(32)

test('佣金券真实购买、门槛、退款及产品券隔离', {skip:process.env.CYM_INTEGRATION!=='1'}, async t=>{
  const db=createPool(), suffix=String(Date.now()).slice(-8), ids=[]
  const server=createApp({db,secret:process.env.JWT_SECRET}).listen(0,'127.0.0.1')
  await new Promise(resolve=>server.once('listening',resolve))
  let buyer, parent, product
  t.after(async()=>{
    await new Promise(resolve=>server.close(resolve))
    if(buyer){await db.query('DELETE FROM coupon_transactions WHERE user_id IN (?,?) OR order_id IN (SELECT id FROM orders WHERE user_id=?)',[buyer,parent,buyer]);await db.query('DELETE FROM orders WHERE user_id=?',[buyer]);await db.query('DELETE FROM addresses WHERE user_id=?',[buyer]);await db.query('DELETE FROM users WHERE id=?',[buyer])}
    if(parent)await db.query('DELETE FROM users WHERE id=?',[parent])
    if(product)await db.query('DELETE FROM products WHERE id=?',[product])
    await db.end()
  })
  const [[admin]]=await db.query('SELECT id FROM admins ORDER BY id LIMIT 1')
  const [p]=await db.query('INSERT INTO users (phone,username,password_hash,invite_code,purchase_count) VALUES (?,?,?,?,1)',[`16${suffix}1`,'test parent','unused',crypto.randomUUID().slice(0,12)]);parent=p.insertId
  const [b]=await db.query('INSERT INTO users (phone,username,password_hash,invite_code,parent_id,balance,commission_balance) VALUES (?,?,?,?,?,1000,50)',[`16${suffix}2`,'test buyer','unused',crypto.randomUUID().slice(0,12),parent]);buyer=b.insertId
  const [a]=await db.query("INSERT INTO addresses (user_id,contact_name,contact_phone,detail,province,city,district) VALUES (?,?,?,?,'','','')",[buyer,'test',`16${suffix}2`,'test address'])
  const [pr]=await db.query("INSERT INTO products (name,description,cost,reward,stock,active) VALUES ('commission test','test',280,0,10,1)");product=pr.insertId
  const user=jwt.sign({id:buyer,role:'user'},process.env.JWT_SECRET), adm=jwt.sign({id:admin.id,role:'admin'},process.env.JWT_SECRET)
  const call=async(path,token,method='GET',body)=>{const r=await fetch(`http://127.0.0.1:${server.address().port}/api${path}`,{method,headers:{authorization:`Bearer ${token}`,'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});return [r.status,await r.json()]}
  const buy=async()=>{const [status,result]=await call('/purchases',user,'POST',{product_id:product,address_id:a.insertId,request_id:crypto.randomUUID()});assert.equal(status,200,JSON.stringify(result));ids.push(result.data.id);return result.data.id}
  // 零复购、零消费、无产品券时，佣金券能购物但不能用于转赠或提现。
  const password=crypto.randomUUID()
  await db.query('UPDATE users SET balance=0,password_hash=? WHERE id=?',[await bcrypt.hash(password,4),buyer])
  for(const path of ['/transfer','/withdrawals']){
    const [status,result]=await call(path,user,'POST',{phone:'16'+suffix+'1',amount:'50',password,request_id:crypto.randomUUID(),account_name:'test',alipay_account:'test@example.com'})
    assert.equal(status,400)
    assert.match(result.message,/产品券余额不足/)
  }
  await db.query('UPDATE products SET cost=45 WHERE id=?',[product])
  const only=await buy()
  const [,after]=await call('/me',user)
  assert.equal(after.data.commission_unlocked,true)
  assert.equal(after.data.commission_balance,'5.00')
  assert.equal(after.data.balance,'0.00')
  assert.equal((await call('/admin/orders/'+only+'/cancel',adm,'POST',{}))[0],200)
  await db.query('UPDATE users SET balance=1000 WHERE id=?',[buyer])
  await db.query('UPDATE products SET cost=280 WHERE id=?',[product])
  const first=await buy()
  let [,me]=await call('/me',user);assert.equal(me.data.product_spent,'230.00');assert.equal(me.data.commission_balance,'0.00')
  await db.query('UPDATE products SET cost=1 WHERE id=?',[product]);await buy()
  await db.query('UPDATE products SET cost=20,reward=5 WHERE id=?',[product]);const mixed=await buy()
  let [[order]]=await db.query('SELECT commission_used FROM orders WHERE id=?',[mixed]);assert.equal(order.commission_used,'0.00')
  let [[state]]=await db.query('SELECT balance,commission_balance FROM users WHERE id=?',[buyer]);assert.equal(state.balance,'749.00');assert.equal(state.commission_balance,'0.00')
  let [[recipient]]=await db.query('SELECT balance,commission_balance FROM users WHERE id=?',[parent]);assert.equal(recipient.balance,'5.00');assert.equal(recipient.commission_balance,'0.00')
  assert.equal((await call(`/admin/orders/${mixed}/cancel`,adm,'POST',{}))[0],200)
  ;[[state]]=await db.query('SELECT balance,commission_balance FROM users WHERE id=?',[buyer]);assert.equal(state.balance,'769.00');assert.equal(state.commission_balance,'0.00')
  ;[[recipient]]=await db.query('SELECT balance,commission_balance FROM users WHERE id=?',[parent]);assert.equal(recipient.balance,'0.00');assert.equal(recipient.commission_balance,'0.00')
  assert.equal((await call(`/admin/orders/${first}/cancel`,adm,'POST',{}))[0],200)
  ;[,me]=await call('/me',user);assert.equal(me.data.product_spent,'1.00')
  await db.query('UPDATE products SET reward=0 WHERE id=?',[product]);const available=await buy()
  ;[[order]]=await db.query('SELECT commission_used FROM orders WHERE id=?',[available]);assert.equal(order.commission_used,'20.00')
  // Valid spend is 21.00 after cancellations. Keep the same eligible recipient for both checks.
  for (const [cost,wallet] of [['258.99','commission'],['259.00','product']]) {
    await db.query('UPDATE users SET purchase_count=0 WHERE id=?',[buyer])
    await db.query('UPDATE products SET cost=?,reward=5 WHERE id=?',[cost,product])
    const id=await buy()
    const [[row]]=await db.query('SELECT reward_wallet,recipient_id FROM orders WHERE id=?',[id])
    assert.equal(row.recipient_id,parent)
    assert.equal(row.reward_wallet,wallet)
    const [[account]]=await db.query('SELECT balance,commission_balance FROM users WHERE id=?',[parent])
    assert.equal(account.balance,wallet==='product'?'5.00':'0.00')
    assert.equal(account.commission_balance,wallet==='commission'?'5.00':'0.00')
    assert.equal((await call(`/admin/orders/${id}/cancel`,adm,'POST',{}))[0],200)
  }

  // 同一低额订单，收佣人复购 9 次和 10 次分别发不同券种。降级后仍按原订单回收。
  await db.query('UPDATE products SET cost=5 WHERE id=?',[product])
  for (const n of [9,10]) {
    await db.query('UPDATE users SET purchase_count=0 WHERE id=?',[buyer])
    await db.query('UPDATE users SET purchase_count=? WHERE id=?',[n,parent])
    const id=await buy()
    const [[row]]=await db.query('SELECT reward_wallet,recipient_id FROM orders WHERE id=?',[id])
    assert.equal(row.recipient_id,parent)
    assert.equal(row.reward_wallet,n===10?'product':'commission')
    await db.query('UPDATE users SET purchase_count=1 WHERE id=?',[parent])
    assert.equal((await call('/admin/orders/'+id+'/cancel',adm,'POST',{}))[0],200)
    const [[account]]=await db.query('SELECT balance,commission_balance FROM users WHERE id=?',[parent])
    assert.equal(account.balance,'0.00')
    assert.equal(account.commission_balance,'0.00')
  }
  // 后台调整次数后直接生效，优先支付，免佣单不增加次数。
  await db.query('UPDATE products SET reward=0,stock=10 WHERE id=?',[product])
  for (const n of [0,10]) {
    assert.equal((await call('/admin/users/'+buyer+'/purchase-count',adm,'PUT',{purchase_count:n}))[0],200)
    const [,profile]=await call('/me',user)
    assert.equal(profile.data.commission_unlocked,true)
    assert.equal(profile.data.commission_balance,'30.00')
    const id=await buy()
    const [[row]]=await db.query('SELECT commission_used FROM orders WHERE id=?',[id])
    assert.equal(row.commission_used,'5.00')
    assert.equal((await call('/admin/orders/'+id+'/cancel',adm,'POST',{}))[0],200)
  }
})
