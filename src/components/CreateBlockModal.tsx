import React, { useState, useEffect } from 'react';
import type { Block } from '../types';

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

  useEffect(() => {
    if (block) {
      setForm({ id: block.id, name: block.name, script_path: block.script_path });
    }
  }, [block]);

  const updateField = (key: keyof Block, value: string) => {
    setForm({ ...form, [key]: value });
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
        <div className="mb-4">
          <label className="block text-xs font-semibold mb-1.5 text-slate-400 uppercase tracking-wider">Block Name</label>
          <input
            className="w-full border border-slate-700 rounded-lg px-3 py-2 bg-slate-950 text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-colors"
            value={form.name}
            onChange={(e) => updateField('name', e.target.value)}
            required
          />
        </div>
        <div className="mb-6">
          <label className="block text-xs font-semibold mb-1.5 text-slate-400 uppercase tracking-wider">PS1 File Path</label>
          <input
            className="w-full border border-slate-700 rounded-lg px-3 py-2 bg-slate-950 text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-colors"
            value={form.script_path}
            onChange={(e) => updateField('script_path', e.target.value)}
            placeholder="C:\\Scripts\\Orvin_Controller.ps1"
            required
          />
        </div>
        <div className="flex justify-end gap-3 pt-4 border-t border-slate-800">
          <button type="button" className="px-4 py-2 text-slate-300 hover:text-white hover:bg-slate-800 rounded-lg transition-colors" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg shadow-[0_0_12px_rgba(59,130,246,0.4)] transition-colors disabled:opacity-50 disabled:hover:bg-blue-600" disabled={saving}>
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </form>
    </div>
  );
}
