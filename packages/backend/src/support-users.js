export const supportUsersSql = `
  SELECT u.id, u.username, u.phone, MAX(m.id) AS last_id,
    SUM(m.sender='user' AND m.id > COALESCE((
      SELECT MAX(r.id) FROM support_messages r
      WHERE r.user_id=u.id AND r.sender='admin'
    ), 0)) AS pending
  FROM users u JOIN support_messages m ON m.user_id=u.id
  GROUP BY u.id, u.username, u.phone
  HAVING pending > 0
  ORDER BY pending DESC, last_id DESC
  LIMIT 500
`
