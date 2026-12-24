import test from 'node:test'
import assert from 'node:assert/strict'
import { catalogPoll, productChange } from '../../h5/src/catalog.js'
import { productToken, checkProduct } from '../src/commerce/product-check.js'
import { pickupSnapshot } from '../src/commerce/city.js'

const p = { id: 1, name: '茶', stock: 2, cost: '12.50', reward: '1.00',
  options: [{ id: 'a', label: '红茶' }] }

test('visible catalog polls once per 10s, drops stale responses and retains rows on failure', async t => {
  globalThis.document = new EventTarget()
  globalThis.window = new EventTarget()
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] })
  const calls = [], rows = []
  let errors = 0
  const poll = catalogPoll(signal => new Promise((resolve, reject) => {
    calls.push({ signal, resolve, reject })
  }), value => rows.push(value), () => errors++)
  t.after(() => {
    poll.dispose()
    delete globalThis.document
    delete globalThis.window
  })
  const visibility = hidden => {
    document.hidden = hidden
    document.dispatchEvent(new Event('visibilitychange'))
  }
  poll.enable(true)
  calls[0].resolve('first')
  await Promise.resolve()
  t.mock.timers.tick(9999)
  assert.equal(calls.length, 1)
  t.mock.timers.tick(1)
  assert.equal(calls.length, 2)
  t.mock.timers.tick(10000)
  assert.equal(calls.length, 2)
  visibility(true)
  assert.ok(calls[1].signal.aborted)
  t.mock.timers.tick(30000)
  assert.equal(calls.length, 2)
  visibility(false)
  calls[2].resolve('fresh')
  calls[1].resolve('late')
  await Promise.resolve()
  t.mock.timers.tick(10000)
  calls[3].reject(new Error('offline'))
  await Promise.resolve()
  assert.equal(errors, 1)
  assert.deepEqual(rows, ['first', 'fresh'])
  poll.enable(false)
  t.mock.timers.tick(30000)
  assert.equal(calls.length, 4)
  poll.enable(true)
  window.dispatchEvent(new Event('pagehide'))
  assert.ok(calls[4].signal.aborted)
  window.dispatchEvent(new Event('pageshow'))
  assert.equal(calls.length, 6)
  poll.dispose()
  visibility(false)
  t.mock.timers.tick(30000)
  assert.equal(calls.length, 6)
})

test('detail changes include stock, same-ID option renames and city store replacement', () => {
  assert.equal(productChange(p, structuredClone(p)), '')
  assert.match(productChange(p), /下架/)
  assert.match(productChange(p, { ...p, stock: 0 }), /售罄/)
  assert.match(productChange(p, { ...p, stock: 1 }), /库存/)
  assert.match(productChange(p, { ...p, cost: '11.00' }), /价格/)
  assert.match(productChange(p, { ...p, options: [{ id: 'a', label: '绿茶' }] }), /款式/)
  const city = { ...p, stock: 0, stores: [{ id: 1, store_token: 'old' }] }
  assert.equal(productChange(city, city), '')
  assert.match(productChange(city, { ...city, stores: [{ id: 1, store_token: 'new' }] }), /门店/)
  assert.match(productChange(city), /门店/)
})

test('new orders validate locked product while legacy clients may omit snapshot', () => {
  const body = { variant: 'a', cost: '12.5', product_token: productToken(p) }
  assert.equal(checkProduct(p, { variant: 'a' }).label, '红茶')
  assert.equal(checkProduct({ ...p, options: JSON.stringify(p.options) }, body).label, '红茶')
  assert.throws(() => checkProduct({ ...p, options: [] }, { variant: 'a' }), /款式/)
  assert.throws(() => checkProduct({ ...p, stock: 0 }, body), /售罄/)
  assert.throws(() => checkProduct(p, { ...body, cost: ['12.50'] }), /格式/)
  for (const change of [{ cost: '10.00' }, { stock: 1 }, { reward: '0.00' },
    { options: [{ id: 'a', label: '绿茶' }] }]) {
    assert.throws(() => checkProduct({ ...p, ...change }, body), { status: 409 })
  }
})

test('city pickup rejects price changes, unavailable stores and stale store tokens', async () => {
  const city = { ...p, channel: 'city', stock: 0 }
  const body = { city_id: 1, store_id: 2, cost: p.cost, store_token: 'old', variant: 'a' }
  assert.equal(checkProduct(city, body).label, '红茶')
  await assert.rejects(pickupSnapshot(null, city, { ...body, cost: '12.00' }), /价格/)
  await assert.rejects(pickupSnapshot({ query: async () => [[]] }, city, body), /不可购买/)
  await assert.rejects(pickupSnapshot({ query: async () => [[{ store_id: 2 }]] }, city, body), /资料已变化/)
})
