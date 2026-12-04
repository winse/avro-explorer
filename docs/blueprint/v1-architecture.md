# avro-explorer v1.0 Architecture Blueprint

## 1. Current Audit Findings (v0.5.1)
- `AvroProcessor.ts` streams all records into an in-memory array (`records: AvroRecord[] = []`) via `avro.createFileDecoder`, risking OOM on large OCF files.
- Compression codecs rely on `avsc` defaults (no `zstandard` support).
- Missing `timestampFormat`, `dateFormat`, and `pageSize` settings compared to `parquet-explorer`.
- Missing Container Metadata view and Schema-to-Code generator.

## 2. Target Architecture (v1.0)
- **OCF Block Index & Lazy Decoding**:
  - Parse OCF Header first (magic `Obj\x01`, metadata map with `avro.schema` & `avro.codec`, 16-byte sync marker) for instant Schema display.
  - Perform a lightweight block-header scan over the file descriptor (`fs.open` / `fs.read`) recording `{ blockIndex, fileOffset, recordCount, compressedSize, cumulativeStartRow }` without decompressing payloads.
  - On `rows.fetch({ offset, limit })`, binary-search the Block Index, read only the intersecting blocks via `fs.read`, decompress, and decode only the needed slice (with LRU block cache).
- **Compression Codecs**: Support `null`, `deflate`, `snappy`, and `zstandard` (`zstd`), plus clear diagnostics for unsupported codecs.
- **Logical Types & Union Semantics**:
  - Full formatting for `decimal` (precision/scale), `uuid`, `date`, `time-millis`/`micros`, `timestamp-millis`/`micros`, `local-timestamp-millis`/`micros`, and `duration`.
  - Unwrap nullable `["null", T]` unions cleanly; annotate multi-branch unions with active branch metadata; render `bytes`/`fixed` for Hex/UTF-8 preview.
- **Container Metadata & Schema-to-Code**:
  - Show `avro.codec`, Sync Marker (hex), total blocks, block size distribution, and custom header KV pairs.
  - One-click export of Avro Schema to **TypeScript Interface** or **SQL `CREATE TABLE`** DDL.
- **100% Feature Parity with `parquet-explorer`**: Add `avro-explorer.timestampFormat`, `avro-explorer.dateFormat`, `avro-explorer.pageSize`, and streaming CSV/JSON/JSONL export via `@winse/data-viewer` v1.0.

## 3. Verification Matrix
- Vitest unit tests using `samples/pets.avro` plus generated multi-block Avro fixtures (null/deflate/snappy/zstd, logical types, complex unions, 50,000+ rows).
- Cross-platform build & Webview Dark/Light screenshot regression.
