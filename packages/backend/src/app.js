import { productToken } from './commerce/product-check.js'
import express from 'express'
import jwt from 'jsonwebtoken'
import { rateLimit } from 'express-rate-limit'
import { routes } from './routes.js'
import path from 'node:path'

export function createApp({ db, secret, uploadDir = process.env.UPLOAD_DIR || path.resolve('uploads') } = {}) {
  const app = express()
  app.disable('x-powered-by')
  app.set('trust proxy', 'loopback')
  app.use(express.json({ limit: '1mb' }))
  const loginLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, skipSuccessfulRequests: true, standardHeaders: 'draft-7', legacyHeaders: false, message: { message: '尝试次数过多，请稍后再试' } })
  app.use(['/api/auth/login', '/api/admin/login'], loginLimit)
  app.use(['/api/auth/register', '/api/transfer', '/api/withdrawals'], rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, skipSuccessfulRequests: true, standardHeaders: 'draft-7', legacyHeaders: false, message: { message: '尝试次数过多，请稍后再试' } }))
  app.get('/api/health', (_req, res) => res.json({ ok: true }))
  app.use('/api/uploads', express.static(uploadDir, { dotfiles: 'deny', index: false, setHeaders: res => res.setHeader('X-Content-Type-Options', 'nosniff') }))
  const auth = (req, res, next) => {
    try { req.identity = jwt.verify((req.headers.authorization || '').replace(/^Bearer\s+/i, ''), secret); next() }
    catch { res.status(401).json({ message: '请先登录' }) }
  }
  app.get('/api/products', async (_req, res, next) => {
    try { const [data] = await db.query("SELECT * FROM products WHERE active = 1 AND channel='normal' ORDER BY sort_order ASC, id DESC"); res.json({ data: data.map(p => ({ ...p, product_token: productToken(p) })) }) } catch (error) { next(error) }
  })
  app.get('/api/me', auth, async (req, res, next) => {
    try { if (req.identity.role !== 'user') return res.status(403).json({ message: '无权限' }); const [[data]] = await db.query("SELECT u.id,u.phone,u.username,u.invite_code,u.is_root,u.balance,u.commission_balance,u.purchase_count,(SELECT COALESCE(SUM(o.cost-COALESCE(o.commission_used,0)),0) FROM orders o WHERE o.user_id=u.id AND o.status <> 'cancelled') product_spent FROM users u WHERE u.id = ? AND u.status = ?", [req.identity.id, 'active']); if (!data) return res.status(401).json({ message: '账户不可用' }); data.commission_unlocked = true; res.json({ data }) } catch (error) { next(error) }
  })
  app.use('/api', routes(db, secret, uploadDir))
  app.use((error, _req, res, _next) => { const status = error.status || (error.code === 'ER_DUP_ENTRY' ? 409 : 500); if (status === 500) console.error('API error:', error.code || error.name); res.status(status).json({ message: status === 500 ? '系统暂时不可用' : (error.code === 'ER_DUP_ENTRY' ? (/['`.]phone['`]/.test(String(error.sqlMessage||'')) ? '手机号已注册' : '数据已存在，请检查后重试') : error.message) }) })
  return app
}
