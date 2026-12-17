import assert from 'node:assert/strict'
import test from 'node:test'
import { cityRoutes } from '../src/commerce/city.js'
import { uploadImage } from '../../admin/src/uploadImage.js'

const photo = '/api/uploads/' + 'a'.repeat(40) + '.png'
const shop = { city_id: 1, name: '测试店', address: '测试路', phone: '000', hours: '全天' }

function routes(query) {
  const handlers = {}
  const admin = () => {}
  const register = method => (path, ...steps) => {
    if (path.startsWith('/admin/')) assert.equal(steps[0], admin)
    handlers[method + path] = steps.at(-1)
  }
  const db = { query }
  cityRoutes({ get: register('GET'), post: register('POST'), put: register('PUT') },
    { db, admin, transaction: fn => fn(db), wrap: fn => fn })
  return async (path, body, params = {}) => {
    let result
    await handlers[path]({ body, params, query: { city_id: 1 } }, { json: ({ data }) => { result = data } })
    return result
  }
}

test('store creation, legacy edit, replacement, stale edit and explicit removal', async () => {
  let saved
  const call = routes(async (sql, args) => {
    if (sql.startsWith('SELECT id FROM cities')) return [[{ id: 1 }]]
    if (sql.startsWith('SELECT * FROM city_stores')) return [[saved]]
    assert.match(sql, /^(INSERT INTO|UPDATE) city_stores SET/)
    saved = args[0]
    return [{ insertId: 2 }]
  })
  const create = body => call('POST/admin/city/stores', { ...shop, ...body })
  const edit = body => call('PUT/admin/city/stores/:id', body, { id: 2 })
  assert.equal((await create({})).photo, null)
  await create({ photo })
  assert.equal(saved.photo, photo)
  await edit({ version: 1, name: '新名称' })
  assert.equal(saved.photo, photo)
  const replacement = photo.replace('.png', '.webp')
  await edit({ version: 2, photo: replacement })
  await assert.rejects(edit({ version: 2, photo: null }), { status: 409 })
  assert.equal(saved.photo, replacement)
  await edit({ version: 3, photo: null })
  assert.equal(saved.photo, null)
  assert.equal(saved.name, '新名称')
})

test('invalid photo references never reach a write', async () => {
  const call = routes(async sql => {
    assert.match(sql, /^SELECT id FROM cities/)
    return [[{ id: 1 }]]
  })
  for (const value of ['https://example.invalid'+photo, 'data:image/png;base64,x', photo+'?x',
    photo+'/../x.jpg', photo.replace('.png','.svg'), [photo], 42]) {
    await assert.rejects(call('POST/admin/city/stores', { ...shop, photo: value }), { status: 400 })
  }
})

test('pickup photos stay on their own store and leave product cover and token intact', async () => {
  const row = { id: 5, version: 1, image: 'cover', store_id: 2, store_name: shop.name }
  const call = routes(async sql => {
    assert.match(sql, /s\.photo store_photo/)
    return [[{ ...row, store_photo: photo }, { ...row, store_id: 3, store_photo: null }]]
  })
  const [product] = await call('GET/city/products')
  assert.equal(product.image, 'cover')
  assert.ok(!('store_photo' in product))
  assert.deepEqual(product.stores.map(s => s.photo), [photo, null])
  assert.ok(product.stores[0].store_token)
})

test('shared uploader limits size, sends the original file and reports rejected images', async t => {
  const file = new Blob(['test'], { type: 'image/png' })
  const request = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, '/api/admin/uploads')
    assert.equal(options.body, file)
    assert.equal(options.headers['Content-Type'], file.type)
    return Response.json({ data: { url: photo } })
  })
  await assert.rejects(uploadImage({ size: 5242881 }), /5MB/)
  assert.equal(request.mock.callCount(), 0)
  assert.equal(await uploadImage(file, 'test'), photo)
  request.mock.mockImplementation(async () => Response.json({ message: '图片已损坏' }, { status: 400 }))
  await assert.rejects(uploadImage(file, 'test'), /图片已损坏/)
})
