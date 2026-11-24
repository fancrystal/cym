import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cancelOrder } from '../src/commerce/cancel-order.js'

test('取消订单退券、回收收益并恢复库存', async () => {
  const calls=[]; const c={query:async(sql,args)=>{calls.push([sql,args]); if(sql.startsWith('SELECT * FROM orders')) return [[{id:1,user_id:2,recipient_id:3,product_id:4,status:'completed',received_at:null,cost:'50.00',reward:'10.00',order_no:'A'}]]; if(sql.startsWith('SELECT id, balance')) return [[{id:2,balance:'0.00'},{id:3,balance:'10.00'}]]; return [{affectedRows:1}]}}
  await cancelOrder(c,1)
  assert.ok(calls.some(([s,a])=>s.includes('balance = balance +') && a[0]==='50.00'))
  assert.ok(calls.some(([s,a])=>s.includes('balance = balance -') && a[0]==='10.00'))
  assert.ok(calls.some(([s])=>s.includes('stock = stock + 1')))
  assert.ok(calls.some(([s])=>s.includes("status = 'cancelled'")))
})
test('已收货或已取消订单不可取消', async()=>{for(const order of [{status:'cancelled'}, {status:'completed',received_at:'2026-01-01'}]) await assert.rejects(cancelOrder({query:async()=>[[order]]},1))})
test('收益余额不足时拒绝取消', async()=>{const c={query:async sql=>sql.startsWith('SELECT *')?[[{status:'completed',user_id:1,recipient_id:2,reward:'10.00'}]]:[[{id:1,balance:'0.00'},{id:2,balance:'9.00'}]]};await assert.rejects(cancelOrder(c,1),/余额不足/)})
