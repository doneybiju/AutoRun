import React from 'react';
import Dashboard from './components/Dashboard';
import BlockDrawer from './components/BlockDrawer';
import CreateBlockModal from './components/CreateBlockModal';
import { AppProvider, useApp } from './context';
import type { Block, BlockStatus } from './types';
import { api } from './api';
import { ErrorBoundary } from './ErrorBoundary';

function DashboardBody() {
  const {
    blocks,
    setBlocks,
    handleRun,
    handleStop,
    handleCheck,
    handleToggle,
    handleSaveBlock,
    handleDeleteBlock,
    selectedBlock,
    setSelectedBlock,
    drawerOpen,
    setDrawerOpen,
    editingBlock,
    setEditingBlock,
    modalOpen,
    setModalOpen,
    isOnMap,
    setIsOnMap,
  } = useApp();

  const handleInspect = async (block: BlockStatus) => {
    try {
      const full = await api.getBlock(block.id);
      setSelectedBlock(full);
      setDrawerOpen(true);
    } catch (e) {
      console.error('failed to load block', e);
    }
  };

  const handleNewBlock = () => {
    setEditingBlock(null);
    setModalOpen(true);
  };

  return (
    <ErrorBoundary>
      <header className="mb-6 flex items-center justify-between">
        <h1 className="text-xl font-semibold text-blue-400">AutoRun</h1>
        <button
          className="px-4 py-2 bg-blue-600 hover:bg-blue-500 rounded text-white font-medium transition-colors"
          onClick={handleNewBlock}
        >
          + New Block
        </button>
      </header>
      <Dashboard
        blocks={blocks}
        onRun={handleRun}
        onStop={handleStop}
        onCheck={handleCheck}
        onInspect={handleInspect}
        onDelete={handleDeleteBlock}
        isOnMap={isOnMap}
        onToggle={handleToggle}
      />
      {drawerOpen && selectedBlock && (
        <BlockDrawer
          block={selectedBlock}
          onClose={() => { setDrawerOpen(false); setSelectedBlock(null); }}
          onEdit={(block) => { setEditingBlock(block); setModalOpen(true); setDrawerOpen(false); }}
          onRun={handleRun}
          onStop={handleStop}
        />
      )}
      {modalOpen && (
        <CreateBlockModal
          block={editingBlock ?? undefined}
          onClose={() => { setModalOpen(false); setEditingBlock(null); }}
          onSave={handleSaveBlock}
        />
      )}
    </ErrorBoundary>
  );
}

export default function App() {
  return (
    <AppProvider>
      <div className="min-h-screen bg-gray-900 p-6 text-gray-100">
        <DashboardBody />
      </div>
    </AppProvider>
  );
}
