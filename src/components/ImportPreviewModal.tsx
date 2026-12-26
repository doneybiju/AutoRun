import React, { useEffect, useState } from 'react';
import type { Block, ImportBlockPreview } from '../types';

interface Props {
  items: ImportBlockPreview[];
  onConfirm: (blocksToImport: Block[]) => Promise<void>;
  onClose: () => void;
}

export default function ImportPreviewModal({ items, onConfirm, onClose }: Props) {
  const [selected, setSelected] = useState<boolean[]>(() => items.map(() => true));
  const [importing, setImporting] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !importing) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [importing, onClose]);

  const selectedCount = selected.filter(Boolean).length;
  const anyRequestedAutoStart = items.some((b) => b.requested_auto_start);

  const handleConfirm = async () => {
    const chosen: Block[] = items
      .filter((_, idx) => selected[idx])
      .map((item) => ({
        id: '',
        name: item.name,
        kind: item.kind,
        script_path: item.script_path,
        command: item.command ?? null,
        working_dir: item.working_dir ?? null,
        auto_start: false,
      }));

    if (chosen.length === 0) return;
    setImporting(true);
    try {
      await onConfirm(chosen);
    } finally {
      setImporting(false);
    }
  };

  return (
    <div
      className="modal-backdrop open"
      role="dialog"
      aria-modal="true"
      aria-labelledby="importPreviewTitle"
      onClick={(e) => {
        if (!importing && e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-panel modal-panel-wide">
        <div className="modal-header">
          <h2 id="importPreviewTitle" className="modal-title">
            Review Blocks Before Import ({items.length})
          </h2>
          {!importing && (
            <button className="mini-icon-btn" type="button" onClick={onClose} aria-label="Close">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          )}
        </div>

        <div className="modal-body">
          <div className="inline-banner warning">
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              style={{ flexShrink: 0, marginTop: '1px' }}
            >
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
            </svg>
            <div className="inline-banner-text">
              Review every command and script path carefully before importing.{' '}
              <strong>Auto-start is forced off</strong> on all imported blocks
              {anyRequestedAutoStart ? ' (this file requested auto-start on one or more blocks)' : ''}, and each
              block receives a <strong>new unique ID</strong> so existing blocks cannot be overwritten.
            </div>
          </div>

          <div className="import-preview-list">
            {items.map((item, idx) => {
              const isCmd = item.kind === 'command';
              const isChecked = selected[idx];
              return (
                <label
                  key={`${item.name}-${idx}`}
                  className={`import-preview-card${isChecked ? ' selected' : ''}`}
                >
                  <div className="import-preview-top">
                    <div className="import-preview-title-wrap">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        disabled={importing}
                        onChange={(e) =>
                          setSelected((prev) => prev.map((v, i) => (i === idx ? e.target.checked : v)))
                        }
                      />
                      <span className="import-preview-name">{item.name}</span>
                      <span className={`import-kind-badge ${isCmd ? 'command' : 'script'}`}>
                        {isCmd ? 'Quick Command' : 'PowerShell Script'}
                      </span>
                      {item.requested_auto_start && (
                        <span
                          className="import-warn-badge"
                          title="This file had auto_start: true — it will be imported with Auto-Start OFF"
                        >
                          Auto-Start stripped
                        </span>
                      )}
                    </div>
                  </div>

                  {isCmd ? (
                    <div className="import-preview-detail">
                      <div className="import-detail-label">Command</div>
                      <code className="import-detail-code">{item.command || '(empty)'}</code>
                      {item.working_dir && (
                        <div className="import-detail-sub">
                          Working dir: <code>{item.working_dir}</code>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="import-preview-detail">
                      <div className="import-detail-label">
                        Script Path{' '}
                        {!item.script_exists && (
                          <span style={{ color: '#fda4af', fontWeight: 600 }}>(Not found on disk)</span>
                        )}
                      </div>
                      <code className="import-detail-code">{item.script_path || '(empty)'}</code>
                      {item.script_exists && (
                        <div className="import-fn-grid">
                          <div className="import-detail-sub">
                            <strong>Start:</strong>{' '}
                            {item.start_functions.length > 0
                              ? item.start_functions.map((f) => `Start-${f}`).join(', ')
                              : 'None detected'}
                          </div>
                          <div className="import-detail-sub">
                            <strong>Stop:</strong>{' '}
                            {item.stop_functions.length > 0
                              ? item.stop_functions.join(', ')
                              : 'None detected'}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </label>
              );
            })}
          </div>
        </div>

        <div className="modal-footer">
          <button className="btn" type="button" disabled={importing} onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn btn-primary"
            type="button"
            disabled={importing || selectedCount === 0}
            onClick={handleConfirm}
          >
            {importing ? 'Importing…' : `Import ${selectedCount} Block${selectedCount === 1 ? '' : 's'}`}
          </button>
        </div>
      </div>
    </div>
  );
}
