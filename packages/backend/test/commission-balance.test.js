import { test } from 'node:test'
import assert from 'node:assert/strict'
import { planPurchase, rewardWallet, originalRewardWallet } from '../src/commerce/commission-balance.js'

test('购物优先抵扣佣金券，不足时混合支付，合计不足拒绝', () => {
  assert.deepEqual(planPurchase({product:0,commission:4500,cost:4500}),{productUsed:0,commissionUsed:4500})
  assert.deepEqual(planPurchase({product:30000,commission:10000,cost:12000}),{productUsed:2000,commissionUsed:10000})
  assert.throws(()=>planPurchase({product:499,commission:4500,cost:5000}),/余额不足/)
})
test('按买家含本次的有效消费金额决定发券，历史订单按原券种回收', () => {
  assert.equal(rewardWallet(20000,7999),'commission')
  assert.equal(rewardWallet(20000,8000),'product')
  assert.equal(rewardWallet(0,28600),'product')
  assert.equal(originalRewardWallet({commission_used:null}),'product')
  assert.equal(originalRewardWallet({commission_used:'0.00'}),'commission')
  assert.equal(originalRewardWallet({commission_used:'2.00',reward_wallet:'product'}),'product')
})

test('低额订单按实际收佣人的次数发券', () => {
  for (const count of [9, 10, 11]) {
    assert.equal(rewardWallet(0,500,count),count >= 10 ? 'product' : 'commission')
    assert.equal(rewardWallet(27500,500,count),'product')
  }
})
