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
    // Only left click starts a drag
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    // Don't start drag if clicking on buttons/interactive elements inside the card
    if (target.closest('button, input, select, textarea, [role="button"]')) return;

    setDraggedId(id);
    setHoverOverId(null);
    dragStartPos.current = { x: e.clientX, y: e.clientY };
    dragCardEl.current = e.currentTarget as HTMLElement;
    (e.currentTarget as HTMLElement).classList.add('opacity-50', 'pointer-events-none');
    e.preventDefault();
  };

  const handleMouseMove = useCallback((e: MouseEvent) => {
    if (!draggedId || !dragCardEl.current) return;

    const dx = e.clientX - dragStartPos.current.x;
    const dy = e.clientY - dragStartPos.current.y;

    // Only start visual drag after moving more than 5px (avoid accidental drags on click)
    if (Math.abs(dx) < 5 && Math.abs(dy) < 5) return;

    dragCardEl.current.style.position = 'fixed';
    dragCardEl.current.style.left = `${e.clientX}px`;
    dragCardEl.current.style.top = `${e.clientY}px`;
    dragCardEl.current.style.zIndex = '1000';
    dragCardEl.current.style.width = '300px';
    dragCardEl.current.style.opacity = '0.8';
    dragCardEl.current.style.transform = 'none';

    // Find which card the mouse is over (excluding the dragged card itself)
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

    // Restore dragged card styles
    if (dragCardEl.current) {
      dragCardEl.current.style.position = '';
      dragCardEl.current.style.left = '';
      dragCardEl.current.style.top = '';
      dragCardEl.current.style.zIndex = '';
      dragCardEl.current.style.width = '';
      dragCardEl.current.style.opacity = '';
      dragCardEl.current.style.transform = '';
      dragCardEl.current.classList.remove('opacity-50', 'pointer-events-none');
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
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
      {blocks.length === 0 ? (
        <div className="col-span-3 bg-slate-900 border border-slate-800 rounded-xl p-10 text-center text-slate-400">
          No blocks yet. Add one to get started.
        </div>
      ) : (
        blocks.map((block) => (
          <div
            key={block.id}
            data-draggable-id={block.id}
            onMouseDown={(e) => handleMouseDown(e, block.id)}
            draggable={false}
            className="relative cursor-grab"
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
              <div className="absolute -inset-0.5 bg-orange-500/30 border border-orange-500/50 rounded-lg pointer-events-none z-10" />
            )}
            {draggedId === block.id && (
              <div className="absolute inset-0 bg-blue-500/20 border border-blue-500/50 rounded-lg pointer-events-none">
                <span className="absolute top-1 left-1 bg-blue-500 text-white text-xs px-2 py-0.5 rounded">Dragging</span>
              </div>
            )}
          </div>
        ))
      )}
    </div>
  );
}
