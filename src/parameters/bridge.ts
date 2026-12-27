import { computed, ref, shallowRef } from 'vue'
import type { Bom } from '../../server/domain.ts'
export const boms = shallowRef<Bom[]>([])
export const showResources = ref<(ids?: string[]) => void>(() => {})
export const updated = ref(0)
export const bomIds = computed(() => new Map(boms.value.map((b) => [b.id, b])))
export const navigate = ref<(id: string, action: string, other?: string) => void>(() => {})
function selectFile() {
  return new Promise<File | undefined>((resolve) => {
    const picker = document.createElement('input')
    picker.type = 'file'
    picker.accept = '.xlsx,.xls,.xlsm'
    picker.oncancel = () => resolve(undefined)
    picker.onchange = () => resolve(picker.files?.[0])
    picker.click()
  })
}
export async function invoke<T>(operation: string, payload: any = {}): Promise<T> {
  const read = operation === 'import_sheet'
  const file = read ? await selectFile() : undefined
  if (read && !file) return null as T
  if (file && file.size > 32 * 1024 * 1024) throw Error('文件超过 32 MB')
  const r = await fetch('/api/parameters/' + (read ? 'read' : operation), {
    method: 'POST',
    headers: { 'Content-Type': read ? 'application/octet-stream' : 'application/json' },
    body: file || JSON.stringify(payload),
  })
  if (!r.ok) throw Error(await r.json())
  if (operation === 'export_sheet') {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(await r.blob())
    a.download =
      ({ template: '整机参数录入模板', compare: '整机参数对比' } as Record<string, string>)[
        payload.mode
      ] || '整机参数'
    a.download += '.xlsx'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 30000)
    return a.download as T
  }
  const result = await r.json()
  if (operation === 'remove' || (operation === 'save' && !payload.preview && !result.errors.length))
    updated.value++
  return result
}
