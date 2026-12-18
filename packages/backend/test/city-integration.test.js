import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import jwt from 'jsonwebtoken'
import 'dotenv/config'
import { createPool, databaseOptions } from '../src/db.js'
import { createApp } from '../src/app.js'

test('同城多店、跨城隔离、上下架、交易幂等、凭证快照及渠道隔离', {skip:process.env.CYM_INTEGRATION !== '1'}, async t => {
  assert.ok(['localhost','127.0.0.1'].includes(databaseOptions().host))
  const db = createPool(), tag = randomUUID().slice(0,8)
  const secret = randomUUID(), server = createApp({db,secret}).listen(0,'127.0.0.1')
  await new Promise(resolve => server.once('listening',resolve))
  const cities=[], stores=[], products=[], users=[]
  t.after(async () => {
    await new Promise(resolve => server.close(resolve))
    try {
      if (users.length) {
        await db.query('DELETE FROM coupon_transactions WHERE order_id IN (SELECT id FROM orders WHERE user_id IN (?))',[users])
        await db.query('DELETE FROM orders WHERE user_id IN (?)',[users])
        for (const id of users.reverse()) await db.query('DELETE FROM users WHERE id=?',[id])
      }
      if(products.length) await db.query('DELETE FROM products WHERE id IN (?)',[products])
      if(stores.length) await db.query('DELETE FROM city_stores WHERE id IN (?)',[stores])
      if(cities.length) await db.query('DELETE FROM cities WHERE id IN (?)',[cities])
    } finally { await db.end() }
  })
  const [[admin]]=await db.query('SELECT id FROM admins ORDER BY id LIMIT 1')
  const adm=jwt.sign({id:admin.id,role:'admin'},secret)
  const call=async(path,token=adm,method='GET',body,expected=200)=>{
    const response=await fetch('http://127.0.0.1:'+server.address().port+'/api'+path,{
      method,headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify(body)
    })
    const json=await response.json()
    assert.ok([expected].flat().includes(response.status),method+' '+path+' '+response.status+' '+json.message)
    return json.data ?? json
  }
  const create=async(type,body,ids)=>{
    const row=await call('/admin/city/'+type,adm,'POST',body)
    assert.ok(row.id)
    ids.push(row.id)
    return row.id
  }
  const city=name=>create('cities',{name:name+tag,active:true,hot:false,sort_order:0},cities)
  const a=await city('甲'), b=await city('乙')
  const shop=(city_id,name)=>({city_id,name,address:'测试路1号',phone:'13800000000',hours:'09:00-18:00',active:true})
  const store=(id,name)=>create('stores',shop(id,name),stores)
  const a1=await store(a,'甲一店'), a2=await store(a,'甲二店'), b1=await store(b,'乙一店')
  const draft={name:'同城测试'+tag,description:'测试商品',cost:'280.00',reward:'30.00',category:'食品',scope:'selected',active:true,sort_order:0,store_ids:[a1,a2,b1]}
  const id=await create('products',draft,products)
  const list=async cityId=>(await call('/city/products?city_id='+cityId,'')).filter(x=>x.id===id)
  const current=async()=> (await call('/admin/city')).products.find(x=>x.id===id)
  const update=(data,status=200)=>call('/admin/city/products/'+id,adm,'PUT',data,status)
  assert.equal((await list(a)).length,1)
  assert.deepEqual((await list(a))[0].stores.map(s=>s.id).sort(),[a1,a2].sort())
  assert.deepEqual((await list(b))[0].stores.map(s=>s.id),[b1])
  const secondStore=async()=> (await list(a))[0].stores.find(s=>s.id===a2)
  const originalStore=await secondStore()
  assert.equal(originalStore.photo,null)
  const photo='/api/uploads/'+'a'.repeat(40)+'.jpg'
  await call('/admin/city/stores/'+a2,adm,'PUT',{version:1,photo})
  assert.equal((await call('/admin/city')).stores.find(s=>s.id===a2).photo,photo)
  assert.deepEqual(await secondStore(),{...originalStore,photo})
  await call('/admin/city/stores/'+a2,adm,'PUT',{version:2,photo:null})
  assert.deepEqual(await secondStore(),originalStore)
  assert.ok(!(await call('/products','')).some(x=>x.id===id))
  assert.ok(!(await call('/admin/products')).some(x=>x.id===id))
  const before=await current()
  await update({...before,scope:'all',store_ids:[a2]})
  await update(before,409)
  const a3=await store(a,'甲三店')
  assert.deepEqual((await list(a))[0].stores.map(s=>s.id).sort(),[a1,a3].sort())
  const setStore = async (include, rows, expected=200) => {
    const assigned=rows.filter(p=>p.id===id ? include : (p.scope==='all')!==p.store_ids.includes(a3))
    await call('/admin/city/stores/'+a3+'/products',adm,'PUT',{
      product_ids:assigned.map(p=>p.id),versions:Object.fromEntries(rows.map(p=>[p.id,p.version]))
    },expected)
  }
  const initial=(await call('/admin/city')).products
  await setStore(false,initial)
  assert.deepEqual((await list(a))[0].stores.map(s=>s.id),[a1])
  await setStore(true,initial,409)
  await setStore(true,(await call('/admin/city')).products)
  const second=await create('products',{...draft,name:'批量'+tag},products)
  const baseline=await current()
  const batch=(version,status)=>call('/admin/city/batch',adm,'PUT',{items:[
    {id,version:baseline.version,store_ids:[a2,a3]},
    {id:second,version,store_ids:[a2]}
  ]},status)
  await batch(99,409)
  assert.equal((await current()).version,baseline.version)
  await batch(1,200)
  assert.deepEqual((await current()).store_ids,[a2,a3])
  const account=async parent=>{
    const phone='15'+String(Date.now()).slice(-8)+users.length
    const [r]=await db.query('INSERT INTO users(phone,username,password_hash,parent_id,balance,purchase_count) VALUES(?,?,?,?,?,?)',[phone,tag+users.length,'unused',parent,parent?500:0,parent?0:1])
    users.push(r.insertId)
    return r.insertId
  }
  const parent=await account(null), buyer=await account(parent)
  await db.query('UPDATE users SET balance=235,commission_balance=45 WHERE id=?',[buyer])
  const user=jwt.sign({id:buyer,role:'user'},secret)
  await call('/admin/city',user,'GET',undefined,403)
  const payload={product_id:id,city_id:a,store_id:a1,cost:'280.00',request_id:randomUUID()}
  const buy=(changes={},status=200)=>call('/purchases',user,'POST',{...payload,...changes},status)
  for(const bad of [{store_id:b1},{store_id:a2},{cost:'279.99'},{store_id:null},{city_id:b}]) await buy(bad,[400,404,409])
  const tokenForA1=async()=> (await list(a))[0].stores.find(s=>s.id===a1).store_token
  await buy({},409)
  payload.store_token=await tokenForA1()
  assert.ok(payload.store_token)
  await call('/admin/city/stores/'+a1,adm,'PUT',{...shop(a,'甲一店'),address:'迁址后新地址',version:1})
  await call('/admin/city/stores/'+a1,adm,'PUT',{version:1,active:false},409)
  await buy({},409)
  payload.store_token=await tokenForA1()
  const [first,retry]=await Promise.all([buy(),buy()])
  assert.equal(first.id,retry.id)
  assert.match(first.pickup_code,/^\d{8}$/)
  assert.equal(first.pickup_code,retry.pickup_code)
  await buy({store_id:a3},409)
  const [[state]]=await db.query('SELECT balance,purchase_count FROM users WHERE id=?',[buyer])
  assert.equal(state.balance,'0.00')
  assert.equal(first.commission_used,'45.00')
  assert.equal(state.purchase_count,1)
  const [[paid]]=await db.query('SELECT balance,commission_balance FROM users WHERE id=?',[parent])
  assert.equal(paid.balance,'30.00')
  assert.equal(paid.commission_balance,'0.00')
  assert.equal((await call('/orders/unread-count',user)).count,0)
  await call('/admin/city/stores/'+a1,adm,'PUT',{...shop(a,'改名店'),active:false,version:2})
  await buy({request_id:randomUUID()},[400,404,409])
  const [order]=await call('/orders',user)
  assert.equal(order.store_name,'甲一店')
  assert.equal(order.store_address,'迁址后新地址')
  assert.equal(order.channel,'city')
  assert.equal(order.status,'completed')
  assert.ok((await call('/admin/orders?channel=city&q='+first.pickup_code)).some(x=>x.id===first.id))
  await call('/admin/orders/'+first.id+'/notice',adm,'PUT',{pickup_code:'bad'},[400,404,409])
  await call('/admin/orders/'+first.id+'/cancel',adm,'POST',{},[400,404,409])
  await call('/orders/'+first.id+'/confirm',user,'PUT',{},[400,404,409])
})
