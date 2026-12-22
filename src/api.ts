import { invoke } from '@tauri-apps/api/core';
import type { Block, BlockStatus, StopFunctionInfo } from './types';

export const api = {
  async listBlocks(): Promise<BlockStatus[]> {
    return await invoke('list_blocks');
  },
  async getBlock(id: string): Promise<Block> {
    const result = await invoke<Block | null>('get_block', { id });
    if (!result) throw new Error(`Block ${id} not found`);
    return result;
  },
  async saveBlock(block: Block): Promise<void> {
    await invoke('save_block', { block });
  },
  async deleteBlock(id: string): Promise<void> {
    await invoke('delete_block', { id });
  },
  async runBlock(id: string): Promise<void> {
    await invoke('run_block', { id });
  },
  async stopBlock(id: string): Promise<void> {
    await invoke('stop_block', { id });
  },
  async checkBlock(id: string): Promise<BlockStatus> {
    return await invoke<BlockStatus>('check_block', { id });
  },
  async detectStartFunctions(scriptPath: string): Promise<string[]> {
    return await invoke<string[]>('detect_start_functions', { scriptPath });
  },
  async detectStopFunctions(scriptPath: string): Promise<string[]> {
    return await invoke<string[]>('detect_stop_functions', { scriptPath });
  },
  async stopFunction(scriptPath: string, functionName: string): Promise<void> {
    await invoke('stop_function', { scriptPath, functionName });
  },
  async runFunction(scriptPath: string, functionName: string): Promise<void> {
    await invoke('run_function', { scriptPath, functionName });
  },
  async pickPs1File(): Promise<string> {
    return await invoke('pick_ps1_file');
  },
  async reorderBlocks(orderedIds: string[]): Promise<void> {
    await invoke('reorder_blocks', { orderedIds });
  },
};
