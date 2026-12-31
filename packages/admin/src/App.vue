<style scoped>
.user-pages { position: sticky; top: 0; background: white; flex-wrap: wrap; gap: 6px; }
.user-pages button:disabled { opacity: .5; cursor: default; }
</style>

<script setup>
import { ref, onMounted } from 'vue'
import HelpCenter from './HelpCenter.vue'
import CityAdmin from './CityAdmin.vue'
import ProductFields from './ProductFields.vue'
import ProofThumb from '../../h5/src/ProofThumb.vue'
import { categoryName } from '../../shared/categories.js'
const token=ref(localStorage.getItem('cym-admin-token')||''), tab=ref('overview'), menu=ref(false), login=ref({username:'',password:''}), users=ref([]),products=ref([]),orders=ref([]),overview=ref({}), message=ref(''), edit=ref(null)
const supportUsers=ref([]), supportUser=ref(null), supportMessages=ref([]), supportReply=ref(''), supportBusy=ref(false)
async function loadSupport(){try{supportUsers.value=await api('/admin/support')}catch(e){notice(e)}}
async function selectSupport(u){supportUser.value=u;supportMessages.value=[];try{const rows=await api('/admin/support/'+u.id);if(supportUser.value?.id===u.id)supportMessages.value=rows}catch(e){notice(e)}}
async function clearSupport(){
  if(supportBusy.value||!supportUser.value||!supportMessages.value.length)return
  const user=supportUser.value,last=supportMessages.value.at(-1).id
  if(!confirm('确定清理该用户当前全部留言？清理后用户端也无法查看，操作无法撤销。'))return
  supportBusy.value=true
  try{const result=await api('/admin/support/'+user.id,{method:'DELETE',body:{last_id:last}});if(supportUser.value?.id===user.id)await selectSupport(user);await loadSupport();notice('已清理 '+result.deleted+' 条留言')}
  catch(e){notice(e)}finally{supportBusy.value=false}
}
async function replySupport(){if(supportBusy.value||!supportUser.value)return;supportBusy.value=true;try{await api('/admin/support/'+supportUser.value.id,{method:'POST',body:{content:supportReply.value}});supportReply.value='';await selectSupport(supportUser.value);await loadSupport()}catch(e){notice(e)}finally{supportBusy.value=false}}
const cityAdmin=ref(null), orderCatalog=ref({cities:[],stores:[]})
const orderFilters=ref({channel:'',city_id:'',store_id:'',date:''})
function orderUrl(){
  let q=orderSearch.value.trim()
  if(/^\d{4}\s+\d{4}$/.test(q)) q=q.replace(/\s/g,'')
  const params=new URLSearchParams({q})
  for(const [key,value] of Object.entries(orderFilters.value)) if(value) params.set(key,value)
  return '/admin/orders?'+params
}
let orderRequest=0
async function loadOrders(){
  const request=++orderRequest
  orders.value=[]
  try{
    const rows=await api(orderUrl())
    if(request===orderRequest) orders.value=rows
  }catch(e){notice(e)}
}
function loadCatalog(){api('/admin/city').then(data=>orderCatalog.value=data).catch(notice)}
function changeChannel(){
  if(orderFilters.value.channel==='normal'){
    orderFilters.value.city_id=''
    orderFilters.value.store_id=''
  }
  loadOrders()
}
const orderSearch=ref(''), userSearch=ref(''), ledger=ref(null)
const newUser=ref(null), creatingUser=ref(false)
const directWithdrawal=ref(null), directBusy=ref(false)
function startDirectWithdrawal(user){directWithdrawal.value={user,amount:'',request_id:crypto.randomUUID()}}
async function submitDirectWithdrawal(){const d=directWithdrawal.value;if(!d||directBusy.value)return;if(!/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(d.amount)||Number(d.amount)<=0){notice('请输入大于零的产品券数量，最多两位小数');return}if(!confirm(`确认从 ${d.user.username}（${d.user.phone}）扣除 ${d.amount} 产品券？`))return;directBusy.value=true;try{await api('/admin/users/'+d.user.id+'/withdrawals/paid',{method:'POST',body:{amount:d.amount,request_id:d.request_id}});directWithdrawal.value=null;notice('管理员代提现已记录');await refresh()}catch(e){notice(e)}finally{directBusy.value=false}}
const withdrawalList=ref([]), withdrawalBusy=ref(false)
const uploading=ref(false)
const blank=()=>({name:'',category:'',description:'',image:'',cost:'0',reward:'0',stock:0,active:true,options:[],detail_images:[]})
async function apiResponse(path,opts={}) { const response=await fetch('/api'+path,{...opts,headers:{'Content-Type':'application/json',...(token.value?{Authorization:`Bearer ${token.value}`}:{})},body:opts.body?JSON.stringify(opts.body):undefined});const data=await response.json();if(!response.ok)throw new Error(data.message||'操作失败');return data }
async function api(path,opts){
  const data=await apiResponse(path,opts)
  return data.data??data
}

const userPage=ref(1), userTotal=ref(0), userPages=ref(1), usersLoading=ref(false)
const userHeading=ref(null)
let userRequest=0, appliedSearch=''
async function loadUsers(page=userPage.value,q=appliedSearch){
  const request=++userRequest
  usersLoading.value=true
  try{
    const result=await apiResponse('/admin/users?'+new URLSearchParams({q,page}))
    if(request!==userRequest)return
    if(result.page!==userPage.value)userHeading.value?.scrollIntoView({block:'start'})
    appliedSearch=q
    users.value=result.data
    userPage.value=result.page
    userTotal.value=result.total
    userPages.value=result.totalPages
  }catch(e){
    if(request===userRequest)notice(e)
  }finally{
    if(request===userRequest)usersLoading.value=false
  }
}
function notice(e){message.value=e?.message||e;setTimeout(()=>message.value='',3000)}
let productRequest=0
async function refresh(){const request=++productRequest;if(tab.value==='city')cityAdmin.value?.load();if(tab.value==='orders')loadCatalog();loadOrders();try{const [stats,items]=await Promise.all([api('/admin/overview'),api('/admin/products'),tab.value==='users' && loadUsers()]);if(request===productRequest){overview.value=stats;products.value=items}if(tab.value==='withdrawals')withdrawalList.value=await api('/admin/withdrawals');if(tab.value==='support')await loadSupport()}catch(e){notice(e)}}
async function showWithdrawalAccount(item){try{item.account=await api('/admin/withdrawals/'+item.id)}catch(e){notice(e)}}
async function reviewWithdrawal(item,action){if(withdrawalBusy.value)return;let reason='';if(action==='reject'){reason=prompt('请输入驳回原因')?.trim();if(!reason)return}else if(!confirm('确认处理这笔提现申请？'))return;withdrawalBusy.value=true;try{await api('/admin/withdrawals/'+item.id+'/'+action,{method:'POST',body:{reason}});notice(action==='reject'?'已驳回并退回产品券':'提现已确认');await refresh()}catch(e){notice(e)}finally{withdrawalBusy.value=false}}
async function showLedger(user){try{ledger.value={user,entries:await api('/admin/users/'+user.id+'/transactions')}}catch(e){notice(e)}}
async function createUser(){if(creatingUser.value)return;creatingUser.value=true;try{await api('/admin/users',{method:'POST',body:newUser.value});newUser.value=null;userSearch.value='';appliedSearch='';userPage.value=1;notice('用户已创建');await refresh()}catch(e){notice(e)}finally{creatingUser.value=false}}
function addressText(order){try { const a=typeof order.address==='string'?JSON.parse(order.address):order.address; return [a.contact_name,a.contact_phone,a.province,a.city,a.district,a.detail].filter(Boolean).join(' ') } catch { return '' }}
async function signIn(){try{const result=await api('/admin/login',{method:'POST',body:login.value});token.value=result.token;localStorage.setItem('cym-admin-token',result.token);await refresh()}catch(e){notice(e)}}
function signOut(){token.value='';withdrawalList.value=[];localStorage.removeItem('cym-admin-token')}
function go(value){if(value==='users')loadUsers();if(value==='orders'){loadCatalog();loadOrders()}if(value==='support')loadSupport();tab.value=value;menu.value=false;if(value==='withdrawals')refresh();else withdrawalList.value=[]}
const productBusy=ref(false)
async function toggleProduct(p){
  if(productBusy.value)return
  productBusy.value=true
  const active=!p.active
  try{
    await api('/admin/products/'+p.id+'/active',{method:'PUT',body:{active,version:p.version}})
    notice(active?'商品已上架':'商品已下架')
  }catch(e){notice(e)}
  finally{await refresh();productBusy.value=false}
}
async function save(){
  if(uploading.value||productBusy.value)return
  productBusy.value=true
  try{
    const options=edit.value.options.map(o=>({...o,label:o.label.trim()}))
    if(options.some(o=>!o.label))throw new Error('请填写款式名称或删除空款式')
    const body={...edit.value,options}
    await api('/admin/products'+(body.id?'/'+body.id:''),{method:body.id?'PUT':'POST',body})
    edit.value=null
    notice('商品已保存')
    await refresh()
  }catch(e){notice(e)}finally{productBusy.value=false}
}

const editUser=ref(null), editUserBusy=ref(false)
function openUserProfile(user){editUser.value={id:user.id,phone:user.phone,username:user.username,password:''}}
async function saveUserProfile(){if(editUserBusy.value)return;const u=editUser.value;if(!confirm('确认修改该用户的资料？手机号更改后将使用新手机号登录。'))return;editUserBusy.value=true;try{const body={phone:u.phone.trim(),username:u.username.trim()};if(u.password)body.password=u.password;await api('/admin/users/'+u.id+'/profile',{method:'PUT',body});editUser.value=null;notice('用户资料已更新');await refresh()}catch(e){notice(e)}finally{editUserBusy.value=false}}
async function editPurchaseCount(user){const input=prompt(`设置 ${user.username}（${user.phone}）的复购次数`,String(user.purchase_count));if(input===null)return;const text=input.trim(),count=Number(text);if(!/^\d+$/.test(text)||!Number.isSafeInteger(count)||count>4294967294){notice('请输入有效的非负整数');return}if(!confirm(`确认将 ${user.username} 的复购次数从 ${user.purchase_count} 改为 ${count}？这会影响后续收益资格。`))return;try{await api('/admin/users/'+user.id+'/purchase-count',{method:'PUT',body:{purchase_count:count}});notice('复购次数已更新');await refresh()}catch(e){notice(e)}}
async function topup(user){const amount=window.prompt(`为 ${user.username} 充值产品券数量`);if(!amount)return;try{await api('/admin/users/'+user.id+'/topup',{method:'POST',body:{amount,request_id:crypto.randomUUID()}});notice('充值成功');await refresh()}catch(e){notice(e)}}
async function toggleUser(user){try{await api('/admin/users/'+user.id+'/status',{method:'PUT',body:{status:user.status==='active'?'disabled':'active'}});notice('用户状态已更新');await refresh()}catch(e){notice(e)}}
async function cancelOrder(order){if(!confirm(`确认取消订单 ${order.order_no}？将退回产品券并回收收益。`))return;try{await api('/admin/orders/'+order.id+'/cancel',{method:'POST'});notice('订单已取消');await refresh()}catch(e){notice(e)}}
async function arrival(order){const pickup_code=window.prompt('输入提货码',order.pickup_code||'');if(!pickup_code)return;const message=window.prompt('到货留言（可选）',order.pickup_message||'');try{await api('/admin/orders/'+order.id+'/notice',{method:'PUT',body:{pickup_code,message:message||''}});notice('通知已保存');await refresh()}catch(e){notice(e)}}
function parseList(value){try{const list=typeof value==='string'?JSON.parse(value):value;return Array.isArray(list)?list:[]}catch{return []}}
function modify(p){edit.value={...p,active:Boolean(p.active),original_stock:p.stock,category:p.category ? categoryName(p.category) : '',options:parseList(p.options).map(o=>({...o})),detail_images:[...parseList(p.detail_images)]}}
async function setProductSort(p){const raw=prompt(`设置“${p.name}”的排序值（从 0 开始，数字越小越靠前）`,String(p.sort_order ?? 0));if(raw===null)return;const text=raw.trim(),value=Number(text);if(!/^\d+$/.test(text)||!Number.isInteger(value)||value < 0||value > 2147483647){notice('请输入有效的整数');return}try{await api('/admin/products/'+p.id+'/sort',{method:'PUT',body:{sort_order:value}});notice('排序已更新');await refresh()}catch(e){notice(e)}}
async function markOutOfStock(p){if(!confirm(`确认将“${p.name}”标记为暂时缺货？库存将设为 0，补货时可编辑库存。`))return;try{await api('/admin/products/'+p.id+'/out-of-stock',{method:'PUT',body:{}});notice('已标记暂时缺货');await refresh()}catch(e){notice(e)}}
async function deleteProduct(p){if(!confirm(`确认删除“${p.name}”？有订单的商品无法删除，请改为下架。`))return;try{await api('/admin/products/'+p.id,{method:'DELETE'});notice('商品已删除');await refresh()}catch(e){notice(e)}}
onMounted(()=>{if(token.value)refresh()})
</script>
<template><div v-if="message" class="toast">{{ message }}</div><div v-if="!token" class="login"><section><div class="brand-mark">商</div><h1>商圈管理后台</h1><p>欢迎回来，请登录您的账号</p><input v-model="login.username" placeholder="管理员账号"><input v-model="login.password" type="password" placeholder="密码" @keyup.enter="signIn"><button class="primary" @click="signIn">登录后台</button></section></div><div v-else class="layout"><aside :class="{open:menu}"><div class="brand"><span>商</span><div><b>本地商圈</b><small>运营管理平台</small></div><button class="menu-close" @click="menu=false">×</button></div><nav><button :class="{active:tab==='overview'}" @click="go('overview')">◫　运营概览</button><button :class="{active:tab==='products'}" @click="go('products')">▣　商品管理</button><button :class="{active:tab==='city'}" @click="go('city')">⌂　同城管理</button><button :class="{active:tab==='users'}" @click="go('users')">♧　用户管理</button><button :class="{active:tab==='orders'}" @click="go('orders')">▤　订单管理</button><button :class="{active:tab==='withdrawals'}" @click="go('withdrawals')">¥　提现管理</button><button :class="{active:tab==='support'}" @click="go('support')">✉　留言管理</button><button :class="{active:tab==='help'}" @click="go('help')">▥　帮助文档</button></nav><button class="logout" @click="signOut">退出登录</button></aside><div v-if="menu" class="shade" @click="menu=false"></div><div class="content"><header><button class="menu" @click="menu=true">☰</button><div><b>商圈运营中心</b><small>让每一次经营更简单</small></div><button v-if="tab!=='help'" class="refresh" @click="refresh">↻ 刷新数据</button></header><main><HelpCenter v-if="tab==='help'" /><section v-else class="intro"><div><small>LOCAL COMMERCE</small><h1>{{ {overview:'运营概览',city:'同城管理',products:'商品管理',users:'用户管理',orders:'订单管理',withdrawals:'提现管理',support:'留言管理'}[tab] }}</h1><p>本地商圈 · 运营管理平台</p></div><button v-if="tab==='products'" class="primary" :disabled="productBusy" @click="edit=blank()">＋ 添加商品</button><button v-if="tab==='users'" class="primary" @click="newUser={phone:'',username:'',password:'',parent_phone:'',balance:'0'}">＋ 添加用户</button></section>
<CityAdmin v-if="tab==='city'" ref="cityAdmin" :api="api" :notice="notice" :token="token" :normal="products" />
<template v-if="tab==='support'"><section class="panel"><h2>留言管理</h2><div v-for="u in supportUsers" :key="u.id" class="row"><button class="outline" @click="selectSupport(u)">{{ u.username }} · {{ u.phone }} <span v-if="u.pending">（待回复 {{ u.pending }}）</span></button></div><p v-if="!supportUsers.length">暂无留言</p></section><section v-if="supportUser" class="panel"><h2>{{ supportUser.username }} 的留言</h2><button class="outline" :disabled="supportBusy||!supportMessages.length" @click="clearSupport">清理该用户留言</button><div v-for="item in supportMessages" :key="item.id" class="row"><div><b>{{ item.sender==='user' ? '用户' : '客服' }}</b><small>{{ item.created_at }}</small><p style="white-space:pre-wrap;overflow-wrap:anywhere">{{ item.content }}</p></div></div><textarea v-model="supportReply" maxlength="1000" placeholder="输入回复"></textarea><button class="primary" :disabled="supportBusy" @click="replySupport">发送回复</button></section></template>
<template v-if="tab==='overview'"><div class="metrics"><article><span>成交订单</span><strong>{{ overview.order_count || 0 }}</strong><small>累计订单</small></article><article><span>产品券消耗</span><strong>{{ overview.total_cost || '0.00' }}</strong><small>累计消耗</small></article><article><span>商圈收益</span><strong>{{ overview.total_reward || '0.00' }}</strong><small>累计发放</small></article><article><span>商圈用户</span><strong>{{ overview.user_count || 0 }}</strong><small>用户总数</small></article></div><section class="panel"><h2>近 30 天成交趋势</h2><div v-for="row in overview.trend" :key="row.day" class="row"><b>{{ row.day }}</b><span>{{ row.order_count }} 笔 · {{ row.total_cost }} 券</span></div><p v-if="!overview.trend?.length" class="empty">暂无成交记录</p></section><section class="panel"><h2>商品成交排行</h2><div v-for="p in overview.products" :key="p.product_id" class="row"><b>{{ p.product_name }}</b><span>{{ p.order_count }} 笔 · {{ p.total_cost }} 券</span></div><p v-if="!overview.products?.length" class="empty">暂无成交记录</p></section></template>
<template v-if="tab==='users'"><section class="panel">
<h2 ref="userHeading">用户列表 <small>共 {{ userTotal }} 人 · 每页 100 人</small></h2>
<form @submit.prevent="loadUsers(1,userSearch.trim())"><input v-model="userSearch" placeholder="搜索用户名、手机号或 ID"><button class="outline">搜索</button></form>
<div class="row user-pages" aria-label="用户列表分页" role="group">
  <button class="outline" :disabled="usersLoading || userPage<=1" @click="loadUsers(userPage-1)">上一页</button>
  <span aria-live="polite">{{ usersLoading ? '加载中…' : `第 ${userPage} / ${userPages} 页` }}</span>
  <button class="outline" :disabled="usersLoading || userPage>=userPages" @click="loadUsers(userPage+1)">下一页</button>
</div>
<div v-for="u in users" :key="u.id" class="item"><div class="item-main"><b>{{ u.username }}</b><small>{{ u.phone }} · ID {{ u.id }} · {{ u.status==='active'?'正常':'已停用' }} <span v-if="u.is_root">· 根账户</span></small><small>直属上级：{{ u.parent_username ? `${u.parent_username}（${u.parent_phone}）` : '无' }}</small><small>团队人数：{{ u.team_count }} 人</small></div><div><span>余额</span><b>{{ u.balance }} 券</b></div><div><span>复购</span><b>{{ u.purchase_count }} 次</b></div><div><button class="outline" @click="showLedger(u)">流水</button><button class="outline" @click="openUserProfile(u)">重置资料</button><button class="outline" @click="editPurchaseCount(u)">修改复购次数</button><button class="outline" @click="topup(u)">充值</button><button class="outline" @click="startDirectWithdrawal(u)">代用户提现</button><button v-if="!u.is_root" class="outline" @click="toggleUser(u)">{{ u.status==='active'?'停用':'启用' }}</button></div></div><p v-if="!usersLoading && !users.length" class="empty">暂无用户</p></section></template>
<template v-if="tab==='products'"><section class="panel"><h2>商圈商品 <small>{{ products.length }} 件</small></h2><div v-for="p in products" :key="p.id" class="item"><div class="item-main"><b>{{ p.name }}</b><small>{{ categoryName(p.category) }} · {{ p.active?'已上架':'已下架' }} · 库存 {{ p.stock }}</small></div><div><span>消耗</span><b>{{ p.cost }} 券</b></div><div><span>收益</span><b>{{ p.reward }} 券</b></div><div><button type="button" class="outline" :disabled="productBusy" @click="toggleProduct(p)">{{ p.active ? '下架' : '上架' }}</button><button class="outline" :disabled="productBusy" @click="modify(p)">编辑</button><button class="outline" @click="setProductSort(p)">排序 {{ p.sort_order }}</button><button class="outline" @click="markOutOfStock(p)">暂时缺货</button><button class="outline" @click="deleteProduct(p)">删除</button></div></div><p v-if="!products.length" class="empty">暂无商品，请添加</p></section></template>
<template v-if="tab==='withdrawals'"><section class="panel"><h2>提现申请 <small>待处理优先</small></h2><div v-for="w in withdrawalList" :key="w.id" class="order"><div class="row"><div><b>{{ w.username }} · {{ w.phone }}</b><small>申请 #{{ w.id }} · {{ w.created_at }}</small></div><b>{{ w.admin_direct ? '管理员代提现' : {pending:'待审核',approved:'待确认',paid:'已确认',rejected:'已驳回'}[w.status] }}</b></div><p v-if="w.admin_direct">管理员代提现扣除 {{ w.amount }} 产品券</p><p v-else>申请 {{ w.amount }} 产品券 · 手续费 {{ w.fee }} · 应转账 {{ w.net }} 元</p><p v-if="!w.admin_direct">支付宝账号：{{ w.account_number }}</p><button v-if="!w.admin_direct" class="outline" @click="showWithdrawalAccount(w)">查看收款信息</button><p v-if="w.account">收款人：{{ w.account.account_name }} · 支付宝账号：{{ w.account.account_number }}</p><p v-if="w.reason">驳回原因：{{ w.reason }}</p><button v-if="w.status==='pending' || w.status==='approved'" class="outline" :disabled="withdrawalBusy" @click="reviewWithdrawal(w,'confirm')">确认提现</button><ProofThumb v-if="w.has_proof" :key="w.id+'-'+(w.proofVersion||0)" :id="w.id" :token="token" /><p v-if="w.transfer_note">转账记录：{{ w.transfer_note }}</p><button v-if="w.status==='pending'" class="outline" :disabled="withdrawalBusy" @click="reviewWithdrawal(w,'reject')">驳回并退券</button></div><p v-if="!withdrawalList.length" class="empty">暂无提现申请</p></section></template>
<template v-if="tab==='orders'"><section class="panel"><h2>订单列表 <small>最多显示 500 笔</small></h2>
<form class="filters" @submit.prevent="loadOrders">
<select aria-label="渠道" v-model="orderFilters.channel" @change="changeChannel"><option value="">全部渠道</option><option value="normal">商圈</option><option value="city">同城</option></select>
<template v-if="orderFilters.channel!=='normal'">
<select aria-label="城市" v-model="orderFilters.city_id" @change="orderFilters.store_id='';loadOrders()"><option value="">全部城市</option><option v-for="c in orderCatalog.cities" :key="c.id" :value="c.id">{{ c.name }}</option></select>
<select aria-label="分店" v-model="orderFilters.store_id" @change="loadOrders"><option value="">全部分店</option><option v-for="s in orderCatalog.stores.filter(s=>!orderFilters.city_id||s.city_id===orderFilters.city_id)" :key="s.id" :value="s.id">{{ s.name }} · {{ s.address }}</option></select>
</template>
<input aria-label="日期" type="date" v-model="orderFilters.date" @change="loadOrders">
<input v-model="orderSearch" placeholder="提货码、订单号、商品、用户或手机"><button class="outline">搜索</button>
</form><div v-for="o in orders" :key="o.id" class="order"><div class="row"><div><b>{{ o.product_name }}</b><small>{{ o.order_no }} · {{ o.username }} {{ o.phone }}</small></div><b>{{ o.cost }} 券</b></div><div class="order-facts"><span>{{ o.purchase_sequence ? `第 ${o.purchase_sequence} 次` : "不计复购" }}购买</span><span>收益 {{ o.reward }} 券</span><span>收益去向 {{ o.reward_destination==='root'?'根账户':o.recipient_name }}</span><span v-if="o.channel==='city'">同城自提 · 交易已完成</span><span v-else>商圈 · {{ o.status === 'cancelled' ? '已取消' : (o.received_at ? '用户已收货' : (o.pickup_code ? '等待用户收货' : '未发送到货通知')) }}</span></div><p v-if="o.variant">款式：{{ o.variant }}</p><div v-if="o.channel==='city'" class="voucher">
<b>提货码 {{ String(o.pickup_code||'').replace(/^(\d{4})(\d{4})$/, '$1 $2') }}</b>
<p>{{ o.city_name }} · {{ o.store_name }} · {{ o.store_address }}</p>
<p>联系电话 {{ o.store_phone }} · 营业时间 {{ o.store_hours }}</p>
<small>{{ o.created_at }} · 仅供查单，请线下核对交货记录</small>
</div><template v-else><p>收货地址：{{ addressText(o) }}</p><p v-if="o.pickup_code">提货码：{{ o.pickup_code }} {{ o.pickup_message }}</p><button v-if="o.status !== 'cancelled' && !o.received_at" class="outline" @click="cancelOrder(o)">取消订单</button><button v-if="o.status !== 'cancelled'" class="outline" @click="arrival(o)">{{ o.pickup_code ? '重新发送到货通知' : '发送到货通知' }}</button></template></div><p v-if="!orders.length" class="empty">暂无订单</p></section></template>
</main></div><div v-if="directWithdrawal" class="overlay"><section class="dialog"><header><h2>管理员代提现</h2><button @click="directWithdrawal=null" :disabled="directBusy">×</button></header><form class="form" @submit.prevent="submitDirectWithdrawal"><p>{{ directWithdrawal.user.username }} · {{ directWithdrawal.user.phone }} · 余额 {{ directWithdrawal.user.balance }} 产品券</p><label>扣除产品券数量<input v-model="directWithdrawal.amount" type="number" min="0.01" step="0.01" required></label><button class="primary" :disabled="directBusy">{{ directBusy ? '提交中…' : '确认扣除产品券' }}</button></form></section></div><div v-if="editUser" class="overlay"><section class="dialog"><header><h2>重置资料</h2><button @click="editUser=null" :disabled="editUserBusy">×</button></header><form class="form" @submit.prevent="saveUserProfile"><label>手机号<input v-model.trim="editUser.phone" type="tel" maxlength="11" required></label><label>用户名<input v-model.trim="editUser.username" maxlength="20" required></label><label>新密码（留空则不修改）<input v-model="editUser.password" type="password" minlength="6" maxlength="64"></label><button class="primary" :disabled="editUserBusy">{{ editUserBusy ? '保存中…' : '保存资料' }}</button></form></section></div><div v-if="newUser" class="overlay" @click.self="newUser=null"><section class="dialog"><header><h2>添加用户</h2><button @click="newUser=null">×</button></header><form class="form" @submit.prevent="createUser"><label>手机号<input v-model.trim="newUser.phone" type="tel" maxlength="11" required></label><p>用户名将自动设为 cym 加手机号，用户可自行修改。</p><label>登录密码<input v-model="newUser.password" type="password" minlength="6" maxlength="64" required></label><label>上级手机号（选填）<input v-model.trim="newUser.parent_phone" type="tel" maxlength="11" placeholder="不填写表示没有上级"></label><label>初始产品券<input v-model="newUser.balance" type="number" min="0" step="0.01" required></label><button class="primary" :disabled="creatingUser">{{ creatingUser ? '创建中…' : '创建用户' }}</button></form></section></div><div v-if="ledger" class="overlay" @click.self="ledger=null"><section class="dialog"><header><h2>{{ ledger.user.username }} 的产品券流水</h2><button @click="ledger=null">×</button></header><div v-for="entry in ledger.entries" :key="entry.id" class="row"><div><b>{{ entry.description }}</b><small>{{ entry.created_at }}</small></div><b>{{ entry.amount }} 券</b></div><p v-if="!ledger.entries.length" class="empty">暂无流水</p></section></div><div v-if="edit" class="overlay" @click.self="!uploading && !productBusy && (edit=null)"><section class="dialog"><header><h2>{{ edit.id?'编辑商品':'添加商品' }}</h2><button :disabled="uploading||productBusy" @click="edit=null">×</button></header><div class="form"><ProductFields :product="edit" :products="products" :notice="notice" :token="token" v-model:uploading="uploading" /><button class="primary" :disabled="uploading||productBusy" @click="save">{{ uploading ? '图片上传中…' : '保存商品' }}</button></div></section></div></div></template>
