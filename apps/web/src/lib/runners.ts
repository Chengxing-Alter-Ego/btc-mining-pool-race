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

/** Explain the provisional feed reading in whole satoshis. Settlement uses the on-chain result. */
export function targetMargin(
  { total, groupSats, hit }: { total: bigint; groupSats: readonly bigint[]; hit: number | null },
  zh: boolean,
) {
  if (total === 0n) return zh ? '本块奖励为零' : 'Zero coinbase reward'
  const sats = (value: bigint) => value.toLocaleString('en-US') + (zh ? ' 聪' : ' sat')
  const minimum = total - total / 10n
  const rule = zh ? '命中门槛 ' + sats(minimum) + '（总额的 90%）' : '90% threshold ' + sats(minimum)
  if (hit !== null) return rule
  const best = groupSats.reduce((a, b) => (a > b ? a : b), 0n)
  if (best === 0n) return rule + (zh ? ' · 登记脚本均未收到奖励' : ' · No registered script received a reward')
  const index = groupSats.indexOf(best)
  if (best >= minimum || index !== groupSats.lastIndexOf(best)) return rule
  const name = silk(index, zh)
  return rule + ' · ' + name + (zh
    ? '收到 ' + sats(best) + '，差 ' + sats(minimum - best)
    : ' received ' + sats(best) + ', short by ' + sats(minimum - best))
}
