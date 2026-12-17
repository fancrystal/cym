export async function uploadImage(file, token) {
  if (file.size > 5 * 1024 * 1024) throw new Error('每张图片不能超过 5MB')
  const response = await fetch('/api/admin/uploads', {
    method: 'POST',
    headers: { 'Content-Type': file.type, Authorization: `Bearer ${token}` },
    body: file,
  })
  const data = await response.json()
  if (!response.ok || !data.data?.url) throw new Error(data.message || '图片上传失败')
  return data.data.url
}
