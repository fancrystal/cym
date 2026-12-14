<script setup>
import { computed } from 'vue'
const props = defineProps({ order: { type: Object, required: true } })
const code = computed(() => String(props.order.pickup_code || '').replace(/^(\d{4})(\d{4})$/, '$1 $2'))
const emit = defineEmits(['notify'])
async function copyAddress() {
  try {
    await navigator.clipboard.writeText(props.order.store_address)
    emit('notify', '地址已复制')
  } catch {
    window.prompt('复制自提地址', props.order.store_address)
  }
}
</script>

<template>
  <article class="card ticket">
    <b>同城自提 · 交易已完成</b>
    <h3>{{ order.product_name }} <small v-if="order.variant">· {{ order.variant }}</small></h3>
    <p>购买 {{ order.cost }} 券</p>
    <div class="pickup-code">提货码<strong>{{ code }}</strong></div>
    <p>到店出示此码，实际领取情况以门店登记为准。</p>
    <b>{{ order.city_name }} · {{ order.store_name }}</b>
    <p>{{ order.store_address }}</p>
    <p>营业时间 {{ order.store_hours || '请咨询门店' }}</p>
    <p v-if="order.store_phone">联系电话 {{ order.store_phone }}</p>
    <div class="columns">
      <button class="outline" @click="copyAddress">复制地址</button>
      <a v-if="order.store_phone" class="outline" :href="'tel:'+order.store_phone">拨打电话</a>
    </div>
    <p>订单号 {{ order.order_no }}</p>
  </article>
</template>

<style scoped>
.ticket{overflow-wrap:anywhere;margin-bottom:12px;padding:16px}
.ticket h3{margin:10px 0 0}
.ticket p{color:#646464;line-height:1.55;margin:8px 0}
.ticket>b:first-child{color:#c71f24;font-size:14px}
.pickup-code{text-align:center;background:#fff3f0;border-radius:10px;padding:12px;color:#bd2024;font-size:13px}
.pickup-code strong{display:block;font:700 clamp(24px,8vw,34px) monospace;letter-spacing:2px}
.ticket .outline{padding:10px 4px;text-align:center;text-decoration:none;font-size:14px}
</style>
