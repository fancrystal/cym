import { createHash } from 'node:crypto'
import { toCents } from './money.js'

function optionsOf(product) {
  return typeof product.options === 'string' ? JSON.parse(product.options) : product.options || []
}

export function productToken(product) {
  const values = [product.id, product.name, product.cost, product.reward, product.stock,
    optionsOf(product).map(o => [o.id, o.label])]
  return createHash('sha256').update(JSON.stringify(values)).digest('hex')
}

function reject(message, status = 409) {
  throw Object.assign(new Error(message), { status })
}

// Called after request replay detection, with the product row locked.
export function checkProduct(product, body) {
  if (product.channel !== 'city') {
    if (product.stock < 1) reject('商品已售罄，库存不足', 400)
    // Older clients omit both fields. Settlement always uses the locked price.
    if (body.cost !== undefined) {
      let cents
      try {
        if (['number', 'string'].includes(typeof body.cost)) cents = toCents(body.cost)
      } catch { /* invalid amount */ }
      if (cents === undefined) reject('商品价格格式无效', 400)
      if (cents !== toCents(product.cost)) reject('商品价格已变化，请重新确认')
    }
    if (body.product_token !== undefined && body.product_token !== productToken(product))
      reject('商品信息、款式或库存已变化，请重新确认')
  }
  const options = optionsOf(product)
  const option = options.find(o => o.id === body.variant)
  if (!option && (options.length || body.variant)) reject('请选择商品款式，原款式可能已失效', 400)
  return option
}
