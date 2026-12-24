import React, { useState } from 'react';
import type { Update } from '@tauri-apps/plugin-updater';
import { relaunch } from '@tauri-apps/plugin-process';

interface Props {
  update: Update;
  onClose: () => void;
  onNotify: (message: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
}

export default function UpdateModal({ update, onClose, onNotify }: Props) {
  const [installing, setInstalling] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleInstall = async () => {
    setInstalling(true);
    setError(null);
    setProgress(0);
    let totalBytes = 0;
    let downloadedBytes = 0;

    try {
      await update.downloadAndInstall((event) => {
        if (event.event === 'Started') {
          totalBytes = event.data.contentLength ?? 0;
          downloadedBytes = 0;
          setProgress(0);
        } else if (event.event === 'Progress') {
          downloadedBytes += event.data.chunkLength;
          if (totalBytes > 0) {
            setProgress(Math.min(100, Math.round((downloadedBytes / totalBytes) * 100)));
          }
        } else if (event.event === 'Finished') {
          setProgress(100);
        }
      });
      onNotify('Update installed — restarting AutoRun…', 'success');
      await relaunch();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(`Update failed: ${msg}`);
      setInstalling(false);
    }
  };

  return (
    <div
      className="modal-backdrop open"
      role="dialog"
      aria-modal="true"
      aria-labelledby="updateModalTitle"
      onClick={(e) => {
        if (!installing && e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-panel">
        <div className="modal-header">
          <h2 id="updateModalTitle" className="modal-title">
            Update Available (v{update.version})
          </h2>
          {!installing && (
            <button className="mini-icon-btn" type="button" onClick={onClose} aria-label="Close">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          )}
        </div>

        <div className="modal-body">
          <div className="pref-row">
            <div>
              <div className="pref-title">
                v{update.currentVersion} &rarr; v{update.version}
              </div>
              <div className="pref-desc">
                A new signed release of AutoRun is ready to download and install.
              </div>
            </div>
          </div>

          {update.body && (
            <div>
              <label className="field-label">Release Notes</label>
              <div className="update-notes-box">{update.body}</div>
            </div>
          )}

          {installing && (
            <div>
              <div className="logs-header">
                <label className="field-label" style={{ marginBottom: 0 }}>
                  Downloading &amp; Installing…
                </label>
                <span style={{ fontSize: '0.75rem', color: '#93c5fd', fontWeight: 600 }}>
                  {progress !== null ? `${progress}%` : 'Working…'}
                </span>
              </div>
              <div className="update-progress-track">
                <div
                  className="update-progress-bar"
                  style={{ width: `${progress ?? 35}%` }}
                />
              </div>
            </div>
          )}

          {error && (
            <div className="inline-banner error">
              <div className="inline-banner-text">{error}</div>
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button className="btn" type="button" disabled={installing} onClick={onClose}>
            Later
          </button>
          <button className="btn btn-primary" type="button" disabled={installing} onClick={handleInstall}>
            {installing ? 'Updating…' : 'Update & Restart'}
          </button>
        </div>
      </div>
    </div>
  );
}
