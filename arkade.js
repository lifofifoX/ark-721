"use strict";
// tools/arkade-assets-codec.ts
// Encoding and decoding helpers for Arkade Asset V1 OP_RETURN payloads and scriptPubKey.
Object.defineProperty(exports, "__esModule", { value: true });
exports.Config = void 0;
exports.hexToBytes = hexToBytes;
exports.hexToBuf = hexToBuf;
exports.bufToHex = bufToHex;
exports.encodeAssetId = encodeAssetId;
exports.encodeAssetRef = encodeAssetRef;
exports.encodeMetadataMap = encodeMetadataMap;
exports.encodeIssuance = encodeIssuance;
exports.encodeGroup = encodeGroup;
exports.encodePacket = encodePacket;
exports.buildOpReturnPayload = buildOpReturnPayload;
exports.buildOpReturnScript = buildOpReturnScript;
exports.decodeMetadataMap = decodeMetadataMap;
exports.decodeAssetId = decodeAssetId;
exports.decodeAssetRef = decodeAssetRef;
exports.decodeFungible = decodeFungible;
exports.decodeNft = decodeNft;
exports.decodeIssuance = decodeIssuance;
exports.decodeGroup = decodeGroup;
exports.decodePacket = decodePacket;
exports.parseOpReturnScript = parseOpReturnScript;

const BINARY_KEYS = ["data", "attributes"]

// --- Universal Buffer/Array Utilities ---
function hexToBytes(hex) {
    if (hex.length % 2 !== 0) {
        throw new Error('Hex string must have an even number of characters');
    }
    const bytes = new Uint8Array(hex.length / 2);
    for (let i = 0; i < hex.length; i += 2) {
        bytes[i / 2] = parseInt(hex.substring(i, i + 2), 16);
    }
    return bytes;
}
function bytesToHex(bytes) {
    return Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
}
function concatBytes(...arrays) {
    const totalLength = arrays.reduce((acc, val) => acc + val.length, 0);
    const result = new Uint8Array(totalLength);
    let offset = 0;
    for (const arr of arrays) {
        result.set(arr, offset);
        offset += arr.length;
    }
    return result;
}
function reverseBytes(bytes) {
    return bytes.slice().reverse();
}
function bytesEqual(a, b) {
    if (a.length !== b.length)
        return false;
    for (let i = 0; i < a.length; i++) {
        if (a[i] !== b[i])
            return false;
    }
    return true;
}
const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();
// ----------------- CONFIG -----------------
exports.Config = {
    u16LE: true,
    u64LE: true,
    txidLE: false,
    varuint: 'compactsize',
    usePresenceByte: true,
};
// ----------------- UTILS -----------------
function hexToBuf(hex) {
    if (typeof hex !== 'string')
        throw new Error('hex must be string');
    if (hex.startsWith('0x'))
        hex = hex.slice(2);
    if (hex.length % 2)
        throw new Error('hex length must be even');
    return hexToBytes(hex);
}
function bufToHex(buf) {
    return bytesToHex(buf);
}
function writeU16(v, le) {
    const arr = new Uint8Array(2);
    new DataView(arr.buffer).setUint16(0, v, le);
    return arr;
}
function encodeVarString(s, isBinary = false) {
    const strBytes = isBinary ? s : textEncoder.encode(s);
    return concatBytes(encodeVarUint(strBytes.length), strBytes);
}
function decodeVarString(buf, off, isBinary = false) {
    const vLen = decodeVarUint(buf, off);
    let cursor = off + vLen.size;
    const strBytes = buf.slice(cursor, cursor + Number(vLen.value));
    const str = isBinary ? strBytes : textDecoder.decode(strBytes);
    cursor += vLen.value;
    return { str, next: cursor };
}
function writeU64(n, le = true) {
    let x = typeof n === 'bigint' ? n : BigInt(n);
    if (x < 0n)
        throw new Error('u64 must be >= 0');
    const arr = new Uint8Array(8);
    const view = new DataView(arr.buffer);
    if (le) {
        for (let i = 0; i < 8; i++) {
            view.setUint8(i, Number(x & 0xffn));
            x >>= 8n;
        }
    }
    else {
        for (let i = 7; i >= 0; i--) {
            view.setUint8(i, Number(x & 0xffn));
            x >>= 8n;
        }
    }
    return arr;
}
function readU16(view, off, le) {
    return view.getUint16(off, le);
}
function readU64(view, off, le = true) {
    let x = 0n;
    if (le) {
        for (let i = 7; i >= 0; i--) {
            x = (x << 8n) | BigInt(view.getUint8(off + i));
        }
    }
    else {
        for (let i = 0; i < 8; i++) {
            x = (x << 8n) | BigInt(view.getUint8(off + i));
        }
    }
    return x;
}
function encodeCompactSize(n) {
    if (n < 0xfd)
        return new Uint8Array([n]);
    if (n <= 0xffff)
        return concatBytes(new Uint8Array([0xfd]), writeU16(n, true));
    if (n <= 0xffffffff) {
        const b = new Uint8Array(4);
        new DataView(b.buffer).setUint32(0, n, true);
        return concatBytes(new Uint8Array([0xfe]), b);
    }
    return concatBytes(new Uint8Array([0xff]), writeU64(n, true));
}
function decodeCompactSize(buf, off) {
    if (off >= buf.length)
        throw new Error('decodeCompactSize OOB');
    const ch = buf[off];
    if (ch < 0xfd)
        return { value: ch, size: 1 };
    if (ch === 0xfd) {
        if (off + 3 > buf.length)
            throw new Error('compactsize 0xfd OOB');
        return { value: new DataView(buf.buffer, buf.byteOffset + off + 1, 2).getUint16(0, true), size: 3 };
    }
    if (ch === 0xfe) {
        if (off + 5 > buf.length)
            throw new Error('compactsize 0xfe OOB');
        return { value: new DataView(buf.buffer, buf.byteOffset + off + 1, 4).getUint32(0, true), size: 5 };
    }
    if (off + 9 > buf.length)
        throw new Error('compactsize 0xff OOB');
    const v = readU64(new DataView(buf.buffer, buf.byteOffset + off + 1, 8), 0, true);
    if (v > Number.MAX_SAFE_INTEGER)
        throw new Error('compactsize 0xff value too large for Number');
    return { value: Number(v), size: 9 };
}
function encodeVarUint(n) {
    return encodeCompactSize(n);
}
function decodeVarUint(buf, off) {
    return decodeCompactSize(buf, off);
}
function encodeTlv(type, value) {
    if (type > 255 || type < 0)
        throw new Error('TLV type must be a byte');
    return concatBytes(new Uint8Array([type]), encodeCompactSize(value.length), value);
}
function encodePushData(data) {
    const len = data.length;
    if (len <= 75)
        return concatBytes(new Uint8Array([len]), data);
    if (len <= 0xff)
        return concatBytes(new Uint8Array([0x4c, len]), data);
    if (len <= 0xffff) {
        const l = new Uint8Array(2);
        new DataView(l.buffer).setUint16(0, len, true);
        return concatBytes(new Uint8Array([0x4d]), l, data);
    }
    const l4 = new Uint8Array(4);
    new DataView(l4.buffer).setUint32(0, len, true);
    return concatBytes(new Uint8Array([0x4e]), l4, data);
}
function decodePushData(script, off) {
    if (off >= script.length)
        throw new Error('decodePushData OOB');
    const op = script[off++];
    let len = 0, size = 1;
    if (op <= 75) {
        len = op;
    }
    else if (op === 0x4c) {
        if (off + 1 > script.length)
            throw new Error('OP_PUSHDATA1 OOB');
        len = script[off];
        size = 2;
        off++;
    }
    else if (op === 0x4d) {
        if (off + 2 > script.length)
            throw new Error('OP_PUSHDATA2 OOB');
        len = new DataView(script.buffer, script.byteOffset + off, 2).getUint16(0, true);
        size = 3;
        off += 2;
    }
    else if (op === 0x4e) {
        if (off + 4 > script.length)
            throw new Error('OP_PUSHDATA4 OOB');
        len = new DataView(script.buffer, script.byteOffset + off, 4).getUint32(0, true);
        size = 5;
        off += 4;
    }
    else {
        throw new Error('Unsupported pushdata opcode: ' + op);
    }
    const start = off;
    const end = off + len;
    if (end > script.length)
        throw new Error('pushdata length OOB');
    return { data: script.slice(start, end), size: size + len };
}
// ---------------- ENCODING ----------------
function encodeAssetId({ txidHex, gidx }) {
    let tx = hexToBytes(txidHex);
    if (tx.length !== 32)
        throw new Error('txid must be 32 bytes');
    if (exports.Config.txidLE)
        tx = new Uint8Array(reverseBytes(tx));
    const g = writeU16(gidx, exports.Config.u16LE);
    return concatBytes(tx, g);
}
function encodeAssetRef(ref) {
    if (typeof ref.txidHex === 'string') {
        return concatBytes(new Uint8Array([0x01]), encodeAssetId(ref));
    }
    if (ref.txidHex === undefined) {
        return concatBytes(new Uint8Array([0x02]), writeU16(ref.gidx, exports.Config.u16LE));
    }
    throw new Error('Unrecognized control ref shape; expected {txidHex,gidx} or {gidx}');
}
function encodeMetadataMap(map) {
    const keys = Object.keys(map);
    const bufs = [encodeVarUint(keys.length)];
    for (const key of keys) {
        bufs.push(encodeVarString(key));
        bufs.push(encodeVarString(map[key], BINARY_KEYS.includes(key)));
    }
    return concatBytes(...bufs);
}
function encodeAssetInput(input) {
    if (input.type === 'LOCAL') {
        const buf = new Uint8Array(11);
        buf[0] = 0x01;
        new DataView(buf.buffer).setUint16(1, input.i, true);
        new DataView(buf.buffer).setBigUint64(3, BigInt(input.amt), true);
        return buf;
    }
    else if (input.type === 'TELEPORT') {
        const buf = new Uint8Array(41);
        buf[0] = 0x02;
        buf.set(hexToBytes(input.commitment), 1);
        new DataView(buf.buffer).setBigUint64(33, BigInt(input.amt), true);
        return buf;
    }
    throw new Error(`Unknown input type: ${input.type}`);
}
function encodeAssetOutput(output) {
    if (output.type === 'LOCAL') {
        const buf = new Uint8Array(11);
        buf[0] = 0x01;
        new DataView(buf.buffer).setUint16(1, output.o, true);
        new DataView(buf.buffer).setBigUint64(3, BigInt(output.amt), true);
        return buf;
    }
    else if (output.type === 'TELEPORT') {
        const buf = new Uint8Array(41);
        buf[0] = 0x02;
        buf.set(hexToBytes(output.commitment), 1);
        new DataView(buf.buffer).setBigUint64(33, BigInt(output.amt), true);
        return buf;
    }
    throw new Error(`Unknown output type: ${output.type}`);
}
function encodeIssuance(issuance) {
    const byteList = [];
    let presence = 0;
    if (issuance.controlAsset)
        presence |= 1;
    if (issuance.metadata)
        presence |= 2;
    if (issuance.immutable)
        presence |= 4;
    byteList.push(new Uint8Array([presence]));
    if (issuance.controlAsset)
        byteList.push(encodeAssetRef(issuance.controlAsset));
    if (issuance.metadata)
        byteList.push(encodeMetadataMap(issuance.metadata));
    return concatBytes(...byteList);
}
function encodeGroup(group) {
    const byteList = [];
    if (exports.Config.usePresenceByte) {
        let presence = 0;
        if (group.assetId)
            presence |= 1;
        if (group.issuance)
            presence |= 2;
        if (group.metadata)
            presence |= 4;
        byteList.push(new Uint8Array([presence]));
        if (group.assetId)
            byteList.push(encodeAssetId(group.assetId));
        if (group.issuance)
            byteList.push(encodeIssuance(group.issuance));
        if (group.metadata)
            byteList.push(encodeMetadataMap(group.metadata));
    }
    else {
        throw new Error('Implement your canonical TLV tagging here.');
    }
    byteList.push(encodeVarUint(group.inputs.length));
    for (const inp of group.inputs)
        byteList.push(encodeAssetInput(inp));
    byteList.push(encodeVarUint(group.outputs.length));
    for (const out of group.outputs)
        byteList.push(encodeAssetOutput(out));
    return concatBytes(...byteList);
}
function encodePacket(packet) {
    const groups = packet.groups || [];
    const groupParts = [encodeVarUint(groups.length)];
    for (const g of groups)
        groupParts.push(encodeGroup(g));
    return concatBytes(...groupParts);
}
function buildOpReturnPayload(packet) {
    const magic = hexToBytes('41524b'); // "ARK"
    const assetPayload = encodePacket(packet);
    const tlvStream = encodeTlv(0x00, assetPayload);
    return concatBytes(magic, tlvStream);
}
function buildOpReturnScript(packet) {
    const fullPayload = buildOpReturnPayload(packet);
    const opReturn = new Uint8Array([0x6a]);
    const push = encodePushData(fullPayload);
    return concatBytes(opReturn, push);
}
function decodeTlvStream(buf, off) {
    let cursor = off;
    const records = [];
    while (cursor < buf.length) {
        const type = buf[cursor];
        cursor += 1;
        const lenResult = decodeCompactSize(buf, cursor);
        cursor += lenResult.size;
        const value = buf.slice(cursor, cursor + lenResult.value);
        cursor += lenResult.value;
        records.push({ type, value });
    }
    return { records, next: cursor };
}
// ---------------- DECODING ----------------
function decodeMetadataMap(buf, off) {
    const vCount = decodeVarUint(buf, off);
    let cursor = off + vCount.size;
    const map = {};
    for (let i = 0; i < vCount.value; i++) {
        const rKey = decodeVarString(buf, cursor);
        cursor = rKey.next;
        const rVal = decodeVarString(buf, cursor, BINARY_KEYS.includes(rKey.str));
        cursor = rVal.next;
        map[rKey.str] = rVal.str;
    }
    return { map, next: cursor };
}
function decodeAssetId(buf, off) {
    if (off + 34 > buf.length)
        throw new Error('decodeAssetId OOB');
    let tx = buf.slice(off, off + 32);
    if (exports.Config.txidLE)
        tx = new Uint8Array(reverseBytes(tx));
    const view = new DataView(buf.buffer, buf.byteOffset + off + 32, 2);
    const gidx = view.getUint16(0, exports.Config.u16LE);
    return { assetid: { txidHex: bytesToHex(tx), gidx }, next: off + 34 };
}
function decodeAssetRef(buf, off) {
    if (off >= buf.length)
        throw new Error('decodeAssetRef OOB');
    const tag = buf[off];
    if (tag === 0x01) {
        const { assetid, next } = decodeAssetId(buf, off + 1);
        return { ref: { ...assetid }, next };
    }
    else if (tag === 0x02) {
        if (off + 3 > buf.length)
            throw new Error('decodeAssetRef BY_GROUP OOB');
        const view = new DataView(buf.buffer, buf.byteOffset + off + 1, 2);
        const gidx = view.getUint16(0, exports.Config.u16LE);
        return { ref: { gidx }, next: off + 3 };
    }
    throw new Error('Unknown AssetRef tag: ' + tag);
}
function decodeFungible(buf, off) {
    if (off + 41 > buf.length)
        throw new Error('decodeFungible OOB');
    const commitment = bytesToHex(buf.slice(off + 1, off + 33));
    const view = new DataView(buf.buffer, buf.byteOffset + off);
    const amt = view.getBigUint64(33, exports.Config.u64LE);
    return { fungible: { commitment, amt }, next: off + 41 };
}
function decodeNft(buf, off) {
    if (off + 41 > buf.length)
        throw new Error('decodeNft OOB');
    const commitment = bytesToHex(buf.slice(off + 1, off + 33));
    const view = new DataView(buf.buffer, buf.byteOffset + off);
    const amt = view.getBigUint64(33, exports.Config.u64LE);
    return { nft: { commitment, amt }, next: off + 41 };
}
function decodeAssetInput(buf, off) {
    if (off >= buf.length)
        throw new Error('decodeAssetInput OOB');
    const inputType = buf[off];
    if (inputType === 0x01) { // LOCAL
        if (off + 11 > buf.length)
            throw new Error('decodeAssetInput LOCAL OOB');
        const view = new DataView(buf.buffer, buf.byteOffset + off, 11);
        const i = view.getUint16(1, exports.Config.u16LE);
        const amt = view.getBigUint64(3, exports.Config.u64LE);
        return { input: { type: 'LOCAL', i, amt: amt.toString() }, next: off + 11 };
    }
    else if (inputType === 0x02) { // TELEPORT
        if (off + 41 > buf.length)
            throw new Error('decodeAssetInput TELEPORT OOB');
        const commitment = bytesToHex(buf.slice(off + 1, off + 33));
        const view = new DataView(buf.buffer, buf.byteOffset + off);
        const amt = view.getBigUint64(33, exports.Config.u64LE);
        return { input: { type: 'TELEPORT', commitment, amt: amt.toString() }, next: off + 41 };
    }
    throw new Error(`Unknown input type: ${inputType}`);
}
function decodeAssetOutput(buf, off) {
    if (off >= buf.length)
        throw new Error('decodeAssetOutput OOB');
    const outputType = buf[off];
    if (outputType === 0x01) { // LOCAL
        if (off + 11 > buf.length)
            throw new Error('decodeAssetOutput LOCAL OOB');
        const view = new DataView(buf.buffer, buf.byteOffset + off, 11);
        const o = view.getUint16(1, exports.Config.u16LE);
        const amt = view.getBigUint64(3, exports.Config.u64LE);
        return { output: { type: 'LOCAL', o, amt: amt.toString() }, next: off + 11 };
    }
    else if (outputType === 0x02) { // TELEPORT
        if (off + 41 > buf.length)
            throw new Error('decodeAssetOutput TELEPORT OOB');
        const commitment = bytesToHex(buf.slice(off + 1, off + 33));
        const view = new DataView(buf.buffer, buf.byteOffset + off);
        const amt = view.getBigUint64(33, exports.Config.u64LE);
        return { output: { type: 'TELEPORT', commitment, amt: amt.toString() }, next: off + 41 };
    }
    throw new Error(`Unknown output type: ${outputType}`);
}
function decodeIssuance(buf, off) {
    if (off >= buf.length)
        throw new Error('decodeIssuance OOB');
    let cursor = off;
    const presence = buf[cursor++];
    const issuance = {};
    if (presence & 1) {
        const r = decodeAssetRef(buf, cursor);
        issuance.controlAsset = r.ref;
        cursor = r.next;
    }
    if (presence & 2) {
        const r = decodeMetadataMap(buf, cursor);
        issuance.metadata = r.map;
        cursor = r.next;
    }
    if (presence & 4) {
        issuance.immutable = true;
    }
    return { issuance, next: cursor };
}
function decodeGroup(buf, off) {
    if (!exports.Config.usePresenceByte)
        throw new Error('Implement TLV tagging decode.');
    if (off >= buf.length)
        throw new Error('decodeGroup OOB');
    let cursor = off;
    const presence = buf[cursor++];
    const group = { inputs: [], outputs: [] };
    if (presence & 1) {
        const r = decodeAssetId(buf, cursor);
        group.assetId = r.assetid;
        cursor = r.next;
    }
    if (presence & 2) {
        const r = decodeIssuance(buf, cursor);
        group.issuance = r.issuance;
        cursor = r.next;
    }
    if (presence & 4) {
        const r = decodeMetadataMap(buf, cursor);
        group.metadata = r.map;
        cursor = r.next;
    }
    const vin = decodeVarUint(buf, cursor);
    cursor += vin.size;
    for (let k = 0; k < vin.value; k++) {
        const r = decodeAssetInput(buf, cursor);
        group.inputs.push(r.input);
        cursor = r.next;
    }
    const vout = decodeVarUint(buf, cursor);
    cursor += vout.size;
    for (let k = 0; k < vout.value; k++) {
        const r = decodeAssetOutput(buf, cursor);
        group.outputs.push(r.output);
        cursor = r.next;
    }
    return { group, next: cursor };
}
function decodePacket(buf, off = 0) {
    const vGroups = decodeVarUint(buf, off);
    let cursor = off + vGroups.size;
    const groups = [];
    for (let i = 0; i < vGroups.value; i++) {
        const r = decodeGroup(buf, cursor);
        groups.push(r.group);
        cursor = r.next;
    }
    return { groups, next: cursor };
}
function parseOpReturnScript(buf) {
    if (buf.length < 2 || buf[0] !== 0x6a)
        return null;
    try {
        const { data } = decodePushData(buf, 1);
        const magic = hexToBytes('41524b'); // "ARK"
        if (data.length < magic.length || !bytesEqual(data.slice(0, magic.length), magic)) {
            return null; // Not an ARK packet
        }
        const { records } = decodeTlvStream(data, magic.length);
        const assetRecord = records.find(r => r.type === 0x00);
        if (!assetRecord) {
            // This is an ARK packet but contains no asset data (e.g., for another protocol using the same magic).
            // For our purposes, it's like there's no packet.
            return { groups: [] };
        }
        const { groups } = decodePacket(assetRecord.value, 0);
        return { groups };
    }
    catch (e) {
        // Decoding error, treat as not a valid packet.
        console.error('Error parsing OP_RETURN script:', e);
        return null;
    }
}
