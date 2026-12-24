// Only the current visible page may commit, even if a late response ignores abort.
export function catalogPoll(read, commit, failed) {
  let enabled = false, away = false, timer, request
  const visible = () => enabled && !away && !document.hidden
  function cancel() {
    request?.abort()
    request = null
  }
  async function tick() {
    if (!visible() || request) return
    const current = request = new AbortController()
    const timeout = setTimeout(() => current.abort(), 15000)
    try {
      const rows = await read(current.signal)
      if (request === current && visible() && !current.signal.aborted) commit(rows)
    } catch (error) {
      if (request === current && visible()) failed(error)
    } finally {
      clearTimeout(timeout)
      if (request === current) request = null
    }
  }
  function sync() {
    if (!visible()) {
      clearInterval(timer)
      timer = undefined
      cancel()
    } else if (timer === undefined) {
      timer = setInterval(tick, 10000)
      tick()
    }
  }
  function hide() { away = true; sync() }
  function show() { away = false; sync() }
  document.addEventListener('visibilitychange', sync)
  window.addEventListener('pagehide', hide)
  window.addEventListener('pageshow', show)
  return {
    enable(value) { enabled = value; sync() },
    refresh() { cancel(); return tick() },
    dispose() {
      enabled = false
      sync()
      document.removeEventListener('visibilitychange', sync)
      window.removeEventListener('pagehide', hide)
      window.removeEventListener('pageshow', show)
    }
  }
}

export function productChange(previous, next) {
  if (!next) return previous.stores ? '商品已下架或本城已无可售门店' : '商品已下架'
  if (!next.stores && next.stock < 1) return '商品已售罄'
  const changes = []
  if (previous.cost !== next.cost) changes.push('价格')
  if (previous.stock !== next.stock) changes.push('库存')
  if (previous.name !== next.name || previous.reward !== next.reward) changes.push('商品信息')
  if (JSON.stringify(previous.options) !== JSON.stringify(next.options)) changes.push('款式')
  if (previous.stores && JSON.stringify(previous.stores) !== JSON.stringify(next.stores)) changes.push('自提门店或商品资料')
  return changes.length ? changes.join('、') + '已变化' : ''
}
