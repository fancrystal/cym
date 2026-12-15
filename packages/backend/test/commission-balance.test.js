import { test } from 'node:test'
import assert from 'node:assert/strict'
import { planPurchase, rewardWallet, originalRewardWallet } from '../src/commerce/commission-balance.js'

test('复购未满 10 次时产品券消费严格超过 280 才解冻，购物优先扣佣金券', () => {
  assert.deepEqual(planPurchase({product:30000,commission:10000,spent:28000,cost:5000}),{productUsed:5000,commissionUsed:0})
  assert.deepEqual(planPurchase({product:30000,commission:10000,spent:28001,cost:12000}),{productUsed:2000,commissionUsed:10000})
  assert.throws(()=>planPurchase({product:1000,commission:10000,spent:28000,cost:5000}),/余额不足/)
  assert.deepEqual(planPurchase({product:30000,commission:10000,spent:27900,cost:200}),{productUsed:200,commissionUsed:0})
})
test('按买家含本次的有效消费金额决定发券，历史订单按原券种回收', () => {
  assert.equal(rewardWallet(20000,7999),'commission')
  assert.equal(rewardWallet(20000,8000),'product')
  assert.equal(rewardWallet(0,28600),'product')
  assert.equal(originalRewardWallet({commission_used:null}),'product')
  assert.equal(originalRewardWallet({commission_used:'0.00'}),'commission')
  assert.equal(originalRewardWallet({commission_used:'2.00',reward_wallet:'product'}),'product')
})

test('复购达到 10 次解冻本人佣金券，低额订单按实际收佣人的次数发券', () => {
  for (const count of [9, 10, 11]) {
    const payment = planPurchase({product:500,commission:300,spent:0,cost:500,purchaseCount:count})
    assert.equal(payment.commissionUsed,count >= 10 ? 300 : 0)
    assert.equal(rewardWallet(0,500,count),count >= 10 ? 'product' : 'commission')
    assert.equal(rewardWallet(27500,500,count),'product')
  }
})
