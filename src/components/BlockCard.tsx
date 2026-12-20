import React, { useState, useEffect, useRef } from 'react';
import { api } from '../api';
import type { BlockStatus } from '../types';

interface Props {
  block: BlockStatus;
  onRun: (id: string) => void;
  onStop: (id: string) => void;
  onInspect: (block: BlockStatus) => void;
  onDelete: (id: string) => void;
}

const statusColor = (status: string) => {
  switch (status) {
    case 'Active':
    case 'Running': return 'bg-green-600 text-white';
    case 'Starting': return 'bg-yellow-500 text-white';
    case 'SemiActive': return 'bg-orange-500 text-white';
    case 'Failed': return 'bg-red-500 text-white';
    case 'Inactive':
    case 'Stopped': return 'bg-gray-600 text-white';
    default: return 'bg-gray-600 text-white';
  }
};

export default function BlockCard({ block, onRun, onStop, onInspect, onDelete }: Props) {
  const [checking, setChecking] = useState(false);
  const [running, setRunning] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [stopDropdownOpen, setStopDropdownOpen] = useState(false);
  const [stopFunctions, setStopFunctions] = useState<string[]>([]);
  const [stopFunctionsLoaded, setStopFunctionsLoaded] = useState(false);
  const [localBlock, setLocalBlock] = useState(block);

  const loadStopFunctions = async () => {
    if (!block.script_path || stopFunctionsLoaded) return;
    try {
      const funcs = await api.detectStopFunctions(block.script_path);
      setStopFunctions(funcs);
    } catch (e) {
      console.error('Failed to detect stop functions', e);
    } finally {
      setStopFunctionsLoaded(true);
    }
  };

  useEffect(() => {
    loadStopFunctions();
  }, [block.script_path, stopFunctionsLoaded]);

  const handleCheck = async () => {
    setChecking(true);
    try {
      const result = await api.checkBlock(block.id);
      setLocalBlock(result);
      // Refresh stop functions after check
      setStopFunctionsLoaded(false);
      setStopFunctions([]);
      await loadStopFunctions();
    } catch (e) {
      console.error('Check failed', e);
    } finally {
      setChecking(false);
    }
  };

  const handleRunLocal = async () => {
    setRunning(true);
    try {
      await api.runBlock(block.id);
      setTimeout(handleCheck, 2000);
    } catch (e) {
      console.error('Run failed', e);
    } finally {
      setRunning(false);
    }
  };

  const handleStopAll = async () => {
    setStopping(true);
    setStopDropdownOpen(false);
    try {
      await api.stopBlock(block.id);
      setTimeout(handleCheck, 2000);
    } catch (e) {
      console.error('Stop all failed', e);
    } finally {
      setStopping(false);
    }
  };

  const handleStopFunction = async (name: string) => {
    setStopping(true);
    setStopDropdownOpen(false);
    try {
      await api.stopFunction(block.script_path, name);
      setTimeout(handleCheck, 2000);
    } catch (e) {
      console.error(`Stop ${name} failed`, e);
    } finally {
      setStopping(false);
    }
  };

  const toggleStopDropdown = () => {
    setStopDropdownOpen(!stopDropdownOpen);
  };

  // Close dropdown when clicking anywhere outside
  const dropdownRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setStopDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <div className="bg-gray-800 border border-gray-700 rounded-xl p-5 hover:border-gray-500 transition-colors">
      <div className="flex items-center justify-between mb-3">
        <h3 className="font-semibold text-gray-100">{localBlock.name}</h3>
        <button
          className="text-red-400 hover:text-red-300"
          onClick={(e) => {
            e.stopPropagation();
            onDelete(localBlock.id);
          }}
        >
          ✕
        </button>
      </div>
      <div className="flex items-center gap-2 mb-3">
        <span className={`w-2 h-2 rounded-full ${statusColor(localBlock.status)}`} />
        <span className="text-xs font-medium text-gray-400 capitalize">{localBlock.status}</span>
      </div>
      {localBlock.check_output && (
        <div className="text-[10px] text-gray-500 mb-4 bg-black/30 p-2 rounded max-h-24 overflow-y-auto whitespace-pre-wrap font-mono">
          {localBlock.check_output}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          className="flex-1 min-w-[70px] px-3 py-1.5 bg-blue-600 text-white text-xs rounded hover:bg-blue-500 disabled:opacity-50"
          onClick={handleRunLocal}
          disabled={running || localBlock.status === 'Running' || localBlock.status === 'Active'}
        >
          {running ? 'Starting...' : 'Run'}
        </button>

        {/* Split Button: Stop + dropdown */}
        <div className="relative flex-1 min-w-[70px] group flex items-center">
          <button
            onClick={handleStopAll}
            disabled={stopping || localBlock.status === 'Stopped' || localBlock.status === 'Inactive'}
            className={`flex-1 min-w-[70px] px-3 py-1.5 border border-gray-600 text-gray-300 text-xs rounded hover:bg-gray-700 disabled:opacity-50 flex items-center justify-center gap-1 relative pr-3`}
          >
            {stopping ? 'Stopping...' : 'Stop'}
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              toggleStopDropdown();
            }}
            disabled={stopping || localBlock.status === 'Stopped' || localBlock.status === 'Inactive'}
            className={`w-8 h-9 border border-gray-600 text-gray-300 text-xs bg-gray-700 rounded-l-none hover:bg-gray-600 disabled:opacity-50 disabled:hover:bg-gray-700 flex items-center justify-center rounded-r`}
            aria-label="Stop options"
          >
            ▼
          </button>
          {stopDropdownOpen && (
            <div ref={dropdownRef} className="absolute right-0 mt-1 w-48 bg-gray-800 border border-gray-600 rounded-lg shadow-lg z-50">
              <button
                onClick={handleStopAll}
                disabled={stopping || localBlock.status === 'Stopped' || localBlock.status === 'Inactive'}
                className="w-full text-left px-3 py-2 text-xs text-gray-300 hover:bg-gray-700 disabled:opacity-50"
              >
                Stop All
              </button>
              {stopFunctions.map((fn) => (
                <button
                  key={fn}
                  onClick={() => handleStopFunction(fn)}
                  disabled={stopping || localBlock.status === 'Stopped' || localBlock.status === 'Inactive'}
                  className="w-full text-left px-3 py-2 text-xs text-gray-300 hover:bg-gray-700 disabled:opacity-50 border-t border-gray-700"
                >
                  {fn}
                </button>
              ))}
            </div>
          )}
        </div>

        <button
          className="flex-1 min-w-[70px] px-3 py-1.5 border border-gray-600 text-gray-300 text-xs rounded hover:bg-gray-700 disabled:opacity-50"
          onClick={handleCheck}
          disabled={checking}
        >
          {checking ? 'Checking...' : 'Check'}
        </button>
        <button
          className="w-full px-3 py-1.5 border border-gray-600 text-gray-400 text-xs rounded hover:bg-gray-700 mt-1"
          onClick={() => onInspect(localBlock)}
        >
          Inspect
        </button>
      </div>
    </div>
  );
}
