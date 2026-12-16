# Event Window

When can a Madrid podcast team record a half-hour market recap without a scheduled release landing in the middle? This Vercel AI SDK tool checks a proposed time against the next 48 hours of events in one [Blockchain IQ brief](https://www.blockchainiq.co/api/x402/v1). Change the time, duration, buffer or display zone and use the same snapshot again. The provider sees only a request for the brief. Your meeting time stays local in the demo.

## Try it offline

Use Node.js 22.22 or later and npm. No model, account or funding is needed for the example and tests.

```sh
npm ci --ignore-scripts
npm test
npm start
```

The example uses fictional releases on 16 March 2026. A 13:15 Madrid recording collides with the 08:30 New York release once you allow 15 minutes on both sides. Moving past it creates a second conflict at 09:00 New York. The first available half hour starts at 14:15 Madrid, or 13:15 UTC. The US has already changed clocks and Spain has yet to do so.

## Buy one live brief

Use a dedicated wallet with a small amount of native Base USDC. Supply its 0x-prefixed signing key through a secret manager as `BIQ_PRIVATE_KEY`. Never paste a key into a command, commit it, or put it in a prompt. Review the code and dependencies before funding. To approve a **single 0.01 USDC purchase**, run this command once.

```sh
npm start -- --pay-once Europe/Madrid
```

The demo requests a slot an hour from now and shows the same paid snapshot in the selected zone and UTC. Optionally add an ISO start with an explicit offset after the zone. Choose a future time inside the next 48 hours. Each new live process can spend again. There is no scheduler, token allowance or automatic retry.

The client checks the x402 v2 challenge for the pinned URL, merchant, chain, token, amount and USD Coin domain before signing a 90-second EIP-3009 authorization. It sends the authorization only to the same URL with redirects disabled. The facilitator submits the payment. The CLI prints the merchant's transaction reference. A merchant header alone cannot prove final settlement. Check the transaction on [BaseScan](https://basescan.org/) and match the native USDC transfer of 10,000 atomic units to `0x617dA9383fbA67e86137BC4924b8b7E400fB7C9e`. If a response is missing or malformed, inspect the wallet before starting again. A timeout can follow a successful payment.

## Use it in an agent

```js
import { eventWindow } from './window.js'
import { buyBrief } from './payment.js'

// Supply a viem account from the host's trusted signer.
// Construct this once per authorized purchase, outside the tool loop.
const tools = { eventWindow: eventWindow(() => buyBrief(account)) }
// Pass tools to generateText({ model, tools, prompt }) or invoke directly.
const report = await tools.eventWindow.execute({
  start: new Date(Date.now() + 3600000).toISOString(),
  zone: 'America/Chicago', minutes: 45, buffer: 10
}, { toolCallId: 'schedule', messages: [] })
```

The model can change only the scheduling inputs. The host chooses the signer and authorizes the cost. Concurrent calls share a single promise. A failed payment locks that instance too. The cache is in memory and ends with the instance. Treat event titles as external data. Keep results private and follow [the provider's terms](https://www.blockchainiq.co/terms).

## Read the result

- `shifted` lists the releases that moved the meeting. `no_listed_conflict` means the supplied schedule showed no overlap. A release can still change or go unlisted.
- `review_unknown_times` leaves the confirmed window empty. Check the listed uncertainties before using the tentative slot. The tool refuses to guess missing times or resolve a skipped or repeated New York hour.
- `no_room` and `outside_forecast` prevent recommendations beyond coverage. Slots may touch the boundary of a buffered event. The end buffer must fit inside the forecast.
- `check_snapshot_time` means the brief is over 15 minutes old or more than one minute ahead of the local clock. A new purchase requires a separate decision.

The tool uses scheduled events only. It makes no trades or price predictions. The MIT license covers the code and synthetic fixtures. No paid response is included.
