<script setup>
import { toRef } from 'vue'
import { uploadImage } from './uploadImage.js'
import { categoryOptions } from '../../shared/categories.js'
const props=defineProps(['product','products','token','notice','city'])
const edit=toRef(props,'product'), token=toRef(props,'token')
const uploading=defineModel('uploading')
const notice=props.notice
async function uploadImages(event,cover=false){
  const form=edit.value, files=Array.from(event.target.files||[])
  event.target.value=''
  if(!files.length||!form)return
  if(!cover && form.detail_images.length+files.length>9){notice('详情图片最多上传 9 张');return}
  uploading.value=true
  try{
    for(const file of files){
      const url=await uploadImage(file,token.value)
      if(edit.value!==form)return
      if(cover)form.image=url
      else form.detail_images.push(url)
    }
    notice('图片上传成功')
  }catch(e){notice(e)}finally{uploading.value=false}
}
function addOption(){edit.value.options.push({id:crypto.randomUUID(),label:''})}
</script>
<template>
<label>商品名称<input v-model="edit.name"></label>
<label>商品分类<input v-model.trim="edit.category" list="product-categories" maxlength="40" placeholder="输入新分类可自动创建，留空为未分类"><datalist id="product-categories"><option v-for="category in categoryOptions(products)" :key="category" :value="category"></option></datalist></label>
<label>商品描述<textarea v-model="edit.description"></textarea></label>
<div class="image-field"><span>商品封面</span><input type="file" accept="image/jpeg,image/png,image/webp,image/gif" :disabled="uploading" @change="uploadImages($event,true)"><div v-if="edit.image" class="image-preview"><img :src="edit.image" alt="商品封面"><button type="button" class="outline" @click="edit.image=''">移除封面</button></div></div><div class="form-grid"><label>消耗产品券<input v-model="edit.cost" type="number" step="0.01"></label>
<label>收益产品券<input v-model="edit.reward" type="number" step="0.01"></label>
<label v-if="city">排序<input v-model="edit.sort_order" type="number" min="0" required></label>
<label v-else>库存<input v-model="edit.stock" type="number"></label>
</div><div class="option-field"><span>商品款式（可选）</span><div v-for="(option,index) in edit.options" :key="option.id" class="option-row"><input v-model="option.label" maxlength="100" placeholder="例如：红色 / 大号"><button type="button" class="outline" @click="edit.options.splice(index,1)">删除</button></div><button type="button" class="outline" @click="addOption">＋ 添加款式</button></div><div class="image-field"><span>商品详情图片（最多 9 张，每张不超过 5MB）</span><input type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple :disabled="uploading" @change="uploadImages($event)"><div v-for="(url,index) in edit.detail_images" :key="index" class="image-preview"><img :src="url" :alt="`详情图片 ${index+1}`"><button type="button" class="outline" @click="edit.detail_images.splice(index,1)">删除</button></div></div>
<div class="listing">
  <span>保存后{{ edit.active ? '上架' : '下架' }}</span>
  <button type="button" class="outline" @click="edit.active = !edit.active">{{ edit.active ? '下架' : '上架' }}</button>
</div>

</template>

<style scoped>
.listing { display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap }
.listing button { min-height:40px; min-width:80px }
</style>
