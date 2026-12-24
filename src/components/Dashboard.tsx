import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { BlockStatus } from '../types';
import type { BlockMeta } from '../context';
import BlockCard from './BlockCard';
import QuickStartCard from './QuickStartCard';

interface Props {
  blocks: BlockStatus[];
  blocksLoaded?: boolean;
  isFiltered?: boolean;
  autoCheckOnLoad?: boolean;
  onInspect: (block: BlockStatus) => void;
  onDelete: (id: string) => void;
  onEdit: (block: BlockStatus) => void;
  onAddBlock: () => void;
  onStatusUpdate: (status: BlockStatus) => void;
  onMetaUpdate: (id: string, meta: BlockMeta) => void;
  onToggleAutoStart?: (id: string, autoStart: boolean) => void;
  onNotify: (message: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
  onReorder: (orderedIds: string[]) => Promise<void>;
}

interface DragSession {
  id: string;
  startX: number;
  startY: number;
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
  active: boolean;
}

export default function Dashboard({
  blocks,
  blocksLoaded = true,
  isFiltered = false,
  autoCheckOnLoad = true,
  onInspect,
  onDelete,
  onEdit,
  onAddBlock,
  onStatusUpdate,
  onMetaUpdate,
  onToggleAutoStart,
  onNotify,
  onReorder,
}: Props) {
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [dragPos, setDragPos] = useState<{ left: number; top: number; width: number; height: number } | null>(null);

  const cardRefs = useRef<Record<string, HTMLElement | null>>({});
  const dragSessionRef = useRef<DragSession | null>(null);
  const dragOverIdRef = useRef<string | null>(null);
  const blocksRef = useRef(blocks);
  blocksRef.current = blocks;

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      const session = dragSessionRef.current;
      if (!session) return;

      const dx = e.clientX - session.startX;
      const dy = e.clientY - session.startY;
      if (!session.active) {
        if (Math.hypot(dx, dy) < 5) return;
        session.active = true;
        setDraggedId(session.id);
        document.body.style.userSelect = 'none';
      }

      setDragPos({
        left: e.clientX - session.offsetX,
        top: e.clientY - session.offsetY,
        width: session.width,
        height: session.height,
      });

      // Hit test against all other card bounding rectangles
      let hoveredId: string | null = null;
      for (const b of blocksRef.current) {
        if (b.id === session.id) continue;
        const el = cardRefs.current[b.id];
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (
          e.clientX >= rect.left &&
          e.clientX <= rect.right &&
          e.clientY >= rect.top &&
          e.clientY <= rect.bottom
        ) {
          hoveredId = b.id;
          break;
        }
      }

      if (dragOverIdRef.current !== hoveredId) {
        dragOverIdRef.current = hoveredId;
        setDragOverId(hoveredId);
      }
    };

    const handleMouseUp = async () => {
      const session = dragSessionRef.current;
      if (!session) return;

      const targetId = dragOverIdRef.current;
      const wasActive = session.active;
      const sourceId = session.id;

      dragSessionRef.current = null;
      dragOverIdRef.current = null;
      document.body.style.userSelect = '';
      setDraggedId(null);
      setDragOverId(null);
      setDragPos(null);

      if (!wasActive || !targetId || sourceId === targetId) return;

      const currentBlocks = blocksRef.current;
      const fromIdx = currentBlocks.findIndex((b) => b.id === sourceId);
      const toIdx = currentBlocks.findIndex((b) => b.id === targetId);
      if (fromIdx === -1 || toIdx === -1) return;

      const next = [...currentBlocks];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);

      await onReorder(next.map((b) => b.id));
      onNotify(`Reordered "${moved.name}"`, 'info');
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      document.body.style.userSelect = '';
    };
  }, [onNotify, onReorder]);

  const handleCardMouseDown = (e: React.MouseEvent<HTMLElement>, blockId: string) => {
    if (isFiltered || e.button !== 0) return;

    const target = e.target as HTMLElement;
    // Do not initiate drag when clicking buttons, inputs, switches, or interactive controls
    if (
      target.closest('button, input, label, a, select, textarea, .svc-switch, .inline-banner-close')
    ) {
      return;
    }

    const cardEl = cardRefs.current[blockId] ?? e.currentTarget;
    const rect = cardEl.getBoundingClientRect();

    dragSessionRef.current = {
      id: blockId,
      startX: e.clientX,
      startY: e.clientY,
      offsetX: e.clientX - rect.left,
      offsetY: e.clientY - rect.top,
      width: rect.width,
      height: rect.height,
      active: false,
    };
  };

  const draggedBlock = draggedId ? blocks.find((b) => b.id === draggedId) ?? null : null;

  if (blocksLoaded && blocks.length === 0 && !isFiltered) {
    return (
      <section className="first-run-wrap" aria-label="Get started">
        <QuickStartCard onCreateBlock={onAddBlock} onNotify={onNotify} />
      </section>
    );
  }

  return (
    <section className="blocks-grid" aria-label="Automation blocks">
      {blocks.map((block) => (
        <BlockCard
          key={block.id}
          block={block}
          autoCheckOnLoad={autoCheckOnLoad}
          onInspect={onInspect}
          onDelete={onDelete}
          onEdit={onEdit}
          onStatusUpdate={onStatusUpdate}
          onMetaUpdate={onMetaUpdate}
          onToggleAutoStart={onToggleAutoStart}
          onNotify={onNotify}
          cardRef={(el) => {
            cardRefs.current[block.id] = el;
          }}
          isDragging={draggedId === block.id}
          isDragOver={dragOverId === block.id}
          onMouseDown={(e) => handleCardMouseDown(e, block.id)}
        />
      ))}

      <button type="button" className="add-block-card" onClick={onAddBlock}>
        <span className="add-block-plus">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <line x1="12" y1="5" x2="12" y2="19" />
            <line x1="5" y1="12" x2="19" y2="12" />
          </svg>
        </span>
        <span className="add-block-label">Create New Automation Block</span>
      </button>

      {draggedBlock &&
        dragPos &&
        createPortal(
          <div
            style={{
              position: 'fixed',
              left: `${dragPos.left}px`,
              top: `${dragPos.top}px`,
              width: `${dragPos.width}px`,
              height: `${dragPos.height}px`,
              pointerEvents: 'none',
              zIndex: 90,
              opacity: 0.94,
              transform: 'scale(1.02)',
              boxShadow: '0 24px 50px rgba(0, 0, 0, 0.65)',
              borderRadius: 'var(--radius-lg)',
            }}
          >
            <BlockCard
              block={draggedBlock}
              autoCheckOnLoad={false}
              isFloatingClone={true}
              onInspect={() => {}}
              onDelete={() => {}}
            />
          </div>,
          document.body,
        )}
    </section>
  );
}
