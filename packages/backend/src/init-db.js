import 'dotenv/config'
import { readFile } from 'node:fs/promises'
import mysql from 'mysql2/promise'
import { databaseOptions } from './db.js'

const connection = await mysql.createConnection({ ...databaseOptions(), multipleStatements: true })
try {
  await connection.query('SET SESSION lock_wait_timeout=10')
  const schema = await readFile(new URL('../schema.sql', import.meta.url), 'utf8')
  await connection.query(schema)
  const [usernameIndexes] = await connection.query("SELECT INDEX_NAME FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='users' GROUP BY INDEX_NAME HAVING MIN(NON_UNIQUE)=0 AND COUNT(*)=1 AND MAX(COLUMN_NAME)='username'")
  for (const {INDEX_NAME} of usernameIndexes) {
    if (!/^[A-Za-z0-9_]+$/.test(INDEX_NAME)) throw new Error('invalid index name')
    await connection.query('ALTER TABLE users DROP INDEX `' + INDEX_NAME + '`')
  }
  const [[categoryColumn]] = await connection.query("SELECT COUNT(*) AS count FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'products' AND COLUMN_NAME = 'category'")
  if (!categoryColumn.count) await connection.query("ALTER TABLE products ADD COLUMN category VARCHAR(40) NOT NULL DEFAULT '未分类' AFTER name")
  const [[sortColumn]]=await connection.query("SELECT COUNT(*) AS count FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='products' AND COLUMN_NAME='sort_order'")
  if(!sortColumn.count)await connection.query('ALTER TABLE products ADD COLUMN sort_order INT NOT NULL DEFAULT 0')
  const [[commissionColumn]]=await connection.query("SELECT COUNT(*) AS count FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='users' AND COLUMN_NAME='commission_balance'")
  if(!commissionColumn.count)await connection.query('ALTER TABLE users ADD COLUMN commission_balance DECIMAL(12,2) NOT NULL DEFAULT 0')
  const [[usedColumn]]=await connection.query("SELECT COUNT(*) AS count FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='orders' AND COLUMN_NAME='commission_used'")
  if(!usedColumn.count)await connection.query('ALTER TABLE orders ADD COLUMN commission_used DECIMAL(12,2) NULL DEFAULT NULL')
  const [[walletColumn]] = await connection.query("SELECT COUNT(*) AS count FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='orders' AND COLUMN_NAME='reward_wallet'")
  if (!walletColumn.count) await connection.query("ALTER TABLE orders ADD COLUMN reward_wallet ENUM('product','commission') NULL DEFAULT NULL")
  const [[receiptColumn]] = await connection.query("SELECT COUNT(*) AS count FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND COLUMN_NAME = 'received_at'")
  if (!receiptColumn.count) await connection.query('ALTER TABLE orders ADD COLUMN received_at TIMESTAMP NULL DEFAULT NULL AFTER notice_read')
  const [[typeColumn]] = await connection.query("SELECT COLUMN_TYPE AS column_type FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'coupon_transactions' AND COLUMN_NAME = 'type'")
  if (!typeColumn.column_type.includes('reward_reversal')) await connection.query("ALTER TABLE coupon_transactions MODIFY COLUMN type ENUM('topup','purchase','reward','transfer_in','transfer_out','withdrawal','withdrawal_refund','order_cancel_refund','reward_reversal') NOT NULL")
  const [[last4Column]]=await connection.query("SELECT COUNT(*) AS count FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='withdrawals' AND COLUMN_NAME='account_last4'")
  if(!last4Column.count)await connection.query("ALTER TABLE withdrawals ADD COLUMN account_last4 CHAR(4) NOT NULL DEFAULT '' AFTER account_number")
  const [[alipayColumn]]=await connection.query("SELECT COUNT(*) AS count FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='users' AND COLUMN_NAME='alipay_account'")
  if(!alipayColumn.count)await connection.query('ALTER TABLE users ADD COLUMN alipay_account VARCHAR(255) NULL AFTER password_hash')
  const [[proofColumn]]=await connection.query("SELECT COUNT(*) AS count FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='withdrawals' AND COLUMN_NAME='proof_file'")
  if(!proofColumn.count)await connection.query('ALTER TABLE withdrawals ADD COLUMN proof_file VARCHAR(100) NULL, ADD COLUMN transfer_note VARCHAR(500) NULL')
  const [[accountColumn]]=await connection.query("SELECT CHARACTER_MAXIMUM_LENGTH AS max_length FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='withdrawals' AND COLUMN_NAME='account_number'")
  if(accountColumn.max_length<255)await connection.query('ALTER TABLE withdrawals MODIFY COLUMN account_number VARCHAR(255) NOT NULL')
  for (const [table, columns] of Object.entries({
    cities: ['version INT UNSIGNED NOT NULL DEFAULT 1'],
    city_stores: ['version INT UNSIGNED NOT NULL DEFAULT 1', 'photo VARCHAR(100) NULL'],
    products: [
      "channel ENUM('normal','city') NOT NULL DEFAULT 'normal'",
      "scope ENUM('selected','all') NOT NULL DEFAULT 'selected'",
      "version INT UNSIGNED NOT NULL DEFAULT 1",
    ],
    orders: [
      "channel ENUM('normal','city') NOT NULL DEFAULT 'normal'",
      "city_id BIGINT UNSIGNED NULL",
      "city_name VARCHAR(80) NULL",
      "store_id BIGINT UNSIGNED NULL",
      "store_name VARCHAR(200) NULL",
      "store_address VARCHAR(500) NULL",
      "store_phone VARCHAR(50) NULL",
      "store_hours VARCHAR(200) NULL",
      "city_pickup_code VARCHAR(100) GENERATED ALWAYS AS (CASE WHEN channel='city' THEN pickup_code END) VIRTUAL",
    ],
  })) {
    const [rows] = await connection.query('SELECT COLUMN_NAME AS name, IS_NULLABLE AS nullable FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=?', [table])
    const changes = columns.filter(def => !rows.some(r => r.name === def.split(' ')[0])).map(def => 'ADD COLUMN ' + def)
    if (table === 'orders') {
      if (rows.some(r => r.name === 'address' && r.nullable === 'NO')) changes.push('MODIFY COLUMN address JSON NULL')
      const [indexes] = await connection.query("SHOW INDEX FROM orders WHERE Key_name='uq_city_pickup_code'")
      if (!indexes.length) changes.push('ADD UNIQUE KEY uq_city_pickup_code (city_pickup_code)')
    }
    if (changes.length) await connection.query(`ALTER TABLE ${table} ${changes.join(', ')}`)
  }
  const cities = ['北京','上海','广州','深圳','杭州','成都','重庆','武汉','南京','西安','长沙','天津','苏州','郑州','青岛','东莞']
  const [[firstCity]] = await connection.query('SELECT id FROM cities LIMIT 1')
  if (!firstCity) await connection.query('INSERT INTO cities (name,hot,sort_order) VALUES ?', [cities.map((name, i) => [name, i < 6, i])])
  console.log('数据库表初始化完成')
} finally {
  await connection.end()
}
