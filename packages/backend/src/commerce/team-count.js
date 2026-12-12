export function countTeamMembers(relations) {
  const parents = new Map(relations.map(row => [Number(row.id), row.parent_id == null ? null : Number(row.parent_id)]))
  const counts = new Map()
  for (const id of parents.keys()) {
    const seen = new Set([id])
    let parent = parents.get(id)
    while (parent != null && parents.has(parent) && !seen.has(parent)) {
      seen.add(parent)
      counts.set(parent, (counts.get(parent) || 0) + 1)
      parent = parents.get(parent)
    }
  }
  return counts
}
