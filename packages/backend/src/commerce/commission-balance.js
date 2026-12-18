const REPURCHASE_THRESHOLD = 10

export function rewardWallet(previousTotal, cost, recipientPurchaseCount = 0) {
  return previousTotal + cost >= 28000 || recipientPurchaseCount >= REPURCHASE_THRESHOLD ? 'product' : 'commission'
}

export function originalRewardWallet(order) {
  // Before split payments all rewards went to product coupons, then to commission coupons.
  return order.reward_wallet ?? (order.commission_used == null ? 'product' : 'commission')
}

export function planPurchase({product,commission,cost}) {
  for (const value of [product,commission,cost]) if (!Number.isSafeInteger(value) || value < 0) throw new Error('金额无效')
  const commissionUsed = Math.min(commission,cost)
  const productUsed = cost - commissionUsed
  if (productUsed > product) throw new Error('产品券和佣金券合计余额不足')
  return {productUsed,commissionUsed}
}
