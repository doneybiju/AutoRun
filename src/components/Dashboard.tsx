import React, { useState } from 'react';
import type { BlockStatus } from '../types';
import BlockCard from './BlockCard';

interface Props {
  blocks: BlockStatus[];
  onRun: (id: string) => void;
  onStop: (id: string) => void;
  onCheck: (id: string) => void;
  onInspect: (block: BlockStatus) => void;
  onDelete: (id: string) => void;
  isOnMap: Record<string, boolean>;
  onToggle: (id: string, on: boolean) => void;
}

export default function Dashboard({ blocks, onRun, onStop, onCheck, onInspect, onDelete, isOnMap, onToggle }: Props) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
      {blocks.length === 0 ? (
        <div className="col-span-3 bg-gray-800 border border-gray-700 rounded-xl p-10 text-center text-gray-400">
          No blocks yet. Add one to get started.
        </div>
      ) : (
        blocks.map((block) => (
          <BlockCard
            key={block.id}
            block={block}
            onRun={onRun}
            onStop={onStop}
            onCheck={onCheck}
            onInspect={onInspect}
            onDelete={onDelete}
            isOn={isOnMap[block.id] ?? false}
            onToggle={onToggle}
          />
        ))
      )}
    </div>
  );
}
