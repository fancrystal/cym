export function createSupportInbox(api, notice) {
  let listRequest = 0, selection = 0
  return {
    users: [], user: null, messages: [], draft: '', busy: false,
    async load(silent = false) {
      const request = ++listRequest
      try {
        const rows = await api('/admin/support')
        if (request === listRequest) this.users = rows.filter(u => Number(u.pending) > 0)
      } catch (error) { if (!silent) notice(error) }
    },
    async select(user) {
      const request = ++selection
      if (this.user?.id !== user.id) this.draft = ''
      this.user = user
      this.messages = []
      try {
        const rows = await api('/admin/support/' + user.id)
        if (request === selection) this.messages = rows
      } catch (error) { notice(error) }
    },
    async reply() {
      if (this.busy || !this.user) return
      const id = this.user.id, content = this.draft, request = selection
      this.busy = true
      try {
        await api('/admin/support/' + id, { method: 'POST', body: { content } })
        this.users = this.users.filter(u => u.id !== id)
        if (request === selection && this.draft === content) {
          ++selection
          this.user = null
          this.messages = []
          this.draft = ''
        }
        await this.load()
      } catch (error) { notice(error) }
      finally { this.busy = false }
    },
    async clear() {
      if (this.busy || !this.user || !this.messages.length) return
      const user = this.user, last = this.messages.at(-1).id, request = selection
      if (!confirm('确定清理该用户当前全部留言？清理后用户端也无法查看，操作无法撤销。')) return
      this.busy = true
      try {
        const result = await api('/admin/support/' + user.id, { method: 'DELETE', body: { last_id: last } })
        if (request === selection) await this.select(user)
        await this.load()
        notice('已清理 ' + result.deleted + ' 条留言')
      } catch (error) { notice(error) }
      finally { this.busy = false }
    }
  }
}
