<script setup>
import {computed, ref} from 'vue'
const props=defineProps(['catalog'])
const selected=defineModel({required:true})
const keyword=ref(''), only=ref(false)
const groups=computed(()=>props.catalog.cities.map(city=>{
  const stores=props.catalog.stores.filter(s=>s.city_id===city.id)
  const shown=stores.filter(s=>(!only.value||selected.value.includes(s.id))&&
    [city.name,s.name,s.address].join(' ').toLowerCase().includes(keyword.value.toLowerCase()))
  return {city,stores,shown}
}).filter(g=>g.shown.length))
const matches=computed(()=>groups.value.flatMap(g=>g.shown))
function choose(stores,add=true){
  const ids=new Set(stores.map(s=>s.id))
  selected.value=add?[...new Set([...selected.value,...ids])]:selected.value.filter(id=>!ids.has(id))
}
</script>
<template>
<div class="picker">
  <input v-model.trim="keyword" placeholder="搜索城市、店名或地址">
  <label class="check"><input type="checkbox" v-model="only">仅看已选</label>
  <div class="actions">
    <button class="outline" type="button" @click="choose(matches)">全选搜索结果 ({{ matches.length }})</button>
    <button class="outline" type="button" @click="choose(matches,false)">取消匹配项</button>
  </div>
  <details v-for="{city,stores,shown} in groups" :key="city.id" open>
    <summary>{{ city.name }}{{ city.active?'':'（已停用）' }} · {{ shown.length }} 家</summary>
    <button type="button" class="outline" @click="choose(stores)">全选本市 ({{ stores.length }})</button>
    <label class="check" v-for="s in shown" :key="s.id">
      <input type="checkbox" v-model="selected" :value="s.id">
      <span>{{ s.name }} {{ s.active?'':'（已停业）' }}<small>{{ s.address }}</small></span>
    </label>
  </details>
  <small v-if="!matches.length">暂无匹配分店</small>
</div>
</template>
