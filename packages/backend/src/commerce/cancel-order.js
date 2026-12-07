import { toCents, fromCents } from './money.js'
const fail = (message, status = 400) => Object.assign(new Error(message), { status })
export async function cancelOrder(c, id) {
  const [[order]] = await c.query('SELECT * FROM orders WHERE id = ? FOR UPDATE', [id])
  if (!order) throw fail('订单不存在', 404)
  if (order.status === 'cancelled' || order.received_at) throw fail('订单已取消或已收货，不能取消', 409)
  const [users] = await c.query('SELECT id, balance, commission_balance FROM users WHERE id IN (?, ?) ORDER BY id FOR UPDATE', [order.user_id, order.recipient_id])
  const buyer = users.find(u => Number(u.id) === Number(order.user_id)), recipient = users.find(u => Number(u.id) === Number(order.recipient_id))
  if (!buyer || !recipient) throw fail('订单账户不存在', 409)
  const isNew=order.commission_used != null
  if (toCents(isNew ? recipient.commission_balance : recipient.balance) < toCents(order.reward)) throw fail('收益接收账户余额不足，无法回收收益', 409)
  if(isNew){await c.query('UPDATE users SET commission_balance = commission_balance - ? WHERE id = ?', [order.reward, order.recipient_id]);await c.query('UPDATE users SET balance = balance + ?, commission_balance = commission_balance + ? WHERE id = ?', [fromCents(toCents(order.cost)-toCents(order.commission_used)),order.commission_used,order.user_id])}
  else {await c.query('UPDATE users SET balance = balance - ? WHERE id = ?', [order.reward, order.recipient_id]);await c.query('UPDATE users SET balance = balance + ? WHERE id = ?', [order.cost, order.user_id])}
  await c.query('UPDATE products SET stock = stock + 1 WHERE id = ?', [order.product_id])
  await c.query("INSERT INTO coupon_transactions (user_id,type,amount,description,order_id) VALUES (?, 'order_cancel_refund', ?, ?, ?), (?, 'reward_reversal', -?, ?, ?)", [order.user_id,order.cost,`取消订单退券 ${order.order_no}`,order.id,order.recipient_id,order.reward,`取消订单回收收益 ${order.order_no}`,order.id])
  await c.query("UPDATE orders SET status = 'cancelled', pickup_code = NULL, pickup_message = NULL, notice_read = 0 WHERE id = ?", [order.id])
}
