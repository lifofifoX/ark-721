ARK-721 is a lightweight NFT protocol for [Arkade Assets](https://github.com/ArkLabsHQ/arkade-assets).

**Highly experimental**. Expect zero support or assistance for the devs.

There's no indexer. Please do feel free to create one.

### Protocol
- Assets must be `immutable`
- Output `amt` (asset supply) must always be `1`
- A single transaction may issue multiple assets
- `ControlAsset` maybe used for linking related assets
- Strictly follows the `Issuance` metadata format below

### Issuance Metadata
- `protocol`: must be `ARK-721`
- `contentType`: required MIME type
- `data`: required content (binary or text)
- `attributes`: optional; defined below

### Attributes (CDDL)
```cddl

Attributes = {
  ? 0: text, ; title
  ? 1: text, ; description
  ? 2: text, ; author
  ? 3: [+ uri], ; links
  ? 4: Traits, ; traits
}

Traits = {
  * text => Value
}

Value =
  bool      ; true/false
  / bytes   ; raw binary or hex
  / float   ; decimal
  / int     ; integer
  / text    ; string
  / time    ; date-time string from epoch timestamp
  / uri     ; URI
```

CDDL adapted from [Ordinals PR #4243](https://github.com/ordinals/ord/pull/4243)

### Issue
See `issue.mjs` for a minimal issuer script.
