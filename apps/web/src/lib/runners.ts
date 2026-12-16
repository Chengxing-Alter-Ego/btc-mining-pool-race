export function silk(i: number, zh: boolean) {
  const names = zh ? ['追光', '潮汐', '赤焰', '紫电'] : ['Flash', 'Tide', 'Ember', 'Violet']
  return names[i] ?? (zh ? '赛马 ' : 'Horse ') + (i + 1)
}
export function confirmationText(got: number, need: number, zh: boolean) {
  const remaining = Math.max(0, need - got)
  if (!remaining) return zh ? '开局已确认' : 'Opening confirmed'
  return zh ? '还差 ' + remaining + ' 个 CKB 确认' :
    remaining + ' more CKB confirmation' + (remaining > 1 ? 's' : '')
}
