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
    handleReorderBlocks,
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
  const [settingsMenuOpen, setSettingsMenuOpen] = React.useState(false);

  const toggleSettingsMenu = () => {
    setSettingsMenuOpen((prev) => !prev);
  };

  // Close settings menu when clicking outside
  React.useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (settingsMenuOpen && !event.target.closest('[aria-label="Settings"]')) {
        setSettingsMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [settingsMenuOpen]);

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
      <header className="mb-6 flex items-center justify-between px-4">
        <div className="flex items-center gap-4">
          <div className="w-2 h-2 rounded-full bg-blue-500 shadow-[0_0_10px_rgba(59,130,246,0.6)]" />
          <h1 className="text-lg font-semibold text-blue-400 tracking-tight">AutoRun</h1>
        </div>
        <div className="flex items-center gap-3">
          <div className="hidden md:flex items-center gap-2 bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5">
            <input
              type="text"
              placeholder="Search blocks…"
              className="bg-transparent text-xs text-slate-300 focus:outline-none w-24"
            />
            <div className="w-px h-3 bg-slate-700 mx-1" />
            <div className="flex items-center gap-1 px-2 py-0.5 bg-slate-800 rounded text-xs text-blue-400 border border-slate-600">
              <span className="w-1 h-1 rounded-full bg-green-500" /> Systems OK
            </div>
          </div>
          <div className="relative group">
            <button
              onClick={toggleSettingsMenu}
              className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded"
              title="Settings"
              aria-label="Settings"
            >
              ⚙️
            </button>
          </div>
        </div>
        <button
          onClick={handleNewBlock}
          className="px-4 py-2 bg-blue-600 hover:bg-blue-500 rounded-lg text-white font-medium shadow-[0_0_12px_rgba(59,130,246,0.4)] transition-colors"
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
        onReorder={handleReorderBlocks}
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
      <div className="min-h-screen bg-slate-950 p-6 text-slate-100">
        <DashboardBody />
      </div>
    </AppProvider>
  );
}
