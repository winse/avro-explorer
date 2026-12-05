import {
  DataTable,
  DataViewerApp,
  SchemaView,
  ThemedDataViewer,
  useDataViewer,
} from '@winse/data-viewer';
import '@winse/data-viewer/styles';
import 'prismjs/components/prism-json';
import 'prismjs/themes/prism-tomorrow.css';
import React from 'react';
import { ContainerMetadataPanel } from './ContainerMetadataPanel';

const AvroApp: React.FC = () => {
  const data = useDataViewer('Avro');

  return (
    <ThemedDataViewer>
      <DataViewerApp
        label="Avro"
        data={data}
        schemaPanel={
          data.schema && (
            <SchemaView
              schema={data.schema}
              enableComplexTypes={true}
              extraInfo={
                <>
                  {data.schema.type && <span>Type: {data.schema.type}</span>}
                  {data.schema.name && <span>Name: {data.schema.name}</span>}
                </>
              }
            />
          )
        }
        metadataPanel={<ContainerMetadataPanel schema={data.schema} metadata={data.metadata} />}
        recordsPanel={
          <DataTable
            records={data.records}
            header={data.header}
            filteredRecords={data.filteredRecords}
            schema={data.schema}
            enablePreview={true}
            mode={data.mode}
            totalMatched={data.totalMatched}
            page={data.page}
            pageSize={data.pageSize}
            sort={data.sort}
            filters={data.filters}
            search={data.search}
            expression={data.expression}
            expressionError={data.expressionError}
            pinnedCount={data.pinnedCount}
            stagingEditMode={data.stagingEditMode}
            editOverlay={data.editOverlay}
            modifiedCellCount={data.modifiedCellCount}
            rpcClient={data.rpcClient}
            onPageChange={data.setPage}
            onPageSizeChange={data.setPageSize}
            onSortChange={data.setSort}
            onColumnFilterChange={data.setColumnFilter}
            onSearchChange={data.setSearch}
            onExpressionChange={data.setExpression}
            onClearFilters={data.clearFilters}
            onPinnedCountChange={data.setPinnedCount}
            onStagingEditModeChange={data.setStagingEditMode}
            onApplyStagedPatches={data.applyStagedPatches}
            onResetStagedEdits={data.resetStagedEdits}
            onUndo={data.undo}
            onRedo={data.redo}
            onNotifyToast={data.notifyToast}
            onCopyToClipboard={data.copyToHostClipboard}
            onReadFromClipboard={data.readFromHostClipboard}
            onFetchColumnStats={data.fetchColumnStats}
            onStreamExport={data.streamExport}
          />
        }
      />
    </ThemedDataViewer>
  );
};

export default AvroApp;
