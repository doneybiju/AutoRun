import React, { useEffect, useState } from 'react';
import { getVersion } from '@tauri-apps/api/app';
import type { AppPrefs } from '../context';
import type { ImportBlockPreview } from '../types';
import { api } from '../api';

interface Props {
  prefs: AppPrefs;
  onUpdatePrefs: (patch: Partial<AppPrefs>) => void;
  onOpenQuickStart: () => void;
  onOpenScriptGuide: () => void;
  onCheckForUpdates: () => Promise<void>;
  onPreviewImport: (items: ImportBlockPreview[]) => void;
  onNotify: (message: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
  onClose: () => void;
}

export default function SettingsModal({
  prefs,
  onUpdatePrefs,
  onOpenQuickStart,
  onOpenScriptGuide,
  onCheckForUpdates,
  onPreviewImport,
  onNotify,
  onClose,
}: Props) {
  const [busyTransfer, setBusyTransfer] = useState(false);
  const [launchAtStartup, setLaunchAtStartup] = useState(false);
  const [busyStartup, setBusyStartup] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [appVersion, setAppVersion] = useState<string | null>(null);

  useEffect(() => {
    api
      .getLaunchAtStartup()
      .then((enabled) => setLaunchAtStartup(Boolean(enabled)))
      .catch(() => setLaunchAtStartup(false));
    getVersion()
      .then((v) => setAppVersion(v))
      .catch(() => setAppVersion(null));
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleToggleStartup = async (enabled: boolean) => {
    setBusyStartup(true);
    setLaunchAtStartup(enabled);
    try {
      const actual = await api.setLaunchAtStartup(enabled);
      setLaunchAtStartup(actual);
      onNotify(
        actual ? 'AutoRun will start with Windows' : 'Removed AutoRun from Windows startup',
        'info',
      );
    } catch (e) {
      setLaunchAtStartup(!enabled);
      onNotify(
        `Failed to update Windows startup: ${e instanceof Error ? e.message : String(e)}`,
        'error',
      );
    } finally {
      setBusyStartup(false);
    }
  };

  const handleExport = async () => {
    setBusyTransfer(true);
    try {
      const savedPath = await api.exportBlocksJson();
      onNotify(`Exported blocks to ${savedPath}`, 'success');
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (!msg.toLowerCase().includes('canceled')) {
        onNotify(`Export failed: ${msg}`, 'error');
      }
    } finally {
      setBusyTransfer(false);
    }
  };

  const handleImport = async () => {
    setBusyTransfer(true);
    try {
      const previews = await api.previewImportBlocksJson();
      onPreviewImport(previews);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (!msg.toLowerCase().includes('canceled')) {
        onNotify(`Import failed: ${msg}`, 'error');
      }
    } finally {
      setBusyTransfer(false);
    }
  };

  return (
    <div
      className="modal-backdrop open"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settingsTitle"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-panel">
        <div className="modal-header">
          <h2 id="settingsTitle" className="modal-title">Preferences &amp; About</h2>
          <button className="mini-icon-btn" type="button" onClick={onClose} aria-label="Close">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
        <div className="modal-body">
          <div className="pref-row">
            <div>
              <div className="pref-title">Auto-Check on Load</div>
              <div className="pref-desc">Automatically run script status checks when the dashboard opens.</div>
            </div>
            <label className="switch">
              <input
                type="checkbox"
                checked={prefs.autoCheckOnLoad}
                onChange={(e) => onUpdatePrefs({ autoCheckOnLoad: e.target.checked })}
              />
              <span className="slider" />
            </label>
          </div>
          <div className="pref-row">
            <div>
              <div className="pref-title">Confirm Before Delete</div>
              <div className="pref-desc">Show a confirmation prompt before removing a block card.</div>
            </div>
            <label className="switch">
              <input
                type="checkbox"
                checked={prefs.confirmDelete}
                onChange={(e) => onUpdatePrefs({ confirmDelete: e.target.checked })}
              />
              <span className="slider" />
            </label>
          </div>
          <div className="pref-row">
            <div>
              <div className="pref-title">Minimize to Tray on Close</div>
              <div className="pref-desc">Keep AutoRun and running services alive in the system tray when closing the window.</div>
            </div>
            <label className="switch">
              <input
                type="checkbox"
                checked={prefs.minimizeToTray}
                onChange={(e) => onUpdatePrefs({ minimizeToTray: e.target.checked })}
              />
              <span className="slider" />
            </label>
          </div>
          <div className="pref-row">
            <div>
              <div className="pref-title">Start with Windows</div>
              <div className="pref-desc">Launch AutoRun automatically when you sign in to Windows (disabled by default).</div>
            </div>
            <label className="switch">
              <input
                type="checkbox"
                checked={launchAtStartup}
                disabled={busyStartup}
                onChange={(e) => void handleToggleStartup(e.target.checked)}
              />
              <span className="slider" />
            </label>
          </div>
          <div className="pref-row">
            <div>
              <div className="pref-title">Backup &amp; Share</div>
              <div className="pref-desc">Export or import your block definitions as JSON.</div>
            </div>
            <div style={{ display: 'flex', gap: '8px', flexShrink: 0 }}>
              <button
                type="button"
                className="btn"
                disabled={busyTransfer}
                onClick={handleExport}
              >
                Export
              </button>
              <button
                type="button"
                className="btn"
                disabled={busyTransfer}
                onClick={handleImport}
              >
                Import
              </button>
            </div>
          </div>
          <div className="pref-row">
            <div>
              <div className="pref-title">Script Structure Guide (<code>.ps1</code>)</div>
              <div className="pref-desc">View the required <code>Start-*</code>, <code>Stop-*</code>, and status contract.</div>
            </div>
            <button
              type="button"
              className="btn"
              onClick={onOpenScriptGuide}
            >
              View Guide
            </button>
          </div>
          <div className="pref-row">
            <div>
              <div className="pref-title">Software Updates</div>
              <div className="pref-desc">
                Check GitHub Releases for a newer signed version of AutoRun.
                {appVersion && (
                  <div style={{ marginTop: '4px', color: 'var(--text-muted)', fontSize: '0.72rem' }}>
                    Current installed version: <code style={{ color: '#93c5fd' }}>v{appVersion}</code>
                  </div>
                )}
              </div>
            </div>
            <button
              type="button"
              className="btn"
              disabled={checkingUpdate}
              onClick={async () => {
                setCheckingUpdate(true);
                try {
                  await onCheckForUpdates();
                } finally {
                  setCheckingUpdate(false);
                }
              }}
            >
              {checkingUpdate ? 'Checking…' : 'Check Now'}
            </button>
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', paddingTop: '4px', lineHeight: 1.5 }}>
            <strong style={{ color: 'var(--text-secondary)' }}>AutoRun</strong> — Windows desktop process &amp; automation launcher. Block definitions and order are persisted to{' '}
            <code>blocks.json</code> in your app config directory.
          </div>
        </div>
        <div className="modal-footer">
          <button
            className="btn"
            type="button"
            style={{ marginRight: 'auto' }}
            onClick={onOpenQuickStart}
          >
            Quick Start &amp; Sample .ps1
          </button>
          <button className="btn btn-primary" type="button" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
