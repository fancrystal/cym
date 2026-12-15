const REPURCHASE_THRESHOLD = 10

export function commissionUnlocked(spent, purchaseCount = 0) {
  return spent > 28000 || purchaseCount >= REPURCHASE_THRESHOLD
}

export function rewardWallet(previousTotal, cost, recipientPurchaseCount = 0) {
  return previousTotal + cost >= 28000 || recipientPurchaseCount >= REPURCHASE_THRESHOLD ? 'product' : 'commission'
}

export function originalRewardWallet(order) {
  // Before split payments all rewards went to product coupons, then to commission coupons.
  return order.reward_wallet ?? (order.commission_used == null ? 'product' : 'commission')
}

export function planPurchase({product,commission,spent,cost,purchaseCount}) {
  for (const value of [product,commission,spent,cost]) if (!Number.isSafeInteger(value) || value < 0) throw new Error('金额无效')
  const commissionUsed = commissionUnlocked(spent, purchaseCount) ? Math.min(commission,cost) : 0
  const productUsed = cost - commissionUsed
  if (productUsed > product) throw new Error('产品券或可用佣金券余额不足')
  return {productUsed,commissionUsed}
}
