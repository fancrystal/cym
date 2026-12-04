<script setup>
defineEmits(['back'])
const sections = [
  {title:'基本玩法', items:[
    ['本地商圈是做什么的？','本地商圈是一个为消费者购物和分享好物打造的社交引流平台。还能够通过分享平台让更多人购物，从而赚取佣金。'],
    ['我需要投资吗？','完全不需要投资，只要你自己任意购物＋分享平台就能赚佣金。'],
    ['什么人最适合用本地商圈？','适合所有中小企业主、销售、微商、宝妈、互联网从业者，以及任何想通过网络引流赚钱的个人。']
  ]},
  {title:'分享',items:[
    ['怎么分享本地商圈给朋友？','点击“团队”，分享“二维码”，然后发给好友即可。'],
    ['好友注册后我怎么赚钱？','好友注册并充值产品券后，在商城里购买任意物品。你在管理页界面可以收到对应佣金。'],
    ['哪些情况下推广没有佣金？','本人没有购买佣金产品，那么推广人购买产品的时候没有佣金收入。（没有佣金的产品不能增加购买次数）']
  ]},
  {title:'佣金机制',items:[
    ['有哪些佣金奖励机制？','平台奖励通过佣金形式发放：\n①推广并购物佣金产品，你获得对应佣金。\n②多次购买佣金产品，你获得对应次数团队购物佣金。'],
    ['购物多次有什么用？','你的佣金产品购买次数越多，就可以获得更多圈层的佣金收益。']
  ]},
  {title:'关于提现',items:[['怎么提现？','管理页，产品券够 50 即可提现，到账时间 T+1，手续费 6%。\n提现通道：仅支持支付宝。']]},
  {title:'常用功能',items:[
    ['如何充值？','扫充值码，支付对应数字，备注添加充值电话号码，5 分钟内充值产品券到账。'],
    ['如何购买？','任意选择心仪物品购买，商家邮货到家。商品分佣金商品和免佣商品，免佣商品不增加购买次数。'],
    ['可以退货吗？','7 天无理由退货，在快递处直接退回产品即可。佣金、购买次数都会相应的退回。'],
    ['在哪里找提货凭证？','在订单，商品下面有提货地址和提货码。']
  ]},
  {title:'营销活动',items:[['购买佣金商品达到 100 次以上，成为“联营商”。','联营商不定时定量有分红收益。']]}
]
</script>
<template>
  <div class="commerce-rules">
    <section class="rules-hero"><button class="rules-back" @click="$emit('back')">‹ 返回我的</button><small>LOCAL COMMERCE</small><h2>🌐 本地商圈运营方案 🌐</h2><p>微购物，0 门槛，快速赚佣金，适合所有想通过互联网赚钱的人。</p><p>购物赚佣新方式！一边购物，一边赚佣，适合 0 成本副业。</p></section>
    <section class="rules-intro"><h3>本地商圈介绍</h3><p>一款面向全国大众的购物平台，调整了如何省转化为如何赚等核心功能，为消费者和商家打造真正能“变现”的网络平台。</p></section>
    <section v-for="(section,si) in sections" :key="section.title" class="rules-section"><h3><span>{{ String(si+1).padStart(2,'0') }}</span>{{ section.title }}</h3><div v-for="(item,i) in section.items" :key="item[0]" class="rules-item"><h4>Q{{ sections.slice(0,si).reduce((n,s)=>n+s.items.length,0)+i+1 }}：{{ item[0] }}</h4><p>{{ item[1] }}</p></div></section>
    <p class="rules-end">📱 立即注册，免费体验！<br>你的社交，每一步都能变成收入！</p><button class="rules-return" @click="$emit('back')">返回我的</button>
  </div>
</template>
