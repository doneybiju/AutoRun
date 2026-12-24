import React, { useState, useEffect, useRef } from 'react';
import type { Block, BlockKind } from '../types';
import { api } from '../api';
import { copySampleScript, downloadSampleScript } from '../sampleScript';

interface Props {
  block?: Block;
  existingNames?: string[];
  onClose: () => void;
  onSave: (block: Block) => Promise<void>;
}

type ModalStep = 'choose' | BlockKind;

export default function CreateBlockModal({ block, existingNames = [], onClose, onSave }: Props) {
  const initialKind: BlockKind = block?.kind === 'command' ? 'command' : 'script';
  const [step, setStep] = useState<ModalStep>(block ? initialKind : 'choose');
  const [form, setForm] = useState<Block>({
    id: block?.id ?? crypto.randomUUID(),
    name: block?.name ?? '',
    script_path: block?.script_path ?? '',
    kind: initialKind,
    command: block?.command ?? '',
    working_dir: block?.working_dir ?? '',
    auto_start: block?.auto_start ?? false,
    order: block?.order,
  });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [checkingScript, setCheckingScript] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [scriptValidation, setScriptValidation] = useState<{
    hasStart: boolean;
    hasStop: boolean;
    warning: string | null;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (block) {
      const k: BlockKind = block.kind === 'command' ? 'command' : 'script';
      setStep(k);
      setForm({
        id: block.id,
        name: block.name,
        script_path: block.script_path,
        kind: k,
        command: block.command ?? '',
        working_dir: block.working_dir ?? '',
        auto_start: block.auto_start ?? false,
        order: block.order,
      });
    }
  }, [block]);

  useEffect(() => {
    if (step !== 'choose') {
      const t = setTimeout(() => nameInputRef.current?.focus(), 50);
      return () => clearTimeout(t);
    }
  }, [step]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const selectType = (kind: BlockKind) => {
    setError(null);
    setForm((prev) => ({ ...prev, kind }));
    setStep(kind);
  };

  const updateField = (key: 'name' | 'script_path' | 'command' | 'working_dir', value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handlePickFile = async () => {
    setError(null);
    try {
      const win = window as unknown as { autorun?: { pickPs1File?: () => Promise<string> } };
      if (win.autorun && typeof win.autorun.pickPs1File === 'function') {
        const pickedPath = await win.autorun.pickPs1File();
        if (pickedPath) {
          updateField('script_path', pickedPath);
          return;
        }
      }
    } catch (err) {
      console.warn('window.autorun.pickPs1File failed, falling back', err);
      const msg = String(err);
      if (msg.toLowerCase().includes('no file selected')) {
        return;
      }
    }
    fileInputRef.current?.click();
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const filePath = (file as unknown as { path?: string }).path || file.name;
      updateField('script_path', filePath);
    }
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      if (!file.name.toLowerCase().endsWith('.ps1')) {
        setError('Please drop a valid .ps1 PowerShell script file.');
        return;
      }
      setError(null);
      const filePath = (file as unknown as { path?: string }).path || file.name;
      updateField('script_path', filePath);
    }
  };

  useEffect(() => {
    if (step !== 'script' || !form.script_path) {
      setScriptValidation(null);
      setCheckingScript(false);
      return;
    }
    let cancelled = false;
    setCheckingScript(true);
    const timeout = setTimeout(async () => {
      try {
        let missingMsg: string | null = null;
        const [startFuncs, stopFuncs] = await Promise.all([
          api.detectStartFunctions(form.script_path).catch((err) => {
            const msg = err instanceof Error ? err.message : String(err);
            if (msg.toLowerCase().includes('not found on disk')) {
              missingMsg = msg;
            }
            return [] as string[];
          }),
          api.detectStopFunctions(form.script_path).catch(() => [] as string[]),
        ]);
        if (cancelled) return;
        if (missingMsg) {
          setError(missingMsg);
          setScriptValidation({ hasStart: false, hasStop: false, warning: null });
          return;
        }
        setError(null);
        const hasStart = startFuncs.length > 0;
        const hasStop = stopFuncs.length > 0;
        let warning: string | null = null;
        if (!hasStart && !hasStop) {
          warning = 'No Start-* or Stop-* functions detected — Run/Stop buttons may do nothing.';
        } else if (!hasStart) {
          warning = 'No Start-* functions detected — the Run button will not work.';
        } else if (!hasStop) {
          warning = 'No Stop-* functions detected — the Stop button will not work.';
        }
        setScriptValidation({ hasStart, hasStop, warning });
      } catch {
        if (!cancelled) {
          setScriptValidation({ hasStart: false, hasStop: false, warning: null });
        }
      } finally {
        if (!cancelled) {
          setCheckingScript(false);
        }
      }
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
  }, [form.script_path, step]);

  const inlineWarnings: string[] = [];
  if (step === 'script' && form.script_path && !form.script_path.toLowerCase().endsWith('.ps1')) {
    inlineWarnings.push('Warning: Selected file does not end with .ps1.');
  }
  const trimmedName = form.name.trim();
  if (
    trimmedName &&
    existingNames.some(
      (n) => n.toLowerCase() === trimmedName.toLowerCase() && (!block || block.name.toLowerCase() !== trimmedName.toLowerCase()),
    )
  ) {
    inlineWarnings.push(`Warning: A block named "${trimmedName}" already exists.`);
  }
  if (step === 'script' && block && form.script_path && form.script_path !== block.script_path) {
    inlineWarnings.push('Script path changed: services will be re-parsed on save.');
  }
  if (step === 'script' && scriptValidation?.warning) {
    inlineWarnings.push(scriptValidation.warning);
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (checkingScript || step === 'choose') return;
    const nameVal = form.name.trim();
    if (!nameVal) {
      setError('Block Name is required.');
      return;
    }
    if (step === 'script' && !form.script_path.trim()) {
      setError('Please select a .ps1 script file.');
      return;
    }
    if (step === 'command' && !(form.command ?? '').trim()) {
      setError('Please enter a CLI command to run.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const payload: Block =
        step === 'command'
          ? {
              ...form,
              name: nameVal,
              kind: 'command',
              script_path: '',
              command: (form.command ?? '').trim(),
              working_dir: (form.working_dir ?? '').trim() || null,
            }
          : {
              ...form,
              name: nameVal,
              kind: 'script',
              command: null,
              working_dir: null,
            };
      await onSave(payload);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const modalTitle = block
    ? 'Edit Block'
    : step === 'choose'
      ? 'Create New Automation Block'
      : step === 'command'
        ? 'New Quick Command Block'
        : 'New PowerShell Script Block';

  return (
    <div
      className="modal-backdrop open"
      role="dialog"
      aria-modal="true"
      aria-labelledby="blockFormTitle"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-panel">
        {checkingScript && (
          <div className="modal-checking-overlay" aria-live="polite" aria-busy="true">
            {/* From Uiverse.io by Li-Deheng - https://uiverse.io/Li-Deheng/bright-firefox-37 | MIT License, Copyright (c) Li-Deheng (李德恒) */}
            <div className="uiverse-loader" role="status" aria-label="Checking script functions">
              <div className="uiverse-circle">
                <div className="uiverse-dot" />
                <div className="uiverse-outline" />
              </div>
              <div className="uiverse-circle">
                <div className="uiverse-dot" />
                <div className="uiverse-outline" />
              </div>
              <div className="uiverse-circle">
                <div className="uiverse-dot" />
                <div className="uiverse-outline" />
              </div>
              <div className="uiverse-circle">
                <div className="uiverse-dot" />
                <div className="uiverse-outline" />
              </div>
            </div>
            <div className="modal-checking-label">Checking script functions…</div>
          </div>
        )}

        <div className="modal-header">
          <h2 id="blockFormTitle" className="modal-title">{modalTitle}</h2>
          <button className="mini-icon-btn" onClick={onClose} type="button" aria-label="Close">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        {step === 'choose' ? (
          <div className="modal-body">
            <p className="type-chooser-sub">Choose how you want to run this automation block:</p>
            <div className="type-chooser-grid">
              <button type="button" className="type-choice-card" onClick={() => selectType('script')}>
                <div className="type-choice-icon script">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                    <polyline points="14 2 14 8 20 8" />
                    <path d="M9 15l2-2-2-2" />
                    <line x1="13" y1="15" x2="16" y2="15" />
                  </svg>
                </div>
                <div className="type-choice-content">
                  <div className="type-choice-title">PowerShell Script (.ps1)</div>
                  <div className="type-choice-desc">
                    Multi-service stack with <code>Start-*</code> / <code>Stop-*</code> functions and status checks.
                  </div>
                </div>
              </button>

              <button type="button" className="type-choice-card" onClick={() => selectType('command')}>
                <div className="type-choice-icon command">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                    <polyline points="4 17 10 11 4 5" />
                    <line x1="12" y1="19" x2="20" y2="19" />
                  </svg>
                </div>
                <div className="type-choice-content">
                  <div className="type-choice-title">Quick Command (CLI)</div>
                  <div className="type-choice-desc">
                    Run a single command like <code>ollama serve</code> or <code>npm run dev</code> — no script file needed.
                  </div>
                </div>
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate>
            <div className="modal-body">
              {!block && (
                <div>
                  <button
                    type="button"
                    className="template-link-btn"
                    onClick={() => {
                      setError(null);
                      setStep('choose');
                    }}
                  >
                    &larr; Change block type
                  </button>
                </div>
              )}

              <div>
                <label className="field-label" htmlFor="formBlockName">Block Name</label>
                <input
                  ref={nameInputRef}
                  id="formBlockName"
                  className="text-input"
                  type="text"
                  value={form.name}
                  onChange={(e) => updateField('name', e.target.value)}
                  placeholder={step === 'command' ? 'e.g. Ollama Server' : 'e.g. My Automation Block'}
                  autoComplete="off"
                />
              </div>

              {step === 'script' ? (
                <div>
                  <label className="field-label" htmlFor="ps1FileInput">PS1 File Path</label>
                  <input
                    id="ps1FileInput"
                    type="file"
                    ref={fileInputRef}
                    onChange={handleFileInputChange}
                    accept=".ps1"
                    hidden
                  />
                  <div
                    tabIndex={0}
                    role="button"
                    aria-label="Select PS1 file"
                    onClick={(e) => {
                      if ((e.target as HTMLElement).closest('.dz-clear-btn')) return;
                      handlePickFile();
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handlePickFile();
                      }
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDragging(true);
                    }}
                    onDragLeave={() => setIsDragging(false)}
                    onDrop={handleDrop}
                    className={`file-dropzone ${isDragging ? 'is-dragover' : ''}`}
                  >
                    <div className="dz-icon">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                        <polyline points="14 2 14 8 20 8" />
                      </svg>
                    </div>
                    <div className="dz-content">
                      <div className={`dz-title ${form.script_path ? 'mono' : ''}`} title={form.script_path || undefined}>
                        {form.script_path || 'Drop your .ps1 script here, or click to browse'}
                      </div>
                      <div className="dz-sub">
                        {form.script_path ? 'Click Browse or drop another file to replace' : 'Supports .ps1 files'}
                      </div>
                    </div>
                    <div className="dz-actions">
                      {form.script_path && (
                        <button
                          type="button"
                          className="mini-icon-btn dz-clear-btn"
                          title="Clear selected file"
                          aria-label="Clear selected file"
                          onClick={(e) => {
                            e.stopPropagation();
                            updateField('script_path', '');
                            setError(null);
                          }}
                        >
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <line x1="18" y1="6" x2="6" y2="18" />
                            <line x1="6" y1="6" x2="18" y2="18" />
                          </svg>
                        </button>
                      )}
                      <span className="dz-browse">Browse</span>
                    </div>
                  </div>
                  {!block && (
                    <div className="template-hint-row">
                      <span>Need a starting script?</span>
                      <div className="template-hint-actions">
                        <button
                          type="button"
                          className="template-link-btn"
                          onClick={async () => {
                            try {
                              const savedPath = await downloadSampleScript();
                              if (savedPath) {
                                updateField('script_path', savedPath);
                              }
                            } catch (err) {
                              setError(err instanceof Error ? err.message : String(err));
                            }
                          }}
                        >
                          Generate Template .ps1
                        </button>
                        <span aria-hidden="true">·</span>
                        <button
                          type="button"
                          className="template-link-btn"
                          onClick={() => {
                            void copySampleScript();
                          }}
                        >
                          Copy Template
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <>
                  <div>
                    <label className="field-label" htmlFor="formCommand">Command</label>
                    <input
                      id="formCommand"
                      className="text-input mono"
                      type="text"
                      value={form.command ?? ''}
                      onChange={(e) => updateField('command', e.target.value)}
                      placeholder="e.g. ollama serve  or  npm run dev"
                      autoComplete="off"
                    />
                  </div>
                  <div>
                    <label className="field-label" htmlFor="formWorkingDir">Working Directory (Optional)</label>
                    <input
                      id="formWorkingDir"
                      className="text-input mono"
                      type="text"
                      value={form.working_dir ?? ''}
                      onChange={(e) => updateField('working_dir', e.target.value)}
                      placeholder="e.g. E:\\Projects\\MyApp"
                      autoComplete="off"
                    />
                  </div>
                </>
              )}

              <div className="pref-row">
                <div>
                  <div className="pref-title">Auto-Start on Launch</div>
                  <div className="pref-desc">Automatically run this block when AutoRun opens.</div>
                </div>
                <label className="switch">
                  <input
                    type="checkbox"
                    checked={Boolean(form.auto_start)}
                    onChange={(e) => setForm((prev) => ({ ...prev, auto_start: e.target.checked }))}
                  />
                  <span className="slider" />
                </label>
              </div>

              {(error || inlineWarnings.length > 0) && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {error && (
                    <div className="inline-banner error">
                      <div className="inline-banner-text">{error}</div>
                    </div>
                  )}
                  {inlineWarnings.map((msg) => (
                    <div key={msg} className="inline-banner warning">
                      <div className="inline-banner-text">{msg}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="modal-footer">
              <button className="btn" onClick={onClose} type="button">Cancel</button>
              <button className="btn btn-primary" type="submit" disabled={saving || checkingScript}>
                {saving ? 'Saving…' : checkingScript ? 'Checking…' : 'Save'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
