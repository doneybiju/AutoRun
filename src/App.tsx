import React from 'react';
import Dashboard from './components/Dashboard';
import BlockDrawer from './components/BlockDrawer';
import CreateBlockModal from './components/CreateBlockModal';
import SettingsModal from './components/SettingsModal';
import QuickStartCard from './components/QuickStartCard';
import ScriptGuideModal from './components/ScriptGuideModal';
import UpdateModal from './components/UpdateModal';
import ImportPreviewModal from './components/ImportPreviewModal';
import { check, type Update } from '@tauri-apps/plugin-updater';
import { AppProvider, useApp } from './context';
import type { Block, BlockStatus, ImportBlockPreview } from './types';
import { api } from './api';
import { ErrorBoundary } from './ErrorBoundary';

function DashboardBody() {
  const {
    blocks,
    blocksLoaded,
    configError,
    handleRun,
    handleStop,
    handleSaveBlock,
    handleDeleteBlock,
    pendingDeleteBlock,
    confirmDeleteBlock,
    cancelDeleteBlock,
    handleReorderBlocks,
    handleToggleAutoStart,
    refreshBlocks,
    updateBlockStatus,
    blockMetaMap,
    reportBlockMeta,
    selectedBlock,
    setSelectedBlock,
    drawerOpen,
    setDrawerOpen,
    editingBlock,
    setEditingBlock,
    modalOpen,
    setModalOpen,
    toasts,
    showToast,
    dismissToast,
    prefs,
    updatePrefs,
  } = useApp();

  const [searchQuery, setSearchQuery] = React.useState('');
  const [settingsOpen, setSettingsOpen] = React.useState(false);
  const [quickStartOpen, setQuickStartOpen] = React.useState(false);
  const [scriptGuideOpen, setScriptGuideOpen] = React.useState(false);
  const [availableUpdate, setAvailableUpdate] = React.useState<Update | null>(null);
  const [importPreviewItems, setImportPreviewItems] = React.useState<ImportBlockPreview[] | null>(null);

  const checkForUpdates = React.useCallback(
    async (silent = false) => {
      if (typeof window === 'undefined' || !('__TAURI_INTERNALS__' in window)) return;
      try {
        const update = await check();
        if (update) {
          setAvailableUpdate(update);
          if (!silent) {
            setSettingsOpen(false);
          }
        } else if (!silent) {
          showToast('You are on the latest version of AutoRun', 'success');
        }
      } catch (e) {
        console.warn('Update check failed', e);
        if (!silent) {
          showToast(
            `Update check failed: ${e instanceof Error ? e.message : String(e)}`,
            'warning',
          );
        }
      }
    },
    [showToast],
  );

  React.useEffect(() => {
    const t = window.setTimeout(() => {
      void checkForUpdates(true);
    }, 2500);
    return () => window.clearTimeout(t);
  }, [checkForUpdates]);

  const trimmedQuery = searchQuery.trim().toLowerCase();

  const filteredBlocks = React.useMemo(() => {
    if (!trimmedQuery) return blocks;
    return blocks.filter((b) => {
      if (b.name.toLowerCase().includes(trimmedQuery)) return true;
      if (b.script_path.toLowerCase().includes(trimmedQuery)) return true;
      if (b.command && b.command.toLowerCase().includes(trimmedQuery)) return true;
      const meta = blockMetaMap[b.id];
      return meta?.serviceNames?.some((s) => s.toLowerCase().includes(trimmedQuery)) ?? false;
    });
  }, [blockMetaMap, blocks, trimmedQuery]);

  const systemStats = React.useMemo(() => {
    let running = 0;
    let stopped = 0;
    let activeCount = 0;
    let semiCount = 0;
    let warningBlocks = 0;

    blocks.forEach((b) => {
      const meta = blockMetaMap[b.id];
      if (meta) {
        running += meta.runningCount;
        stopped += meta.stoppedCount;
        if (meta.serviceCount > 0) {
          if (meta.runningCount === meta.serviceCount) activeCount++;
          else if (meta.runningCount > 0) semiCount++;
        } else if (b.status === 'Active' || b.status === 'Running') {
          activeCount++;
        } else if (b.status === 'SemiActive' || b.status === 'Starting') {
          semiCount++;
        }
        if (meta.hasWarning) warningBlocks++;
      } else {
        if (b.status === 'Active' || b.status === 'Running') activeCount++;
        else if (b.status === 'SemiActive' || b.status === 'Starting') semiCount++;
        else if (b.status === 'Failed') warningBlocks++;
      }
    });

    let dotClass = 'sys-dot';
    let pillText = '';
    if (warningBlocks > 0) {
      dotClass += ' warn';
      pillText = `${activeCount} Active • ${semiCount} SemiActive • ${warningBlocks} Warn`;
    } else if (running > 0 || activeCount > 0 || semiCount > 0) {
      pillText = `Systems OK • ${activeCount} Active • ${semiCount} SemiActive`;
    } else {
      pillText = `Systems OK • ${stopped} Stopped`;
    }

    const summaryText = `${blocks.length} block${blocks.length !== 1 ? 's' : ''} • ${running} running • ${stopped} stopped`;
    return { dotClass, pillText, summaryText };
  }, [blockMetaMap, blocks]);

  const handleInspect = async (block: BlockStatus) => {
    try {
      const full = await api.getBlock(block.id);
      setSelectedBlock(full);
      setDrawerOpen(true);
    } catch (e) {
      console.error('failed to load block', e);
      showToast('Failed to load block details', 'error');
    }
  };

  const handleNewBlock = () => {
    setEditingBlock(null);
    setModalOpen(true);
  };

  const handleEditBlock = (block: BlockStatus) => {
    setEditingBlock({
      id: block.id,
      name: block.name,
      script_path: block.script_path,
      kind: block.kind ?? 'script',
      command: block.command ?? '',
      working_dir: block.working_dir ?? '',
      auto_start: block.auto_start ?? false,
      order: block.order,
    });
    setModalOpen(true);
  };

  return (
    <ErrorBoundary>
      {/* Top Header Bar */}
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand" onClick={() => setSearchQuery('')} title="Reset search">
            <div className="brand-icon">
              <img src="/logo.png" alt="AutoRun logo" className="brand-logo-img" />
            </div>
            <div>
              <div className="brand-title">AutoRun</div>
              <div className="brand-sub">Process &amp; automation launcher</div>
            </div>
          </div>

          <div className="topbar-actions">
            <div className="search-wrap">
              <svg className="search-ico" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <input
                id="searchInput"
                className="search-input"
                type="text"
                placeholder="Search blocks..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                autoComplete="off"
              />
              <button
                type="button"
                className={`search-clear${searchQuery.length > 0 ? ' visible' : ''}`}
                onClick={() => setSearchQuery('')}
                title="Clear search"
                aria-label="Clear search"
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>

            <div className="sys-pill" title="Live system status">
              <span className={systemStats.dotClass} />
              <span>{systemStats.pillText}</span>
            </div>

            <button
              onClick={() => setSettingsOpen(true)}
              className="btn btn-icon"
              type="button"
              title="Preferences & About"
              aria-label="Preferences"
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
              </svg>
            </button>

            <button onClick={handleNewBlock} className="btn btn-primary btn-new-block" type="button">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <line x1="12" y1="5" x2="12" y2="19" />
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
              <span>New Block</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Workspace */}
      <main className="workspace">
        {configError && (
          <div className="inline-banner error" style={{ marginBottom: '16px' }}>
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              style={{ flexShrink: 0, marginTop: '1px' }}
            >
              <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
              <line x1="12" y1="9" x2="12" y2="13" />
              <line x1="12" y1="17" x2="12.01" y2="17" />
            </svg>
            <div className="inline-banner-text">
              <strong>Config Load Error:</strong> {configError}
            </div>
          </div>
        )}
        <div className="workspace-meta">
          <div className="hint-chip">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="9" cy="6" r="1.2" />
              <circle cx="15" cy="6" r="1.2" />
              <circle cx="9" cy="12" r="1.2" />
              <circle cx="15" cy="12" r="1.2" />
              <circle cx="9" cy="18" r="1.2" />
              <circle cx="15" cy="18" r="1.2" />
            </svg>
            Drag blocks to reorder • Click a block title for script details
          </div>
          <div>{systemStats.summaryText}</div>
        </div>

        {filteredBlocks.length === 0 && trimmedQuery ? (
          <div className="empty-state">
            <p style={{ fontSize: '0.95rem', fontWeight: 600, color: '#e2e8f0', margin: 0 }}>
              No matching blocks found
            </p>
            <p style={{ fontSize: '0.82rem', marginTop: '4px' }}>
              Try another keyword or clear your search filter.
            </p>
            <button
              type="button"
              className="btn"
              style={{ marginTop: '14px' }}
              onClick={() => setSearchQuery('')}
            >
              Clear Search
            </button>
          </div>
        ) : (
          <Dashboard
            blocks={filteredBlocks}
            blocksLoaded={blocksLoaded}
            isFiltered={Boolean(trimmedQuery)}
            autoCheckOnLoad={prefs.autoCheckOnLoad}
            onInspect={handleInspect}
            onDelete={handleDeleteBlock}
            onEdit={handleEditBlock}
            onAddBlock={handleNewBlock}
            onStatusUpdate={updateBlockStatus}
            onMetaUpdate={reportBlockMeta}
            onToggleAutoStart={handleToggleAutoStart}
            onNotify={showToast}
            onReorder={handleReorderBlocks}
          />
        )}
      </main>

      {/* Modals */}
      {drawerOpen && selectedBlock && (
        <BlockDrawer
          block={selectedBlock}
          onClose={() => {
            setDrawerOpen(false);
            setSelectedBlock(null);
          }}
          onEdit={(block) => {
            setEditingBlock(block);
            setModalOpen(true);
            setDrawerOpen(false);
          }}
          onRun={handleRun}
          onStop={handleStop}
          onToggleAutoStart={handleToggleAutoStart}
          onNotify={showToast}
        />
      )}

      {modalOpen && (
        <CreateBlockModal
          block={editingBlock ?? undefined}
          existingNames={blocks.map((b) => b.name)}
          onClose={() => {
            setModalOpen(false);
            setEditingBlock(null);
          }}
          onSave={handleSaveBlock}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          prefs={prefs}
          onUpdatePrefs={updatePrefs}
          onOpenQuickStart={() => {
            setSettingsOpen(false);
            setQuickStartOpen(true);
          }}
          onOpenScriptGuide={() => {
            setSettingsOpen(false);
            setScriptGuideOpen(true);
          }}
          onCheckForUpdates={() => checkForUpdates(false)}
          onPreviewImport={(items) => {
            setSettingsOpen(false);
            setImportPreviewItems(items);
          }}
          onNotify={showToast}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {scriptGuideOpen && (
        <ScriptGuideModal
          onClose={() => setScriptGuideOpen(false)}
          onNotify={showToast}
        />
      )}

      {availableUpdate && (
        <UpdateModal
          update={availableUpdate}
          onClose={() => setAvailableUpdate(null)}
          onNotify={showToast}
        />
      )}

      {importPreviewItems && (
        <ImportPreviewModal
          items={importPreviewItems}
          onClose={() => setImportPreviewItems(null)}
          onConfirm={async (blocksToImport: Block[]) => {
            try {
              const count = await api.confirmImportBlocks(blocksToImport);
              setImportPreviewItems(null);
              refreshBlocks();
              showToast(`Imported ${count} block${count === 1 ? '' : 's'} (Auto-Start OFF)`, 'success');
            } catch (e) {
              showToast(`Import failed: ${e instanceof Error ? e.message : String(e)}`, 'error');
            }
          }}
        />
      )}

      {quickStartOpen && (
        <div
          className="modal-backdrop open"
          role="dialog"
          aria-modal="true"
          aria-label="Quick Start and Sample Script"
          onClick={(e) => {
            if (e.target === e.currentTarget) setQuickStartOpen(false);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setQuickStartOpen(false);
          }}
        >
          <QuickStartCard
            onCreateBlock={handleNewBlock}
            onNotify={showToast}
            onClose={() => setQuickStartOpen(false)}
          />
        </div>
      )}

      {pendingDeleteBlock && (
        <div
          className="modal-backdrop open"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirmDeleteTitle"
          onClick={(e) => {
            if (e.target === e.currentTarget) cancelDeleteBlock();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') cancelDeleteBlock();
          }}
        >
          <div className="modal-panel">
            <div className="modal-header">
              <h2 id="confirmDeleteTitle" className="modal-title">Confirm Delete</h2>
              <button className="mini-icon-btn" type="button" onClick={cancelDeleteBlock} aria-label="Close">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>
            <div className="modal-body">
              <p style={{ margin: 0, fontSize: '0.88rem', lineHeight: 1.5, color: 'var(--text-secondary)' }}>
                Remove block <strong style={{ color: '#fff' }}>{pendingDeleteBlock.name}</strong>?
              </p>
              <div className="path-box" title={pendingDeleteBlock.script_path}>
                <span>{pendingDeleteBlock.script_path}</span>
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn" type="button" onClick={cancelDeleteBlock}>
                Cancel
              </button>
              <button
                className="btn"
                type="button"
                autoFocus
                style={{
                  background: 'linear-gradient(180deg, #f43f5e 0%, #e11d48 100%)',
                  borderColor: 'rgba(251, 113, 133, 0.5)',
                  color: '#fff',
                }}
                onClick={confirmDeleteBlock}
              >
                Delete Block
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast Notifications */}
      <div className="toast-stack" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.type}`}>
            <span>{t.message}</span>
            {t.onUndo && (
              <button
                type="button"
                className="toast-undo"
                onClick={() => {
                  t.onUndo?.();
                  dismissToast(t.id);
                }}
              >
                Undo
              </button>
            )}
          </div>
        ))}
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
