import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { Block } from '../types';
import { api } from '../api';

interface Props {
  block: Block;
  onClose: () => void;
  onEdit: (block: Block) => void;
  onRun: (id: string) => void;
  onStop: (id: string) => void;
  onToggleAutoStart?: (id: string, autoStart: boolean) => Promise<void> | void;
  onNotify?: (message: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
}

export default function BlockDrawer({
  block,
  onClose,
  onEdit,
  onRun,
  onStop,
  onToggleAutoStart,
  onNotify,
}: Props) {
  const isCommand = block.kind === 'command';
  const logKey = isCommand ? `cmd:${block.id}` : block.script_path;
  const primaryValue = isCommand ? (block.command ?? '') : block.script_path;

  const [autoStart, setAutoStart] = useState(Boolean(block.auto_start));
  const [logs, setLogs] = useState<string[]>([]);

  useEffect(() => {
    setAutoStart(Boolean(block.auto_start));
  }, [block.auto_start, block.id]);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const terminalRef = useRef<HTMLDivElement>(null);
  const stickToBottomRef = useRef(true);

  const fetchLogs = useCallback(async () => {
    try {
      const lines = await api.getBlockLogs(logKey);
      const next = Array.isArray(lines) ? lines : [];
      setLogs((prev) => {
        if (prev.length === next.length && prev.every((v, idx) => v === next[idx])) {
          return prev;
        }
        return next;
      });
    } catch (e) {
      console.error('Failed to load logs', e);
    }
  }, [logKey]);

  useEffect(() => {
    stickToBottomRef.current = true;
    setLoadingLogs(true);
    fetchLogs().finally(() => setLoadingLogs(false));
    const timer = window.setInterval(() => {
      void fetchLogs();
    }, 1500);
    return () => window.clearInterval(timer);
  }, [fetchLogs]);

  useEffect(() => {
    if (terminalRef.current && stickToBottomRef.current) {
      terminalRef.current.scrollTop = terminalRef.current.scrollHeight;
    }
  }, [logs]);

  const handleTerminalScroll = () => {
    const el = terminalRef.current;
    if (!el) return;
    stickToBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleCopyPath = async () => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(primaryValue);
      } else {
        const ta = document.createElement('textarea');
        ta.value = primaryValue;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      onNotify?.(isCommand ? 'Command copied to clipboard' : 'Script path copied to clipboard', 'success');
    } catch {
      onNotify?.('Failed to copy to clipboard', 'error');
    }
  };

  const handleClearLogs = async () => {
    try {
      await api.clearBlockLogs(logKey);
      setLogs([]);
      onNotify?.('Cleared output logs', 'info');
    } catch {
      onNotify?.('Failed to clear logs', 'error');
    }
  };

  return (
    <div
      className="modal-backdrop open"
      role="dialog"
      aria-modal="true"
      aria-labelledby="detailsTitle"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-panel modal-panel-wide">
        <div className="modal-header">
          <h2 id="detailsTitle" className="modal-title">{block.name}</h2>
          <button className="mini-icon-btn" type="button" onClick={onClose} aria-label="Close">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
        <div className="modal-body">
          <div>
            <label className="field-label">{isCommand ? 'Command' : 'Script Path'}</label>
            <div className="path-box">
              <span title={primaryValue}>{primaryValue}</span>
              <button
                className="mini-icon-btn"
                type="button"
                title={isCommand ? 'Copy command' : 'Copy script path'}
                aria-label={isCommand ? 'Copy command' : 'Copy script path'}
                onClick={handleCopyPath}
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                  <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                  <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                </svg>
              </button>
            </div>
          </div>
          {isCommand && block.working_dir && (
            <div>
              <label className="field-label">Working Directory</label>
              <div className="path-box">
                <span title={block.working_dir}>{block.working_dir}</span>
              </div>
            </div>
          )}

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              className="btn btn-primary"
              type="button"
              onClick={() => {
                onRun(block.id);
                window.setTimeout(() => void fetchLogs(), 400);
              }}
            >
              Run Block
            </button>
            <button
              className="btn"
              type="button"
              onClick={() => {
                onStop(block.id);
                window.setTimeout(() => void fetchLogs(), 400);
              }}
            >
              Stop Block
            </button>
            <button
              className="btn"
              type="button"
              style={{ borderColor: 'rgba(59,130,246,0.45)', color: '#93c5fd' }}
              onClick={() => onEdit({ ...block, auto_start: autoStart })}
            >
              Edit Block
            </button>
          </div>

          {onToggleAutoStart && (
            <div className="pref-row">
              <div>
                <div className="pref-title">Auto-Start on Launch</div>
                <div className="pref-desc">Automatically run this block when AutoRun opens.</div>
              </div>
              <label className="switch">
                <input
                  type="checkbox"
                  checked={autoStart}
                  onChange={(e) => {
                    const next = e.target.checked;
                    setAutoStart(next);
                    void onToggleAutoStart(block.id, next);
                  }}
                />
                <span className="slider" />
              </label>
            </div>
          )}

          <div>
            <div className="logs-header">
              <label className="field-label" style={{ marginBottom: 0 }}>
                Live Output Logs {logs.length > 0 ? `(${logs.length})` : ''}
              </label>
              <div className="logs-actions">
                <button
                  type="button"
                  className="template-link-btn"
                  onClick={() => void fetchLogs()}
                >
                  Refresh
                </button>
                {logs.length > 0 && (
                  <>
                    <span aria-hidden="true" style={{ color: 'var(--text-muted)' }}>·</span>
                    <button
                      type="button"
                      className="template-link-btn"
                      style={{ color: '#fda4af' }}
                      onClick={handleClearLogs}
                    >
                      Clear
                    </button>
                  </>
                )}
              </div>
            </div>
            <div ref={terminalRef} className="logs-terminal" onScroll={handleTerminalScroll}>
              {loadingLogs && logs.length === 0 ? (
                <div className="logs-empty">Loading logs…</div>
              ) : logs.length === 0 ? (
                <div className="logs-empty">
                  No output captured yet. Run or stop this block to view live stdout/stderr.
                </div>
              ) : (
                logs.map((line, i) => {
                  const isErr = line.startsWith('[stderr]') || line.toLowerCase().includes('error:');
                  const isAction = line.startsWith('[Action]');
                  return (
                    <div
                      key={`${i}-${line.slice(0, 24)}`}
                      className={`logs-line${isErr ? ' err' : isAction ? ' action' : ''}`}
                    >
                      {line}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
