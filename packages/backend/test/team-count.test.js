import { test } from 'node:test'
import assert from 'node:assert/strict'
import { countTeamMembers } from '../src/commerce/team-count.js'

test('团队人数包含所有层级，不包含本人和其他分支', () => {
  const counts = countTeamMembers([{id:1,parent_id:null},{id:2,parent_id:1},{id:3,parent_id:2},{id:4,parent_id:1},{id:5,parent_id:null}])
  assert.equal(counts.get(1),3); assert.equal(counts.get(2),1); assert.equal(counts.get(3)||0,0); assert.equal(counts.get(5)||0,0)
})
test('异常环形关系不会无限循环或把本人计算在内', () => {
  const counts = countTeamMembers([{id:1,parent_id:2},{id:2,parent_id:1}])
  assert.equal(counts.get(1),1); assert.equal(counts.get(2),1)
})
