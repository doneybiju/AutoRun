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
        className="bg-gray-800 w-full max-w-lg rounded-xl shadow-2xl border border-gray-700 p-4"
      >
        <h2 className="text-lg font-semibold text-gray-100 mb-4">{block ? 'Edit Block' : 'New Block'}</h2>
        {error && <div className="mb-4 p-2 bg-red-900/50 text-red-200 text-sm rounded">{error}</div>}
        <div className="mb-3">
          <label className="block text-sm font-medium mb-1 text-gray-300">Block Name</label>
          <input
            className="w-full border border-gray-600 rounded px-2 py-1 bg-gray-900 text-gray-100"
            value={form.name}
            onChange={(e) => updateField('name', e.target.value)}
            required
          />
        </div>
        <div className="mb-4">
          <label className="block text-sm font-medium mb-1 text-gray-300">Script Path (.ps1)</label>
          <input
            className="w-full border border-gray-600 rounded px-2 py-1 bg-gray-900 text-gray-100"
            value={form.script_path}
            onChange={(e) => updateField('script_path', e.target.value)}
            placeholder="C:\Scripts\Orvin_Controller.ps1"
            required
          />
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" className="px-4 py-2 text-gray-300" onClick={onClose}>Cancel</button>
          <button type="submit" className="px-4 py-2 bg-blue-600 text-white rounded" disabled={saving}>Save</button>
        </div>
      </form>
    </div>
  );
}
