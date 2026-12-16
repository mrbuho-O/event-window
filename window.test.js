import test from 'node:test'
import assert from 'node:assert/strict'
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'
import { verifyTypedData } from 'viem'
import { buyBrief, url } from './payment.js'
import { plan, eventWindow } from './window.js'

const now = Date.parse('2026-03-16T11:00:00Z')
const input = { start:'2026-03-16T12:15:00Z', zone:'Europe/Madrid', minutes:30, buffer:15 }
const row = time => ({ date:'2026-03-16', time, title:'Example' })
const brief = { source:'Blockchain IQ', data:{ asOf:new Date(now).toISOString(),
  events:[row('09:00'),row('08:30')] } }
const quote = { scheme:'exact', network:'eip155:8453', amount:'10000',
  asset:'0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', payTo:'0x617dA9383fbA67e86137BC4924b8b7E400fB7C9e',
  maxTimeoutSeconds:300, extra:{ name:'USD Coin',version:'2' } }
const challenge = (changes={}) => new Response(null, {status:402, headers:{
  'payment-required':Buffer.from(JSON.stringify({x402Version:2,resource:{url},accepts:[{...quote,...changes}]})).toString('base64')
}})
const tx = '0x' + 'a'.repeat(64)

test('moves twice across the US and European clock-change gap', () => {
  const result = plan(brief,input,now)
  assert.equal(result.movedBy.length,2)
  assert.match(result.window.start,/14:15:00\+01:00/)
})
test('allows an exact boundary and refuses stale or incomplete snapshots', () => {
  assert.equal(plan(brief,{...input,start:'2026-03-16T11:45:00Z'},now).status,'no_listed_conflict')
  assert.equal(plan(brief,input,now+960000).status,'check_snapshot_time')
  assert.throws(()=>plan({...brief,eventCount:3},input,now))
})
test('unknown, skipped and repeated local times require review', () => {
  for (const [date,time] of [['2026-03-08','02:30'],['2026-11-01','01:30'],['2026-03-16',null]]) {
    const asOf = date+'T00:00:00Z'
    const result = plan({source:brief.source,data:{asOf,events:[{date,time,title:'Example'}]}},
      {...input,start:date+'T01:00:00Z'},Date.parse(asOf))
    assert.equal(result.status,'review_unknown_times')
    assert.equal(result.window,null)
  }
})
test('invalid inputs never trigger purchase', async () => {
  let calls=0
  const t = eventWindow(()=>calls++,()=>now)
  await assert.rejects(t.execute({...input,zone:'Invalid/Zone'}))
  await assert.rejects(t.execute({...input,minutes:-1}))
  await t.execute({...input,start:'2027-01-01T00:00:00Z'})
  assert.equal(calls,0)
})
test('rejects quote changes before signing', async () => {
  let signed=0
  for (const change of [{payTo:quote.asset},{asset:quote.payTo},{network:'eip155:1'},
    {amount:'10001'},{scheme:'upto'},{extra:{name:'USD Coin',version:'3'}}]) {
    await assert.rejects(buyBrief({signTypedData:()=>signed++},async()=>challenge(change)),/before payment/)
  }
  assert.equal(signed,0)
})
test('one signed request serves concurrent SDK calls, with locally verified EIP-712 signature', async () => {
  const account = privateKeyToAccount(generatePrivateKey())
  let count=0, typed
  const signer = { address:account.address, signTypedData: x => {typed=x;return account.signTypedData(x)} }
  const request = async (target,options) => {
    assert.equal(target,url)
    assert.equal(options.redirect,'error')
    if (++count===1) return challenge()
    const {payload} = JSON.parse(Buffer.from(options.headers['PAYMENT-SIGNATURE'],'base64'))
    assert.equal(payload.authorization.value,'10000')
    assert.equal(typed.domain.chainId,8453)
    assert.equal(typed.domain.verifyingContract,quote.asset)
    assert.equal(typed.primaryType,'TransferWithAuthorization')
    assert.equal(payload.authorization.to,quote.payTo)
    assert.equal(await verifyTypedData({...typed,address:account.address,signature:payload.signature}),true)
    return Response.json(brief,{headers:{'payment-response':Buffer.from(JSON.stringify({
      success:true,network:quote.network,transaction:tx,payer:account.address
    })).toString('base64')}})
  }
  const t = eventWindow(()=>buyBrief(signer,request),()=>now)
  const results = await Promise.all([t.execute(input),t.execute({...input,zone:'UTC'})])
  assert.equal(count,2)
  assert.equal(results[1].transaction,tx)
})
test('an uncertain settlement stays latched even on a later call', async () => {
  let count=0
  const account=privateKeyToAccount(generatePrivateKey())
  const t=eventWindow(()=>buyBrief(account,async()=>++count===1?challenge():new Response(null,{status:503})),()=>now)
  for(let i=0;i<2;i++) await assert.rejects(t.execute(input),/may have settled/)
  assert.equal(count,2)
})

test('keeps a tentative slot separate when one release lacks a time', () => {
  const events=[row('8:30 AM ET'),row(null)]
  const result=plan({...brief,data:{...brief.data,events}},input,now)
  assert.equal(result.window,null)
  assert.equal(result.uncertain.length,1)
  assert.match(result.tentativeIgnoringUnknownTimes.start,/13:45:00/)
})
