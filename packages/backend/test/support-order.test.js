import test from 'node:test'
import assert from 'node:assert/strict'
import { isBuiltin } from 'node:module'
import { supportUsersSql } from '../src/support-users.js'
import { createSupportInbox } from '../../admin/src/supportInbox.js'

test('过滤和排序均在截取 500 人之前', () => {
  assert.match(supportUsersSql, /HAVING pending > 0\s+ORDER BY pending DESC, last_id DESC\s+LIMIT 500/i)
})

test('只取待回复用户，回复保留历史，新留言恢复显示', {
  skip: !isBuiltin('node:sqlite')
}, async t => {
  const { DatabaseSync } = await import('node:sqlite')
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  db.exec(`
    CREATE TABLE users(id INTEGER PRIMARY KEY, username TEXT, phone TEXT);
    CREATE TABLE support_messages(id INTEGER PRIMARY KEY, user_id INTEGER, sender TEXT);
    INSERT INTO support_messages(user_id, sender) VALUES
      (1,'user'), (1,'user'), (2,'user'), (2,'admin'), (2,'user'), (3,'user');
  `)
  const addUser = db.prepare('INSERT INTO users(id) VALUES (?)')
  const send = db.prepare('INSERT INTO support_messages(user_id,sender) VALUES (?,?)')
  for (let id = 1; id <= 504; id++) {
    addUser.run(id)
    if (id > 3 && id < 504) send.run(id, 'admin')
  }
  const list = db.prepare(supportUsersSql)
  const rows = () => list.all().map(u => [u.id, u.pending])
  assert.deepEqual(rows(), [[1, 2], [3, 1], [2, 1]])
  send.run(1, 'admin')
  assert.deepEqual(rows(), [[3, 1], [2, 1]])
  send.run(1, 'user')
  assert.deepEqual(rows(), [[1, 1], [3, 1], [2, 1]])
  assert.equal(db.prepare('SELECT COUNT(*) n FROM support_messages WHERE user_id=1').get().n, 4)
  for (let id = 4; id <= 503; id++) send.run(id, 'user')
  send.run(2, 'user')
  assert.equal(rows().length, 500)
  assert.deepEqual(rows().slice(0, 2), [[2, 2], [503, 1]])
})

const a = { id: 1, pending: '1' }, b = { id: 2, pending: 2 }

test('回复成功清空当前会话和草稿，过滤数值和字符串零，无删除请求', async () => {
  const calls = []
  const inbox = createSupportInbox(async (path, options) => {
    calls.push([path, options?.method])
    if (path === '/admin/support') return [b, { id: 1, pending: '0' }, { id: 3, pending: 0 }]
    return [{ id: 10 }]
  }, assert.fail)
  await inbox.select(a)
  inbox.draft = '回复'
  await inbox.reply()
  assert.deepEqual(calls, [['/admin/support/1', undefined], ['/admin/support/1', 'POST'], ['/admin/support', undefined]])
  assert.deepEqual(inbox.users, [b])
  assert.equal(inbox.user, null)
  assert.deepEqual(inbox.messages, [])
  assert.equal(inbox.draft, '')
})

test('回复期间切换用户，保留另一用户的消息和草稿', async () => {
  let finish
  const inbox = createSupportInbox((path, options) => {
    if (options) return new Promise(resolve => { finish = resolve })
    return path === '/admin/support' ? [b] : [{ id: 20 }]
  }, assert.fail)
  await inbox.select(a)
  inbox.draft = '给甲'
  const sent = inbox.reply()
  await inbox.select(b)
  assert.equal(inbox.draft, '')
  inbox.draft = '给乙'
  finish()
  await sent
  assert.equal(inbox.user, b)
  assert.deepEqual(inbox.messages, [{ id: 20 }])
  assert.equal(inbox.draft, '给乙')
})

test('回复失败保留会话和草稿，可重试', async () => {
  const errors = []
  const inbox = createSupportInbox(async (_, options) => {
    if (options) throw Error('发送失败')
    return [{ id: 10 }]
  }, error => errors.push(error.message))
  await inbox.select(a)
  inbox.draft = '重试'
  await inbox.reply()
  assert.deepEqual(errors, ['发送失败'])
  assert.equal(inbox.user, a)
  assert.equal(inbox.draft, '重试')
  assert.equal(inbox.busy, false)
})
