import React, { createContext, useContext, useEffect, useState } from 'react';
import { api } from './api';
import type { Block, BlockStatus } from './types';

interface AppContextType {
  blocks: BlockStatus[];
  setBlocks: (blocks: BlockStatus[]) => void;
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
  handleCheck: (id: string) => Promise<void>;
  handleToggle: (id: string, on: boolean) => Promise<void>;
  handleSaveBlock: (block: Block) => Promise<void>;
  handleDeleteBlock: (id: string) => void;
}

const AppContext = createContext<AppContextType | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [blocks, setBlocks] = useState<BlockStatus[]>([]);
  const [isOnMap, setIsOnMap] = useState<Record<string, boolean>>({});
  const [selectedBlock, setSelectedBlock] = useState<Block | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingBlock, setEditingBlock] = useState<Block | null>(null);

  const refresh = () => {
    api.listBlocks().then(setBlocks).catch(console.error);
  };

  useEffect(() => {
    refresh();
  }, []);

  const handleRun = (id: string) => {
    api.runBlock(id).then(refresh).catch((e: any) => {
      console.error('runBlock failed', e);
      window.alert(`Run failed: ${e}`);
    });
  };

  const handleStop = (id: string) => {
    api.stopBlock(id).then(refresh).catch((e: any) => {
      console.error('stopBlock failed', e);
      window.alert(`Stop failed: ${e}`);
    });
  };

  const handleCheck = async (id: string) => {
    try {
      await api.checkBlock(id);
      refresh();
    } catch (e: any) {
      console.error('checkBlock failed', e);
      window.alert(`Check failed: ${e}`);
    }
  };

  const handleToggle = async (id: string, on: boolean) => {
    try {
      if (on) {
        await api.runBlock(id);
      } else {
        await api.stopBlock(id);
      }
      setIsOnMap((prev) => ({ ...prev, [id]: on }));
      refresh();
    } catch (e: any) {
      console.error('toggleBlock failed', e);
      window.alert(`Toggle failed: ${e}`);
    }
  };

  const handleSaveBlock = async (block: Block) => {
    await api.saveBlock(block);
    refresh();
  };

  const handleDeleteBlock = (id: string) => {
    api.deleteBlock(id).then(refresh).catch(console.error);
  };

  return (
    <AppContext.Provider
      value={{
        blocks,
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
        isOnMap,
        setIsOnMap,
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
