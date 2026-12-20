import { test } from 'node:test'
import assert from 'node:assert/strict'
import { listAdminUsers } from '../src/admin-users.js'

// Run the actual parameterized queries without a MySQL service or credentials.
const sqlite = await import('node:sqlite').catch(error => {
  if (error.code !== 'ERR_UNKNOWN_BUILTIN_MODULE') throw error
})

function withUsers(name, check) {
  test(name, { skip: !sqlite && 'Requires node:sqlite' }, async t => {
    const db = new sqlite.DatabaseSync(':memory:')
    t.after(() => db.close())
    db.exec(`CREATE TABLE users (id INTEGER PRIMARY KEY, phone TEXT, username TEXT,
      invite_code, parent_id, is_root, status, balance, purchase_count, created_at)`)
    const insert = db.prepare('INSERT INTO users(id,phone,username,parent_id) VALUES (?,?,?,?)')
    for (let id = 1; id <= 501; id++) {
      insert.run(id, id === 501 ? '13988880000' : '13000000000',
        id <= 101 ? '小明' : '小红', id === 501 ? 1 : null)
    }
    const adapter = { query: (sql, params = []) => [db.prepare(sql).all(...params)] }
    await check(query => listAdminUsers(adapter, query))
  })
}

withUsers('100 users per page in descending order, including users past the old cap', async list => {
  const first = await list({ pageSize: 500 })
  assert.equal(first.total, 501)
  assert.equal(first.pageSize, 100)
  assert.equal(first.totalPages, 6)
  assert.equal(first.data.length, 100)
  assert.equal(first.data[0].parent_username, '小明')
  assert.equal(first.data.at(-1).id, 402)
  assert.equal((await list({ page: '2' })).data[0].id, 401)
  const last = await list({ page: '99' })
  assert.equal(last.page, 6)
  assert.deepEqual(last.data.map(row => row.id), [1])
  for (const page of ['-1', '0', '1.5', 'abc']) assert.equal((await list({ page })).page, 1)
})

withUsers('search counts match rows and team counts include descendants outside the filter', async list => {
  const result = await list({ q: ' 明 ', page: '2' })
  assert.equal(result.total, 101)
  assert.equal(result.totalPages, 2)
  assert.deepEqual(result.data.map(row => row.id), [1])
  assert.equal(result.data[0].team_count, 1)
  assert.deepEqual((await list({ q: '8888' })).data.map(row => row.id), [501])
  assert.deepEqual((await list({ q: '42' })).data.map(row => row.id), [42])
  assert.deepEqual(await list({ q: 'missing', page: '2' }),
    { data: [], total: 0, page: 1, pageSize: 100, totalPages: 1 })
})
