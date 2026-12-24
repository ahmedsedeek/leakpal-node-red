# @ahmedsedeek/node-red-leakpal

Turn a leak-sensor event into a **phone call**. This node sends water, freeze,
and gas/CO/smoke alerts from Node-RED to your private
[LeakPal](https://leakpal.com) webhook — LeakPal calls your phone and reads the
alert out loud, so a 2 a.m. water leak doesn't sit unread in a notification tray.

> **Beta:** alerts are detected and logged today; live phone calls switch on when the LeakPal line opens.

## Install

**Palette manager (recommended):** in the Node-RED editor open
*Menu → Manage palette → Install* and search for `@ahmedsedeek/node-red-leakpal`.

**npm:**

```bash
cd ~/.node-red
npm install @ahmedsedeek/node-red-leakpal
```

Requires Node.js 18 or newer (the node uses the built-in `fetch`).

## Get your hook URL (free)

1. Create a free profile at **<https://leakpal.com/connect/>**.
2. Copy your private hook URL. It looks like
   `https://mcp.leakpal.com/hook/<32-character token>`.
3. Paste it into the node's **Hook URL** field.

The URL is stored as a Node-RED **credential**, so it is never included when
you export or share your flow JSON. The node also refuses to send to any host
other than `mcp.leakpal.com`, so the secret token can't leak to a lookalike URL.

## What it sends

A single `POST` to your hook URL with a JSON body:

```json
{ "source": "Basement leak sensor", "hazard": "water" }
```

| Field    | Meaning |
|----------|---------|
| `source` | Where the alert came from (truncated to 80 characters). `msg.payload.source` overrides the node's **Source** field. |
| `hazard` | `water`, `freeze`, or `gas_co_smoke`. `msg.payload.hazard` overrides the node's **Hazard** field; any other value raises an error. |

On success, `msg.payload` is replaced with the server's response and the
message passes through to the output. On failure (invalid hook URL, invalid
hazard, network error, or a non-2xx response) the node raises an error that
**catch** nodes can handle and shows a red status dot.

The LeakPal server merges repeat alerts within 15 minutes, so you can wire
every raw sensor event straight in — **no client-side debouncing or dedupe
needed**.

`gas_co_smoke` gets an evacuation-only call: it tells everyone to leave and call 911 from outside. **LeakPal does not call 911 for you and is not a replacement for working smoke and CO alarms.**

## Example flow

Inject a test alert and watch the response (paste via *Menu → Import*), then
replace the inject with your real sensor event source (MQTT, Home Assistant,
Zigbee, etc.) and set your Hook URL in the leakpal-alert node:

```json
[
    {
        "id": "lp-inject",
        "type": "inject",
        "name": "test water alert",
        "props": [{ "p": "payload" }],
        "payload": "{\"source\":\"Basement leak sensor\",\"hazard\":\"water\"}",
        "payloadType": "json",
        "wires": [["lp-alert"]]
    },
    {
        "id": "lp-alert",
        "type": "leakpal-alert",
        "name": "",
        "source": "Node-RED",
        "hazard": "water",
        "wires": [["lp-debug"]]
    },
    {
        "id": "lp-debug",
        "type": "debug",
        "name": "leakpal response",
        "active": true,
        "complete": "payload",
        "wires": []
    }
]
```

Hook URLs are credentials, so they are deliberately absent from exported flows
like the one above — each installation sets its own in the node's edit dialog.

## Docs

Sensor-alert guides (Home Assistant, YoLink, and more):
**<https://leakpal.com/sensor/>**

## Publishing

For the maintainer:

1. The package publishes under the maintainer's own npm scope,
   `@ahmedsedeek` (Node-RED's packaging guidelines require scoped names for
   packages first published after January 2022; the `leakpal` org name is not
   available on npm). Every npm account owns its username scope automatically.
2. Publishing is automated: the GitHub Actions workflow in
   `.github/workflows/publish.yml` runs `npm publish --access public
   --provenance` whenever a GitHub release is published. One-time setup: save
   an npm Automation token as the `NPM_TOKEN` repository secret.
3. List the node at <https://flows.nodered.org> — *Add your node* → enter the
   npm package name `@ahmedsedeek/node-red-leakpal`. Re-publishing a new npm
   version later: use the "check for updates" button on the node's flows page.
