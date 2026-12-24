import React from 'react';
import { copySampleScript, downloadSampleScript } from '../sampleScript';

interface Props {
  onCreateBlock: () => void;
  onNotify: (message: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
  onClose?: () => void;
}

export default function QuickStartCard({ onCreateBlock, onNotify, onClose }: Props) {
  return (
    <div className="first-run-card" style={{ position: 'relative' }}>
      {onClose && (
        <button
          type="button"
          className="mini-icon-btn"
          onClick={onClose}
          aria-label="Close"
          style={{ position: 'absolute', top: '14px', right: '14px' }}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      )}
      <div className="first-run-icon">
        <img src="/logo.png" alt="AutoRun logo" className="brand-logo-img" />
      </div>
      <h2 className="first-run-title">Quick Start &amp; Sample Script</h2>
      <p className="first-run-desc">
        Create a block by pointing to a PowerShell (<code>.ps1</code>) script with{' '}
        <code>Start-*</code> and <code>Stop-*</code> functions, or generate a ready-to-test template script.
      </p>
      <div className="first-run-actions">
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            onClose?.();
            onCreateBlock();
          }}
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
            <line x1="12" y1="5" x2="12" y2="19" />
            <line x1="5" y1="12" x2="19" y2="12" />
          </svg>
          <span>Create New Block</span>
        </button>
        <button
          type="button"
          className="btn"
          onClick={async () => {
            try {
              const savedPath = await downloadSampleScript();
              if (savedPath) {
                onNotify(`Saved ${savedPath} — select it in Create Block to test`, 'success');
              }
            } catch (e) {
              onNotify(`Failed to save template: ${e instanceof Error ? e.message : String(e)}`, 'error');
            }
          }}
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="7 10 12 15 17 10" />
            <line x1="12" y1="15" x2="12" y2="3" />
          </svg>
          <span>Generate Template .ps1</span>
        </button>
        <button
          type="button"
          className="btn"
          onClick={async () => {
            try {
              await copySampleScript();
              onNotify('Template .ps1 copied to clipboard', 'info');
            } catch {
              onNotify('Failed to copy template script', 'error');
            }
          }}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
          </svg>
          <span>Copy Template</span>
        </button>
      </div>
    </div>
  );
}
