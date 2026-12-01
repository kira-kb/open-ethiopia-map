export type ProtoWireType = 0 | 1 | 2 | 5;

export interface ProtoField {
  field: number;
  wire: ProtoWireType;
  varint?: bigint;
  bytes?: Buffer;
}

interface VarintResult {
  value: bigint;
  next: number;
}

/** Minimal protobuf wire reader for OSM PBF; no external dependency is used. */
export function readVarint(buffer: Buffer, offset: number): VarintResult {
  let value = 0n;
  let shift = 0n;
  let cursor = offset;
  while (cursor < buffer.length && shift < 70n) {
    const byte = buffer[cursor++];
    value |= BigInt(byte & 0x7f) << shift;
    if ((byte & 0x80) === 0) return { value, next: cursor };
    shift += 7n;
  }
  throw new Error("Malformed protobuf varint");
}

export function decodeProto(buffer: Buffer): ProtoField[] {
  const fields: ProtoField[] = [];
  let offset = 0;
  while (offset < buffer.length) {
    const tag = readVarint(buffer, offset);
    offset = tag.next;
    const field = Number(tag.value >> 3n);
    const wire = Number(tag.value & 7n) as ProtoWireType;
    if (field <= 0) throw new Error("Invalid protobuf field number");

    switch (wire) {
      case 0: {
        const varint = readVarint(buffer, offset);
        offset = varint.next;
        fields.push({ field, wire, varint: varint.value });
        break;
      }
      case 1: {
        const end = offset + 8;
        if (end > buffer.length) throw new Error("Truncated protobuf fixed64 field");
        fields.push({ field, wire, bytes: buffer.subarray(offset, end) });
        offset = end;
        break;
      }
      case 2: {
        const length = readVarint(buffer, offset);
        offset = length.next;
        const size = Number(length.value);
        if (!Number.isSafeInteger(size) || size < 0 || offset + size > buffer.length) {
          throw new Error("Invalid protobuf length-delimited field");
        }
        fields.push({ field, wire, bytes: buffer.subarray(offset, offset + size) });
        offset += size;
        break;
      }
      case 5: {
        const end = offset + 4;
        if (end > buffer.length) throw new Error("Truncated protobuf fixed32 field");
        fields.push({ field, wire, bytes: buffer.subarray(offset, end) });
        offset = end;
        break;
      }
      default:
        throw new Error(`Unsupported protobuf wire type: ${wire}`);
    }
  }
  return fields;
}

export function bytesFields(fields: ProtoField[], field: number): Buffer[] {
  return fields.filter((entry) => entry.field === field && entry.bytes).map((entry) => entry.bytes as Buffer);
}

export function varintFields(fields: ProtoField[], field: number): bigint[] {
  return fields
    .filter((entry) => entry.field === field && entry.varint !== undefined)
    .map((entry) => entry.varint as bigint);
}

/** OSM PBF uses packed varints for repeated numeric fields. */
export function packedVarints(fields: ProtoField[], field: number): bigint[] {
  const values: bigint[] = [];
  for (const bytes of bytesFields(fields, field)) {
    let offset = 0;
    while (offset < bytes.length) {
      const varint = readVarint(bytes, offset);
      values.push(varint.value);
      offset = varint.next;
    }
  }
  return values;
}

/** OSM PBF stores signed coordinates as zigzag-encoded sint64 values. */
export function zigzag(value: bigint): number {
  return Number((value >> 1n) ^ -(value & 1n));
}
