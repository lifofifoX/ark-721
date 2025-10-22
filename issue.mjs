import { hex, utf8 } from '@scure/base'
import { decode as decodeCbor, encode as encodeCbor } from 'cbor2'

import { readFileSync, writeFileSync } from 'fs'
import { fileURLToPath } from 'url'
import { dirname, join } from 'path'

import * as codec from './arkade.js'

const __dirname = dirname(fileURLToPath(import.meta.url))
const twooImageData = readFileSync(join(__dirname, 'wiz.webp'))

const attributes = encodeCbor({
  0: "The Wizards of Ord",
  2: "lifofifo",
  3: [ "https://wizards.art", "https://x.com/TheWizardsOfOrd" ],
  4: {
    type: "Genesis",
    collection: "The Wizards of Ord"
  }
})

const groups = [
  {
    issuance: {
      metadata: { protocol: 'ARK-721', contentType: 'image/webp', data: twooImageData, attributes },
      immutable: true,
    },
    inputs: [],
    outputs: [{ type: 'LOCAL', o: 0, amt: 1n }]
  },
]

const script = codec.buildOpReturnScript({ groups })
console.log(hex.encode(script))
