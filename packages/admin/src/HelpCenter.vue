<script setup>
import { computed, ref } from 'vue'

// 新教程按主题追加。截图存放在 public/help，使用示例资料，避免出现真实账户信息。
const guides = [
  {
    group:'开通同城', title:'选择或新增城市', path:'同城管理 → 城市管理', image:'cities',
    steps:[
      '先查看城市列表。已有北京、天津时直接点「编辑」，没有目标城市时点「＋ 新增城市」。',
      '填城市名称，设置排序，数字越小越靠前。常用城市可以勾选「热门城市」。',
      '勾选「启用」并保存，再去分店管理添加门店。'
    ],
    tip:'停用城市会暂停整座城市的自提服务。如果只有一家店休息，去分店管理调整该店即可。'
  },
  {
    group:'开通同城', title:'添加自提分店', path:'同城管理 → 分店管理', image:'stores',
    steps:[
      '点「＋ 新增分店」，选所属城市，填写容易辨认的分店名称，例如北京一店。',
      '填完整地址、联系电话和营业时间。地址写清楼号和入口，顾客下单时会看到这些信息。',
      '勾选「营业」并保存。依次添加北京二店和天津一店，检查每家店的所属城市。'
    ],
    tip:'分店由管理员统一维护，无需开通门店账号。临时停业时编辑分店，取消「营业」并保存。'
  },
  {
    group:'商品与配货', title:'新增商品或从商圈复制', path:'同城管理 → 同城商品', image:'products',
    steps:[
      '点「＋ 新增同城商品」，填名称、分类和描述，上传封面。也可点「从商圈复制」，搜索并选择已有商品。',
      '填写「消耗产品券」和「收益产品券」，分别对应售价和佣金。按需添加款式及详情图，无需填库存。',
      '向下选择销售范围和门店，检查排序和图片。确认显示「保存后上架」，如需切换请点「上架」，再保存。'
    ],
    tip:'从商圈复制的商品默认下架。复制后两边的商品独立维护，改动商圈售价不会同步到同城。'
  },
  {
    group:'商品与配货', title:'一件茅台，分到两城三店', path:'同城商品 → 配置门店', image:'picker',
    steps:[
      '只建一条茅台商品。新增时直接在表单下方选门店，已有商品点「配置门店」。',
      '销售范围选「指定分店」。搜北京，勾选北京一店、北京二店，再搜天津，勾选天津一店。',
      '清空搜索，打开「仅看已选」。确认共 3 家后保存。北京顾客可选两店，天津顾客只看到天津一店，各店价格和佣金统一。'
    ],
    tip:'如希望今后新开的分店也自动销售，选「所有分店」。此时未勾选的店会单独停售。'
  },
  {
    group:'商品与配货', title:'单店停售、复制配货与批量调整', path:'同城管理 → 分店管理 / 同城商品',
    steps:[
      '单店停售。在「分店管理」找到北京二店，点「配置商品」，取消勾选茅台并保存。北京一店和天津一店继续销售。',
      '新店配货。在目标分店点「复制其他店商品」，选来源分店，勾选要追加的商品后保存。原有商品保留。',
      '同时调整多件商品。在「同城商品」勾选商品，点「批量增减门店」，选增加或移除，勾选分店，核对汇总后保存。'
    ],
    tip:'「全选本市」会选中该城市全部分店。只想选搜索到的门店时，使用「全选搜索结果」。增加分店可能恢复此前单独停售的商品。'
  },
  {
    group:'顾客自提', title:'选城市、挑商品、确认自提店', path:'用户端 → 同城', image:'shop',
    steps:[
      '点底部「同城」，从热门城市中选择或搜索城市。切换时点页面上方的城市名。',
      '点商品，按需选择款式。核对门店地址、电话与营业时间，确认自己要去的门店。',
      '登录后核对用券数量，点「确认购买」。同城商品仅到店自提，无需填写收货地址。'
    ],
    tip:'有多个自提点时，请顾客先确认门店。系统不记录实时库存，出发前可致电分店确认。'
  },
  {
    group:'顾客自提', title:'找到提货码并到店取货', path:'用户端 → 订单', image:'ticket',
    steps:[
      '购买成功即生成 8 位提货码，交易同时完成。关闭凭证后，可从底部「订单」重新查看。',
      '核对所选分店，可点「复制地址」或「拨打电话」。按营业时间到店，向工作人员出示提货凭证。'
    ],
    tip:'交易完成只表示下单成功。实际交付由分店线下处理，系统不核销提货码，也不记录是否已经取货。'
  },
  {
    group:'订单与排查', title:'用提货码查订单', path:'订单管理 → 渠道选同城', image:'orders',
    steps:[
      '打开「订单管理」，渠道选「同城」。输入完整 8 位提货码，保留开头的 0，点「搜索」。',
      '也可用订单号、商品、用户名或手机号查找，按城市、分店和日期缩小范围。',
      '核对商品、分店及提货码。若查不到，清空城市、分店和日期条件后再搜。'
    ],
    tip:'同城订单无需发送到货通知或确认收货。如有提货争议，请联系对应分店核对实际交付情况。'
  },
  {
    group:'订单与排查', title:'顾客看不到商品，怎么检查？', path:'同城管理 → 城市、分店、商品',
    steps:[
      '检查顾客所选城市是否正确，后台该城市是否已启用。',
      '检查分店是否属于该城市，是否勾选「营业」。',
      '在「同城商品」确认商品已上架，点「配置门店」确认该店已勾选。普通商圈商品不会自动出现在同城。',
      '请顾客重新进入同城并清空搜索和分类。若保存时提示资料已变更，先记下改动，刷新后核对最新配置再操作。'
    ]
  }
]
const filter=ref('全部'), query=ref(''), preview=ref(null), viewer=ref(null)
const groups=['全部', ...new Set(guides.map(g=>g.group))]
const results=computed(()=>guides.filter(g=>
  (filter.value==='全部'||g.group===filter.value) &&
  query.value.trim().split(/\s+/).every(word=>[g.group,g.path,g.title,g.tip,...g.steps].join(' ').includes(word))
))
function reset(){filter.value='全部';query.value=''}
function enlarge(g){preview.value=g;viewer.value.showModal()}
</script>

<template>
<div class="manual">
  <div class="cover">
    <small>运营指南　/　同城自提</small>
    <h1>帮助文档</h1>
    <p>同城自提支持一件商品分配到多座城市、多家分店，统一售价和佣金。顾客选店下单后立即获得提货码，凭码到店取货。无需邮寄或线上核销。</p>
    <input type="search" v-model="query" aria-label="搜索帮助文档" placeholder="搜索操作，例如 配货、提货码">
  </div>
  <div class="topics">
    <button v-for="group in groups" :key="group" :aria-pressed="group===filter" @click="filter=group">{{ group }}</button>
  </div>
  <div v-if="!results.length" class="missing">没有找到相关操作。<button @click="reset">查看全部教程</button></div>
  <div v-else class="chapters">
    <div class="contents">
      <b>操作目录 · {{ results.length }} 篇</b>
      <button v-for="g in results" :key="g.title" @click="$refs[g.title][0].scrollIntoView({block:'start'})">{{ g.title }}</button>
    </div>
    <div class="articles">
      <article v-for="g in results" :key="g.title" :ref="g.title">
        <small>{{ g.path }}</small>
        <h2>{{ g.title }}</h2>
        <div :class="{illustrated:g.image}">
          <div>
            <ol><li v-for="step in g.steps" :key="step">{{ step }}</li></ol>
            <p v-if="g.tip" class="tip">{{ g.tip }}</p>
          </div>
          <button v-if="g.image" class="shot" @click="enlarge(g)">
            <img :src="'/help/'+g.image+'.webp'" loading="lazy" :alt="g.title+'操作示例'">
            放大查看 ↗
          </button>
        </div>
      </article>
    </div>
  </div>
  <dialog ref="viewer" aria-label="放大操作示例" @click.self="viewer.close()">
    <template v-if="preview">
      <button @click="viewer.close()">关闭 ×</button>
      <img :src="'/help/'+preview.image+'.webp'" :alt="preview.title">
    </template>
  </dialog>
</div>
</template>

<style scoped>
.manual{font-size:14px;line-height:1.7;overflow-wrap:anywhere}
.cover{background:linear-gradient(112deg,#def4e7,#fbfefb);padding:22px 26px;border-radius:18px}
small{color:#207853;font-weight:600;font-size:12px}
h1,h2,p,ol{margin:0}
h1{font-size:26px}
.cover p{color:#516f61}
input{margin-top:14px;width:min(100%,520px);padding:10px 14px;border:1px solid #c9e3d6;border-radius:10px}
button{border:0;background:transparent;color:#14754f;padding:8px 12px;border-radius:9px}
button:hover{background:#edf8f2}
.topics{display:flex;flex-wrap:wrap;gap:6px;margin:14px 0}
.topics button{background:white}
.topics [aria-pressed=true]{background:#158055;color:white}
.chapters{display:grid;align-items:start;grid-template-columns:226px minmax(0,1fr);gap:18px}
.contents,article,.missing{padding:20px;background:white;border-radius:15px;border:1px solid #e4eee7}
.contents{position:sticky;top:12px;max-height:calc(100vh - 24px);overflow:auto;padding:16px 10px}
.contents b{display:block;padding:0 12px 8px}
.contents button{width:100%;text-align:left;color:#436154}
.articles{display:grid;gap:14px;grid-template-columns:minmax(0,1fr)}
article{scroll-margin:14px}
h2{font-size:19px;margin:4px 0 12px;line-height:1.4}
.illustrated{display:grid;align-items:start;gap:18px;grid-template-columns:1.35fr 1fr}
ol{list-style:none;padding:0;counter-reset:step}
li{position:relative;padding-left:31px;margin-bottom:12px;counter-increment:step}
li::before{content:counter(step);position:absolute;left:0;top:1px;background:#e7f6ee;color:#177b55;border-radius:50%;font-size:13px;font-weight:bold;width:22px;line-height:22px;text-align:center}
.tip{color:#80551e;font-size:13px;padding:10px 12px;background:#fff7e8;border-radius:9px}
.shot{display:block;background:#f5faf7;border:1px solid #dfeee6;width:100%;font-size:12px;cursor:zoom-in}
.shot img{display:block;width:100%;height:auto;max-height:300px;object-fit:contain;margin:0 auto 6px}
dialog{border:0;border-radius:12px;max-width:96vw;max-height:94vh;padding:0}
dialog::backdrop{background:#102c23c9}
dialog button{display:block;position:sticky;top:0;margin-left:auto;background:#fff;font-weight:bold}
dialog img{display:block;max-width:100%}
@media(max-width:1150px){.chapters{grid-template-columns:minmax(0,1fr);gap:12px}.contents{position:static;max-height:none;display:grid;grid-template-columns:1fr 1fr}.contents b{grid-column:1/-1}}
@media(max-width:660px){.cover,article{padding:16px}.topics button,.contents button{padding:7px 9px;font-size:13px}.illustrated,.contents{grid-template-columns:minmax(0,1fr)}.contents{padding:10px}.shot img{max-height:250px}h2{font-size:18px}}
</style>