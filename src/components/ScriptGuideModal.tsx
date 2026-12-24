import React, { useEffect, useState } from 'react';
import { copySampleScript, downloadSampleScript } from '../sampleScript';

interface Props {
  onClose: () => void;
  onNotify: (message: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
}

export default function ScriptGuideModal({ onClose, onNotify }: Props) {
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      className="modal-backdrop open"
      role="dialog"
      aria-modal="true"
      aria-label="PowerShell Script Structure Guide"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {/* From Uiverse.io by reshades - https://uiverse.io/reshades/rude-dingo-96 | MIT License, Copyright (c) reshades (Lunar) */}
      <div className={`uiverse-code-card${maximized ? ' is-maximized' : ''}`}>
        <div className="uiverse-code-top">
          <p className="uiverse-code-title">SCRIPTS.md — template.ps1</p>
          <span className="uiverse-code-buttons">
            <button
              type="button"
              className="uiverse-code-winbtn uiverse-code-minimize"
              title="Close"
              aria-label="Minimize"
              onClick={onClose}
            >
              <svg viewBox="0 0 10.2 1" y="0px" x="0px" aria-hidden="true">
                <rect height="1" width="10.2" y="50%" x="0" />
              </svg>
            </button>
            <button
              type="button"
              className="uiverse-code-winbtn uiverse-code-maximize"
              title={maximized ? 'Restore size' : 'Maximize'}
              aria-label={maximized ? 'Restore size' : 'Maximize'}
              onClick={() => setMaximized((prev) => !prev)}
            >
              <svg viewBox="0 0 10 10" aria-hidden="true">
                <path d="M0,0v10h10V0H0z M9,9H1V1h8V9z" />
              </svg>
            </button>
            <button
              type="button"
              className="uiverse-code-winbtn uiverse-code-close"
              title="Close"
              aria-label="Close"
              onClick={onClose}
            >
              <svg viewBox="0 0 10 10" aria-hidden="true">
                <polygon points="10.2,0.7 9.5,0 5.1,4.4 0.7,0 0,0.7 4.4,5.1 0,9.5 0.7,10.2 5.1,5.8 9.5,10.2 10.2,9.5 5.8,5.1" />
              </svg>
            </button>
          </span>
        </div>
        <div className="uiverse-code-topfix" />
        <hr />
        <div className="uiverse-code-content">
          <pre className="uiverse-code-pre">
            <code>
              <i className="uiverse-c1">param</i> <b className="uiverse-c3">(</b>{'\n'}
              {'    '}[<b className="uiverse-c2">Parameter</b>(<b className="uiverse-c2">Mandatory</b>=$false)]{'\n'}
              {'    '}[<b className="uiverse-c2">string</b>]$Action = <b className="uiverse-c4">"Run"</b>{'\n'}
              <b className="uiverse-c3">)</b>{'\n\n'}
              <i className="uiverse-comment"># --- 1. Start Functions (Prefix: Start-*) ---</i>{'\n'}
              <i className="uiverse-c1">function</i> <b className="uiverse-c2">Start-MyService</b> <b className="uiverse-c3">{'{'}</b>{'\n'}
              {'    '}<b className="uiverse-c2">Write-Host</b> <b className="uiverse-c4">"Starting MyService..."</b>{'\n'}
              {'    '}<b className="uiverse-c2">Start-Process</b> <b className="uiverse-c4">"notepad.exe"</b>{'\n'}
              <b className="uiverse-c3">{'}'}</b>{'\n\n'}
              <i className="uiverse-comment"># --- 2. Stop Functions (Prefix: Stop-*) ---</i>{'\n'}
              <i className="uiverse-c1">function</i> <b className="uiverse-c2">Stop-MyService</b> <b className="uiverse-c3">{'{'}</b>{'\n'}
              {'    '}<b className="uiverse-c2">Write-Host</b> <b className="uiverse-c4">"Stopping MyService..."</b>{'\n'}
              {'    '}<b className="uiverse-c2">Stop-Process</b> -Name <b className="uiverse-c4">"notepad"</b> -Force{'\n'}
              <b className="uiverse-c3">{'}'}</b>{'\n\n'}
              <i className="uiverse-comment"># --- 3. Optional: Single Stop-All Entry Point ---</i>{'\n'}
              <i className="uiverse-c1">function</i> <b className="uiverse-c2">Invoke-Stopper</b> <b className="uiverse-c3">{'{'}</b>{'\n'}
              {'    '}<b className="uiverse-c2">Stop-MyService</b>{'\n'}
              <b className="uiverse-c3">{'}'}</b>{'\n\n'}
              <i className="uiverse-comment"># --- 4. Status Function (JSON or "Name: Running" lines) ---</i>{'\n'}
              <i className="uiverse-c1">function</i> <b className="uiverse-c2">Get-ServiceStatus</b> <b className="uiverse-c3">{'{'}</b>{'\n'}
              {'    '}<i className="uiverse-c1">return</i> @<b className="uiverse-c3">{'{'}</b>{'\n'}
              {'        '}MyService = <b className="uiverse-c4">"Running"</b> <i className="uiverse-comment"># or "Stopped"</i>{'\n'}
              {'    '}<b className="uiverse-c3">{'}'}</b> | <b className="uiverse-c2">ConvertTo-Json</b>{'\n'}
              <b className="uiverse-c3">{'}'}</b>{'\n\n'}
              <i className="uiverse-comment"># --- 5. Required Dot-Sourcing Guard ---</i>{'\n'}
              <i className="uiverse-c1">if</i> ($MyInvocation.InvocationName -ne <b className="uiverse-c4">"."</b>) <b className="uiverse-c3">{'{'}</b>{'\n'}
              {'    '}<i className="uiverse-c1">switch</i> ($Action) <b className="uiverse-c3">{'{'}</b>{'\n'}
              {'        '}<b className="uiverse-c4">"status"</b> <b className="uiverse-c3">{'{'}</b> <b className="uiverse-c2">Write-Host</b> (<b className="uiverse-c2">Get-ServiceStatus</b>) <b className="uiverse-c3">{'}'}</b>{'\n'}
              {'        '}Default  <b className="uiverse-c3">{'{'}</b> <b className="uiverse-c2">Start-MyService</b> <b className="uiverse-c3">{'}'}</b>{'\n'}
              {'    '}<b className="uiverse-c3">{'}'}</b>{'\n'}
              <b className="uiverse-c3">{'}'}</b>
            </code>
          </pre>
        </div>
        <div className="uiverse-code-footer">
          <span className="uiverse-code-hint">
            Recognized states: <code>Running</code>, <code>Active</code>, <code>Stopped</code>, <code>Failed</code>
          </span>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              type="button"
              className="btn"
              style={{ height: '30px', fontSize: '0.75rem', padding: '0 10px' }}
              onClick={async () => {
                try {
                  await copySampleScript();
                  onNotify('Template .ps1 copied to clipboard', 'success');
                } catch {
                  onNotify('Failed to copy template', 'error');
                }
              }}
            >
              Copy Template
            </button>
            <button
              type="button"
              className="btn btn-primary"
              style={{ height: '30px', fontSize: '0.75rem', padding: '0 10px' }}
              onClick={async () => {
                try {
                  const savedPath = await downloadSampleScript();
                  if (savedPath) {
                    onNotify(`Saved ${savedPath}`, 'success');
                  }
                } catch (e) {
                  onNotify(`Save failed: ${e instanceof Error ? e.message : String(e)}`, 'error');
                }
              }}
            >
              Save .ps1
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
