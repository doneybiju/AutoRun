import React from 'react';
import type { Block } from '../types';

interface Props {
  block: Block;
  onClose: () => void;
  onEdit: (block: Block) => void;
  onRun: (id: string) => void;
  onStop: (id: string) => void;
}

export default function BlockDrawer({ block, onClose, onEdit, onRun, onStop }: Props) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
      <div className="bg-gray-800 w-full max-w-2xl rounded-xl shadow-2xl flex flex-col border border-gray-700">
        <div className="flex items-center justify-between p-4 border-b border-gray-700">
          <h2 className="text-lg font-semibold text-gray-100">{block.name}</h2>
          <button className="text-gray-400 hover:text-white" onClick={onClose}>✕</button>
        </div>
        <div className="p-4 space-y-4">
          <div>
            <label className="text-xs text-gray-500 uppercase font-bold">Script Path</label>
            <div className="text-sm text-gray-300 font-mono bg-black/20 p-2 rounded mt-1">{block.script_path}</div>
          </div>
          <div className="flex gap-2">
            <button className="px-4 py-2 bg-blue-600 text-white rounded text-sm" onClick={() => onRun(block.id)}>Run Block</button>
            <button className="px-4 py-2 border border-gray-600 text-gray-300 rounded text-sm" onClick={() => onStop(block.id)}>Stop Block</button>
            <button className="px-4 py-2 border border-blue-500 text-blue-400 rounded text-sm" onClick={() => onEdit(block)}>Edit Block</button>
          </div>
        </div>
      </div>
    </div>
  );
}
