import { randomBytes } from 'node:crypto'

export const url = 'https://www.blockchainiq.co/api/x402/v1/brief'
const token = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913'
const merchant = '0x617dA9383fbA67e86137BC4924b8b7E400fB7C9e'
const network = 'eip155:8453'
const fields = [
  ['from','address'], ['to','address'], ['value','uint256'],
  ['validAfter','uint256'], ['validBefore','uint256'], ['nonce','bytes32']
].map(([name,type]) => ({ name,type }))

function decode(response, name) {
  const value = response.headers.get(name)
  if (!value || value.length > 65536) throw Error('Missing or oversized header')
  return JSON.parse(Buffer.from(value, 'base64').toString('utf8'))
}

function select(q) {
  if (q.x402Version !== 2 || q.resource?.url !== url) throw Error('Wrong resource')
  const options = q.accepts.filter(p => p.network === network)
  const p = options[0]
  if (options.length !== 1 || p.scheme !== 'exact' || p.amount !== '10000' ||
      p.asset.toLowerCase() !== token.toLowerCase() || p.payTo.toLowerCase() !== merchant.toLowerCase() ||
      !Number.isInteger(p.maxTimeoutSeconds) || p.maxTimeoutSeconds < 90 ||
      p.extra?.name !== 'USD Coin' || p.extra.version !== '2' ||
      Object.keys(p.extra).some(k => !['name','version'].includes(k)))
    throw Error('Unapproved payment terms')
  return p
}

export async function buyBrief(account, request = fetch) {
  const get = headers => request(url, {
    method: 'GET', redirect: 'error', signal: AbortSignal.timeout(25000), headers
  })
  let attempted = false
  let tx
  try {
    const quote = await get({})
    if (quote.status !== 402) throw Error()
    const q = decode(quote, 'payment-required')
    await quote.body?.cancel()
    const accepted = select(q)
    const now = Math.floor(Date.now()/1000)
    const authorization = {
      from: account.address, to: merchant, value: '10000',
      validAfter: String(now - 5), validBefore: String(now + 90),
      nonce: '0x' + randomBytes(32).toString('hex')
    }
    const signature = await account.signTypedData({
      domain: { name: 'USD Coin', version: '2', chainId: 8453, verifyingContract: token },
      types: { TransferWithAuthorization: fields },
      primaryType: 'TransferWithAuthorization', message: authorization
    })
    const payload = { x402Version: 2, resource: q.resource, accepted, payload: { authorization, signature } }
    attempted = true
    const response = await get({ 'PAYMENT-SIGNATURE': Buffer.from(JSON.stringify(payload)).toString('base64') })
    const receipt = decode(response, 'payment-response')
    if (receipt.network !== network || !receipt.success || !/^0x[0-9a-f]{64}$/i.test(receipt.transaction) ||
        (receipt.payer && receipt.payer.toLowerCase() !== account.address.toLowerCase())) throw Error()
    tx = receipt.transaction
    if (response.status !== 200) throw Error()
    return { transaction: tx, brief: await response.json() }
  } catch {
    if (attempted) throw Error('Payment may have settled. Check Base before another run. ' + (tx || ''))
    throw Error('Stopped before payment. Check the quote and signer.')
  }
}
