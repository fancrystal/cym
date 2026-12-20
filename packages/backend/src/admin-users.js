import { countTeamMembers } from './commerce/team-count.js'

const pageSize = 100

export async function listAdminUsers(db, query) {
  const q = String(query.q || '').trim().slice(0, 100)
  const pattern = `%${q}%`
  const where = q ? 'WHERE u.username LIKE ? OR u.phone LIKE ? OR CAST(u.id AS CHAR) = ?' : ''
  const params = q ? [pattern, pattern, q] : []
  const [[{ total }]] = await db.query(`SELECT COUNT(*) AS total FROM users u ${where}`, params)
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const requested = Number(query.page)
  const page = Number.isSafeInteger(requested) && requested > 0 ? Math.min(requested, totalPages) : 1
  const [data] = await db.query(`
    SELECT u.id,u.phone,u.username,u.invite_code,u.parent_id,u.is_root,u.status,u.balance,
           u.purchase_count,u.created_at,p.username parent_username,p.phone parent_phone
    FROM users u LEFT JOIN users p ON p.id=u.parent_id
    ${where} ORDER BY u.id DESC LIMIT ? OFFSET ?`, [...params, pageSize, (page - 1) * pageSize])

  if (data.length) {
    // Descendants can be outside both the search results and the current page.
    const [relations] = await db.query('SELECT id,parent_id FROM users')
    const counts = countTeamMembers(relations)
    for (const row of data) row.team_count = counts.get(Number(row.id)) || 0
  }
  return { data, total: Number(total), page, pageSize, totalPages }
}
