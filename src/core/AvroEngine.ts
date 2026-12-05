import * as fs from 'fs';
import * as zlib from 'zlib';
import * as avro from 'avsc';
import { decompress as zstdDecompress } from 'fzstd';
import {
  compileExpressionFilter,
  computeColumnStats,
  type ColumnStatsResult,
  type MetadataResult,
  type RowsFetchParams,
  type RowsFetchResult,
  type SerializedEditOverlay,
  mergeRowsWithOverlay,
} from '@winse/data-viewer/core';

export interface AvroBlockIndexEntry {
  index: number;
  startRow: number;
  endRow: number;
  recordCount: number;
  dataOffset: number;
  compressedSize: number;
}

export interface AvroContainerMetadata {
  codec: string;
  syncMarkerHex: string;
  totalBlocks: number;
  totalRows: number;
  fileSizeBytes: number;
  headerMeta: Record<string, string>;
  blocks: AvroBlockIndexEntry[];
}

export interface AvroEngineOptions {
  timestampFormat?: string;
  dateFormat?: string;
  pageSize?: number;
  maxCachedBlocks?: number;
  streamingThreshold?: number;
}

function snappyUncompress(input: Uint8Array): Buffer {
  let pos = 0;
  let uncompressedLen = 0;
  let shift = 0;
  while (pos < input.length) {
    const b = input[pos++];
    uncompressedLen |= (b & 0x7f) << shift;
    if ((b & 0x80) === 0) break;
    shift += 7;
  }
  const out = Buffer.allocUnsafe(uncompressedLen);
  let outPos = 0;
  while (pos < input.length) {
    const tag = input[pos++];
    const tagType = tag & 0x03;
    if (tagType === 0) {
      let len = (tag >>> 2) + 1;
      if (len > 60) {
        const extra = len - 60;
        len = 0;
        for (let i = 0; i < extra; i += 1) len |= input[pos++] << (8 * i);
        len += 1;
      }
      out.set(input.subarray(pos, pos + len), outPos);
      pos += len;
      outPos += len;
    } else {
      let len = 0;
      let offset = 0;
      if (tagType === 1) {
        len = ((tag >>> 2) & 0x07) + 4;
        offset = ((tag & 0xe0) << 3) | input[pos++];
      } else if (tagType === 2) {
        len = (tag >>> 2) + 1;
        offset = input[pos++] | (input[pos++] << 8);
      } else {
        len = (tag >>> 2) + 1;
        offset = input[pos++] | (input[pos++] << 8) | (input[pos++] << 16) | (input[pos++] << 24);
      }
      for (let i = 0; i < len; i += 1) {
        out[outPos] = out[outPos - offset];
        outPos += 1;
      }
    }
  }
  return out;
}

function readVarLongFromBuf(buf: Buffer, offset: number): { value: number; nextOffset: number } {
  let pos = offset;
  let result = 0n;
  let shift = 0n;
  while (pos < buf.length) {
    const b = BigInt(buf[pos++]);
    result |= (b & 0x7fn) << shift;
    if ((b & 0x80n) === 0n) break;
    shift += 7n;
  }
  const decoded = (result >> 1n) ^ -(result & 1n);
  return { value: Number(decoded), nextOffset: pos };
}

function formatDecimalBuffer(buf: Uint8Array, scale: number): string {
  let val = 0n;
  for (let i = 0; i < buf.length; i += 1) {
    val = (val << 8n) | BigInt(buf[i]);
  }
  const bits = BigInt(buf.length * 8);
  if (buf.length > 0 && (buf[0] & 0x80) !== 0) {
    val -= 1n << bits;
  }
  const neg = val < 0n;
  const absStr = (neg ? -val : val).toString();
  if (scale <= 0) return (neg ? '-' : '') + absStr;
  const padded = absStr.padStart(scale + 1, '0');
  const intPart = padded.slice(0, padded.length - scale);
  const fracPart = padded.slice(padded.length - scale);
  return `${neg ? '-' : ''}${intPart}.${fracPart}`;
}

function formatUtcDate(d: Date, fmt: string): string {
  const pad = (n: number, len = 2) => String(n).padStart(len, '0');
  return fmt
    .replace('YYYY', String(d.getUTCFullYear()))
    .replace('MM', pad(d.getUTCMonth() + 1))
    .replace('DD', pad(d.getUTCDate()))
    .replace('HH', pad(d.getUTCHours()))
    .replace('mm', pad(d.getUTCMinutes()))
    .replace('ss', pad(d.getUTCSeconds()))
    .replace('SSS', pad(d.getUTCMilliseconds(), 3));
}

export function normalizeAvroValue(
  value: unknown,
  fieldSchema: any,
  timestampFormat = 'YYYY-MM-DD HH:mm:ss.SSS',
  dateFormat = 'YYYY-MM-DD',
): unknown {
  if (value === null || value === undefined) return null;

  if (Array.isArray(fieldSchema)) {
    const nonNull = fieldSchema.filter((b) => b !== 'null' && !(b && b.type === 'null'));
    if (nonNull.length === 1) {
      if (typeof value === 'object' && !Buffer.isBuffer(value) && !(value instanceof Uint8Array)) {
        const keys = Object.keys(value as Record<string, unknown>);
        if (keys.length === 1) {
          const branchKey = keys[0];
          const innerSchema = nonNull[0];
          const innerName = typeof innerSchema === 'string' ? innerSchema : innerSchema?.name || innerSchema?.type;
          if (branchKey === innerName || branchKey.endsWith(`.${innerName}`)) {
            return normalizeAvroValue((value as Record<string, unknown>)[branchKey], innerSchema, timestampFormat, dateFormat);
          }
        }
      }
      return normalizeAvroValue(value, nonNull[0], timestampFormat, dateFormat);
    }
    if (typeof value === 'object' && !Buffer.isBuffer(value) && !(value instanceof Uint8Array)) {
      const keys = Object.keys(value as Record<string, unknown>);
      if (keys.length === 1) {
        const branch = keys[0];
        const branchVal = (value as Record<string, unknown>)[branch];
        const matchedSchema = nonNull.find((b) => (typeof b === 'string' ? b : b?.name || b?.type) === branch);
        return {
          __type: 'union',
          branch,
          value: normalizeAvroValue(branchVal, matchedSchema, timestampFormat, dateFormat),
        };
      }
    }
  }

  const logicalType = typeof fieldSchema === 'object' && fieldSchema ? fieldSchema.logicalType : undefined;

  if (logicalType === 'decimal' && (Buffer.isBuffer(value) || value instanceof Uint8Array)) {
    return formatDecimalBuffer(value, Number(fieldSchema.scale ?? 0));
  }
  if (logicalType === 'date' && typeof value === 'number') {
    return formatUtcDate(new Date(value * 86400000), dateFormat);
  }
  if (logicalType === 'time-millis' && typeof value === 'number') {
    return formatUtcDate(new Date(value), 'HH:mm:ss.SSS');
  }
  if (logicalType === 'time-micros' && (typeof value === 'number' || typeof value === 'bigint')) {
    return formatUtcDate(new Date(Math.floor(Number(value) / 1000)), 'HH:mm:ss.SSS');
  }
  if (logicalType === 'timestamp-millis' || logicalType === 'local-timestamp-millis') {
    const ms = Number(value);
    if (!Number.isNaN(ms)) return formatUtcDate(new Date(ms), timestampFormat);
  }
  if (logicalType === 'timestamp-micros' || logicalType === 'local-timestamp-micros') {
    const ms = Math.floor(Number(value) / 1000);
    if (!Number.isNaN(ms)) return formatUtcDate(new Date(ms), timestampFormat);
  }
  if (logicalType === 'duration' && (Buffer.isBuffer(value) || value instanceof Uint8Array) && value.length >= 12) {
    const dv = new DataView(value.buffer, value.byteOffset, value.byteLength);
    return `${dv.getUint32(0, true)}mo ${dv.getUint32(4, true)}d ${dv.getUint32(8, true)}ms`;
  }

  if (Buffer.isBuffer(value) || value instanceof Uint8Array) {
    return {
      __type: 'binary',
      length: value.byteLength,
      base64: Buffer.from(value.subarray(0, 4096)).toString('base64'),
    };
  }
  if (typeof value === 'bigint') return value.toString();
  if (Array.isArray(value)) {
    const itemSchema = typeof fieldSchema === 'object' && fieldSchema ? fieldSchema.items : undefined;
    return value.map((item) => normalizeAvroValue(item, itemSchema, timestampFormat, dateFormat));
  }
  if (typeof value === 'object' && fieldSchema?.type === 'record' && Array.isArray(fieldSchema.fields)) {
    const out: Record<string, unknown> = {};
    for (const f of fieldSchema.fields) {
      out[f.name] = normalizeAvroValue((value as Record<string, unknown>)[f.name], f.type, timestampFormat, dateFormat);
    }
    return out;
  }
  return value;
}

export class AvroEngine {
  private filePath: string;
  private options: Required<AvroEngineOptions>;
  private fh: fs.promises.FileHandle | null = null;
  private schema: any = null;
  private avroType: any = null;
  private columns: string[] = [];
  private fieldSchemaMap = new Map<string, any>();
  private meta: AvroContainerMetadata | null = null;
  private blockCache = new Map<number, Record<string, unknown>[]>();

  constructor(filePath: string, options: AvroEngineOptions = {}) {
    this.filePath = filePath;
    this.options = {
      timestampFormat: options.timestampFormat ?? 'YYYY-MM-DD HH:mm:ss.SSS',
      dateFormat: options.dateFormat ?? 'YYYY-MM-DD',
      pageSize: options.pageSize ?? 100,
      maxCachedBlocks: options.maxCachedBlocks ?? 16,
      streamingThreshold: options.streamingThreshold ?? 50000,
    };
  }

  public async open(): Promise<MetadataResult> {
    const stat = await fs.promises.stat(this.filePath);
    this.fh = await fs.promises.open(this.filePath, 'r');

    const headerBufSize = Math.min(stat.size, 256 * 1024);
    const headerBuf = Buffer.allocUnsafe(headerBufSize);
    await this.fh.read(headerBuf, 0, headerBufSize, 0);

    if (
      headerBuf.length < 20 ||
      headerBuf[0] !== 0x4f ||
      headerBuf[1] !== 0x62 ||
      headerBuf[2] !== 0x6a ||
      headerBuf[3] !== 0x01
    ) {
      throw new Error('Invalid Avro OCF file: missing Obj\\x01 magic header.');
    }

    let pos = 4;
    const headerMeta: Record<string, string> = {};
    while (pos < headerBuf.length) {
      let { value: blockCount, nextOffset } = readVarLongFromBuf(headerBuf, pos);
      pos = nextOffset;
      if (blockCount === 0) break;
      if (blockCount < 0) {
        blockCount = -blockCount;
        const skip = readVarLongFromBuf(headerBuf, pos);
        pos = skip.nextOffset;
      }
      for (let i = 0; i < blockCount; i += 1) {
        const kLen = readVarLongFromBuf(headerBuf, pos);
        pos = kLen.nextOffset;
        const key = headerBuf.subarray(pos, pos + kLen.value).toString('utf-8');
        pos += kLen.value;

        const vLen = readVarLongFromBuf(headerBuf, pos);
        pos = vLen.nextOffset;
        const val = headerBuf.subarray(pos, pos + vLen.value).toString('utf-8');
        pos += vLen.value;
        headerMeta[key] = val;
      }
    }

    const syncMarker = headerBuf.subarray(pos, pos + 16);
    const syncMarkerHex = syncMarker.toString('hex');
    pos += 16;

    if (!headerMeta['avro.schema']) {
      throw new Error('Invalid Avro OCF header: missing avro.schema.');
    }

    this.schema = JSON.parse(headerMeta['avro.schema']);
    const codec = headerMeta['avro.codec'] || 'null';

    this.avroType = avro.Type.forSchema(this.schema, { wrapUnions: 'auto' });
    this.columns = Array.isArray(this.schema.fields)
      ? this.schema.fields.map((f: any) => f.name)
      : [];
    this.fieldSchemaMap.clear();
    if (Array.isArray(this.schema.fields)) {
      for (const f of this.schema.fields) {
        this.fieldSchemaMap.set(f.name, f.type);
      }
    }

    const blocks: AvroBlockIndexEntry[] = [];
    let fileOffset = pos;
    let runningRow = 0;
    const probeBuf = Buffer.allocUnsafe(32);

    while (fileOffset < stat.size) {
      const toRead = Math.min(32, stat.size - fileOffset);
      if (toRead < 2) break;
      await this.fh.read(probeBuf, 0, toRead, fileOffset);
      const r1 = readVarLongFromBuf(probeBuf, 0);
      const r2 = readVarLongFromBuf(probeBuf, r1.nextOffset);
      const recordCount = r1.value;
      const compressedSize = r2.value;
      if (recordCount < 0 || compressedSize < 0) {
        throw new Error(`Corrupted Avro data block header at offset ${fileOffset}`);
      }
      const dataOffset = fileOffset + r2.nextOffset;
      blocks.push({
        index: blocks.length,
        startRow: runningRow,
        endRow: runningRow + recordCount,
        recordCount,
        dataOffset,
        compressedSize,
      });
      runningRow += recordCount;
      fileOffset = dataOffset + compressedSize + 16;
    }

    this.meta = {
      codec,
      syncMarkerHex,
      totalBlocks: blocks.length,
      totalRows: runningRow,
      fileSizeBytes: stat.size,
      headerMeta,
      blocks,
    };

    const mode = runningRow > this.options.streamingThreshold || blocks.length > 1 ? 'streaming' : 'client';

    return {
      schema: this.schema,
      header: this.columns,
      totalRows: runningRow,
      mode,
      pageSize: this.options.pageSize,
      metadata: this.meta as unknown as Record<string, unknown>,
    };
  }

  public getContainerMetadata(): AvroContainerMetadata | null {
    return this.meta;
  }

  private decompressBlock(raw: Buffer, codec: string): Buffer {
    switch (codec) {
      case 'null':
      case '':
        return raw;
      case 'deflate':
        return zlib.inflateRawSync(raw);
      case 'snappy':
        return snappyUncompress(raw.subarray(0, Math.max(0, raw.length - 4)));
      case 'zstandard':
      case 'zstd':
        return Buffer.from(zstdDecompress(new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength)));
      default:
        throw new Error(`Unsupported Avro codec: "${codec}". Supported: null, deflate, snappy, zstandard.`);
    }
  }

  private async loadBlock(blockIndex: number): Promise<Record<string, unknown>[]> {
    const cached = this.blockCache.get(blockIndex);
    if (cached) {
      this.blockCache.delete(blockIndex);
      this.blockCache.set(blockIndex, cached);
      return cached;
    }

    if (!this.fh || !this.meta || !this.avroType) {
      throw new Error('AvroEngine not opened');
    }
    const block = this.meta.blocks[blockIndex];
    const raw = Buffer.allocUnsafe(block.compressedSize);
    await this.fh.read(raw, 0, block.compressedSize, block.dataOffset);
    const uncompressed = this.decompressBlock(raw, this.meta.codec);

    const rows: Record<string, unknown>[] = [];
    const avscUtils = require('avsc/lib/utils');
    const tap = new avscUtils.Tap(uncompressed);
    for (let i = 0; i < block.recordCount && tap.isValid(); i += 1) {
      const rec = this.avroType._read(tap);
      const normRow: Record<string, unknown> = {};
      if (rec && typeof rec === 'object' && this.columns.length > 0) {
        for (const col of this.columns) {
          normRow[col] = normalizeAvroValue(
            rec[col],
            this.fieldSchemaMap.get(col),
            this.options.timestampFormat,
            this.options.dateFormat,
          );
        }
      } else {
        normRow.value = normalizeAvroValue(rec, this.schema, this.options.timestampFormat, this.options.dateFormat);
      }
      rows.push(normRow);
    }

    while (this.blockCache.size >= this.options.maxCachedBlocks) {
      const oldest = this.blockCache.keys().next().value;
      if (oldest === undefined) break;
      this.blockCache.delete(oldest);
    }
    this.blockCache.set(blockIndex, rows);
    return rows;
  }

  public async fetchRows(params: RowsFetchParams): Promise<RowsFetchResult> {
    if (!this.meta) await this.open();
    const meta = this.meta!;
    const offset = Math.max(0, params.offset || 0);
    const limit = Math.max(1, params.limit || this.options.pageSize);
    const hasFilter =
      Boolean(params.search?.trim()) ||
      Boolean(params.expression?.trim()) ||
      Boolean(params.filters && Object.values(params.filters).some((v) => String(v ?? '').trim() !== ''));
    const hasSort = Boolean(params.sort);

    if (!hasFilter && !hasSort) {
      const targetEnd = Math.min(meta.totalRows, offset + limit);
      const rows: Record<string, unknown>[] = [];
      for (const blk of meta.blocks) {
        if (blk.endRow <= offset) continue;
        if (blk.startRow >= targetEnd) break;
        const decoded = await this.loadBlock(blk.index);
        const localStart = Math.max(0, offset - blk.startRow);
        const localEnd = Math.min(blk.recordCount, targetEnd - blk.startRow);
        for (let i = localStart; i < localEnd; i += 1) {
          rows.push(decoded[i]);
        }
      }
      return { rows, totalMatched: meta.totalRows, offset, limit };
    }

    const exprFn = params.expression?.trim() ? compileExpressionFilter(params.expression) : null;
    const activeFilters = Object.entries(params.filters ?? {}).filter(([, v]) => String(v ?? '').trim() !== '');
    const searchLower = (params.search ?? '').trim().toLowerCase();
    const matched: Record<string, unknown>[] = [];

    for (const blk of meta.blocks) {
      const decoded = await this.loadBlock(blk.index);
      for (const row of decoded) {
        if (
          activeFilters.length > 0 &&
          !activeFilters.every(([col, val]) =>
            String(row[col] ?? '').toLowerCase().includes(String(val ?? '').toLowerCase()),
          )
        ) {
          continue;
        }
        if (searchLower && !this.columns.some((c) => String(row[c] ?? '').toLowerCase().includes(searchLower))) {
          continue;
        }
        if (exprFn && !exprFn(row)) continue;
        matched.push(row);
      }
    }

    if (params.sort) {
      const { column, direction } = params.sort;
      const dir = direction === 'asc' ? 1 : -1;
      matched.sort((a, b) => {
        const av = a[column];
        const bv = b[column];
        if (av === bv) return 0;
        if (av === null || av === undefined) return 1;
        if (bv === null || bv === undefined) return -1;
        const an = Number(av);
        const bn = Number(bv);
        if (!Number.isNaN(an) && !Number.isNaN(bn)) return (an - bn) * dir;
        return String(av).localeCompare(String(bv)) * dir;
      });
    }

    return {
      rows: matched.slice(offset, offset + limit),
      totalMatched: matched.length,
      offset,
      limit,
    };
  }

  public async getColumnStats(column: string, query?: Omit<RowsFetchParams, 'offset' | 'limit'>): Promise<ColumnStatsResult> {
    const sample = await this.fetchRows({ offset: 0, limit: 50000, ...query });
    return computeColumnStats(sample.rows, column);
  }

  public async exportToFile(
    destPath: string,
    format: 'csv' | 'json' | 'jsonl',
    scope: 'filtered' | 'all',
    query?: Omit<RowsFetchParams, 'offset' | 'limit'>,
    overlay?: SerializedEditOverlay,
  ): Promise<number> {
    if (!this.meta) await this.open();
    const meta = this.meta!;
    const out = fs.createWriteStream(destPath, { encoding: 'utf-8' });
    const escCsv = (v: unknown) => {
      const s = v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
      return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };

    let written = 0;
    if (format === 'csv') out.write(`${this.columns.map(escCsv).join(',')}\n`);
    else if (format === 'json') out.write('[\n');

    const chunkSize = 5000;
    let offset = 0;
    const effectiveQuery = scope === 'all' ? {} : query ?? {};
    while (offset < meta.totalRows) {
      const batch = await this.fetchRows({ offset, limit: chunkSize, ...effectiveQuery });
      if (batch.rows.length === 0) break;
      const mergedBatchRows = mergeRowsWithOverlay(batch.rows, overlay, offset);
      for (const row of mergedBatchRows) {
        if (format === 'csv') out.write(`${this.columns.map((c) => escCsv(row[c])).join(',')}\n`);
        else if (format === 'jsonl') out.write(`${JSON.stringify(row)}\n`);
        else out.write(`${written > 0 ? ',\n' : ''}  ${JSON.stringify(row)}`);
        written += 1;
      }
      offset += batch.rows.length;
      if (batch.rows.length < chunkSize) break;
    }

    if (format === 'json') out.write('\n]\n');
    await new Promise<void>((resolve, reject) => {
      out.end(() => resolve());
      out.on('error', reject);
    });
    return written;
  }

  public async dispose(): Promise<void> {
    this.blockCache.clear();
    if (this.fh) {
      await this.fh.close();
      this.fh = null;
    }
  }
}
