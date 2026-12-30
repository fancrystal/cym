import { randomInt, createHash } from 'node:crypto'
import { toCents, fromCents } from './money.js'

const fail = (message, status = 400) => Object.assign(new Error(message), { status })
const conflict = () => fail('商品或门店配置已变化，请刷新后再保存', 409)
const id = value => {
  if (!['number', 'string'].includes(typeof value) || !/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value))) throw fail('编号无效')
  return Number(value)
}
function ids(values) {
  if (!Array.isArray(values)) throw fail('请选择有效的商品或门店')
  return [...new Set(values.map(id))]
}
function flag(v) {
  if (![true, false, 1, 0].includes(v)) throw fail('状态无效')
  return Number(v)
}
function field(value, max, name, optional = false) {
  if (typeof value !== 'string' || (!optional && !value.trim()) || value.trim().length > max) throw fail(`${name}无效，最多 ${max} 字`)
  return value.trim()
}
function storePhoto(value) {
  if (value == null || value === '') return null
  if (typeof value !== 'string' || !/^\/api\/uploads\/[a-f0-9]{40}\.(jpg|png|gif|webp)$/.test(value)) {
    throw fail('请上传有效的门店照片')
  }
  return value
}
function sortOrder(value = 0) {
  if (!Number.isInteger(value) || value < 0 || value > 2147483647) throw fail('排序须为非负整数')
  return value
}
export function cityAmount(value) {
  if (!['string', 'number'].includes(typeof value)) throw fail('金额无效')
  let cents
  try { cents = toCents(value) } catch { throw fail('金额格式无效') }
  if (cents > 999999999999) throw fail('金额超出范围')
  return fromCents(cents)
}

function checkPrice({ cost, reward }) {
  if (toCents(cost) === 0 || toCents(reward) > toCents(cost)) throw fail('商品价格须大于零，佣金不能超过价格')
}

// 下单时核对页面所见门店与商品资料，选择后改名、迁址或变更款式均需重新确认。
function storeToken(p, s) {
  const values = [p.id, p.version, s.city_id, s.city_name, s.store_id, s.store_name, s.store_address, s.store_phone, s.store_hours]
  return createHash('sha256').update(JSON.stringify(values)).digest('hex')
}

// 指定模式记录可售门店，所有分店模式记录排除项。列表与成交共用此条件。
const available = `
  FROM products p
  JOIN city_stores s ON s.active=1
  JOIN cities t ON t.id=s.city_id AND t.active=1
  LEFT JOIN city_product_stores a ON a.product_id=p.id AND a.store_id=s.id
  WHERE p.channel='city' AND p.active=1
    AND ((p.scope='all' AND a.store_id IS NULL) OR (p.scope='selected' AND a.store_id IS NOT NULL))`

export async function pickupSnapshot(c, product, body) {
  if (body.address_id != null || body.address != null) throw fail('同城商品仅限自提')
  checkPrice(product)
  if (cityAmount(body.cost) !== product.cost) throw fail('商品价格已变化，请刷新后重新确认', 409)
  const [[store]] = await c.query(`SELECT t.id city_id,t.name city_name,s.id store_id,s.name store_name,
    s.address store_address,s.phone store_phone,s.hours store_hours
    ${available} AND s.city_id=? AND p.id=? AND s.id=? FOR UPDATE`, [id(body.city_id), product.id, id(body.store_id)])
  if (!store) throw fail('当前门店已不可购买，请刷新后重新选择', 409)
  if (body.store_token !== storeToken(product, store)) throw fail('商品或门店资料已变化，请刷新后重新选择', 409)
  return { ...store, channel: 'city', notice_read: 1 }
}

export async function insertOrder(c, fields) {
  if (fields.channel !== 'city') return (await c.query('INSERT INTO orders SET ?', [fields]))[0]
  for (let i = 0; i < 10; i++) {
    const pickup_code = String(randomInt(100000000)).padStart(8, '0')
    try {
      const [result] = await c.query('INSERT INTO orders SET ?', [{ ...fields, pickup_code }])
      return result
    } catch (e) {
      if (e.code !== 'ER_DUP_ENTRY' || !e.message.includes('uq_city_pickup_code')) throw e
    }
  }
  throw fail('提货码生成失败，请重试', 503)
}

async function catalog(c) {
  const [cities] = await c.query('SELECT * FROM cities ORDER BY sort_order,id')
  const [stores] = await c.query('SELECT * FROM city_stores ORDER BY city_id,id')
  const [products] = await c.query("SELECT * FROM products WHERE channel='city' ORDER BY sort_order,id DESC")
  const [links] = await c.query('SELECT * FROM city_product_stores ORDER BY product_id,store_id')
  const byProduct = new Map(products.map(p => [p.id, p]))
  for (const p of products) p.store_ids = []
  for (const row of links) byProduct.get(row.product_id)?.store_ids.push(row.store_id)
  return { cities, stores, products }
}

async function saveLocation(c, table, key, body) {
  const store = table === 'city_stores'
  let current = {}
  if (key) {
    const [[row]] = await c.query(`SELECT * FROM ${table} WHERE id=? FOR UPDATE`, [key])
    if (!row) throw fail('城市或门店不存在', 404)
    if (body.version !== row.version) throw conflict()
    current = row
  }
  const b = { ...current, ...body }
  const data = { version: (current.version ?? 0) + 1, name: field(b.name, store ? 200 : 80, '名称'), active: flag(b.active ?? true) }
  if (store) {
    const [[city]] = await c.query('SELECT id FROM cities WHERE id=? FOR UPDATE', [id(b.city_id)])
    if (!city) throw fail('城市不存在')
    Object.assign(data, {
      city_id: city.id, address: field(b.address, 500, '详细地址'),
      phone: field(b.phone, 50, '联系电话'), hours: field(b.hours, 200, '营业时间'),
      photo: storePhoto(b.photo),
    })
  } else {
    data.hot = flag(b.hot ?? false)
    data.sort_order = sortOrder(b.sort_order)
  }
  try {
    if (key) await c.query(`UPDATE ${table} SET ? WHERE id=?`, [data, key])
    else key = (await c.query(`INSERT INTO ${table} SET ?`, [data]))[0].insertId
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') throw fail('城市名称已存在', 409)
    throw e
  }
  return { id: key, ...data }
}

async function requireSellingStore(c, key) {
  const [[store]] = await c.query(`SELECT s.id ${available} AND p.id=? LIMIT 1 FOR UPDATE`, [key])
  if (!store) throw fail('上架前请至少选择一家有效营业门店')
}

async function saveProduct(c, key, body, productLists, productCategory) {
  let current = {}
  if (key) {
    const [[row]] = await c.query("SELECT * FROM products WHERE id=? AND channel='city' FOR UPDATE", [key])
    if (!row) throw fail('同城商品不存在', 404)
    if (body.version !== row.version) throw conflict()
    if (Object.hasOwn(body, 'active') && Object.keys(body).every(k => k === 'version' || k === 'active')) {
      const active = flag(body.active)
      await c.query("UPDATE products SET active=?,version=version+1 WHERE id=? AND channel='city'", [active, key])
      if (active && !row.active) await requireSellingStore(c, key)
      return { id: key, version: row.version + 1 }
    }
    const [links] = await c.query('SELECT store_id FROM city_product_stores WHERE product_id=?', [key])
    current = { ...row, store_ids: links.map(x => x.store_id) }
  }
  const b = { ...current, ...body }
  const scope = b.scope ?? 'selected'
  if (!['selected', 'all'].includes(scope)) throw fail('销售范围无效')
  if (key && scope !== current.scope && !body.store_ids) throw fail('切换范围时请重新确认门店')
  const storeIds = ids(b.store_ids ?? [])
  const active = flag(b.active === undefined ? false : b.active)
  if (storeIds.length) {
    const [stores] = await c.query('SELECT id FROM city_stores WHERE id IN (?) FOR UPDATE', [storeIds])
    if (stores.length !== storeIds.length) throw fail('门店不存在')
  }
  const { options, images } = productLists(b)
  const fields = {
    channel: 'city', name: field(b.name, 200, '商品名'), category: productCategory(b.category),
    description: field(b.description ?? '', 16000, '商品详情', true), image: field(b.image ?? '', 1000, '商品图片', true),
    cost: cityAmount(b.cost), reward: cityAmount(b.reward), options: JSON.stringify(options),
    detail_images: JSON.stringify(images), active, scope, sort_order: sortOrder(b.sort_order),
    version: (current.version ?? 0) + 1,
  }
  checkPrice(fields)
  if (key) {
    await c.query('UPDATE products SET ? WHERE id=?', [fields, key])
    await c.query('DELETE FROM city_product_stores WHERE product_id=?', [key])
  } else key = (await c.query('INSERT INTO products SET ?', [fields]))[0].insertId
  if (storeIds.length) await c.query('INSERT INTO city_product_stores (product_id,store_id) VALUES ?', [storeIds.map(s => [key, s])])
  // 已上架商品允许最后一家门店停售，保留配置以便恢复。
  if (active && !current.active) await requireSellingStore(c, key)
  return { id: key, version: fields.version }
}

async function setStoreProducts(c, storeId, body) {
  const selected = new Set(ids(body.product_ids))
  const [products] = await c.query("SELECT id,scope,version FROM products WHERE channel='city' ORDER BY id FOR UPDATE")
  const [[store]] = await c.query('SELECT id FROM city_stores WHERE id=? FOR UPDATE', [storeId])
  if (!store) throw fail('门店不存在', 404)
  const [links] = await c.query('SELECT product_id FROM city_product_stores WHERE store_id=? FOR UPDATE', [storeId])
  const linked = new Set(links.map(row => row.product_id))
  const versions = {}
  for (const p of products) {
    const included = selected.has(p.id)
    selected.delete(p.id)
    const link = p.scope === 'selected' ? included : !included
    if (link === linked.has(p.id)) continue
    if (body.versions?.[p.id] !== p.version) throw conflict()
    if (link) await c.query('INSERT INTO city_product_stores (product_id,store_id) VALUES (?,?)', [p.id, storeId])
    else await c.query('DELETE FROM city_product_stores WHERE product_id=? AND store_id=?', [p.id, storeId])
    await c.query('UPDATE products SET version=version+1 WHERE id=?', [p.id])
    versions[p.id] = p.version + 1
  }
  if (selected.size) throw fail('同城商品不存在')
  return { versions }
}

export function cityRoutes(r, { db, admin, transaction, wrap, productLists, productCategory }) {
  r.get('/city/cities', wrap(async (_req, res) => {
    const [data] = await db.query('SELECT * FROM cities WHERE active=1 ORDER BY sort_order,id')
    res.json({ data })
  }))
  r.get('/city/products', wrap(async (req, res) => {
    const cityId = id(req.query.city_id)
    const [rows] = await db.query(`SELECT p.*,t.name city_name,s.id store_id,s.name store_name,s.address,s.phone,s.hours,s.photo store_photo
      ${available} AND s.city_id=? ORDER BY p.sort_order,p.id DESC,s.id`, [cityId])
    const products = new Map()
    for (const { city_name, store_id, store_name, address, phone, hours, store_photo, ...p } of rows) {
      if (!products.has(p.id)) products.set(p.id, { ...p, stores: [] })
      const store_token = storeToken(p, {
        city_id: cityId, city_name, store_id, store_name, store_address: address, store_phone: phone, store_hours: hours,
      })
      products.get(p.id).stores.push({ id: store_id, name: store_name, city_id: cityId, address, phone, hours, photo: store_photo, active: 1, store_token })
    }
    res.json({ data: [...products.values()] })
  }))
  r.get('/admin/city', admin, wrap(async (_req, res) => res.json({ data: await transaction(catalog) })))
  for (const [path, table] of Object.entries({ cities: 'cities', stores: 'city_stores', products: 'products' })) {
    const save = wrap(async (req, res) => {
      const key = req.params.id == null ? null : id(req.params.id)
      const data = await transaction(c => table === 'products'
        ? saveProduct(c, key, req.body, productLists, productCategory)
        : saveLocation(c, table, key, req.body))
      res.json({ data })
    })
    r.post(`/admin/city/${path}`, admin, save)
    r.put(`/admin/city/${path}/:id`, admin, save)
  }
  r.put('/admin/city/batch', admin, wrap(async (req, res) => {
    const items = req.body.items
    if (!Array.isArray(items) || !items.length) throw fail('请先选择商品')
    const changes = items.map(item => ({ id: id(item?.id), version: item.version, stores: ids(item.store_ids) }))
    changes.sort((a,b) => a.id - b.id)
    if (new Set(changes.map(item => item.id)).size !== changes.length) throw fail('商品重复')
    await transaction(async c => {
      const storeIds = [...new Set(changes.flatMap(item => item.stores))]
      if (storeIds.length) {
        const [stores] = await c.query('SELECT id FROM city_stores WHERE id IN (?) FOR UPDATE',[storeIds])
        if (stores.length !== storeIds.length) throw conflict()
      }
      for (const item of changes) {
        const [result] = await c.query("UPDATE products SET version=version+1 WHERE id=? AND channel='city' AND version=?", [item.id, item.version])
        if (!result.affectedRows) throw conflict()
        await c.query('DELETE FROM city_product_stores WHERE product_id=?',[item.id])
        if (item.stores.length) await c.query('INSERT INTO city_product_stores (product_id,store_id) VALUES ?', [item.stores.map(s=>[item.id,s])])
      }
    })
    res.json({ data: { updated: changes.length } })
  }))
  r.put('/admin/city/stores/:id/products', admin, wrap(async (req, res) => {
    res.json({ data: await transaction(c => setStoreProducts(c, id(req.params.id), req.body)) })
  }))
}
