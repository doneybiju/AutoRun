import React, { useState, useEffect, useRef, useCallback } from 'react';
import type { Block } from '../types';
import { api } from '../api';

interface Props {
  block?: Block;
  onClose: () => void;
  onSave: (block: Block) => Promise<void>;
}

export default function CreateBlockModal({ block, onClose, onSave }: Props) {
  const [form, setForm] = useState<Block>({
    id: block?.id ?? crypto.randomUUID(),
    name: block?.name ?? '',
    script_path: block?.script_path ?? '',
  });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [scriptValidation, setScriptValidation] = useState<{
    hasStart: boolean;
    hasStop: boolean;
    warning: string | null;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (block) {
      setForm({ id: block.id, name: block.name, script_path: block.script_path });
    }
  }, [block]);

  const updateField = (key: keyof Block, value: string) => {
    setForm({ ...form, [key]: value });
  };

  const handlePickFile = async () => {
    setError(null);
    try {
      // 1. Try window.autorun?.pickPs1File() first when available
      const win = window as any;
      if (win.autorun && typeof win.autorun.pickPs1File === 'function') {
        const pickedPath = await win.autorun.pickPs1File();
        if (pickedPath) {
          updateField('script_path', pickedPath);
          validateScript(pickedPath);
          return;
        }
      }
    } catch (err) {
      console.warn('window.autorun.pickPs1File failed or unavailable, falling back to file input', err);
    }

    // 2. Fallback to hidden <input type="file">
    fileInputRef.current?.click();
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const filePath = (file as any).path || file.name;
      updateField('script_path', filePath);
      validateScript(filePath);
    }
    // Reset input so selecting the same file again works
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
      const filePath = (file as any).path || file.name;
      updateField('script_path', filePath);
      validateScript(filePath);
    }
  };

  const validateScript = async (filePath: string) => {
    console.log('[Validation] Starting validation for:', filePath);
    try {
      const [startFuncs, stopFuncs] = await Promise.all([
        api.detectStartFunctions(filePath).catch((e) => {
          console.log('[Validation] detectStartFunctions error:', e);
          return [] as string[];
        }),
        api.detectStopFunctions(filePath).catch((e) => {
          console.log('[Validation] detectStopFunctions error:', e);
          return [] as string[];
        }),
      ]);
      console.log('[Validation] Start functions:', startFuncs);
      console.log('[Validation] Stop functions:', stopFuncs);
      const hasStart = startFuncs.length > 0;
      const hasStop = stopFuncs.length > 0;
      let warning: string | null = null;
      if (!hasStart && !hasStop) {
        warning =
          'No Start-* or Stop-* functions detected in this script — Run/Stop buttons may do nothing.';
      } else if (!hasStart) {
        warning = 'No Start-* functions detected — the Run button will not work.';
      } else if (!hasStop) {
        warning = 'No Stop-* functions detected — the Stop button will not work.';
      }
      console.log('[Validation] Setting scriptValidation:', { hasStart, hasStop, warning });
      setScriptValidation({ hasStart, hasStop, warning });
    } catch (e) {
      console.log('[Validation] Unexpected error:', e);
      setScriptValidation({ hasStart: false, hasStop: false, warning: null });
    }
  };

  const validateOnPathChange = useCallback(async () => {
    if (form.script_path) {
      validateScript(form.script_path);
    } else {
      setScriptValidation(null);
    }
  }, [form.script_path]);

  useEffect(() => {
    let timeout: NodeJS.Timeout;
    if (form.script_path) {
      timeout = setTimeout(() => validateOnPathChange(), 300);
    } else {
      setScriptValidation(null);
    }
    return () => clearTimeout(timeout);
  }, [form.script_path, validateOnPathChange]);

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await onSave(form);
      onClose();
    } catch (err: any) {
      setError(err.toString());
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
      <form
        onSubmit={handleSubmit}
        className="bg-slate-900 w-full max-w-lg rounded-xl shadow-2xl border border-slate-700 p-6"
      >
        <h2 className="text-lg font-semibold text-slate-100 mb-6">{block ? 'Edit Block' : 'Create New Automation Block'}</h2>
        {error && <div className="mb-4 p-3 bg-red-900/30 text-red-300 text-sm rounded border border-red-900/50">{error}</div>}
        {scriptValidation?.warning && (
          <div className="mb-4 p-3 bg-orange-900/30 text-orange-300 text-sm rounded border border-orange-900/50">
            {scriptValidation.warning}
          </div>
        )}
        
        <div className="mb-4">
          <label className="block text-xs font-semibold mb-1.5 text-slate-400 uppercase tracking-wider">Block Name</label>
          <input
            className="w-full border border-slate-700 rounded-lg px-3 py-2 bg-slate-950 text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-colors"
            value={form.name}
            onChange={(e) => updateField('name', e.target.value)}
            placeholder="e.g. My Automation Block"
            required
          />
        </div>

        <div className="mb-6">
          <label className="block text-xs font-semibold mb-1.5 text-slate-400 uppercase tracking-wider">PS1 File Path</label>
          
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileInputChange}
            accept=".ps1"
            className="hidden"
          />

          <div
            tabIndex={0}
            role="button"
            aria-label="PS1 File Dropzone"
            onClick={handlePickFile}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handlePickFile();
              }
            }}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={`w-full border-2 border-dashed rounded-lg p-4 bg-slate-950 text-slate-100 flex items-center justify-between cursor-pointer transition-all focus:outline-none focus:ring-2 focus:ring-blue-500 ${
              isDragging ? 'border-blue-500 bg-blue-950/20' : 'border-slate-700 hover:border-slate-500'
            }`}
          >
            <div className="flex items-center gap-3 overflow-hidden pr-2">
              <div className="p-2 rounded-md bg-slate-900 border border-slate-800 text-slate-400 shrink-0">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
              </div>
              <div className="truncate text-left">
                {form.script_path ? (
                  <span className="text-sm font-medium text-slate-200 truncate block">{form.script_path}</span>
                ) : (
                  <div>
                    <span className="text-sm text-slate-400 block">Drop your .ps1 script here, or click to browse</span>
                    <span className="text-xs text-slate-500">Supports .ps1 files</span>
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {form.script_path && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    updateField('script_path', '');
                  }}
                  className="p-1.5 text-slate-400 hover:text-slate-200 hover:bg-slate-800 rounded-md transition-colors"
                  title="Clear file"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              )}
              <span className="px-3 py-1.5 text-xs font-semibold bg-blue-600 hover:bg-blue-500 text-white rounded-md shadow-sm transition-colors">
                Browse
              </span>
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-3 pt-4 border-t border-slate-800">
          <button type="button" className="px-4 py-2 text-slate-300 hover:text-white hover:bg-slate-800 rounded-lg transition-colors" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg shadow-[0_0_12px_rgba(59,130,246,0.4)] transition-colors disabled:opacity-50 disabled:hover:bg-blue-600" disabled={saving || (form.script_path && !scriptValidation)}>
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </form>
    </div>
  );
}
