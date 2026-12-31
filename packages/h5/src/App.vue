<script setup>
import { ref, computed, onMounted, onUnmounted, watch } from 'vue'
import { catalogPoll, productChange } from './catalog.js'
import CityShop from './CityShop.vue'
import PickupTicket from './PickupTicket.vue'
import QRCode from 'qrcode'
import ProofThumb from './ProofThumb.vue'
import CommerceRules from './CommerceRules.vue'
import { inviteCodeFromUrl } from './invite.js'
import { secureId } from './secure-id.js'
import { isUnreadNotice } from './notice.js'
import { categoryOptions, filterProducts } from '../../shared/categories.js'
const tab = ref('shop'), token = ref(localStorage.getItem('cym-token') || ''), me = ref(null), products = ref([]), orders = ref([]), addresses = ref([]), transactions = ref([]), team = ref([]), message = ref(''), selected = ref(null), qr = ref(''), mode = ref('login'), unreadCount = ref(0)
const cityShop = ref(null), resumeCity = ref(false), orderChannel = ref('')
const filteredOrders = computed(() => orders.value.filter(o =>
  !orderChannel.value || (o.channel === 'city' ? 'city' : 'shop') === orderChannel.value))
function cityLogin() {
  if (token.value) logout()
  resumeCity.value = true
  mode.value = 'login'
  tab.value = 'login'
}
async function cityPurchased(id) {
  orderChannel.value = ''
  await refresh()
  cityShop.value?.updateTicket(orders.value.find(o => o.id === id))
}
const supportUnread=ref(0), supportMessages=ref([]), supportText=ref('')
async function supportCount(){if(token.value) supportUnread.value=(await api('/support/unread-count')).count}
let supportRequest=0,supportTimer
async function refreshSupport(silent=false){
  if(tab.value!=='support'||document.hidden||!token.value)return
  const serial=++supportRequest, session=token.value
  try{
    const rows=await api('/support/messages')
    if(serial!==supportRequest||tab.value!=='support'||session!==token.value||document.hidden)return
    supportMessages.value=rows
    const last=rows.at(-1);if(last)await api('/support/read',{method:'PUT',body:{last_id:last.id}})
    if(serial===supportRequest&&tab.value==='support'&&session===token.value)await supportCount()
  }catch(e){if(!silent&&serial===supportRequest)notify(e)}
}
async function openSupport(){tab.value='support';await refreshSupport()}
function supportVisible(){if(!document.hidden&&tab.value==='support')refreshSupport(true);else supportRequest++}
watch(tab,()=>{supportRequest++;if(tab.value==='support')refreshSupport(true)})
onMounted(()=>{document.addEventListener('visibilitychange',supportVisible);supportTimer=setInterval(()=>refreshSupport(true),10000)})
onUnmounted(()=>{supportRequest++;clearInterval(supportTimer);document.removeEventListener('visibilitychange',supportVisible)})
async function sendSupport(){if(busy.value)return;busy.value=true;try{await api('/support/messages',{method:'POST',body:{content:supportText.value}});supportText.value='';await openSupport()}catch(e){notify(e)}finally{busy.value=false}}
const category = ref('')
const searchQuery = ref('')
const categories = computed(() => [{ value: '', label: '全部' }, ...categoryOptions(products.value).map(label => ({ value: label, label }))])
const filteredProducts = computed(() => filterProducts(products.value, category.value, searchQuery.value))
const visibleCount=ref(10)
const visibleProducts=computed(()=>filteredProducts.value.slice(0,visibleCount.value))
function loadMoreProducts(){if(visibleCount.value<filteredProducts.value.length)visibleCount.value+=10}
function onShopScroll(){if(tab.value==='shop' && !selected.value && window.innerHeight+window.scrollY>=document.documentElement.scrollHeight-300)loadMoreProducts()}
watch([category,searchQuery],()=>{visibleCount.value=10})
const params = new URLSearchParams(location.hash.split('?')[1] || location.search)
const initialInvite=params.get('transfer_invite') || ''
const form = ref({ phone: '', username: '', password: '', alipay_account:'', invite_code: '' })
const address = ref({ contact_name:'',contact_phone:'',province:'',city:'',district:'',detail:'' }), transfer = ref({ phone:'',amount:'',password:'' }), addressId = ref(''), variant = ref(''), busy = ref(false)
const pendingProduct=ref(null)
const nativeApp=Boolean(window.CymNative?.postMessage)
const earnings=ref({total_reward:'0.00'}), withdrawals=ref([]), withdrawal=ref({amount:'',account_name:'',alipay_account:'',password:''}), withdrawalId=ref(secureId()), alipayStatus=ref({masked:''})
const withdrawalPreview=computed(()=>{const n=Number(withdrawal.value.amount);return Number.isSafeInteger(n)&&n>=50&&n%50===0?{fee:(n*0.10).toFixed(2),net:(n*0.90).toFixed(2)}:null})
const purchaseId = ref(secureId()), transferId = ref(secureId())
async function api(path, opts = {}) { const response = await fetch('/api' + path, { ...opts, headers: { 'Content-Type': 'application/json', ...(token.value ? { Authorization: `Bearer ${token.value}` } : {}), ...opts.headers }, body: opts.body ? JSON.stringify(opts.body) : undefined }); const data = await response.json(); if (!response.ok) throw Object.assign(new Error(data.message || '操作失败'), {status: response.status}); return data.data ?? data }
function notify(error) { message.value = error?.message || error; setTimeout(() => message.value = '', 3500) }
const productAlert = ref('')
function openProduct(p) {
  selected.value = p
  variant.value = ''
  productAlert.value = productChange(p, p)
}
const shopPoll = catalogPoll(
  signal => api('/products', { signal, cache: 'no-store' }),
  rows => {
    if (!Array.isArray(rows)) return
    products.value = rows
    if (!selected.value) return
    const next = rows.find(p => p.id === selected.value.id)
    const reason = productChange(selected.value, next)
    if (reason) {
      productAlert.value = reason + '，请关闭后重新选择'
      variant.value = ''
    }
    if (next) selected.value = next
  },
  () => {}
)
watch(tab, value => shopPoll.enable(value === 'shop'))
onMounted(() => shopPoll.enable(tab.value === 'shop'))
onUnmounted(shopPoll.dispose)

async function refresh() { try { if (token.value) { me.value = await api('/me'); [orders.value, addresses.value, transactions.value, team.value,earnings.value,withdrawals.value,alipayStatus.value] = await Promise.all(['/orders','/addresses','/transactions','/team','/team/earnings','/withdrawals','/account/alipay'].map(x => api(x))); unreadCount.value = (await api('/orders/unread-count')).count; await supportCount(); addressId.value = addresses.value[0]?.id || '' } } catch(e) { notify(e) } }
async function refreshNotices() { if (!token.value) return; try { const [list, unread] = await Promise.all([api('/orders'), api('/orders/unread-count')]); orders.value = list; unreadCount.value = unread.count; await supportCount() } catch { /* 后台暂不可用时保留上次状态，下次重试 */ } }
async function readNotice(order) { if (Number(order.notice_read)) return; try { await api('/orders/'+order.id+'/read',{method:'PUT'}); order.notice_read=1; unreadCount.value=(await api('/orders/unread-count')).count } catch(e) { notify(e) } }
async function confirmReceipt(order) { if (busy.value || !window.confirm('确认已收到商品？')) return; busy.value=true; try { await api('/orders/'+order.id+'/confirm',{method:'PUT',body:{}}); await refreshNotices(); notify('已确认收货') } catch(e) { notify(e) } finally { busy.value=false } }
async function login() { try { const result = await api('/auth/' + mode.value, { method:'POST', body:form.value }); token.value = result.token; localStorage.setItem('cym-token', token.value); await refresh(); tab.value = resumeCity.value ? 'city' : 'shop'; resumeCity.value=false } catch(e) { notify(e) } }
function logout() { resumeCity.value=false;orderChannel.value=''; localStorage.removeItem('cym-token'); token.value=''; me.value=null; unreadCount.value=0; supportUnread.value=0; supportMessages.value=[]; supportText.value=''; pendingProduct.value=null; selected.value=null; address.value={contact_name:'',contact_phone:'',province:'',city:'',district:'',detail:''}; transfer.value={phone:'',amount:'',password:''}; withdrawal.value={amount:'',account_name:'',alipay_account:'',password:''}; withdrawals.value=[]; earnings.value={total_reward:'0.00'}; alipayStatus.value={masked:''}; alipayForm.value={alipay_account:'',password:''}; form.value={phone:'',username:'',password:'',alipay_account:'',invite_code:''}; addresses.value=[]; orders.value=[]; transactions.value=[]; team.value=[]; addressId.value=''; qr.value=''; tab.value='shop' }
function openTab(value) { resumeCity.value=false; if(value==='orders')orderChannel.value=''; if(tab.value==='addresses' && value!=='addresses')pendingProduct.value=null; if (value !== 'shop' && value !== 'city' && !token.value) { tab.value='login'; return } tab.value=value; if (value === 'team') makeQr() }
async function makeQr() { if (!me.value?.invite_code) return; const link = `${location.origin}/#/login?transfer_invite=${me.value.invite_code}`; qr.value = await QRCode.toDataURL(link, { width: 220, margin: 1 }) }
async function copyInvite() { const link = `${location.origin}/#/login?transfer_invite=${me.value.invite_code}`; try { await navigator.clipboard.writeText(link); notify('邀请链接已复制') } catch { window.prompt('复制邀请链接', link) } }
function scanInvite(){if(window.CymNative?.postMessage)window.CymNative.postMessage(JSON.stringify({type:'scan'}));else notify('请使用手机扫码工具打开邀请链接')}
function shareInvite(){if(!me.value?.invite_code)return;const url=`https://cym.green/#/login?transfer_invite=${me.value.invite_code}`;if(window.CymNative?.postMessage)window.CymNative.postMessage(JSON.stringify({type:'share',url}));else copyInvite()}
function activateInvite(code){if(token.value && !confirm('当前已登录，是否退出后使用邀请码注册？'))return;if(token.value)logout();form.value.invite_code=code;mode.value='register';tab.value='login'}
function onInvite(event){const code=inviteCodeFromUrl(event.detail);if(!code){notify('二维码不是有效的商圈邀请链接');return}activateInvite(code)}
function onNativeBack(event){
  if (tab.value==='city' && cityShop.value?.back()) { event.preventDefault(); return }
  if (tab.value==='login' && resumeCity.value) { openTab('city'); event.preventDefault(); return }
  const close=document.querySelector('.proof-viewer .proof-close');if(close){close.click();event.preventDefault();return}if(selected.value){selected.value=null;event.preventDefault();return}if(tab.value==='addresses'&&pendingProduct.value){returnFromAddress();event.preventDefault();return}if(tab.value!=='shop'){tab.value=['transfer','records','withdrawal','addresses','support','rules','alipay'].includes(tab.value)?'profile':'shop';event.preventDefault()}}
function openPurchaseAddress(){if(!token.value){pendingProduct.value=null;selected.value=null;tab.value='login';return}pendingProduct.value=selected.value;selected.value=null;openTab('addresses')}
function returnFromAddress(){if(pendingProduct.value){selected.value=pendingProduct.value;pendingProduct.value=null;tab.value='shop'}else tab.value='profile'}
async function saveAddress() { try { if(address.value.detail.length>500) throw new Error('收货地址不能超过 500 字'); await api('/addresses'+(address.value.id?'/'+address.value.id:''), {method:address.value.id?'PUT':'POST',body:address.value}); notify('地址已保存'); address.value={contact_name:'',contact_phone:'',province:'',city:'',district:'',detail:''}; await refresh(); if(pendingProduct.value)returnFromAddress() } catch(e) { notify(e) } }
async function purchase() {
  if (busy.value || productAlert.value || !selected.value) return
  const p = selected.value
  if (options(p).length && !variant.value) return notify('请选择商品款式')
  if(!addressId.value){openPurchaseAddress();notify('请先填写收货地址');return}
  busy.value = true
  try {
    await api('/purchases', { method: 'POST', body: {
      product_id: p.id, cost: p.cost, product_token: p.product_token,
      address_id: Number(addressId.value), variant: variant.value, request_id: purchaseId.value
    } })
    purchaseId.value = secureId()
    selected.value = null
    orderChannel.value = ''
    notify('购买成功')
    await refresh()
    tab.value = 'orders'
  } catch (error) {
    if (error.status === 400 || error.status === 409) {
      if (selected.value?.id === p.id && /价格|库存|款式|下架|售罄|商品信息/.test(error.message))
        productAlert.value = error.message + '，请关闭后重新选择'
      shopPoll.refresh()
    }
    notify(error)
  } finally { busy.value = false }
}
async function send() { if(busy.value)return; busy.value=true; try { await api('/transfer',{method:'POST',body:{...transfer.value,request_id:transferId.value}}); transferId.value=secureId(); transfer.value={phone:'',amount:'',password:''}; notify('转赠成功'); await refresh() } catch(e) { notify(e) } finally { busy.value=false } }
const alipayForm=ref({alipay_account:'',password:''})
async function saveAlipay(){if(busy.value)return;busy.value=true;try{await api('/account/alipay',{method:'PUT',body:alipayForm.value});alipayForm.value={alipay_account:'',password:''};alipayStatus.value=await api('/account/alipay');notify('支付宝账号已保存');tab.value='profile'}catch(e){notify(e)}finally{busy.value=false}}
async function openWithdrawal(){tab.value='withdrawal';try{[withdrawals.value,alipayStatus.value]=await Promise.all([api('/withdrawals'),api('/account/alipay')])}catch(e){notify(e)}}
async function applyWithdrawal(){if(busy.value)return;if(!withdrawalPreview.value){notify('提现金额至少 50，且须为 50 的整数倍');return}const account=withdrawal.value.alipay_account.trim(), masked=account?'****'+account.slice(-4):alipayStatus.value.masked;if(!masked||!withdrawal.value.account_name.trim()){notify('请填写支付宝账号和收款人');return}if(!confirm(`确认提现 ${withdrawal.value.amount} 产品券，预计到账 ${withdrawalPreview.value.net} 元？\n收款人：${withdrawal.value.account_name}\n支付宝账号：${masked}`))return;busy.value=true;try{await api('/withdrawals',{method:'POST',body:{...withdrawal.value,request_id:withdrawalId.value}});withdrawalId.value=secureId();withdrawal.value={amount:'',account_name:'',alipay_account:'',password:''};await refresh();notify('提现申请已提交，等待审核')}catch(e){notify(e)}finally{busy.value=false}}
async function changeName() { const username = prompt('新用户名', me.value?.username); if (!username) return; try { await api('/account',{method:'PUT',body:{username}}); await refresh(); notify('用户名已修改') } catch(e) { notify(e) } }
async function changePassword() { const old_password = prompt('请输入原密码'); if (!old_password) return; const new_password = prompt('请输入新密码'); if (!new_password) return; try { await api('/account',{method:'PUT',body:{old_password,new_password}}); notify('密码已修改') } catch(e) { notify(e) } }
async function deleteAddress(id) { if (!confirm('删除此地址？')) return; try { await api('/addresses/'+id,{method:'DELETE'}); await refresh(); notify('地址已删除') } catch(e) { notify(e) } }
function editAddress(a) { address.value={...a,province:'',city:'',district:'',detail:[a.province,a.city,a.district,a.detail].filter(Boolean).join(' ')} }
function options(p) { try { return typeof p.options === 'string' ? JSON.parse(p.options) : (p.options || []) } catch { return [] } }
function detailImages(p) { try { return typeof p.detail_images === 'string' ? JSON.parse(p.detail_images) : (p.detail_images || []) } catch { return [] } }
let noticeTimer
onMounted(() => { window.addEventListener('scroll',onShopScroll,{passive:true});window.addEventListener('cym-invite',onInvite);window.addEventListener('cym-native-back',onNativeBack);if(/^[A-Za-z0-9]{1,32}$/.test(initialInvite))activateInvite(initialInvite.toUpperCase());if(nativeApp)window.CymNative.postMessage(JSON.stringify({type:'ready'}));refresh(); noticeTimer=setInterval(refreshNotices, 30000) })
onUnmounted(() => {window.removeEventListener('scroll',onShopScroll);window.removeEventListener('cym-invite',onInvite);window.removeEventListener('cym-native-back',onNativeBack);clearInterval(noticeTimer)})
</script>
<template>
  <div class="app"><div v-if="message" class="toast">{{ message }}</div>
    <header class="top"><div class="top-title"><h1><span class="brand-name">转运</span><small class="brand-zhi">之</small><span class="brand-name">本地商圈</span></h1><span>让每一个消费者成为消费商</span></div></header>
    <main :class="{ 'shop-main': tab === 'shop' || tab === 'city' }">
      <CityShop v-if="tab==='city' || resumeCity" v-show="tab==='city'" ref="cityShop" :api="api" :me="me" :logged-in="!!token" :visible="tab==='city'"
        @refresh="refresh" @login="cityLogin" @purchased="cityPurchased" @notify="notify" @leave="openTab('shop')" />
      <template v-if="tab === 'shop'"><section class="hero hero-reference" aria-label="品质生活 · 智慧商圈，发现身边的好物"><img src="./assets/storefront-reference.png" alt="" aria-hidden="true"></section><div class="product-search"><input v-model="searchQuery" type="search" placeholder="搜索商品名称" aria-label="搜索商品名称"><button v-if="searchQuery" @click="searchQuery=''" aria-label="清除搜索">×</button></div><div class="section-title"><div><h2>商圈精选</h2><p>用产品券兑换心仪好物</p></div><span>{{ filteredProducts.length }} 件商品</span></div><div class="category-list" aria-label="商品分类"><button v-for="item in categories" :key="item.value" :class="{active: category===item.value}" @click="category=item.value">{{ item.label }}</button></div><div class="grid"><article class="product" v-for="(p, index) in visibleProducts" :key="p.id" @click="openProduct(p)"><span v-if="index < 2" class="product-badge">🔥🔥🔥{{ index === 0 ? '秒杀' : '高佣' }}</span><img v-if="p.image" :src="p.image" :alt="p.name"><div v-else class="product-placeholder">✿</div><div class="product-body"><b>{{ p.name }}</b><p>{{ p.description || '精选品质好物' }}</p><strong>{{ p.cost }} <small>产品券</small></strong><div class="product-foot"><span>收益 {{ p.reward }} 券</span><span>库存 {{ p.stock }}</span></div></div></article></div><button v-if="visibleCount < filteredProducts.length" class="link load-more" @click="loadMoreProducts">加载更多商品</button><div v-if="!filteredProducts.length" class="empty">{{ searchQuery.trim() ? '没有找到相关商品' : '该分类暂无商品' }}</div></template>
      <template v-if="tab === 'login'"><section class="card form"><h2>{{ mode==='login'?'欢迎回来':'加入本地商圈' }}</h2><p> {{ mode==='login'?'登录后查看您的商圈':'使用推荐人的邀请码注册' }}</p><input v-model="form.phone" placeholder="手机号" type="tel"><input v-if="mode==='register'" v-model="form.username" placeholder="用户名"><input v-model="form.password" placeholder="密码" type="password"><input v-if="mode==='register'" v-model="form.invite_code" placeholder="商圈邀请码"><button class="primary" @click="login">{{ mode==='login'?'登录':'注册' }}</button><button v-if="nativeApp" class="link" @click="scanInvite">扫码填写邀请码</button><button class="link" @click="mode=mode==='login'?'register':'login'">{{ mode==='login'?'没有账号？立即注册':'已有账号？返回登录' }}</button></section></template>
      <template v-if="tab === 'team'"><section class="card team-hero"><small>我的智慧商圈</small><h2>{{ team.reduce((n,x)=>n+Number(x.count),0) }} <small>位成员</small></h2><p>已拓展 {{ team.length }} 个成员分组 · 我的复购 {{ me?.purchase_count ?? 0 }} 次</p><p>累计商圈收益 <b>{{ earnings.total_reward }} 产品券</b></p><button class="outline" @click="openWithdrawal">申请提现</button></section><section class="card"><h3>邀请新成员</h3><p>专属邀请码 <b>{{ me?.invite_code || '不可邀请' }}</b></p><img v-if="qr" class="qr" :src="qr" alt="商圈邀请二维码"><button v-if="qr" class="outline" @click="copyInvite">复制邀请链接</button><button v-if="qr && nativeApp" class="outline" @click="shareInvite">分享邀请</button><button v-if="nativeApp" class="outline" @click="scanInvite">扫描邀请码</button></section><section class="card"><h3>成员分组</h3><div v-for="row in team" :key="row.depth" class="list-row"><span>第 {{ row.depth }} 组</span><b>{{ row.count }} 人</b></div><p v-if="!team.length" class="muted">暂无成员</p></section></template>
      <template v-if="tab === 'orders'"><h2>我的订单</h2>
        <div class="category-list">
          <button v-for="(label,key) in {'':'全部',shop:'商圈',city:'同城'}" :key="key" :class="{active:orderChannel===key}" @click="orderChannel=key">{{ label }}</button>
        </div>
        <template v-for="o in filteredOrders" :key="o.id">
          <PickupTicket v-if="o.channel==='city'" :order="o" @notify="notify" />
          <article v-else class="card order"><img v-if="o.product_image" class="order-image" :src="o.product_image" :alt="o.product_name"><div v-else class="order-image order-placeholder" aria-label="暂无商品图片">✿</div><div class="list-row"><b>{{ o.product_name }}</b><span class="badge">{{ o.status === 'cancelled' ? '已取消' : (o.received_at ? '已收货' : (o.pickup_code ? '待收货' : '待到货')) }}</span></div><p>订单号 {{ o.order_no }}</p><p>购买 {{ o.cost }} 券 · {{ o.purchase_sequence ? `第 ${o.purchase_sequence} 次` : "不计复购" }}</p><p v-if="o.variant">款式：{{ o.variant }}</p><button v-if="o.status === 'cancelled'" class="notice" @click="readNotice(o)"><span v-if="!Number(o.notice_read)" class="notice-dot" aria-label="未读"></span>订单已取消，所用券已原路退回</button><button v-if="o.pickup_code" class="notice" @click="readNotice(o)"><span v-if="isUnreadNotice(o)" class="notice-dot" aria-label="未读"></span>到货提醒：提货码 {{ o.pickup_code }} {{ o.pickup_message }}</button><button v-if="o.pickup_code && !o.received_at && o.status !== 'cancelled'" class="outline" :disabled="busy" @click="confirmReceipt(o)">确认收货</button></article></template><div v-if="!filteredOrders.length" class="empty">暂无订单</div></template>
      <template v-if="tab === 'profile'"><section class="card profile"><button class="support-button" @click="openSupport" aria-label="客服留言"><svg viewBox="0 0 24 24" width="27" height="27" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 13v-2a8 8 0 0 1 16 0v2"/><path d="M4 12H3v4a2 2 0 0 0 2 2h1v-6H4zm16 0h1v4a2 2 0 0 1-2 2h-1v-6h2z"/><path d="M19 18c0 2-2 3-5 3h-2"/></svg><span v-if="supportUnread" class="notice-dot" aria-label="有未读回复"></span></button><small>我的账户</small><h2>{{ me?.username }}</h2><p>{{ me?.phone }}</p><div class="balance balance-split"><div><span>产品券余额</span><strong>{{ me?.balance }}</strong><small>复购 {{ me?.purchase_count }} 次</small></div><div><span>佣金券余额</span><strong>{{ me?.commission_balance ?? '0.00' }}</strong><small>购物优先抵扣</small></div></div></section><div class="actions"><button @click="tab='rules'">商圈细则 <span>›</span></button><button @click="tab='alipay'">支付宝账号 <span>›</span></button><button @click="openWithdrawal">申请提现 <span>›</span></button><button @click="tab='transfer'">产品券转赠 <span>›</span></button><button @click="tab='addresses'">收货地址 <span>›</span></button><button @click="tab='records'">券明细 <span>›</span></button><button @click="changeName">修改用户名 <span>›</span></button><button @click="changePassword">修改密码 <span>›</span></button><button @click="logout">退出登录 <span>›</span></button></div></template>
      <template v-if="tab === 'support'"><section class="card form"><h2>客服留言</h2><div v-for="item in supportMessages" :key="item.id" class="support-message"><b>{{ item.sender === 'user' ? '我' : '客服' }}</b> <small>{{ item.created_at }}</small><p>{{ item.content }}</p></div><p v-if="!supportMessages.length">暂无留言</p><textarea v-model="supportText" maxlength="1000" placeholder="请输入留言"></textarea><button class="primary" :disabled="busy" @click="sendSupport">发送留言</button><button class="link" @click="tab='profile'">返回</button></section></template>
      <CommerceRules v-if="tab === 'rules'" @back="tab='profile'" /><template v-if="tab === 'alipay'"><section class="card form"><h2>支付宝账号</h2><p v-if="alipayStatus.masked">已保存账号 {{ alipayStatus.masked }}</p><input v-model.trim="alipayForm.alipay_account" placeholder="输入支付宝账号"><input v-model="alipayForm.password" type="password" placeholder="输入登录密码确认"><button class="primary" :disabled="busy" @click="saveAlipay">保存</button><button class="link" @click="alipayForm={alipay_account:'',password:''};tab='profile'">返回</button></section></template><template v-if="tab === 'withdrawal'"><section class="card form"><h2>申请提现</h2><p>产品券余额 {{ me?.balance }}；按 50 的整数倍申请，手续费 10%。</p><input v-model="withdrawal.amount" type="number" min="50" step="50" placeholder="提现产品券数量"><p v-if="withdrawalPreview">手续费 {{ withdrawalPreview.fee }}，预计到账 {{ withdrawalPreview.net }} 元</p><input v-model.trim="withdrawal.account_name" placeholder="支付宝收款人姓名"><p v-if="alipayStatus.masked">已保存的支付宝账号：{{ alipayStatus.masked }}。留空将使用该账号。</p><input v-model.trim="withdrawal.alipay_account" placeholder="支付宝账号（已注册可留空）"><input v-model="withdrawal.password" type="password" placeholder="登录密码"><button class="primary" :disabled="busy" @click="applyWithdrawal">提交提现申请</button><button class="link" @click="tab='profile'">返回</button></section><section class="card"><h3>提现记录</h3><div v-for="item in withdrawals" :key="item.id" class="address"><b v-if="item.admin_direct">管理员代提现扣除 {{ item.amount }} 产品券</b><b v-else>申请 {{ item.amount }} · 到账 {{ item.net }} 元</b><p v-if="!item.admin_direct">{{ {pending:'待审核',approved:'待确认',paid:'已确认',rejected:'已驳回'}[item.status] }}<span v-if="item.reason"> · {{ item.reason }}</span></p><p v-if="!item.admin_direct">手续费 {{ item.fee }} · 支付宝 {{ item.account_number }}</p><p v-if="item.transfer_note">转账记录：{{ item.transfer_note }}</p><ProofThumb v-if="item.has_proof" :id="item.id" :token="token" /></div><p v-if="!withdrawals.length" class="muted">暂无提现记录</p></section></template>
      <template v-if="tab === 'transfer'"><section class="card form"><h2>产品券转赠</h2><p>余额 {{ me?.balance }} 产品券，按整数原额转赠</p><input v-model="transfer.phone" placeholder="收款人手机号" type="tel"><input v-model="transfer.amount" placeholder="转赠数量" type="number"><input v-model="transfer.password" placeholder="登录密码" type="password"><button class="primary" @click="send">确认转赠</button><button class="link" @click="tab='profile'">返回</button></section></template>
      <template v-if="tab === 'addresses'"><section class="card form"><h2>收货地址</h2><div v-for="a in addresses" :key="a.id" class="address"><b>{{ a.contact_name }} {{ a.contact_phone }}</b><p>{{ a.province }} {{ a.city }} {{ a.district }} {{ a.detail }}</p><button class="link" @click="editAddress(a)">编辑</button><button class="link" @click="deleteAddress(a.id)">删除</button></div><h3>{{ address.id?'编辑地址':'新增默认地址' }}</h3><input v-model="address.contact_name" placeholder="收货人"><input v-model="address.contact_phone" placeholder="手机号"><input v-model="address.detail" placeholder="请输入完整收货地址"><button class="primary" @click="saveAddress">保存地址</button><button class="link" @click="returnFromAddress">返回</button></section></template>
      <template v-if="tab === 'records'"><section class="card"><h2>券明细</h2><div v-for="item in transactions" :key="item.id" class="list-row"><div><b>{{ item.description }}</b><p>{{ item.created_at?.slice(0,10) }}<template v-if="['reward','reward_reversal'].includes(item.type)"> · {{ (item.reward_wallet ?? (item.commission_used == null ? 'product' : 'commission')) === 'product' ? '产品券' : '佣金券' }}</template><template v-else-if="item.commission_used != null"> · 产品券 {{ (Number(item.order_cost)-Number(item.commission_used)).toFixed(2) }}，佣金券 {{ item.commission_used }}</template></p></div><strong>{{ item.amount }}</strong></div><p v-if="!transactions.length" class="muted">暂无记录</p><button class="link" @click="tab='profile'">返回</button></section></template>
    </main><nav class="bottom"><button @click="openTab('shop')" :class="{active:tab==='shop'}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 10h18l-1.6-5H4.6L3 10Zm1 0v9h16v-9M8 19v-5h8v5"/></svg><small>商圈</small></button><button @click="openTab('city')" :class="{active:tab==='city'}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg><small>同城</small></button><button @click="openTab('team')" :class="{active:tab==='team'}"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3"/><path d="M3 19v-1a6 6 0 0 1 12 0v1H3ZM16 5a3 3 0 0 1 0 6m1 2a5 5 0 0 1 4 5v1h-3"/></svg><small>团队</small></button><button @click="openTab('orders')" :class="{active:tab==='orders'}"><span class="nav-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V2h6v2M8 10h8M8 14h8M8 18h5"/></svg><i v-if="unreadCount" class="nav-dot" :aria-label="`${unreadCount}条未读到货提醒`"></i></span><small>订单</small></button><button @click="openTab('profile')" :class="{active:tab==='profile'}"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21v-1a8 8 0 0 1 16 0v1H4Z"/></svg><small>我的</small></button></nav>
    <div v-if="selected" class="overlay" @click.self="selected=null"><div class="sheet"><button class="close" @click="selected=null">×</button><img v-if="selected.image" class="detail-img" :src="selected.image"><h2>{{ selected.name }}</h2><p>{{ selected.description }}</p><h3>{{ selected.cost }} 产品券</h3><p>固定收益 {{ selected.reward }} 券 · 库存 {{ selected.stock }}</p><select v-if="options(selected).length" v-model="variant"><option value="">请选择款式</option><option v-for="o in options(selected)" :key="o.id" :value="o.id">{{ o.label }}</option></select><select v-model="addressId"><option value="">请选择收货地址</option><option v-for="a in addresses" :key="a.id" :value="a.id">{{ a.contact_name }} {{ [a.province,a.city,a.district,a.detail].filter(Boolean).join(' ') }}</option></select><button class="link" @click="openPurchaseAddress">{{ addresses.length ? '管理收货地址' : '填写收货地址' }}</button><p v-if="productAlert" role="alert">{{ productAlert }}</p><button class="primary" :disabled="busy || !!productAlert || Boolean(me?.is_root)" @click="token ? purchase() : (selected=null,tab='login')">{{ !token ? '登录后购买' : (me?.is_root ? '根账户不能购买' : '确认购买') }}</button><img v-for="url in detailImages(selected)" :key="url" class="detail-img" :src="url" alt="商品详情"></div></div>
  </div>
</template>
