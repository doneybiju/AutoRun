import { invoke } from '@tauri-apps/api/core';
import type { Block, BlockStatus, ImportBlockPreview, StopFunctionInfo } from './types';

export const api = {
  async getConfigError(): Promise<string | null> {
    return await invoke('get_config_error');
  },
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
  async saveSamplePs1(content: string): Promise<string> {
    return await invoke('save_sample_ps1', { content });
  },
  async getBlockLogs(scriptPath: string): Promise<string[]> {
    return await invoke('get_block_logs', { scriptPath });
  },
  async clearBlockLogs(scriptPath: string): Promise<void> {
    await invoke('clear_block_logs', { scriptPath });
  },
  async exportBlocksJson(): Promise<string> {
    return await invoke('export_blocks_json');
  },
  async previewImportBlocksJson(): Promise<ImportBlockPreview[]> {
    return await invoke('preview_import_blocks_json');
  },
  async confirmImportBlocks(blocksToImport: Block[]): Promise<number> {
    return await invoke('confirm_import_blocks', { blocksToImport });
  },
  async setAutoStart(id: string, autoStart: boolean): Promise<void> {
    await invoke('set_auto_start', { id, autoStart });
  },
  async setMinimizeToTray(enabled: boolean): Promise<void> {
    await invoke('set_minimize_to_tray', { enabled });
  },
  async getLaunchAtStartup(): Promise<boolean> {
    return await invoke('get_launch_at_startup');
  },
  async setLaunchAtStartup(enabled: boolean): Promise<boolean> {
    return await invoke('set_launch_at_startup', { enabled });
  },
  async reorderBlocks(orderedIds: string[]): Promise<void> {
    await invoke('reorder_blocks', { orderedIds });
  },
};
