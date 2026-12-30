import test from 'node:test'
import assert from 'node:assert/strict'
import { productActive, updateNormalProduct } from '../src/commerce/products.js'
import { cityRoutes } from '../src/commerce/city.js'

test('product status accepts booleans and database flags only', () => {
  assert.deepEqual([true, false, 1, 0].map(productActive), [1, 0, 1, 0])
  for (const v of ['false', '0', null, undefined, 2]) assert.throws(() => productActive(v), { status: 400 })
})

function normal(row) {
  return { async query(sql, [data]) {
    assert.match(sql, /channel='normal'/)
    if (sql.startsWith('SELECT')) {
      assert.match(sql, /FOR UPDATE/)
      return [row ? [row] : []]
    }
    assert.match(sql, /^UPDATE products SET \?/)
    Object.assign(row, data)
  } }
}

test('normal status changes preserve fields and reject stale edits', async () => {
  const row = { version: 1, stock: 7, name: 'A', sort_order: 3, active: 1 }
  const c = normal(row)
  await updateNormalProduct(c, 1, { active: false, version: 1, stock: 0 })
  assert.deepEqual(row, { version: 2, stock: 7, name: 'A', sort_order: 3, active: 0 })
  await assert.rejects(updateNormalProduct(c, 1, { version: 1, active: true }, { name: 'B' }), { status: 409 })
  await assert.rejects(updateNormalProduct(c, 1, { active: true }), { status: 409 })
  await assert.rejects(updateNormalProduct(normal(null), 1, { active: true, version: 1 }), { status: 404 })
  await updateNormalProduct(c, 1, { active: true, version: 2 })
  assert.equal(row.active, 1)
})

test('normal edit preserves concurrent sale and detects conflicting stock edits', async () => {
  const row = { version: 1, stock: 6, active: 1 }
  const c = normal(row)
  await updateNormalProduct(c, 1, { version: 1, original_stock: 7, active: false }, { stock: 7, name: 'B' })
  assert.deepEqual(row, { version: 2, stock: 6, active: 0, name: 'B' })
  await assert.rejects(updateNormalProduct(c, 1, { version: 2, original_stock: 7 }, { stock: 8 }), { status: 409 })
  await updateNormalProduct(c, 1, { version: 2, original_stock: 6, active: true }, { stock: 8 })
  assert.deepEqual(row, { version: 3, stock: 8, active: 1, name: 'B' })
  await updateNormalProduct(c, 1, {}, { name: 'C' })
  assert.equal(row.active, 1)
})

test('city status checks version and selling stores without rewriting links', async () => {
  let save, available = false
  const row = { active: 1, version: 1 }
  const router = { get(){}, post(){}, put(path, admin, handler) {
    if (path === '/admin/city/products/:id') save = handler
  } }
  cityRoutes(router, { wrap: fn => fn, transaction: async fn => {
    const draft = { ...row }
    const result = await fn({ async query(sql, args) {
      if (sql.startsWith('SELECT * FROM products')) return [[row]]
      if (sql.startsWith('SELECT s.id')) return [available ? [{ id: 1 }] : []]
      assert.match(sql, /^UPDATE products SET active=\?,version=version\+1 WHERE/)
      draft.active = args[0]
      draft.version++
    } })
    Object.assign(row, draft)
    return result
  } })
  const change = (active, version) => save({ params: { id: 1 }, body: { active, version } }, { json(){} })
  await change(false, 1)
  await assert.rejects(change(true, 1), { status: 409 })
  await assert.rejects(change(true, 2), { status: 400 })
  assert.deepEqual(row, { active: 0, version: 2 })
  available = true
  await change(true, 2)
  assert.deepEqual(row, { active: 1, version: 3 })
})
