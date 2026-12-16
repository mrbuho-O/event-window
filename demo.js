import { eventWindow } from './window.js'
import { buyBrief } from './payment.js'
import { privateKeyToAccount } from 'viem/accounts'

const fixture = {
  source: 'Blockchain IQ', eventCount: 2,
  data: { asOf: '2026-03-16T11:00:00Z', events: [
    { date: '2026-03-16', time: '08:30', title: 'Example release' },
    { date: '2026-03-16', time: '09:00', title: 'Example briefing' }
  ] }
}

async function main() {
  const args = process.argv.slice(2)
  const live = args[0] === '--pay-once'
  if (args.length && (!live || args.length > 3)) throw Error('Use --pay-once [zone] [ISO-start]')
  const now = live ? Date.now() : Date.parse(fixture.data.asOf)
  const input = {
    start: args[2] || new Date(now + 60*60000).toISOString(),
    zone: args[1] || 'Europe/Madrid', minutes: 30, buffer: 15
  }
  const load = async () => {
    if (!live) return { brief: fixture }
    const key = process.env.BIQ_PRIVATE_KEY
    if (!key) throw Error('Set BIQ_PRIVATE_KEY for a dedicated Base wallet.')
    let account
    try { account = privateKeyToAccount(key) }
    catch { throw Error('Invalid signing key.') }
    const result = await buyBrief(account)
    console.error('Merchant receipt', result.transaction)
    return result
  }
  const t = eventWindow(load, live ? Date.now : () => now)
  console.log(live ? 'Live brief' : 'Offline example with fictional events')
  for (const zone of new Set([input.zone, 'UTC'])) {
    const report = await t.execute({ ...input, zone }, { toolCallId: zone, messages: [] })
    console.log(JSON.stringify(report, null, 2))
  }
}

main().catch(e => {
  const message = String(e.message)
  console.error(/^(Payment may|Stopped before|Set BIQ|Invalid signing|Brief format|Use --)/.test(message)
    ? message : 'Check the start timestamp and time zone. Inspect any receipt before trying again.')
  process.exitCode = 1
})
