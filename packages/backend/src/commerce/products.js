const fail = (message, status = 400) => Object.assign(new Error(message), { status })

export function productActive(value) {
  if (![true, false, 1, 0].includes(value)) throw fail('商品状态无效')
  return Number(value)
}

// 调用方在同一事务内完成读取和更新。购买及取消订单也会改变库存。
export async function updateNormalProduct(c, id, body, fields) {
  const [[row]] = await c.query("SELECT version,stock FROM products WHERE channel='normal' AND id=? FOR UPDATE", [id])
  if (!row) throw fail('商品不存在', 404)
  // 旧版完整编辑请求可能不带版本，快捷上下架始终要求版本。
  const checkVersion = !fields || body.version !== undefined
  if (checkVersion && body.version !== row.version) {
    throw fail('商品已变化，请刷新后再保存', 409)
  }
  const changes = { ...fields, version: row.version + 1 }
  if (!fields || body.active !== undefined) changes.active = productActive(body.active)
  if (fields && body.original_stock !== undefined) {
    if (fields.stock === body.original_stock) delete changes.stock
    else if (body.original_stock !== row.stock) throw fail('库存已变化，请刷新后再保存', 409)
  }
  await c.query("UPDATE products SET ? WHERE channel='normal' AND id=?", [changes, id])
}
