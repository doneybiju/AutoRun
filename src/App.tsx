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
      <div className="relative min-h-[calc(100vh-24px)]">
        <header className="mb-6 px-4">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-3 h-3 rounded-full bg-blue-500 shadow-[0_0_12px_rgba(59,130,246,0.6)] animate-pulse" />
              <div>
                <h1 className="text-xl font-bold text-white tracking-tight">AutoRun</h1>
                <p className="text-xs text-slate-400">Process &amp; automation launcher</p>
              </div>
            </div>
            <div className="flex items-center gap-3 w-full lg:w-auto">
              <div className="flex-1 max-w-xs hidden lg:flex items-center gap-2 bg-slate-900 border border-slate-800 rounded-xl px-3 py-2">
                <div className="w-1 h-1 rounded-full bg-blue-500" />
                <input
                  type="text"
                  placeholder="Search blocks…"
                  className="bg-transparent text-sm text-slate-300 focus:outline-none w-full placeholder-slate-500"
                />
              </div>
              <div className="flex items-center gap-1 px-2 py-1.5 bg-slate-800/50 border border-slate-700 rounded-xl text-xs text-blue-400">
                <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />
                <span className="font-medium">Systems OK</span>
              </div>
              <div className="relative group">
                <button
                  onClick={toggleSettingsMenu}
                  className="btn-icon"
                  title="Settings"
                  aria-label="Settings"
                >
                  ⚙️
                </button>
              </div>
              <button
                onClick={handleNewBlock}
                className="btn-primary"
              >
                + New Block
              </button>
            </div>
          </div>
        </header>

        <main className="px-4 pb-8">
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
        </main>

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
      </div>
    </ErrorBoundary>
  );
}

export default function App() {
  return (
    <AppProvider>
      <DashboardBody />
    </AppProvider>
  );
}
