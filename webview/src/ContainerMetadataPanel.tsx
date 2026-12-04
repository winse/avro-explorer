import { Button, ButtonGroup, Card, HTMLTable, Tag } from '@blueprintjs/core';
import React from 'react';
import { avroSchemaToSql, avroSchemaToTypeScript } from '../../src/core/schemaCodegen';

export interface ContainerMetadataPanelProps {
  schema: any;
  metadata: Record<string, unknown> | null;
}

export const ContainerMetadataPanel: React.FC<ContainerMetadataPanelProps> = ({ schema, metadata }) => {
  if (!metadata) return null;
  const blocks = (metadata.blocks as Array<{ index: number; startRow: number; endRow: number; recordCount: number; compressedSize: number }> | undefined) ?? [];
  const headerMeta = (metadata.headerMeta as Record<string, string> | undefined) ?? {};
  const customEntries = Object.entries(headerMeta).filter(([k]) => k !== 'avro.schema');

  const copyCode = (code: string, label: string) => {
    window.vscode?.postMessage({ type: 'copyToClipboard', data: code });
    window.vscode?.postMessage({ type: 'showNotification', message: `Copied ${label}`, level: 'info' });
  };

  return (
    <div style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 14 }}>
      <Card>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <h4 style={{ margin: 0 }}>Avro OCF Container Metadata</h4>
          <ButtonGroup>
            <Button small icon="code" onClick={() => copyCode(avroSchemaToTypeScript(schema), 'TypeScript Interface')}>
              Copy TypeScript Interface
            </Button>
            <Button small icon="database" onClick={() => copyCode(avroSchemaToSql(schema), 'SQL CREATE TABLE')}>
              Copy SQL DDL
            </Button>
          </ButtonGroup>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <Tag intent="primary">Codec: {String(metadata.codec ?? 'null')}</Tag>
          <Tag>Total Rows: {Number(metadata.totalRows ?? 0).toLocaleString()}</Tag>
          <Tag>Data Blocks: {Number(metadata.totalBlocks ?? blocks.length)}</Tag>
          <Tag minimal>Sync Marker: {String(metadata.syncMarkerHex ?? '')}</Tag>
        </div>
      </Card>

      {customEntries.length > 0 && (
        <Card>
          <h4 style={{ marginTop: 0 }}>Header Metadata</h4>
          <HTMLTable compact striped style={{ width: '100%' }}>
            <thead>
              <tr><th>Key</th><th>Value</th></tr>
            </thead>
            <tbody>
              {customEntries.map(([k, v]) => (
                <tr key={k}><td><code>{k}</code></td><td>{v}</td></tr>
              ))}
            </tbody>
          </HTMLTable>
        </Card>
      )}

      <Card>
        <h4 style={{ marginTop: 0 }}>Data Blocks ({blocks.length})</h4>
        <HTMLTable compact striped style={{ width: '100%' }}>
          <thead>
            <tr><th>Block #</th><th>Row Range</th><th>Records</th><th>Compressed Bytes</th></tr>
          </thead>
          <tbody>
            {blocks.slice(0, 200).map((b) => (
              <tr key={b.index}>
                <td>#{b.index}</td>
                <td>{b.startRow.toLocaleString()} – {b.endRow.toLocaleString()}</td>
                <td>{b.recordCount.toLocaleString()}</td>
                <td>{b.compressedSize.toLocaleString()} B</td>
              </tr>
            ))}
          </tbody>
        </HTMLTable>
      </Card>
    </div>
  );
};
