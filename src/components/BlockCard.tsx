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

export default function BlockCard({ block, onRun, onStop, onInspect, onDelete }: Props) {
  const [checking, setChecking] = useState(false);
  const [running, setRunning] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [stopDropdownOpen, setStopDropdownOpen] = useState(false);
  const [stopFunctions, setStopFunctions] = useState<string[]>([]);
  const [stopFunctionsLoaded, setStopFunctionsLoaded] = useState(false);
  const [startFunctions, setStartFunctions] = useState<string[]>([]);
  const [startFunctionsLoaded, setStartFunctionsLoaded] = useState(false);
  const [noStartFunctions, setNoStartFunctions] = useState(false);
  const [noStopFunctions, setNoStopFunctions] = useState(false);
  const [localBlock, setLocalBlock] = useState(block);
  const [error, setError] = useState<string | null>(null);
  const [startingService, setStartingService] = useState<string | null>(null);
  const [stoppingService, setStoppingService] = useState<string | null>(null);

  // Keep localBlock in sync with the parent block prop (e.g. after edit saves update the name/path
  // or after status check). Always update check_output if present.
  useEffect(() => {
    setLocalBlock((prev) => ({
      ...block,
      check_output: block.check_output ?? prev.check_output,
    }));
  }, [block]);

  const loadStopFunctions = async () => {
    if (!block.script_path || stopFunctionsLoaded) return;
    try {
      const funcs = await api.detectStopFunctions(block.script_path);
      setStopFunctions(funcs);
      setNoStopFunctions(funcs.length === 0);
    } catch (e) {
      console.error('Failed to detect stop functions', e);
      setNoStopFunctions(true);
    } finally {
      setStopFunctionsLoaded(true);
    }
  };

  const loadStartFunctions = async () => {
    if (!block.script_path || startFunctionsLoaded) return;
    try {
      const funcs = await api.detectStartFunctions(block.script_path);
      setStartFunctions(funcs);
      setNoStartFunctions(funcs.length === 0);
    } catch (e) {
      console.error('Failed to detect start functions', e);
      setNoStartFunctions(true);
    } finally {
      setStartFunctionsLoaded(true);
    }
  };

  useEffect(() => {
    loadStopFunctions();
    loadStartFunctions();
    handleCheck();
  }, [block.script_path]);

  const handleCheck = async () => {
    setChecking(true);
    try {
      const result = await api.checkBlock(block.id);
      setLocalBlock(result);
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
    setError(null);
    setRunning(true);
    try {
      await api.runBlock(block.id);
      setTimeout(handleCheck, 2000);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(`Run failed: ${msg}`);
    } finally {
      setRunning(false);
    }
  };

  const handleRunService = async (svc: string) => {
    setError(null);
    setStartingService(svc);
    try {
      await api.runFunction(block.script_path, svc);
      setTimeout(handleCheck, 2000);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(`Run ${svc} failed: ${msg}`);
    } finally {
      setStartingService(null);
    }
  };

  const handleStopService = async (svc: string) => {
    setError(null);
    setStoppingService(svc);
    try {
      await api.stopFunction(block.script_path, svc);
      setTimeout(handleCheck, 2000);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(`Stop ${svc} failed: ${msg}`);
    } finally {
      setStoppingService(null);
    }
  };

  const handleStopAll = async () => {
    setError(null);
    setStopping(true);
    setStopDropdownOpen(false);
    try {
      await api.stopBlock(block.id);
      setTimeout(handleCheck, 2000);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(`Stop all failed: ${msg}`);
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
      const msg = e instanceof Error ? e.message : String(e);
      setError(`Stop ${name} failed: ${msg}`);
    } finally {
      setStopping(false);
    }
  };

  const toggleStopDropdown = () => {
    setStopDropdownOpen(!stopDropdownOpen);
  };

  const parseServiceStatus = (output: string | null): Record<string, string> => {
    if (!output) return {};
    const statuses: Record<string, string> = {};
    const lines = output.split('\n').map((l) => l.trim()).filter(Boolean);
    for (const line of lines) {
      const match = line.match(/^(\S+):\s*(.+)$/);
      if (match) {
        statuses[match[1]] = match[2];
      }
    }
    return statuses;
  };

  const serviceColor = (status: string): string => {
    const s = status.toLowerCase();
    if (['running', 'active', 'online', 'up', 'ready'].includes(s)) return 'text-green-400';
    if (['semi', 'partial', 'degraded', 'starting'].includes(s)) return 'text-orange-400';
    if (['failed', 'error'].includes(s)) return 'text-red-400';
    return 'text-slate-400';
  };

  const statusColor = (status: string): string => {
    const s = status.toLowerCase();
    if (['active', 'running', 'online', 'up', 'ready'].includes(s)) return 'bg-green-500';
    if (['semi', 'partial', 'degraded', 'starting'].includes(s)) return 'bg-orange-500';
    if (['failed', 'error'].includes(s)) return 'bg-red-500';
    return 'bg-slate-500';
  };

  const serviceStatus = parseServiceStatus(localBlock.check_output);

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
    <div className="premium-card group">
      {error && (
        <div className="mb-3 p-3 rounded bg-red-900/50 border border-red-500/30 text-red-400 text-sm">
          {error}
          <button
            onClick={() => setError(null)}
            className="ml-2 text-xs hover:text-white"
            aria-label="Dismiss error"
          >
            ✕
          </button>
        </div>
      )}
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <h3 className="font-semibold text-slate-100">{localBlock.name}</h3>
          <button
            onClick={(e) => {
              e.stopPropagation();
              onInspect(localBlock);
            }}
            className="p-1 text-slate-400 hover:text-blue-400 hover:bg-slate-800 rounded transition-colors"
            title="Inspect block"
          >
            ✎
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              onDelete(localBlock.id);
            }}
            className="p-1 text-red-500 hover:text-red-400 hover:bg-red-900/30 rounded transition-colors"
            title="Delete block"
          >
            ✕
          </button>
        </div>
        <div className="flex items-center gap-2">
          <span className={`w-2 h-2 rounded-full ${statusColor(localBlock.status)}`} />
          <span className="text-[10px] font-semibold tracking-wide uppercase text-slate-400">{localBlock.status}</span>
        </div>
      </div>
      <div className="flex-1 flex flex-col min-h-0">
        <div className="space-y-2 mb-3 min-h-[136px] max-h-[136px] overflow-y-auto pr-2">
        {startFunctions.length === 0 ? (
          <div className="text-xs text-slate-500 p-2 rounded bg-slate-950/50 border border-slate-800/50">
            No Start functions found in script
          </div>
        ) : (
          <>
            {startFunctions.map((svc) => {
              const normalizeName = (name: string) =>
                name.toLowerCase().replace(/service|stack|docker|app/g, '').trim();
              const parsedKey = Object.keys(serviceStatus).find((k) => {
                const lk = k.toLowerCase();
                const ls = svc.toLowerCase();
                const nlk = normalizeName(k);
                const nls = normalizeName(svc);
                return lk === ls || lk.includes(ls) || ls.includes(lk) || (nlk && nls && (nlk.includes(nls) || nls.includes(nlk)));
              });
              const svcStatus = parsedKey ? serviceStatus[parsedKey] : 'Stopped';
              const isServiceRunning = ['running', 'active', 'online', 'up', 'ready'].includes(svcStatus.toLowerCase());
              return (
                <div key={svc} className="flex items-center justify-between text-xs px-2 py-1.5 rounded bg-slate-950/50 border border-slate-800">
                  <span className="text-slate-400">{svc}</span>
                  <div className="flex items-center gap-1">
                    {isServiceRunning ? (
                      <button
                        onClick={() => handleStopService(svc)}
                        disabled={stoppingService === svc}
                        className={`px-2 py-0.5 text-[10px] rounded border border-red-600 ${stoppingService === svc ? 'bg-red-900/50 text-red-400 disabled:opacity-50' : 'bg-red-600 text-white hover:bg-red-500 active:bg-red-700'} transition-colors`}
                      >
                        {stoppingService === svc ? '…' : 'Stop'}
                      </button>
                    ) : (
                      <button
                        onClick={() => handleRunService(svc)}
                        disabled={startingService === svc || isServiceRunning || running}
                        className={`px-2 py-0.5 text-[10px] rounded border border-blue-600 ${startingService === svc || isServiceRunning || running ? 'bg-slate-800 text-slate-500 disabled:opacity-50' : 'bg-blue-600 text-white hover:bg-blue-500 active:bg-blue-700'} transition-colors`}
                      >
                        {startingService === svc ? '…' : 'Run'}
                      </button>
                    )}
                    <span className={`font-mono ${serviceColor(svcStatus)}`}>{svcStatus}</span>
                  </div>
                </div>
              );
            })}
          </>
        )}
      </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          className="flex-1 min-w-[72px] px-3 py-1.5 bg-blue-600 text-white text-xs rounded hover:bg-blue-500 disabled:opacity-50 disabled:hover:bg-blue-600 shadow-[0_0_10px_rgba(59,130,246,0.3)] transition-colors"
          onClick={handleRunLocal}
          disabled={running || localBlock.status === 'Running' || localBlock.status === 'Active'}
        >
          {running ? 'Starting…' : 'Run'}
        </button>

        <div className="relative flex-1 min-w-[72px] group flex items-center">
          <button
            onClick={handleStopAll}
            disabled={stopping || localBlock.status === 'Stopped' || localBlock.status === 'Inactive'}
            className={`flex-1 min-w-[72px] px-3 py-1.5 border border-slate-600 text-slate-300 text-xs rounded hover:bg-slate-800 disabled:opacity-50 disabled:hover:bg-transparent flex items-center justify-center gap-1 relative pr-3 transition-colors`}
          >
            {stopping ? 'Stopping…' : 'Stop'}
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              toggleStopDropdown();
            }}
            disabled={stopping || localBlock.status === 'Stopped' || localBlock.status === 'Inactive'}
            className={`w-8 h-9 border border-slate-600 text-slate-300 text-xs bg-slate-800 rounded-l-none hover:bg-slate-700 disabled:opacity-50 disabled:hover:bg-transparent flex items-center justify-center rounded-r transition-colors`}
            aria-label="Stop options"
          >
            ▼
          </button>
          {stopDropdownOpen && (
            <div ref={dropdownRef} className="absolute right-0 mt-1 w-48 bg-slate-900 border border-slate-700 rounded-lg shadow-xl z-50">
              <button
                onClick={handleStopAll}
                disabled={stopping || localBlock.status === 'Stopped' || localBlock.status === 'Inactive'}
                className="w-full text-left px-3 py-2 text-xs text-slate-300 hover:bg-slate-800 disabled:opacity-50 border-b border-slate-800"
              >
                Stop All
              </button>
              {stopFunctions.map((fn) => (
                <button
                  key={fn}
                  onClick={() => handleStopFunction(fn)}
                  disabled={stopping || localBlock.status === 'Stopped' || localBlock.status === 'Inactive'}
                  className="w-full text-left px-3 py-2 text-xs text-slate-300 hover:bg-slate-800 disabled:opacity-50 border-t border-slate-800"
                >
                  {fn}
                </button>
              ))}
            </div>
          )}
        </div>

        <button
          className="flex-1 min-w-[72px] px-3 py-1.5 border border-slate-600 text-slate-300 text-xs rounded hover:bg-slate-800 disabled:opacity-50 transition-colors"
          onClick={handleCheck}
          disabled={checking}
        >
          {checking ? 'Checking…' : 'Check'}
        </button>
      </div>
    </div>
  );
}
