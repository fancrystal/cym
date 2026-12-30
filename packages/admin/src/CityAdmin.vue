<script setup>
import {computed,ref,onMounted} from 'vue'
import {categoryName, categoryOptions, filterProducts} from '../../shared/categories.js'
import ProductFields from './ProductFields.vue'
import StorePicker from './StorePicker.vue'
import { uploadImage } from './uploadImage.js'

const props=defineProps(['api','notice','normal','token'])
const pages={cities:'城市管理',stores:'分店管理',products:'同城商品'}
const page=ref('cities'), catalog=ref({cities:[],stores:[],products:[]})
const loading=ref(false), loadError=ref(''), busy=ref(false), uploading=ref(false), error=ref('')
const dialog=ref(''), form=ref({}), selected=ref([]), checked=ref([]), source=ref('')
const city=ref(''), store=ref(''), category=ref(''), state=ref(''), keyword=ref('')
const pickCategory=ref(''), search=ref(''), only=ref(false), mode=ref('add')
async function load(){
  if(loading.value||dialog.value)return
  loading.value=true
  loadError.value=''
  try{
    catalog.value=await props.api('/admin/city')
    checked.value=[]
  }catch(e){loadError.value=e.message}
  finally{loading.value=false}
}
onMounted(load)
defineExpose({load})
function switchPage(name){
  page.value=name
  store.value=category.value=state.value=keyword.value=''
  checked.value=[]
}
const cities=computed(()=>catalog.value.cities)
const stores=computed(()=>catalog.value.stores)
const products=computed(()=>catalog.value.products)
const cityMap=computed(()=>new Map(cities.value.map(c=>[c.id,c])))
const byCity=computed(()=>stores.value.filter(s=>!city.value||s.city_id===city.value))
const effective=s=>s.active&&cityMap.value.get(s.city_id)?.active
const linked=(p,id)=>p.scope==='all'?!p.store_ids.includes(id):p.store_ids.includes(id)
const links=p=>stores.value.filter(s=>linked(p,s.id)).map(s=>s.id)
function scopeIds(scope,ids){
  return scope==='all'?stores.value.filter(s=>!ids.includes(s.id)).map(s=>s.id):ids
}
function count(ids){
  const n=new Set(stores.value.filter(s=>ids.includes(s.id)).map(s=>s.city_id)).size
  return n+' 城市 · '+ids.length+' 分店'
}
const stats=computed(()=>new Map(cities.value.map(c=>{
  const open=stores.value.filter(s=>s.city_id===c.id&&s.active)
  const n=c.active?products.value.filter(p=>p.active&&open.some(s=>linked(p,s.id))).length:0
  return [c.id,open.length+' 家营业分店 · '+n+' 件可售商品']
})))
const filtered=computed(()=>filterProducts(products.value,category.value,keyword.value)
  .filter(p=>(state.value===''||Boolean(p.active)===state.value)&&
    (store.value?linked(p,store.value):!city.value||byCity.value.some(s=>linked(p,s.id)))))
function array(value){
  if(Array.isArray(value))return value
  return value?JSON.parse(value):[]
}
function productFields(p={}){
  return {name:p.name||'',description:p.description||'',category:p.category?categoryName(p.category):'',
    cost:p.cost??'',reward:p.reward??0,image:p.image||'',sort_order:p.sort_order??0,
    options:array(p.options).map(o=>({...o})),detail_images:[...array(p.detail_images)]}
}
function open(kind,row={}){
  if(busy.value||loading.value)return
  dialog.value=kind
  form.value={sort_order:0,city_id:city.value,...row,active:Boolean(row.active??true),hot:Boolean(row.hot)}
  error.value=source.value=pickCategory.value=search.value=''
  mode.value='add'
  only.value=false
  selected.value=[]
  if(kind==='products'||kind==='scope'){
    form.value={...productFields(row),id:row.id,version:row.version,active:Boolean(row.active??true),scope:row.scope||'selected'}
    selected.value=row.id?links(row):[]
  }
  if(kind==='assign'||kind==='copy')selected.value=products.value.filter(p=>linked(p,row.id)).map(p=>p.id)
}
async function uploadStorePhoto(event){
  const file=event.target.files?.[0], draft=form.value
  event.target.value=''
  if(!file||busy.value||uploading.value)return
  uploading.value=true
  error.value=''
  try{
    draft.photo=await uploadImage(file,props.token)
  }catch(e){
    error.value=e.message
  }finally{
    uploading.value=false
  }
}
function copyNormal(p){
  open('products')
  Object.assign(form.value,productFields(p),{active:false})
}
function changeScope(){
  if(form.value.scope==='all'&&selected.value.length<stores.value.length&&
    confirm('切换后会自动包含未来新店。是否同时加入目前未选的 '+(stores.value.length-selected.value.length)+' 家分店？取消将保留当前选择。')){
    selected.value=stores.value.map(s=>s.id)
  }
}
const original=computed(()=>products.value.find(p=>p.id===form.value.id))
const initial=computed(()=>['assign','copy'].includes(dialog.value)
  ?products.value.filter(p=>linked(p,form.value.id)).map(p=>p.id)
  :original.value?links(original.value):[])
const assignable=computed(()=>filterProducts(products.value,pickCategory.value,search.value).filter(p=>!only.value||selected.value.includes(p.id)))
function selectProducts(add){
  const ids=assignable.value.map(p=>p.id)
  selected.value=add?[...new Set([...selected.value,...ids])]:selected.value.filter(id=>!ids.includes(id))
}
const sources=computed(()=>stores.value.filter(s=>effective(s)&&s.id!==form.value.id))
const toCopy=computed(()=>products.value.filter(p=>source.value&&p.active&&linked(p,source.value)&&!initial.value.includes(p.id)))
function previewCopy(){
  selected.value=[...initial.value,...toCopy.value.filter(p=>p.scope!=='all').map(p=>p.id)]
}
function changes(before,after){
  return {added:after.filter(id=>!before.includes(id)),removed:before.filter(id=>!after.includes(id))}
}
const diff=computed(()=>changes(initial.value,selected.value))
const batch=computed(()=>products.value.filter(p=>checked.value.includes(p.id)).map(p=>{
  const before=links(p)
  const after=mode.value==='add'?[...new Set([...before,...selected.value])]:before.filter(id=>!selected.value.includes(id))
  return {p,after,...changes(before,after)}
}))
const summary=computed(()=>{
  const bulk=dialog.value==='batch'
  const rows=bulk?batch.value:[diff.value]
  const added=rows.reduce((n,r)=>n+r.added.length,0), removed=rows.reduce((n,r)=>n+r.removed.length,0)
  const total=bulk?batch.value.length*selected.value.length:
    ['copy','assign'].includes(dialog.value)?products.value.length:stores.value.length
  return '新增 '+added+' · 移除 '+removed+' · 无变化 '+(total-added-removed)
})
const storeNames=ids=>stores.value.filter(s=>ids.includes(s.id)).map(s=>cityMap.value.get(s.city_id)?.name+' / '+s.name).join('、')
function persist(kind,body){
  return props.api('/admin/city/'+kind+(body.id?'/'+body.id:''),{method:body.id?'PUT':'POST',body})
}
async function toggleProduct(p){
  if(busy.value||loading.value||dialog.value)return
  busy.value=true
  const active=!p.active
  try{
    await props.api('/admin/city/products/'+p.id,{method:'PUT',body:{active,version:p.version}})
    props.notice(active?'商品已上架':'商品已下架')
  }catch(e){props.notice(e)}
  finally{await load();busy.value=false}
}
async function save(){
  if(busy.value||uploading.value||dialog.value==='normal')return
  const kind=dialog.value, f=form.value
  error.value=''
  busy.value=true

  try{
    if(kind==='cities'||kind==='stores'){
      if(kind==='cities'&&!f.active&&cityMap.value.get(f.id)?.active&&
        !confirm('停用'+f.name+'后全市暂停自提。当前有 '+stats.value.get(f.id)+'，确认停用？'))return
      await persist(kind,f)
    }else if(kind==='assign'||kind==='copy'){
      const restored=products.value.filter(p=>p.scope==='all'&&diff.value.added.includes(p.id))
      if(restored.length&&!confirm('确认恢复以下全店商品在本店的销售？\n'+restored.map(p=>p.name).join('、')))return
      await props.api('/admin/city/stores/'+f.id+'/products',{method:'PUT',body:{
        product_ids:selected.value,versions:Object.fromEntries(products.value.map(p=>[p.id,p.version]))
      }})
    }else if(kind==='batch'){
      const rows=batch.value.filter(r=>r.added.length||r.removed.length)
      if(!rows.length)throw Error('所选商品的门店配置没有变化')
      const restored=rows.filter(r=>r.p.scope==='all'&&r.added.length)
      const warning=restored.length?'\n将恢复以下商品在所选停售门店的销售：'+restored.map(r=>r.p.name).join('、'):''
      if(!confirm('确认批量调整 '+rows.length+' 件商品的分店关联？\n'+summary.value+warning))return
      const items=rows.map(({p,after})=>({id:p.id,version:p.version,store_ids:scopeIds(p.scope,after)}))
      await props.api('/admin/city/batch',{method:'PUT',body:{items}})
    }else{
      if(f.options.some(o=>!o.label.trim()))throw Error('请填写款式名称或删除空款式')
      if(f.active&&!original.value?.active&&!stores.value.some(s=>effective(s)&&selected.value.includes(s.id)))throw Error('上架前请至少选择一家已启用城市中的营业分店')
      if((original.value?.scope||'selected')!==f.scope&&!confirm('确认变更销售范围？'+(f.scope==='all'?'未来新店将自动加入。':'未来新店不会自动加入。')+'\n'+summary.value+
        '\n新增：'+(storeNames(diff.value.added)||'无')+'\n移除：'+(storeNames(diff.value.removed)||'无')))return
      await persist('products',{...f,store_ids:scopeIds(f.scope,selected.value)})
    }
    dialog.value=''
    props.notice('已保存')
    await load()
  }catch(e){
    error.value=e.message
  }finally{busy.value=false}
}
</script>
<template>
<section class="panel city-admin">
  <div class="actions">
    <button v-for="(title,key) in pages" :key="key" :class="page===key?'primary':'outline'" @click="switchPage(key)">{{ title }}</button>
  </div>
  <p v-if="loading">加载中…</p>
  <p v-else-if="loadError">{{ loadError }} <button class="outline" @click="load">重试</button></p>
  <template v-else>
    <div class="filters">
      <select v-if="page!=='cities'" v-model="city" aria-label="城市" @change="store=''">
        <option value="">全部城市</option>
        <option v-for="c in cities" :value="c.id" :key="c.id">{{ c.name }}</option>
      </select>
      <template v-if="page==='products'">
        <select v-model="store" aria-label="分店"><option value="">全部分店</option><option v-for="s in byCity" :key="s.id" :value="s.id">{{ s.name }} · {{ s.address }}</option></select>
        <select v-model="category" aria-label="分类"><option value="">全部分类</option><option v-for="name in categoryOptions(products)" :key="name">{{ name }}</option></select>
        <select v-model="state" aria-label="状态"><option value="">全部状态</option><option :value="true">上架</option><option :value="false">下架</option></select>
        <input v-model="keyword" placeholder="搜索同城商品">
      </template>
      <button class="primary" @click="open(page)">＋ 新增{{ {cities:'城市',stores:'分店',products:'同城商品'}[page] }}</button>
      <button v-if="page==='products'" class="outline" @click="open('normal')">从商圈复制</button>
    </div>
    <template v-if="page==='cities'">
      <div v-for="c in cities" :key="c.id" class="row">
        <div><b>{{ c.name }} {{ c.hot?'· 热门':'' }}</b>
          <small>排序 {{ c.sort_order }} · {{ c.active?'启用':'停用' }}</small>
          <small>{{ stats.get(c.id) }}</small>
        </div>
        <button class="outline" @click="open('cities',c)">编辑</button>
      </div>
      <p v-if="!cities.length">暂无城市</p>
    </template>
    <template v-if="page==='stores'">
      <div v-for="s in byCity" :key="s.id" class="row">
        <div><b>{{ cityMap.get(s.city_id)?.name }} · {{ s.name }}</b>
          <small>{{ s.address }}</small>
          <small>{{ s.phone }} · {{ s.hours }} · {{ !s.active?'已停业':effective(s)?'营业中':'城市停用' }}</small>
        </div>
        <div class="actions">
          <button class="outline" @click="open('stores',s)">编辑</button>
          <button class="outline" @click="open('assign',s)">配置商品</button>
          <button class="outline" @click="open('copy',s)">复制其他店商品</button>
        </div>
      </div>
      <p v-if="!byCity.length">暂无分店</p>
    </template>
    <template v-if="page==='products'">
      <div class="actions">
        <button class="outline" @click="checked=[...new Set([...checked,...filtered.map(p=>p.id)])]">全选结果 ({{ filtered.length }})</button>
        <button class="outline" :disabled="!checked.length" @click="open('batch')">批量增减门店 ({{ checked.length }})</button>
        <button class="outline" v-if="checked.length" @click="checked=[]">清空选择</button>
      </div>
      <div v-for="p in filtered" :key="p.id" class="row">
        <label class="check"><input type="checkbox" v-model="checked" :value="p.id">
          <span><b>{{ p.name }} · {{ p.cost }} 券</b>
            <small>{{ categoryName(p.category) }} · 排序 {{ p.sort_order }} · {{ p.active?'已上架':'已下架' }} · 收益 {{ p.reward }} 券</small>
            <small>{{ p.scope==='all'?'所有分店（排除 '+p.store_ids.length+' 家）':'指定分店' }} · {{ count(links(p)) }}</small>
          </span>
        </label>
        <div class="actions">
          <button type="button" class="outline" :disabled="busy||loading" @click="toggleProduct(p)">{{ p.active ? '下架' : '上架' }}</button>
          <button class="outline" @click="open('products',p)">编辑</button>
          <button class="outline" @click="open('scope',p)">配置门店</button>
        </div>
      </div>
      <p v-if="!filtered.length">暂无匹配商品</p>
    </template>
  </template>
</section>
<div v-if="dialog" class="overlay city-admin">
  <section class="dialog">
    <header>
      <h2>{{ pages[dialog]||{assign:'配置商品',copy:'复制其他店商品',scope:'配置门店',normal:'从商圈复制',batch:'批量增减门店'}[dialog] }}
        <small v-if="form.name">{{ form.name }}</small>
      </h2>
      <button :disabled="busy||uploading" @click="dialog=''">×</button>
    </header>
    <form class="form" @submit.prevent="save">
      <template v-if="dialog==='cities'||dialog==='stores'">
        <label v-if="dialog==='stores'">所属城市<select required v-model="form.city_id"><option value="">请选择</option><option v-for="c in cities" :key="c.id" :value="c.id">{{ c.name }}</option></select></label>
        <label>{{ dialog==='cities'?'城市':'分店' }}名称<input required v-model.trim="form.name" :maxlength="dialog==='cities'?80:200"></label>
        <template v-if="dialog==='cities'">
          <label>排序<input type="number" required min="0" v-model="form.sort_order"></label>
          <label class="check"><input type="checkbox" v-model="form.hot">热门城市</label>
        </template>
        <template v-else>
          <div class="image-field">
            <label>{{ form.photo?'替换门店照片':'上传门店照片' }}（选填，最多 5MB）
              <input type="file" accept="image/jpeg,image/png,image/webp,image/gif"
                :disabled="busy||uploading" @change="uploadStorePhoto">
            </label>
            <div v-if="form.photo" class="image-preview">
              <img :src="form.photo" alt="门店照片">
              <button type="button" class="outline" :disabled="busy||uploading" @click="form.photo=null">清除照片</button>
            </div>
          </div>
          <label>完整地址<textarea required maxlength="500" v-model.trim="form.address"></textarea></label>
          <label>联系电话<input type="tel" required maxlength="50" v-model.trim="form.phone"></label>
          <label>营业时间<input required maxlength="200" placeholder="例如 09:00–20:00" v-model.trim="form.hours"></label>
        </template>
        <label class="check"><input type="checkbox" v-model="form.active">{{ dialog==='cities'?'启用':'营业' }}</label>
      </template>
      <template v-else-if="dialog==='normal'">
        <input v-model="search" placeholder="搜索商圈商品">
        <small>仅复制商品资料，保存后独立维护，默认下架。</small>
        <button type="button" class="outline" v-for="p in filterProducts(normal,'',search)" :key="p.id" @click="copyNormal(p)">{{ p.name }} · {{ p.cost }} 券</button>
      </template>
      <template v-else-if="dialog==='copy'">
        <label>来源分店<select v-model="source" @change="previewCopy"><option value="">选择营业分店</option>
          <option v-for="s in sources" :value="s.id" :key="s.id">{{ cityMap.get(s.city_id)?.name }} · {{ s.name }} · {{ s.address }}</option>
        </select></label>
        <small>仅追加来源店正在销售的商品，保留本店已有配置。勾选例外商品将恢复销售。</small>
        <label class="check" v-for="p in toCopy" :key="p.id"><input type="checkbox" v-model="selected" :value="p.id">{{ p.name }} {{ p.scope==='all'?'（本店例外）':'' }}</label>
        <small v-if="source&&!toCopy.length">没有可追加的商品</small>
      </template>
      <template v-else-if="dialog==='assign'">
        <small>取消全店商品会将本店列为例外。下架商品保留配置。</small>
        <select aria-label="分类" v-model="pickCategory"><option value="">全部分类</option><option v-for="name in categoryOptions(products)" :key="name">{{ name }}</option></select>
        <input v-model="search" placeholder="搜索商品">
        <label class="check"><input type="checkbox" v-model="only">仅看已选</label>
        <div class="actions">
          <button type="button" class="outline" @click="selectProducts(true)">全选结果 ({{ assignable.length }})</button>
          <button type="button" class="outline" @click="selectProducts(false)">取消匹配项</button>
        </div>
        <label v-for="p in assignable" :key="p.id" class="check">
          <input type="checkbox" v-model="selected" :value="p.id">{{ p.name }} {{ p.active?'':'（下架）' }} {{ p.scope==='all'?'· 全店':'' }}
        </label>
      </template>
      <template v-else>
        <template v-if="dialog==='batch'">
          <small>已选 {{ checked.length }} 件商品 · {{ batch.map(r=>r.p.name).join('、') }}</small>
          <select aria-label="调整方式" v-model="mode"><option value="add">增加分店（含恢复全店例外）</option><option value="remove">移除分店（全店商品将设为例外）</option></select>
        </template>
        <template v-else>
          <ProductFields v-if="dialog==='products'" :city="true" :product="form" :products="products" :token="token" :notice="notice" v-model:uploading="uploading" />
          <label>销售范围<select v-model="form.scope" @change="changeScope"><option value="selected">指定分店</option><option value="all">所有分店</option></select></label>
          <small>{{ form.scope==='all'?'未来新店自动加入，未勾选的分店列为例外。':'仅勾选的分店销售，未来新店不会自动加入。' }}</small>
        </template>
        <StorePicker :catalog="catalog" v-model="selected"/>
      </template>
      <footer v-if="dialog!=='normal'">
        <small v-if="['products','scope','batch'].includes(dialog)">已选 {{ count(selected) }}</small>
        <small v-if="['assign','copy'].includes(dialog)">已选 {{ selected.length }} 件商品</small>
        <small v-if="!['cities','stores'].includes(dialog)">{{ summary }}</small>
        <p v-if="error" role="alert">{{ error }} <button class="outline" type="button" @click="dialog='';load()">放弃修改并刷新</button></p>
        <button class="primary" :disabled="busy||uploading||(dialog==='batch'&&!selected.length)||(dialog==='copy'&&!diff.added.length)">{{ busy?'保存中…':uploading?'图片上传中…':'保存' }}</button>
      </footer>
    </form>
  </section>
</div>
</template>
