import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from './api';
import type { Block, BlockStatus } from './types';

export interface ToastItem {
  id: number;
  message: string;
  type: 'info' | 'success' | 'warning' | 'error';
  onUndo?: () => void;
}

export interface BlockMeta {
  runningCount: number;
  stoppedCount: number;
  serviceCount: number;
  hasWarning: boolean;
  serviceNames?: string[];
}

export interface AppPrefs {
  autoCheckOnLoad: boolean;
  confirmDelete: boolean;
  minimizeToTray: boolean;
}

const PREFS_KEY = 'autorun_ui_prefs_v1';

function loadPrefs(): AppPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        autoCheckOnLoad: parsed.autoCheckOnLoad ?? true,
        confirmDelete: parsed.confirmDelete ?? false,
        minimizeToTray: parsed.minimizeToTray ?? true,
      };
    }
  } catch {
    // ignore storage errors
  }
  return { autoCheckOnLoad: true, confirmDelete: false, minimizeToTray: true };
}

interface AppContextType {
  blocks: BlockStatus[];
  blocksLoaded: boolean;
  configError: string | null;
  setBlocks: React.Dispatch<React.SetStateAction<BlockStatus[]>>;
  selectedBlock: Block | null;
  setSelectedBlock: (block: Block | null) => void;
  drawerOpen: boolean;
  setDrawerOpen: (open: boolean) => void;
  modalOpen: boolean;
  setModalOpen: (open: boolean) => void;
  editingBlock: Block | null;
  setEditingBlock: (block: Block | null) => void;
  handleRun: (id: string) => void;
  handleStop: (id: string) => void;
  handleCheck: (id: string) => Promise<BlockStatus | undefined>;
  handleToggle: (id: string, on: boolean) => Promise<void>;
  handleSaveBlock: (block: Block) => Promise<void>;
  handleDeleteBlock: (id: string) => void;
  pendingDeleteBlock: BlockStatus | null;
  confirmDeleteBlock: () => void;
  cancelDeleteBlock: () => void;
  handleReorderBlocks: (orderedIds: string[]) => Promise<void>;
  handleToggleAutoStart: (id: string, autoStart: boolean) => Promise<void>;
  refreshBlocks: () => void;
  updateBlockStatus: (status: BlockStatus) => void;
  blockMetaMap: Record<string, BlockMeta>;
  reportBlockMeta: (id: string, meta: BlockMeta) => void;
  isOnMap: Record<string, boolean>;
  setIsOnMap: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  toasts: ToastItem[];
  showToast: (message: string, type?: ToastItem['type'], onUndo?: () => void) => void;
  dismissToast: (id: number) => void;
  prefs: AppPrefs;
  updatePrefs: (patch: Partial<AppPrefs>) => void;
}

const AppContext = createContext<AppContextType | null>(null);

let toastSeq = 1;

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [blocks, setBlocks] = useState<BlockStatus[]>([]);
  const [blocksLoaded, setBlocksLoaded] = useState(false);
  const [configError, setConfigError] = useState<string | null>(null);
  const [isOnMap, setIsOnMap] = useState<Record<string, boolean>>({});
  const [blockMetaMap, setBlockMetaMap] = useState<Record<string, BlockMeta>>({});
  const [selectedBlock, setSelectedBlock] = useState<Block | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingBlock, setEditingBlock] = useState<Block | null>(null);
  const [pendingDeleteBlock, setPendingDeleteBlock] = useState<BlockStatus | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [prefs, setPrefs] = useState<AppPrefs>(loadPrefs);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (message: string, type: ToastItem['type'] = 'info', onUndo?: () => void) => {
      const id = toastSeq++;
      setToasts((prev) => [...prev, { id, message, type, onUndo }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, onUndo ? 5000 : 3200);
    },
    [],
  );

  const updatePrefs = useCallback((patch: Partial<AppPrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(PREFS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      if (patch.minimizeToTray !== undefined) {
        api.setMinimizeToTray(next.minimizeToTray).catch(console.error);
      }
      return next;
    });
  }, []);

  useEffect(() => {
    api.setMinimizeToTray(prefs.minimizeToTray).catch(() => {});
  }, [prefs.minimizeToTray]);

  const reportBlockMeta = useCallback((id: string, meta: BlockMeta) => {
    setBlockMetaMap((prev) => {
      const existing = prev[id];
      if (
        existing &&
        existing.runningCount === meta.runningCount &&
        existing.stoppedCount === meta.stoppedCount &&
        existing.serviceCount === meta.serviceCount &&
        existing.hasWarning === meta.hasWarning &&
        JSON.stringify(existing.serviceNames ?? []) === JSON.stringify(meta.serviceNames ?? [])
      ) {
        return prev;
      }
      return { ...prev, [id]: meta };
    });
  }, []);

  const updateBlockStatus = useCallback((checked: BlockStatus) => {
    setBlocks((prev) => prev.map((b) => (b.id === checked.id ? checked : b)));
  }, []);

  const refresh = useCallback(() => {
    api
      .getConfigError()
      .then(setConfigError)
      .catch(() => {});
    api
      .listBlocks()
      .then(setBlocks)
      .catch(console.error)
      .finally(() => setBlocksLoaded(true));
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const handleRun = useCallback(
    (id: string) => {
      const target = blocks.find((b) => b.id === id);
      api
        .runBlock(id)
        .then(() => {
          showToast(`Started ${target?.name ?? 'block'}`, 'success');
          return api.checkBlock(id);
        })
        .then((checked) => {
          setBlocks((prev) => prev.map((b) => (b.id === id ? checked : b)));
        })
        .catch((e: unknown) => {
          console.error('runBlock failed', e);
          showToast(`Run failed: ${e instanceof Error ? e.message : String(e)}`, 'error');
        });
    },
    [blocks, showToast],
  );

  const handleStop = useCallback(
    (id: string) => {
      const target = blocks.find((b) => b.id === id);
      api
        .stopBlock(id)
        .then(() => {
          showToast(`Stopped ${target?.name ?? 'block'}`, 'info');
          return api.checkBlock(id);
        })
        .then((checked) => {
          setBlocks((prev) => prev.map((b) => (b.id === id ? checked : b)));
        })
        .catch((e: unknown) => {
          console.error('stopBlock failed', e);
          showToast(`Stop failed: ${e instanceof Error ? e.message : String(e)}`, 'error');
        });
    },
    [blocks, showToast],
  );

  const handleCheck = useCallback(
    async (id: string) => {
      try {
        // Store the checked block directly so check_output (service statuses) is
        // preserved. Calling refresh() here would wipe check_output back to None.
        const checked = await api.checkBlock(id);
        setBlocks((prev) => prev.map((b) => (b.id === id ? checked : b)));
        return checked;
      } catch (e: unknown) {
        console.error('checkBlock failed', e);
        showToast(`Check failed: ${e instanceof Error ? e.message : String(e)}`, 'error');
        return undefined;
      }
    },
    [showToast],
  );

  const handleToggle = useCallback(
    async (id: string, on: boolean) => {
      try {
        if (on) {
          await api.runBlock(id);
        } else {
          await api.stopBlock(id);
        }
        setIsOnMap((prev) => ({ ...prev, [id]: on }));
        const checked = await api.checkBlock(id);
        setBlocks((prev) => prev.map((b) => (b.id === id ? checked : b)));
      } catch (e: unknown) {
        console.error('toggleBlock failed', e);
        showToast(`Toggle failed: ${e instanceof Error ? e.message : String(e)}`, 'error');
      }
    },
    [showToast],
  );

  const handleSaveBlock = useCallback(
    async (block: Block) => {
      const isEdit = blocks.some((b) => b.id === block.id);
      const blockToSave: Block = {
        ...block,
        order: block.order ?? (isEdit ? blocks.find((b) => b.id === block.id)?.order ?? 0 : blocks.length),
      };
      await api.saveBlock(blockToSave);
      showToast(`${isEdit ? 'Updated' : 'Created'} "${block.name}"`, 'success');
      try {
        // Run status check so check_output (and thus service statuses) are
        // populated immediately after create/edit. Store the checked block
        // directly instead of calling refresh(), which would wipe check_output.
        const checked = await api.checkBlock(blockToSave.id);
        setBlocks((prev) => {
          const existing = prev.find((b) => b.id === blockToSave.id);
          if (existing) {
            return prev.map((b) => (b.id === blockToSave.id ? checked : b));
          }
          return [...prev, checked];
        });
      } catch (e: unknown) {
        console.error('Post-save status check failed', e);
        refresh();
      }
    },
    [blocks, refresh, showToast],
  );

  const performDeleteBlock = useCallback(
    (id: string) => {
      const idx = blocks.findIndex((b) => b.id === id);
      if (idx === -1) return;
      const removed = blocks[idx];
      const removedBlock: Block = {
        id: removed.id,
        name: removed.name,
        script_path: removed.script_path,
        kind: removed.kind ?? 'script',
        command: removed.command ?? null,
        working_dir: removed.working_dir ?? null,
        auto_start: removed.auto_start ?? false,
        order: removed.order ?? idx,
      };
      const removedMeta = blockMetaMap[id];

      // Optimistically remove without wiping check_output of other blocks
      setBlocks((prev) => prev.filter((b) => b.id !== id));
      setBlockMetaMap((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });

      api
        .deleteBlock(id)
        .then(() => {
          showToast(`Removed "${removed.name}"`, 'warning', () => {
            api
              .saveBlock(removedBlock)
              .then(() => {
                setBlocks((prev) => {
                  const next = [...prev];
                  next.splice(Math.min(idx, next.length), 0, removed);
                  return next;
                });
                if (removedMeta) {
                  setBlockMetaMap((prev) => ({ ...prev, [id]: removedMeta }));
                }
                showToast(`Restored "${removed.name}"`, 'success');
              })
              .catch((err) => {
                console.error('Undo delete failed', err);
                showToast(`Failed to restore "${removed.name}"`, 'error');
              });
          });
        })
        .catch((err) => {
          console.error('deleteBlock failed', err);
          setBlocks((prev) => {
            const next = [...prev];
            next.splice(Math.min(idx, next.length), 0, removed);
            return next;
          });
          showToast(`Failed to remove "${removed.name}"`, 'error');
        });
    },
    [blockMetaMap, blocks, showToast],
  );

  const handleDeleteBlock = useCallback(
    (id: string) => {
      const target = blocks.find((b) => b.id === id);
      if (!target) return;

      if (prefs.confirmDelete) {
        setPendingDeleteBlock(target);
        return;
      }

      performDeleteBlock(id);
    },
    [blocks, performDeleteBlock, prefs.confirmDelete],
  );

  const confirmDeleteBlock = useCallback(() => {
    if (!pendingDeleteBlock) return;
    const id = pendingDeleteBlock.id;
    setPendingDeleteBlock(null);
    performDeleteBlock(id);
  }, [pendingDeleteBlock, performDeleteBlock]);

  const cancelDeleteBlock = useCallback(() => {
    setPendingDeleteBlock(null);
  }, []);

  const handleReorderBlocks = useCallback(
    async (orderedIds: string[]) => {
      const prevBlocks = blocks;
      const byId = new Map(blocks.map((b) => [b.id, b]));
      const reordered: BlockStatus[] = [];
      orderedIds.forEach((id, idx) => {
        const b = byId.get(id);
        if (b) reordered.push({ ...b, order: idx });
      });
      // Append any blocks not mentioned in orderedIds (defensive)
      blocks.forEach((b) => {
        if (!orderedIds.includes(b.id)) {
          reordered.push({ ...b, order: reordered.length });
        }
      });

      // Optimistically apply new order while preserving check_output
      setBlocks(reordered);

      try {
        await api.reorderBlocks(reordered.map((b) => b.id));
      } catch (e: unknown) {
        console.error('reorderBlocks failed', e);
        setBlocks(prevBlocks);
        showToast(`Reorder failed: ${e instanceof Error ? e.message : String(e)}`, 'error');
      }
    },
    [blocks, showToast],
  );

  const handleToggleAutoStart = useCallback(
    async (id: string, autoStart: boolean) => {
      const target = blocks.find((b) => b.id === id);
      setBlocks((prev) => prev.map((b) => (b.id === id ? { ...b, auto_start: autoStart } : b)));
      try {
        await api.setAutoStart(id, autoStart);
        showToast(
          `${target?.name ?? 'Block'}: Auto-start ${autoStart ? 'enabled' : 'disabled'}`,
          'info',
        );
      } catch (e: unknown) {
        setBlocks((prev) => prev.map((b) => (b.id === id ? { ...b, auto_start: !autoStart } : b)));
        showToast(
          `Failed to update auto-start: ${e instanceof Error ? e.message : String(e)}`,
          'error',
        );
      }
    },
    [blocks, showToast],
  );

  return (
    <AppContext.Provider
      value={{
        blocks,
        blocksLoaded,
        configError,
        setBlocks,
        selectedBlock,
        setSelectedBlock,
        drawerOpen,
        setDrawerOpen,
        modalOpen,
        setModalOpen,
        editingBlock,
        setEditingBlock,
        handleRun,
        handleStop,
        handleCheck,
        handleToggle,
        handleSaveBlock,
        handleDeleteBlock,
        pendingDeleteBlock,
        confirmDeleteBlock,
        cancelDeleteBlock,
        handleReorderBlocks,
        handleToggleAutoStart,
        refreshBlocks: refresh,
        updateBlockStatus,
        blockMetaMap,
        reportBlockMeta,
        isOnMap,
        setIsOnMap,
        toasts,
        showToast,
        dismissToast,
        prefs,
        updatePrefs,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}
