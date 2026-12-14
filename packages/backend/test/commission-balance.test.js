import { test } from 'node:test'
import assert from 'node:assert/strict'
import { planPurchase, rewardWallet, originalRewardWallet } from '../src/commerce/commission-balance.js'

test('产品券消费严格超过 280 才解冻，购物优先扣佣金券', () => {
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
