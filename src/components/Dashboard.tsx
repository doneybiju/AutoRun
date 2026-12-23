import React, { useState, useRef, useCallback, useEffect } from 'react';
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
  onReorder: (orderedIds: string[]) => Promise<void>;
}

export default function Dashboard({ blocks, onRun, onStop, onCheck, onInspect, onDelete, isOnMap, onToggle, onReorder }: Props) {
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [hoverOverId, setHoverOverId] = useState<string | null>(null);
  const dragStartPos = useRef({ x: 0, y: 0 });
  const dragCardEl = useRef<HTMLElement | null>(null);

  const handleMouseDown = (e: React.MouseEvent, id: string) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest('button, input, select, textarea, [role="button"]')) return;

    setDraggedId(id);
    setHoverOverId(null);
    dragStartPos.current = { x: e.clientX, y: e.clientY };
    dragCardEl.current = e.currentTarget as HTMLElement;
    (e.currentTarget as HTMLElement).classList.add('opacity-0', 'pointer-events-none');
    e.preventDefault();
  };

  const handleMouseMove = useCallback((e: MouseEvent) => {
    if (!draggedId || !dragCardEl.current) return;

    const dx = e.clientX - dragStartPos.current.x;
    const dy = e.clientY - dragStartPos.current.y;
    if (Math.abs(dx) < 5 && Math.abs(dy) < 5) return;

    dragCardEl.current.style.position = 'fixed';
    dragCardEl.current.style.left = `${e.clientX}px`;
    dragCardEl.current.style.top = `${e.clientY}px`;
    dragCardEl.current.style.zIndex = '1000';
    dragCardEl.current.style.width = '300px';
    dragCardEl.current.style.opacity = '0.9';
    dragCardEl.current.style.transform = 'none';
    dragCardEl.current.style.boxShadow = '0 20px 40px -10px rgba(0, 0, 0, 0.5)';
    dragCardEl.current.style.borderColor = 'rgba(59, 130, 246, 0.5)';

    const elements = document.querySelectorAll<HTMLElement>('[data-draggable-id]');
    let overId: string | null = null;
    for (const el of elements) {
      const id = el.dataset['draggableId'];
      if (!id || id === draggedId) continue;
      const rect = el.getBoundingClientRect();
      if (
        e.clientX >= rect.left &&
        e.clientX <= rect.right &&
        e.clientY >= rect.top &&
        e.clientY <= rect.bottom
      ) {
        overId = id;
        break;
      }
    }
    setHoverOverId(overId);
  }, [draggedId]);

  const handleMouseUp = useCallback(async (e: MouseEvent) => {
    if (!draggedId) return;

    if (dragCardEl.current) {
      dragCardEl.current.style.position = '';
      dragCardEl.current.style.left = '';
      dragCardEl.current.style.top = '';
      dragCardEl.current.style.zIndex = '';
      dragCardEl.current.style.width = '';
      dragCardEl.current.style.opacity = '';
      dragCardEl.current.style.transform = '';
      dragCardEl.current.style.boxShadow = '';
      dragCardEl.current.style.borderColor = '';
      dragCardEl.current.classList.remove('opacity-0', 'pointer-events-none');
      dragCardEl.current = null;
    }

    const targetId = hoverOverId;
    setDraggedId(null);
    setHoverOverId(null);

    if (!targetId || targetId === draggedId) return;

    const orderedIds = blocks
      .map((b) => b.id)
      .filter((id) => id !== draggedId);

    const targetIndex = orderedIds.indexOf(targetId);
    if (targetIndex !== -1) {
      orderedIds.splice(targetIndex, 0, draggedId);
    } else {
      orderedIds.push(draggedId);
    }

    console.log('[drop-reorder]', orderedIds);
    try {
      await onReorder(orderedIds);
    } catch (err) {
      console.error('reorder failed', err);
    }
  }, [blocks, draggedId, hoverOverId, onReorder]);

  useEffect(() => {
    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [handleMouseMove, handleMouseUp]);

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
      {blocks.length === 0 ? (
        <div className="col-span-full premium-card flex flex-col items-center justify-center py-16 text-center">
          <div className="w-12 h-12 bg-slate-800 rounded-2xl flex items-center justify-center mb-4">
            <span className="text-xl">📦</span>
          </div>
          <h3 className="text-lg font-semibold text-slate-200 mb-2">No blocks yet</h3>
          <p className="text-slate-400 text-sm max-w-xs">
            Add your first block to get started. Blocks group related commands and services together.
          </p>
        </div>
      ) : (
        blocks.map((block) => (
          <div
            key={block.id}
            data-draggable-id={block.id}
            onMouseDown={(e) => handleMouseDown(e, block.id)}
            draggable={false}
            className="relative cursor-grab group"
          >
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
            {hoverOverId === block.id && (
              <div className="absolute -inset-0.5 rounded-2xl bg-gradient-to-tr from-blue-500/20 to-purple-500/20 border border-blue-500/40 shadow-[0_0_20px_rgba(59,130,246,0.15)] pointer-events-none z-10 transition-all duration-200" />
            )}
            {draggedId === block.id && (
              <div className="absolute inset-0 rounded-2xl bg-blue-500/10 border border-blue-500/30 shadow-[0_0_30px_rgba(59,130,246,0.1)] pointer-events-none">
                <span className="absolute top-2 left-2 bg-blue-600 text-white text-[10px] font-bold px-2 py-1 rounded-lg tracking-tighter uppercase shadow-[0_0_8px_rgba(59,130,246,0.6)]">Dragging</span>
              </div>
            )}
          </div>
        ))
      )}
    </div>
  );
}
