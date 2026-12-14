export function rewardWallet(previousTotal, cost) {
  return previousTotal + cost >= 28000 ? 'product' : 'commission'
}

export function originalRewardWallet(order) {
  // Before split payments all rewards went to product coupons, then to commission coupons.
  return order.reward_wallet ?? (order.commission_used == null ? 'product' : 'commission')
}

export function planPurchase({product,commission,spent,cost}) {
  for (const value of [product,commission,spent,cost]) if (!Number.isSafeInteger(value) || value < 0) throw new Error('金额无效')
  const commissionUsed = spent > 28000 ? Math.min(commission,cost) : 0
  const productUsed = cost - commissionUsed
  if (productUsed > product) throw new Error('产品券或可用佣金券余额不足')
  return {productUsed,commissionUsed}
}
