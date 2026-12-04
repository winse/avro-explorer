function avroTypeToTs(t: any): string {
  if (typeof t === 'string') {
    switch (t) {
      case 'null': return 'null';
      case 'boolean': return 'boolean';
      case 'int':
      case 'float':
      case 'double': return 'number';
      case 'long': return 'string | number';
      case 'bytes': return 'Uint8Array';
      case 'string': return 'string';
      default: return 'unknown';
    }
  }
  if (Array.isArray(t)) {
    return t.map(avroTypeToTs).join(' | ');
  }
  if (t && typeof t === 'object') {
    if (t.logicalType === 'decimal') return 'string';
    if (t.logicalType === 'uuid') return 'string';
    if (t.logicalType === 'date' || String(t.logicalType || '').includes('timestamp')) return 'string';
    if (t.type === 'array') return `Array<${avroTypeToTs(t.items)}>`;
    if (t.type === 'map') return `Record<string, ${avroTypeToTs(t.values)}>`;
    if (t.type === 'enum' && Array.isArray(t.symbols)) {
      return t.symbols.map((s: string) => `'${s}'`).join(' | ');
    }
    if (t.type === 'fixed') return 'Uint8Array';
    if (t.type === 'record' && Array.isArray(t.fields)) {
      const inner = t.fields.map((f: any) => `  ${f.name}: ${avroTypeToTs(f.type)};`).join('\n');
      return `{\n${inner}\n}`;
    }
    if (t.type) return avroTypeToTs(t.type);
  }
  return 'unknown';
}

export function avroSchemaToTypeScript(schema: any): string {
  const name = (schema?.name || 'AvroRecord').replace(/[^a-zA-Z0-9_]/g, '_');
  const fields: any[] = Array.isArray(schema?.fields) ? schema.fields : [];
  const lines = fields.map((f) => {
    const nullable = Array.isArray(f.type) && f.type.includes('null');
    const tsType = avroTypeToTs(f.type);
    const doc = f.doc ? `  /** ${f.doc} */\n` : '';
    return `${doc}  ${f.name}${nullable ? '?' : ''}: ${tsType};`;
  });
  return `export interface ${name} {\n${lines.join('\n')}\n}\n`;
}

function avroTypeToSql(t: any): { sqlType: string; nullable: boolean } {
  if (Array.isArray(t)) {
    const nullable = t.includes('null');
    const nonNull = t.filter((b) => b !== 'null' && !(b && b.type === 'null'));
    if (nonNull.length === 1) {
      return { sqlType: avroTypeToSql(nonNull[0]).sqlType, nullable };
    }
    return { sqlType: 'JSON', nullable };
  }
  if (typeof t === 'string') {
    switch (t) {
      case 'boolean': return { sqlType: 'BOOLEAN', nullable: false };
      case 'int': return { sqlType: 'INTEGER', nullable: false };
      case 'long': return { sqlType: 'BIGINT', nullable: false };
      case 'float': return { sqlType: 'FLOAT', nullable: false };
      case 'double': return { sqlType: 'DOUBLE', nullable: false };
      case 'bytes': return { sqlType: 'VARBINARY', nullable: false };
      case 'string': return { sqlType: 'VARCHAR', nullable: false };
      default: return { sqlType: 'VARCHAR', nullable: true };
    }
  }
  if (t && typeof t === 'object') {
    if (t.logicalType === 'decimal') {
      return { sqlType: `DECIMAL(${t.precision ?? 18}, ${t.scale ?? 2})`, nullable: false };
    }
    if (t.logicalType === 'date') return { sqlType: 'DATE', nullable: false };
    if (String(t.logicalType || '').includes('timestamp')) return { sqlType: 'TIMESTAMP', nullable: false };
    if (t.logicalType === 'uuid') return { sqlType: 'UUID', nullable: false };
    if (t.type === 'array' || t.type === 'map' || t.type === 'record') {
      return { sqlType: 'JSON', nullable: false };
    }
    if (t.type === 'enum') return { sqlType: 'VARCHAR', nullable: false };
    if (t.type === 'fixed') return { sqlType: `BINARY(${t.size ?? 16})`, nullable: false };
    if (t.type) return avroTypeToSql(t.type);
  }
  return { sqlType: 'VARCHAR', nullable: true };
}

export function avroSchemaToSql(schema: any): string {
  const tableName = (schema?.name || 'avro_table').replace(/[^a-zA-Z0-9_]/g, '_').toLowerCase();
  const fields: any[] = Array.isArray(schema?.fields) ? schema.fields : [];
  const cols = fields.map((f) => {
    const { sqlType, nullable } = avroTypeToSql(f.type);
    return `  ${f.name} ${sqlType}${nullable ? '' : ' NOT NULL'}`;
  });
  return `CREATE TABLE ${tableName} (\n${cols.join(',\n')}\n);\n`;
}
