import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as avro from 'avsc';
import { AvroEngine, normalizeAvroValue } from '../src/core/AvroEngine';
import { avroSchemaToSql, avroSchemaToTypeScript } from '../src/core/schemaCodegen';

describe('AvroEngine v1.0 (OCF Block Index, Lazy Read, Logical Types, Codegen)', () => {
  let tmpDir: string;
  let multiBlockFile: string;

  const schema = {
    type: 'record',
    name: 'TransactionEvent',
    fields: [
      { name: 'id', type: 'int' },
      { name: 'status', type: 'string' },
      { name: 'note', type: ['null', 'string'] },
      { name: 'created_date', type: { type: 'int', logicalType: 'date' } },
      { name: 'created_at', type: { type: 'long', logicalType: 'timestamp-millis' } },
    ],
  };

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'avro-explorer-test-'));
    multiBlockFile = path.join(tmpDir, 'multi_block_deflate.avro');

    await new Promise<void>((resolve, reject) => {
      const encoder = avro.createFileEncoder(multiBlockFile, schema, {
        codec: 'deflate',
        blockSize: 4096,
      });
      encoder.on('finish', resolve);
      encoder.on('error', reject);
      for (let i = 0; i < 5000; i += 1) {
        encoder.write({
          id: i + 1,
          status: i % 5 === 0 ? 'FAILED' : 'OK',
          note: i % 3 === 0 ? null : `tx-${i + 1}`,
          created_date: 19675,
          created_at: 1700000000000 + i * 1000,
        });
      }
      encoder.end();
    });
  });

  afterAll(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('reads existing samples/pets.avro via OCF block indexer', async () => {
    const engine = new AvroEngine(path.resolve(__dirname, '../samples/pets.avro'));
    const meta = await engine.open();
    expect(meta.totalRows).toBeGreaterThan(0);
    const slice = await engine.fetchRows({ offset: 0, limit: 10 });
    expect(slice.rows.length).toBeGreaterThan(0);
    await engine.dispose();
  });

  it('indexes multi-block deflate Avro OCF and seeks lazily with logical type formatting', async () => {
    const engine = new AvroEngine(multiBlockFile, { pageSize: 50 });
    const meta = await engine.open();
    expect(meta.totalRows).toBe(5000);
    expect(meta.mode).toBe('streaming');

    const container = engine.getContainerMetadata()!;
    expect(container.codec).toBe('deflate');
    expect(container.totalBlocks).toBeGreaterThan(5);

    const slice = await engine.fetchRows({ offset: 4500, limit: 25 });
    expect(slice.rows.length).toBe(25);
    expect(slice.rows[0].id).toBe(4501);
    expect(slice.rows[0].created_date).toBe('2023-11-14');
    expect(String(slice.rows[0].created_at)).toContain('2023-11-14');

    const outPath = path.join(tmpDir, 'export.jsonl');
    const count = await engine.exportToFile(outPath, 'jsonl', 'filtered', {
      expression: 'id <= 100 && status == "OK"',
    });
    expect(count).toBe(80);

    // Streaming export with Sparse Edit Overlay
    const overlayOutPath = path.join(tmpDir, 'export_overlay.jsonl');
    await engine.exportToFile(
      overlayOutPath,
      'jsonl',
      'filtered',
      { expression: 'id <= 5' },
      { 1: { status: 'AVRO_STAGED_EDIT' } },
    );
    const overlayLines = fs
      .readFileSync(overlayOutPath, 'utf-8')
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l));
    expect(overlayLines[1].status).toBe('AVRO_STAGED_EDIT');

    await engine.dispose();
  });

  it('formats decimal logical type and multi-branch unions accurately', () => {
    const dec = normalizeAvroValue(Buffer.from([0x30, 0x39]), { type: 'bytes', logicalType: 'decimal', precision: 10, scale: 2 });
    expect(dec).toBe('123.45');

    const unionVal = normalizeAvroValue({ string: 'hello' }, ['null', 'string', 'int']);
    expect(unionVal).toEqual({ __type: 'union', branch: 'string', value: 'hello' });
  });

  it('generates TypeScript interface and SQL CREATE TABLE from Avro Schema', () => {
    const ts = avroSchemaToTypeScript(schema);
    expect(ts).toContain('export interface TransactionEvent');
    expect(ts).toContain('note?: null | string;');

    const sql = avroSchemaToSql(schema);
    expect(sql).toContain('CREATE TABLE transactionevent');
    expect(sql).toContain('created_date DATE NOT NULL');
  });
});
