<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { catalogPoll, productChange } from './catalog.js'
import { categoryName, filterProducts } from '../../shared/categories.js'
import { secureId } from './secure-id.js'
import PickupTicket from './PickupTicket.vue'

const props = defineProps({ api: Function, loggedIn: Boolean, me: Object, visible: Boolean })
const emit = defineEmits(['login', 'notify', 'purchased', 'leave', 'refresh'])
const cities = ref([]), city = ref(null), choosing = ref(false), cityQuery = ref('')
const products = ref([]), query = ref(''), category = ref(''), count = ref(10)
const product = ref(null), store = ref(null), storeQuery = ref(''), variant = ref('')
const failedPhotos = ref(new Set())
const loading = ref(false), failed = ref(false), busy = ref(false), ticket = ref(null)
const pending = ref(null), retryHint = ref(''), needsLogin = ref(false)
function setRetryStatus(status) {
  needsLogin.value = status === 401 || status === 403
  retryHint.value = needsLogin.value ? '登录失效或账户无权限。请用原账号重新登录，再按原请求重试。'
    : status === 429 ? '操作频繁，请稍后按原请求重试。'
    : '请先查看订单，未确认时按原请求重试，避免重复扣券。'
}
const cityKey = 'cym-city-id'
const pendingKey = computed(() => 'cym-city-purchase-' + props.me?.id)
watch(() => props.me?.id, id => {
  pending.value = id ? JSON.parse(sessionStorage.getItem(pendingKey.value) || 'null') : null
  setRetryStatus()
  if (pending.value) choosing.value = false
}, { immediate: true })

const cityGroups = computed(() => {
  const all = cities.value.filter(c => c.name.includes(cityQuery.value.trim()))
  return [{ title: '热门城市', items: all.filter(c => Number(c.hot)) }, { title: '全部城市', items: all }]
})
const categories = computed(() => [...new Set(products.value.map(p => categoryName(p.category)))])
const matches = computed(() => filterProducts(products.value, category.value, query.value))
const stores = computed(() => product.value.stores.filter(s =>
  [s.name, s.address].some(text => text.toLowerCase().includes(storeQuery.value.trim().toLowerCase()))))
const choices = computed(() => asList(product.value.options))
const checkoutLabel = computed(() => {
  if (busy.value) return '正在提交…'
  if (pending.value) return '请先处理未确认订单'
  if (!props.loggedIn) return '登录后购买'
  if (!props.me?.id) return '重新加载账户信息'
  if (Number(props.me.is_root)) return '根账户不能购买'
  if (!store.value) return '请选择自提门店'
  if (choices.value.length && variant.value === '') return '请选择款式'
  return '确认购买 · ' + product.value.cost + ' 券'
})
const productAlert = ref('')
const blocked = computed(() => !!productAlert.value || busy.value || Boolean(pending.value) || Boolean(props.loggedIn &&
  props.me?.id && (Number(props.me.is_root) || !store.value || (choices.value.length && variant.value === ''))))
const dialog = computed(() => Boolean(choosing.value || product.value || ticket.value))
function asList(value) {
  try {
    const list = typeof value === 'string' ? JSON.parse(value) : value
    return Array.isArray(list) ? list : []
  } catch { return [] }
}
function clearFilters() { category.value = query.value = '' }
watch([query, category], () => { count.value = 10 })
function scroll() {
  if (props.visible && !dialog.value && count.value < matches.value.length &&
    innerHeight + scrollY >= document.documentElement.scrollHeight - 300) count.value += 10
}
function back() {
  if (busy.value) return true
  if (ticket.value) ticket.value = null
  else if (product.value) product.value = null
  else if (choosing.value && city.value) choosing.value = false
  else return false
  return true
}
defineExpose({ back, updateTicket })
function close() { if (!back()) emit('leave') }

const active = row => row.active == null || Number(row.active) === 1
const bySort = (a,b) => Number(a.sort_order || 0) - Number(b.sort_order || 0)
async function readCatalog(signal) {
  const id = localStorage.getItem(cityKey)
  const opts = { signal, cache: 'no-store' }
  const list = await props.api('/city/cities', opts)
  const available = list.filter(active).sort(bySort)
  const current = available.find(c => String(c.id) === id)
  if (!current || signal.aborted) return { available, rows: [] }
  const rows = await props.api('/city/products?city_id=' + current.id, opts)
  const unique = new Map()
  for (const p of rows.filter(active).sort(bySort)) {
    const stores = p.stores.filter(s => active(s) && String(s.city_id) === id)
    if (stores.length) unique.set(p.id, { ...p, stores })
  }
  return { available, current, rows: [...unique.values()] }
}

const cityPoll = catalogPoll(readCatalog, ({ available, current, rows }) => {
  loading.value = failed.value = false
  cities.value = available
  products.value = rows
  if (!current) {
    if (city.value) emit('notify', '当前城市已停用，请重新选择城市')
    localStorage.removeItem(cityKey)
    city.value = product.value = store.value = null
    choosing.value = !pending.value && !ticket.value
    return
  }
  city.value = current
  if (!product.value) return
  const next = rows.find(p => p.id === product.value.id)
  const reason = productChange(product.value, next)
  if (reason) {
    productAlert.value = reason + '，请关闭后重新选择'
    store.value = null
    variant.value = ''
  }
  if (next) product.value = next
}, () => {
  if (loading.value) failed.value = true
  loading.value = false
})
watch(() => props.visible, visible => cityPoll.enable(visible))
function load() {
  loading.value = true
  failed.value = false
  cityPoll.refresh()
}
function selectCity(item) {
  city.value = item
  localStorage.setItem(cityKey, String(item.id))
  choosing.value = false
  clearFilters()
  count.value = 10
  window.scrollTo(0, 0)
  products.value = []
  product.value = store.value = null
  load()
}
function openProduct(p) {
  productAlert.value = ''
  failedPhotos.value.clear()
  product.value = p
  storeQuery.value = variant.value = ''
  store.value = p.stores.length === 1 ? p.stores[0] : null
}
function purchase() {
  if (!props.loggedIn) return emit('login')
  if (!props.me?.id) return emit('refresh')
  if (blocked.value) return
  const p = product.value, s = store.value
  const body = { request_id: secureId(), city_id: city.value.id, store_id: s.id, store_token: s.store_token,
    product_id: p.id, variant: variant.value, cost: p.cost }
  const snapshot = { product_name: p.name, variant: choices.value.find(o => o.id === variant.value)?.label,
    city_name: city.value.name, store_name: s.name, store_address: s.address,
    store_phone: s.phone, store_hours: s.hours, cost: p.cost }
  pending.value = { body, snapshot }
  sessionStorage.setItem(pendingKey.value, JSON.stringify(pending.value))
  submit()
}
async function submit() {
  if (busy.value || !pending.value) return
  const { body, snapshot } = pending.value
  const key = pendingKey.value
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 20000)
  busy.value = true
  try {
    const result = await props.api('/purchases', { method: 'POST', body, signal: controller.signal })
    sessionStorage.removeItem(key)
    pending.value = product.value = null
    ticket.value = { ...snapshot, ...result }
    emit('purchased', result.id)
  } catch (error) {
    // 只有明确的参数或业务拒绝才允许生成新请求号。
    if (error.status === 400 || error.status === 409) {
      pending.value = null
      sessionStorage.removeItem(key)
      emit('notify', error.message + '，请重新确认')
      product.value = null
      cityPoll.refresh()
    } else {
      product.value = null
      choosing.value = false
      setRetryStatus(error.status)
      window.scrollTo(0, 0)
      emit('notify', '订单结果未确认，请用原请求重试')
    }
  } finally {
    busy.value = false
    clearTimeout(timeout)
  }
}
function updateTicket(order) {
  if (order && ticket.value?.id === order.id) ticket.value = order
}
onMounted(() => {
  window.scrollTo(0, 0)
  loading.value = true
  cityPoll.enable(props.visible)
  window.addEventListener('scroll', scroll, { passive: true })
})
onUnmounted(() => {
  cityPoll.dispose()
  window.removeEventListener('scroll', scroll)
})
</script>

<template>
  <section class="city-shop">
    <div v-if="pending" class="pending">
      {{ pending.snapshot.product_name }} · {{ pending.snapshot.store_name }} · {{ pending.body.cost }} 券
      <p v-if="!busy" role="alert">{{ retryHint }}</p>
      <button v-if="needsLogin" class="outline" @click="emit('login')">重新登录原账号</button>
      <button v-else class="outline" :disabled="busy" @click="submit">{{ busy ? '正在提交订单…' : '订单结果未确认，按原请求重试' }}</button>
    </div>
    <div v-if="loggedIn && !me?.id && !pending" class="pending">
      账户信息尚未加载。若登录失效，请重新登录后查看未确认订单。
      <button class="link" @click="emit('login')">重新登录</button>
    </div>
    <div class="product-search">
      <button class="city-name" @click="cityQuery='';choosing=true">{{ city?.name || '选城市' }} ▾</button>
      <input v-model="query" placeholder="搜索同城商品" type="search">
    </div>
    <div class="hint">仅限到店自提，不提供邮寄</div>
    <div v-if="loading" class="empty">正在加载…</div>
    <div v-else-if="failed" class="empty">加载失败<button class="link" @click="load()">重试</button></div>
    <div v-else-if="!products.length" class="empty">本城暂未上架商品<button class="link" @click="cityQuery='';choosing=true">切换城市</button></div>
    <template v-else>
      <div class="category-list">
        <button :class="{active:!category}" @click="category=''">全部</button>
        <button v-for="c in categories" :key="c" :class="{active:category===c}" @click="category=c">{{ c }}</button>
      </div>
      <div class="grid">
        <article v-for="p in matches.slice(0,count)" :key="p.id" class="product" @click="openProduct(p)">
          <img v-if="p.image" :src="p.image" :alt="p.name">
          <div v-else class="product-placeholder">✿</div>
          <div class="product-body">
            <b>{{ p.name }}</b>
            <div><strong>{{ p.cost }} <small>券</small></strong></div>
            <div class="product-foot"><span>{{ p.stores.length }} 家门店可提</span></div>
          </div>
        </article>
      </div>
      <button v-if="count < matches.length" class="link load-more" @click="count+=10">加载更多商品</button>
      <div v-if="!matches.length" class="empty">没有找到相关商品<button class="link" @click="clearFilters">清空筛选</button></div>
    </template>
    <div v-if="dialog" class="overlay" @click.self="close">
      <section class="sheet" role="dialog" aria-modal="true">
        <header>{{ ticket ? '提货凭证' : product ? '确认自提信息' : '选择城市' }}
          <button class="close" aria-label="关闭" @click="close">×</button>
        </header>
        <div v-if="ticket" class="content">
          <PickupTicket :order="ticket" @notify="emit('notify',$event)" />
          <button class="primary" @click="close">继续逛同城</button>
        </div>
        <template v-else-if="product">
          <div class="content">
            <div class="summary">
              <img v-if="product.image" :src="product.image" alt="">
              <div><b>{{ product.name }}</b><div class="price">{{ product.cost }} 券</div>
              <small>仅限自提 · 不提供邮寄</small></div>
            </div>
            <p>{{ product.description }}</p>
            <select v-if="choices.length" v-model="variant" :disabled="busy">
              <option value="">请选择款式</option>
              <option v-for="o in choices" :key="o.id" :value="o.id">{{ o.label }}</option>
            </select>
            <h4>选择自提门店（{{ city.name }}）</h4>
            <input v-if="product.stores.length>1" v-model="storeQuery" type="search" placeholder="搜索店名或地址">
            <label v-for="s in stores" :key="s.id" :class="{chosen:store?.id===s.id}">
              <input type="radio" v-model="store" :value="s" :disabled="busy">
              <img v-if="s.photo && !failedPhotos.has(s.photo)" class="store-photo" :src="s.photo"
                :alt="s.name+'门店照片'" loading="lazy" @error="failedPhotos.add(s.photo)">
              <span v-else class="store-photo">暂无照片</span>
              <span class="store-info"><b>{{ s.name }}</b><br>{{ s.address }}<br>{{ s.phone }} · {{ s.hours || '营业时间请咨询门店' }}</span>
            </label>
            <p v-if="!stores.length">没有匹配门店，请更换关键词</p>
            <img v-for="url in asList(product.detail_images)" :key="url" :src="url" class="details" alt="商品详情">
          </div>
          <footer>
            <div v-if="productAlert" role="alert">{{ productAlert }}</div>
            <div v-else-if="store">自提地点　<b>{{ store.name }}</b> · {{ store.address }}</div>
            <button class="primary" :disabled="blocked" @click="purchase">
              {{ checkoutLabel }}
            </button>
          </footer>
        </template>
        <div v-else class="content">
          <input v-model="cityQuery" type="search" placeholder="搜索城市">
          <div v-for="group in cityGroups" :key="group.title">
            <h4 v-if="group.items.length">{{ group.title }}</h4>
            <div class="cities">
              <button v-for="c in group.items" :key="c.id" :class="{chosen:city?.id===c.id}" @click="selectCity(c)">{{ c.name }}</button>
            </div>
          </div>
          <p v-if="loading">加载中…</p>
          <p v-else-if="failed">加载失败<button class="link" @click="load()">重试</button></p>
          <p v-else-if="!cityGroups[1].items.length">{{ cityQuery ? '没有找到相关城市' : '暂无开通城市' }}</p>
        </div>
      </section>
    </div>
  </section>
</template>

<style scoped>
:global(.app .toast){max-width:92vw;width:max-content;white-space:normal;overflow-wrap:anywhere}
.city-shop{overflow-wrap:anywhere}
.pending{margin:10px;font-size:14px}
.product-search .city-name{font-size:15px;font-weight:700;color:#bd2024;border-right:1px solid #eee;margin-right:8px;max-width:42%}
.hint{margin:8px 12px 12px;font-size:13px;color:#b63c23}
.sheet{display:flex;flex-direction:column;padding:0 0 env(safe-area-inset-bottom);overflow:hidden;max-height:92vh;max-height:92dvh}
header{text-align:center;font-weight:700;padding:15px;border-bottom:1px solid #eee}
.close{top:4px;right:8px}
.content{overflow:auto;overscroll-behavior:contain;padding:14px}
.content input[type=search]{width:100%;padding:10px;border:0;border-radius:9px;background:#f6f6f6;font-size:14px}
.cities{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.cities button,label{border:1px solid #eee;background:#fafafa;border-radius:8px;padding:10px 4px;color:#333;font-size:14px}
h4{margin:14px 0 8px;font-size:15px}
label{display:flex;align-items:start;gap:6px;margin-top:8px;line-height:1.65;accent-color:#da272a}
label.chosen,.cities button.chosen{background:#fff5f4;border-color:#ef5555;color:#b61f22}
.summary{display:flex;gap:12px;align-items:center}
.summary img{width:80px;height:80px;object-fit:cover;border-radius:8px}
.store-photo{flex:none;width:clamp(52px,17vw,72px);aspect-ratio:1;object-fit:cover;border-radius:8px;display:grid;place-items:center;background:#f1ece8;color:#76645c;font-size:12px}
.store-info{min-width:0;overflow-wrap:anywhere}
.price{color:#da272a;font-weight:bold;font-size:19px;margin:4px 0}
.details{display:block;width:100%;margin-top:10px}
footer{padding:10px 14px;border-top:1px solid #eee}
footer div{font-size:14px;margin-bottom:8px;max-height:17vh;overflow:auto;overscroll-behavior:contain}
button:disabled{opacity:.6}
</style>
