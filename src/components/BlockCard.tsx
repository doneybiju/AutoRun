import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { api } from '../api';
import type { BlockStatus } from '../types';
import type { BlockMeta } from '../context';

interface Props {
  block: BlockStatus;
  onInspect: (block: BlockStatus) => void;
  onDelete: (id: string) => void;
  onEdit?: (block: BlockStatus) => void;
  onStatusUpdate?: (status: BlockStatus) => void;
  onMetaUpdate?: (id: string, meta: BlockMeta) => void;
  onToggleAutoStart?: (id: string, autoStart: boolean) => void;
  onNotify?: (message: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
  autoCheckOnLoad?: boolean;
  cardRef?: (el: HTMLElement | null) => void;
  isDragging?: boolean;
  isDragOver?: boolean;
  isFloatingClone?: boolean;
  onMouseDown?: (e: React.MouseEvent<HTMLElement>) => void;
}

interface BannerState {
  type: 'warning' | 'error';
  message: string;
}

function normalizeName(name: string): string {
  return name.toLowerCase().replace(/^stop-|^start-|service|stack|docker|app/g, '').trim();
}

function findMatchingStopFn(svcName: string, stopFuncs: string[]): string | null {
  const lowerExact = `stop-${svcName}`.toLowerCase();
  const exact = stopFuncs.find((f) => f.toLowerCase() === lowerExact);
  if (exact) return exact;

  const targetNorm = normalizeName(svcName);
  if (!targetNorm) return null;
  return (
    stopFuncs.find((f) => {
      const fnNorm = normalizeName(f);
      return fnNorm && (fnNorm === targetNorm || fnNorm.includes(targetNorm) || targetNorm.includes(fnNorm));
    }) ?? null
  );
}

function parseServiceStatus(output?: string | null): Record<string, string> {
  if (!output) return {};
  const trimmed = output.trim();
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const statuses: Record<string, string> = {};
        for (const [key, val] of Object.entries(parsed)) {
          if (key.toLowerCase() === 'status') continue;
          if (typeof val === 'number') {
            statuses[key] = val === 1 ? 'Running' : 'Stopped';
          } else if (typeof val === 'boolean') {
            statuses[key] = val ? 'Running' : 'Stopped';
          } else if (val != null) {
            statuses[key] = String(val).trim();
          }
        }
        return statuses;
      }
    } catch {
      // Fall back to line-by-line parsing if output is not valid JSON
    }
  }
  const statuses: Record<string, string> = {};
  const lines = output.split('\n').map((l) => l.trim()).filter(Boolean);
  for (const line of lines) {
    const match = line.match(/^([^:]+):\s*(.+)$/);
    if (match) {
      const key = match[1].trim().replace(/^["']|["']$/g, '');
      const val = match[2].trim().replace(/,$/, '').replace(/^["']|["']$/g, '');
      statuses[key] = val;
    }
  }
  return statuses;
}

function isRunningText(status: string): boolean {
  return ['running', 'active', 'online', 'up', 'ready'].includes(status.toLowerCase());
}

function resolveServiceStatus(svc: string, statusMap: Record<string, string>): string {
  const parsedKey = Object.keys(statusMap).find((k) => {
    const lk = k.toLowerCase();
    const ls = svc.toLowerCase();
    const nlk = normalizeName(k);
    const nls = normalizeName(svc);
    return lk === ls || lk.includes(ls) || ls.includes(lk) || (nlk && nls && (nlk.includes(nls) || nls.includes(nlk)));
  });
  return parsedKey ? statusMap[parsedKey] : 'Stopped';
}

type SmartCheckTarget =
  | { kind: 'all-running' }
  | { kind: 'all-stopped' }
  | { kind: 'svc-running'; svc: string }
  | { kind: 'svc-stopped'; svc: string };

export default function BlockCard({
  block,
  onInspect,
  onDelete,
  onEdit,
  onStatusUpdate,
  onMetaUpdate,
  onToggleAutoStart,
  onNotify,
  autoCheckOnLoad = true,
  cardRef,
  isDragging = false,
  isDragOver = false,
  isFloatingClone = false,
  onMouseDown,
}: Props) {
  const [checking, setChecking] = useState(false);
  const [checkSpinKey, setCheckSpinKey] = useState(0);
  const [running, setRunning] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [stopDropdownOpen, setStopDropdownOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const [stopFunctions, setStopFunctions] = useState<string[]>([]);
  const [startFunctions, setStartFunctions] = useState<string[]>([]);
  const [functionsLoaded, setFunctionsLoaded] = useState(false);
  const [localBlock, setLocalBlock] = useState<BlockStatus>(block);
  const [banner, setBanner] = useState<BannerState | null>(null);
  const [startingService, setStartingService] = useState<string | null>(null);
  const [stoppingService, setStoppingService] = useState<string | null>(null);

  const caretRef = useRef<HTMLButtonElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const lastCheckedAtRef = useRef<number>(0);
  const checkingRef = useRef<boolean>(false);
  const smartCheckTimerRef = useRef<number | null>(null);
  const smartCheckRunIdRef = useRef<number>(0);
  const mountedRef = useRef<boolean>(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      smartCheckRunIdRef.current += 1;
      if (smartCheckTimerRef.current !== null) {
        window.clearTimeout(smartCheckTimerRef.current);
        smartCheckTimerRef.current = null;
      }
    };
  }, []);

  // Keep localBlock in sync with parent prop while preserving check_output
  useEffect(() => {
    setLocalBlock((prev) => ({
      ...block,
      check_output: block.check_output ?? prev.check_output,
    }));
  }, [block]);

  const isCommandBlock = localBlock.kind === 'command';

  const loadFunctions = useCallback(async (scriptPath: string): Promise<{ starts: string[]; stops: string[]; missingError: string | null }> => {
    if (isCommandBlock) {
      setStartFunctions([]);
      setStopFunctions([]);
      setFunctionsLoaded(true);
      return { starts: [], stops: [], missingError: null };
    }
    if (!scriptPath) {
      setStartFunctions([]);
      setStopFunctions([]);
      setFunctionsLoaded(true);
      return { starts: [], stops: [], missingError: 'Script path is empty.' };
    }
    try {
      let missingError: string | null = null;
      const [startsRaw, stopsRaw] = await Promise.all([
        api.detectStartFunctions(scriptPath).catch((err) => {
          const msg = err instanceof Error ? err.message : String(err);
          if (msg.toLowerCase().includes('not found on disk')) {
            missingError = msg;
          }
          return [] as string[];
        }),
        api.detectStopFunctions(scriptPath).catch(() => [] as string[]),
      ]);
      const starts = Array.isArray(startsRaw) ? startsRaw : [];
      const stops = Array.isArray(stopsRaw) ? stopsRaw : [];
      setStartFunctions(starts);
      setStopFunctions(stops);
      return { starts, stops, missingError };
    } catch (e) {
      console.error('Failed to detect functions', e);
      setStartFunctions([]);
      setStopFunctions([]);
      return { starts: [], stops: [], missingError: null };
    } finally {
      setFunctionsLoaded(true);
    }
  }, []);

  const handleCheck = useCallback(
    async (silent = false): Promise<{ result: BlockStatus; starts: string[] } | null> => {
      checkingRef.current = true;
      setChecking(true);
      if (!silent) {
        setCheckSpinKey((k) => k + 1);
      }
      try {
        const [result, { starts, stops, missingError }] = await Promise.all([
          api.checkBlock(block.id),
          loadFunctions(block.script_path),
        ]);
        if (!mountedRef.current) return null;
        lastCheckedAtRef.current = Date.now();
        setLocalBlock(result);
        onStatusUpdate?.(result);
        if (result.kind === 'command') {
          setBanner(null);
          if (!silent) {
            const cmdRun = result.status === 'Active' || result.status === 'Running';
            onNotify?.(`${result.name}: ${cmdRun ? 'Running' : 'Stopped'}`, cmdRun ? 'success' : 'info');
          }
        } else if (result.script_exists === false || missingError) {
          setBanner({
            type: 'error',
            message: missingError ?? `Script file not found on disk: "${block.script_path}". Click Edit to update the path.`,
          });
        } else if (result.check_output && result.check_output.toLowerCase().startsWith('error:')) {
          setBanner({ type: 'error', message: result.check_output });
        } else if (!silent) {
          const parsed = parseServiceStatus(result.check_output);
          const runCount = starts.filter((svc) => isRunningText(resolveServiceStatus(svc, parsed))).length;
          if (starts.length === 0) {
            setBanner({ type: 'warning', message: 'Check complete: No Start- functions detected in script.' });
          } else {
            const missingStops = starts.filter((svc) => !findMatchingStopFn(svc, stops));
            if (missingStops.length > 0) {
              setBanner({
                type: 'warning',
                message: `Check OK (${runCount}/${starts.length} running). Missing Stop- for: ${missingStops.join(', ')}.`,
              });
            } else {
              setBanner(null);
              onNotify?.(
                `${result.name}: ${runCount}/${starts.length} services running`,
                runCount > 0 ? 'success' : 'info',
              );
            }
          }
        }
        return { result, starts };
      } catch (e) {
        console.error('Check failed', e);
        if (!silent && mountedRef.current) {
          setBanner({ type: 'error', message: `Check failed: ${e instanceof Error ? e.message : String(e)}` });
        }
        return null;
      } finally {
        checkingRef.current = false;
        if (mountedRef.current) {
          setChecking(false);
        }
      }
    },
    [block.id, block.script_path, loadFunctions, onNotify, onStatusUpdate],
  );

  const scheduleSmartCheck = useCallback(
    (target: SmartCheckTarget) => {
      if (smartCheckTimerRef.current !== null) {
        window.clearTimeout(smartCheckTimerRef.current);
        smartCheckTimerRef.current = null;
      }
      const runId = ++smartCheckRunIdRef.current;
      const delays = [1500, 2000, 2500];

      const step = (attempt: number) => {
        if (!mountedRef.current || smartCheckRunIdRef.current !== runId || attempt >= delays.length) {
          return;
        }
        smartCheckTimerRef.current = window.setTimeout(async () => {
          if (!mountedRef.current || smartCheckRunIdRef.current !== runId) return;
          const checkRes = await handleCheck(true);
          if (!mountedRef.current || smartCheckRunIdRef.current !== runId) return;

          if (checkRes) {
            const { result, starts } = checkRes;
            const parsed = parseServiceStatus(result.check_output);
            let satisfied = false;
            if (target.kind === 'all-running') {
              satisfied =
                starts.length > 0
                  ? starts.every((s) => isRunningText(resolveServiceStatus(s, parsed)))
                  : result.status === 'Active' || result.status === 'Running';
            } else if (target.kind === 'all-stopped') {
              satisfied =
                starts.length > 0
                  ? starts.every((s) => !isRunningText(resolveServiceStatus(s, parsed)))
                  : result.status === 'Inactive' || result.status === 'Stopped';
            } else if (target.kind === 'svc-running') {
              satisfied = isRunningText(resolveServiceStatus(target.svc, parsed));
            } else if (target.kind === 'svc-stopped') {
              satisfied = !isRunningText(resolveServiceStatus(target.svc, parsed));
            }
            if (satisfied) return;
          }

          step(attempt + 1);
        }, delays[attempt]);
      };

      step(0);
    },
    [handleCheck],
  );

  // Detect functions and optionally check status when script_path changes
  useEffect(() => {
    setFunctionsLoaded(false);
    if (!isCommandBlock && block.script_exists === false) {
      setBanner({
        type: 'error',
        message: `Script file not found on disk: "${block.script_path}". Click Edit to update the path.`,
      });
    } else {
      setBanner(null);
    }
    loadFunctions(block.script_path);
    if (autoCheckOnLoad && !isFloatingClone) {
      api
        .checkBlock(block.id)
        .then((result) => {
          if (!mountedRef.current) return;
          lastCheckedAtRef.current = Date.now();
          setLocalBlock(result);
          onStatusUpdate?.(result);
          if (result.kind !== 'command' && result.script_exists === false) {
            setBanner({
              type: 'error',
              message: `Script file not found on disk: "${result.script_path}". Click Edit to update the path.`,
            });
          }
        })
        .catch((e) => console.error('Initial check failed', e));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [block.id, block.script_path, block.kind]);

  // Check status when user switches back to the AutoRun window (rate-limited to 30s, deferred so UI paints first)
  useEffect(() => {
    if (isFloatingClone) return;
    const FOCUS_COOLDOWN_MS = 30000;
    let focusTimer: number | null = null;

    const triggerFocusCheck = () => {
      if (checkingRef.current) return;
      if (Date.now() - lastCheckedAtRef.current < FOCUS_COOLDOWN_MS) return;
      if (focusTimer !== null) {
        window.clearTimeout(focusTimer);
      }
      focusTimer = window.setTimeout(() => {
        focusTimer = null;
        if (!mountedRef.current || checkingRef.current) return;
        if (Date.now() - lastCheckedAtRef.current < FOCUS_COOLDOWN_MS) return;
        lastCheckedAtRef.current = Date.now();
        api
          .checkBlock(block.id)
          .then((result) => {
            if (!mountedRef.current) return;
            lastCheckedAtRef.current = Date.now();
            setLocalBlock(result);
            onStatusUpdate?.(result);
          })
          .catch((e) => console.error('Focus check failed', e));
      }, 180);
    };

    window.addEventListener('focus', triggerFocusCheck);
    return () => {
      window.removeEventListener('focus', triggerFocusCheck);
      if (focusTimer !== null) {
        window.clearTimeout(focusTimer);
      }
    };
  }, [block.id, isFloatingClone, onStatusUpdate]);

  // Compute service statuses from check_output
  const serviceStatusMap = parseServiceStatus(localBlock.check_output);

  const getServiceStatus = (svc: string): string => resolveServiceStatus(svc, serviceStatusMap);

  const commandIsRunning =
    isCommandBlock && (localBlock.status === 'Active' || localBlock.status === 'Running');
  const runningCount = isCommandBlock
    ? commandIsRunning
      ? 1
      : 0
    : startFunctions.filter((svc) => isRunningText(getServiceStatus(svc))).length;
  const stoppedCount = isCommandBlock ? (commandIsRunning ? 0 : 1) : startFunctions.length - runningCount;
  const anyRunning =
    runningCount > 0 ||
    localBlock.status === 'Running' ||
    localBlock.status === 'Active' ||
    localBlock.status === 'SemiActive';

  const isScriptMissing = !isCommandBlock && localBlock.script_exists === false;
  const derivedStatus: 'ACTIVE' | 'SEMIACTIVE' | 'INACTIVE' | 'FAILED' = (() => {
    if (isScriptMissing || localBlock.status === 'Failed') return 'FAILED';
    if (isCommandBlock) {
      return commandIsRunning ? 'ACTIVE' : 'INACTIVE';
    }
    if (startFunctions.length > 0) {
      if (runningCount === startFunctions.length) return 'ACTIVE';
      if (runningCount > 0) return 'SEMIACTIVE';
      return 'INACTIVE';
    }
    if (localBlock.status === 'Active' || localBlock.status === 'Running') return 'ACTIVE';
    if (localBlock.status === 'SemiActive' || localBlock.status === 'Starting') return 'SEMIACTIVE';
    return 'INACTIVE';
  })();

  const statusClass = derivedStatus.toLowerCase();

  // Report live summary metrics up to Dashboard/Topbar
  useEffect(() => {
    if (!functionsLoaded || isFloatingClone) return;
    onMetaUpdate?.(block.id, {
      runningCount,
      stoppedCount,
      serviceCount: isCommandBlock ? 1 : startFunctions.length,
      hasWarning: isScriptMissing || (!isCommandBlock && startFunctions.length === 0) || banner?.type === 'error' || derivedStatus === 'FAILED',
      serviceNames: isCommandBlock ? [localBlock.command ?? 'Command'] : startFunctions,
    });
  }, [block.id, banner?.type, derivedStatus, functionsLoaded, isCommandBlock, isFloatingClone, isScriptMissing, localBlock.command, onMetaUpdate, runningCount, startFunctions, stoppedCount]);

  // Reposition floating stop dropdown so it never clips inside overflow:hidden card
  const positionDropdown = useCallback(() => {
    const anchor = caretRef.current;
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    const menuWidth = 200;
    const estHeight = Math.min(240, 56 + Math.max(1, stopFunctions.length) * 34);
    let top = rect.bottom + 6;
    if (top + estHeight > window.innerHeight - 10) {
      top = Math.max(10, rect.top - estHeight - 6);
    }
    let left = rect.right - menuWidth;
    if (left < 10) left = 10;
    if (left + menuWidth > window.innerWidth - 10) {
      left = window.innerWidth - menuWidth - 10;
    }
    setMenuPos({ top, left });
  }, [stopFunctions.length]);

  useEffect(() => {
    if (!stopDropdownOpen) return;
    positionDropdown();
    const close = () => setStopDropdownOpen(false);
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(target) &&
        caretRef.current &&
        !caretRef.current.contains(target)
      ) {
        close();
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    window.addEventListener('resize', close);
    window.addEventListener('scroll', close, true);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [positionDropdown, stopDropdownOpen]);

  const handleRunLocal = async () => {
    setStopDropdownOpen(false);
    if (!isCommandBlock && startFunctions.length === 0) {
      setBanner({
        type: 'warning',
        message: 'Cannot run block: No Start-* functions were found in this .ps1 script.',
      });
      return;
    }
    setBanner(null);
    setRunning(true);
    try {
      await api.runBlock(block.id);
      onNotify?.(`Started ${localBlock.name}`, 'success');
      scheduleSmartCheck({ kind: 'all-running' });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setBanner({ type: 'error', message: `Run failed: ${msg}` });
    } finally {
      setRunning(false);
    }
  };

  const handleStopAll = async () => {
    setStopDropdownOpen(false);
    if (!isCommandBlock && startFunctions.length === 0 && stopFunctions.length === 0) {
      setBanner({ type: 'warning', message: 'No services available to stop.' });
      return;
    }
    setBanner(null);
    setStopping(true);
    try {
      await api.stopBlock(block.id);
      onNotify?.(`Stopped ${localBlock.name}`, 'info');
      scheduleSmartCheck({ kind: 'all-stopped' });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setBanner({ type: 'error', message: `Stop all failed: ${msg}` });
    } finally {
      setStopping(false);
    }
  };

  const handleRunService = async (svc: string) => {
    setBanner(null);
    setStartingService(svc);
    try {
      await api.runFunction(block.script_path, svc);
      onNotify?.(`Started ${svc}`, 'success');
      scheduleSmartCheck({ kind: 'svc-running', svc });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setBanner({ type: 'error', message: `Start-${svc} failed: ${msg}` });
    } finally {
      setStartingService(null);
    }
  };

  const handleStopService = async (svc: string) => {
    const matchedStopFn = findMatchingStopFn(svc, stopFunctions);
    if (!matchedStopFn) {
      setBanner({
        type: 'warning',
        message: `Stop-${svc} is missing in the script. Unable to stop automatically.`,
      });
      return;
    }
    setBanner(null);
    setStoppingService(svc);
    try {
      await api.stopFunction(block.script_path, matchedStopFn);
      onNotify?.(`Stopped ${svc}`, 'info');
      scheduleSmartCheck({ kind: 'svc-stopped', svc });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setBanner({ type: 'error', message: `${matchedStopFn} failed: ${msg}` });
    } finally {
      setStoppingService(null);
    }
  };

  const handleStopFunction = async (fnName: string) => {
    setStopDropdownOpen(false);
    setBanner(null);
    setStopping(true);
    try {
      await api.stopFunction(block.script_path, fnName);
      onNotify?.(`Invoked ${fnName}`, 'info');
      const matchedSvc = startFunctions.find((s) => findMatchingStopFn(s, [fnName]) === fnName);
      scheduleSmartCheck(matchedSvc ? { kind: 'svc-stopped', svc: matchedSvc } : { kind: 'all-stopped' });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setBanner({ type: 'error', message: `${fnName} failed: ${msg}` });
    } finally {
      setStopping(false);
    }
  };

  const hasServices = isCommandBlock || startFunctions.length > 0;
  const menuItems = isCommandBlock
    ? []
    : stopFunctions.length > 0
      ? stopFunctions
      : startFunctions.map((s) => `Stop-${s}`);

  return (
    <article
      ref={cardRef}
      className={`block-card${isDragging ? ' is-dragging' : ''}${isDragOver ? ' is-drag-over' : ''}`}
      onMouseDown={onMouseDown}
      data-block-id={block.id}
    >
      <span className="dragging-badge">DRAGGING</span>

      {/* Pinned Card Header */}
      <div className="card-header">
        <div className="card-title-group">
          <span className="drag-handle" title="Drag to reorder">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
              <circle cx="9" cy="6" r="1.7" />
              <circle cx="15" cy="6" r="1.7" />
              <circle cx="9" cy="12" r="1.7" />
              <circle cx="15" cy="12" r="1.7" />
              <circle cx="9" cy="18" r="1.7" />
              <circle cx="15" cy="18" r="1.7" />
            </svg>
          </span>
          <button
            type="button"
            className="card-title-btn"
            onClick={() => onInspect(localBlock)}
            title="Open script details & live logs"
          >
            <span className="card-title-text">{localBlock.name}</span>
            <svg
              className="card-title-chevron"
              width="12"
              height="12"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.3"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <polyline points="9 18 15 12 9 6" />
            </svg>
          </button>
          {onEdit && (
            /* From Uiverse.io by aaronross1 - https://uiverse.io/aaronross1/kind-bobcat-81 | MIT License, Copyright (c) aaronross1 */
            <button
              type="button"
              className="uiverse-edit-btn"
              onClick={(e) => {
                e.stopPropagation();
                onEdit(localBlock);
              }}
              title="Edit block"
              aria-label={`Edit ${localBlock.name}`}
            >
              <svg className="uiverse-edit-svgIcon" viewBox="0 0 512 512" aria-hidden="true">
                <path d="M410.3 231l11.3-11.3-33.9-33.9-62.1-62.1L291.7 89.8l-11.3 11.3-22.6 22.6L58.6 322.9c-10.4 10.4-18 23.3-22.2 37.4L1 480.7c-2.5 8.4-.2 17.5 6.1 23.7s15.3 8.5 23.7 6.1l120.3-35.4c14.1-4.2 27-11.8 37.4-22.2L387.7 253.7 410.3 231zM160 399.4l-9.1 22.7c-4 3.1-8.5 5.4-13.3 6.9L59.4 452l23-78.1c1.4-4.9 3.8-9.4 6.9-13.3l22.7-9.1v32c0 8.8 7.2 16 16 16h32zM362.7 18.7L348.3 33.2 325.7 55.8 314.3 67.1l33.9 33.9 62.1 62.1 33.9 33.9 11.3-11.3 22.6-22.6 14.5-14.5c25-25 25-65.5 0-90.5L453.3 18.7c-25-25-65.5-25-90.5 0zm-47.4 168l-144 144c-6.2 6.2-16.4 6.2-22.6 0s-6.2-16.4 0-22.6l144-144c6.2-6.2 16.4-6.2 22.6 0s6.2 16.4 0 22.6z" />
              </svg>
            </button>
          )}
          {/* From Uiverse.io by aaronross1 - https://uiverse.io/aaronross1/swift-seahorse-12 | MIT License, Copyright (c) aaronross1 */}
          <button
            type="button"
            className="uiverse-delete-btn"
            onClick={(e) => {
              e.stopPropagation();
              onDelete(localBlock.id);
            }}
            title="Remove block"
            aria-label={`Remove ${localBlock.name}`}
          >
            <svg className="uiverse-delete-svgIcon" viewBox="0 0 448 512" aria-hidden="true">
              <path d="M135.2 17.7L128 32H32C14.3 32 0 46.3 0 64S14.3 96 32 96H416c17.7 0 32-14.3 32-32s-14.3-32-32-32H320l-7.2-14.3C307.4 6.8 296.3 0 284.2 0H163.8c-12.1 0-23.2 6.8-28.6 17.7zM416 128H32L53.2 467c1.6 25.3 22.6 45 47.9 45H346.9c25.3 0 46.3-19.7 47.9-45L416 128z" />
            </svg>
          </button>
        </div>
        <span className={`status-pill ${statusClass}`}>
          <span className="dot" />
          {derivedStatus}
        </span>
      </div>

      {/* Optional Inline Banner */}
      {banner && (
        <div className={`inline-banner ${banner.type}`}>
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            style={{ flexShrink: 0, marginTop: '1px' }}
          >
            <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
            <line x1="12" y1="9" x2="12" y2="13" />
            <line x1="12" y1="17" x2="12.01" y2="17" />
          </svg>
          <div className="inline-banner-text">{banner.message}</div>
          <button
            type="button"
            className="inline-banner-close"
            onClick={() => setBanner(null)}
            aria-label="Dismiss"
          >
            &times;
          </button>
        </div>
      )}

      {/* Scrollable Middle Service List */}
      <div className="services-list">
        {isCommandBlock ? (
          <div className="service-row">
            <div className="service-left">
              <span className={`svc-dot ${commandIsRunning ? 'running' : 'stopped'}`} />
              <span className="svc-name mono" title={localBlock.command ?? ''}>
                {localBlock.command || 'Command'}
              </span>
            </div>
            <div className="service-right">
              <label className="svc-switch" title={`${commandIsRunning ? 'Stop' : 'Run'} ${localBlock.name}`}>
                <input
                  type="checkbox"
                  checked={commandIsRunning}
                  disabled={running || stopping}
                  onChange={() => {
                    if (commandIsRunning) handleStopAll();
                    else handleRunLocal();
                  }}
                  aria-label={`Toggle ${localBlock.name}`}
                />
                <span className="svc-slider">
                  <span className="svc-title">{commandIsRunning ? 'Stop' : 'Run'}</span>
                  <span className="svc-ball">
                    <span className="svc-icon">
                      {commandIsRunning ? (
                        <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                          <rect x="6" y="6" width="12" height="12" rx="2" />
                        </svg>
                      ) : (
                        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" aria-hidden="true">
                          <path d="M8 18V6l8 6-8 6Z" />
                        </svg>
                      )}
                    </span>
                  </span>
                </span>
              </label>
              <span className={`svc-state-label ${commandIsRunning ? 'running' : 'stopped'}`}>
                {commandIsRunning ? 'Running' : 'Stopped'}
              </span>
            </div>
          </div>
        ) : !hasServices ? (
          <div className={`service-empty${isScriptMissing ? ' error' : ''}`}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ flexShrink: 0 }}>
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="8" x2="12" y2="12" />
              <line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
            <span>
              {isScriptMissing
                ? 'Script file missing on disk — click Edit to fix path'
                : functionsLoaded
                  ? 'No Start functions found in script'
                  : 'Scanning script functions…'}
            </span>
          </div>
        ) : (
          startFunctions.map((svc) => {
            const svcStatusText = getServiceStatus(svc);
            const isRun = isRunningText(svcStatusText);
            const hasStopFn = findMatchingStopFn(svc, stopFunctions) !== null;
            const isBusy = startingService === svc || stoppingService === svc || running || stopping;
            const displayState = isRun ? 'Running' : svcStatusText === 'Stopped' ? 'Stopped' : svcStatusText;

            return (
              <div key={svc} className="service-row">
                <div className="service-left">
                  <span className={`svc-dot ${isRun ? 'running' : 'stopped'}`} />
                  <span className="svc-name" title={svc}>{svc}</span>
                  {functionsLoaded && !hasStopFn && (
                    <span className="svc-warn-tag" title={`Missing Stop-${svc} function`}>
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                        <line x1="12" y1="9" x2="12" y2="13" />
                        <line x1="12" y1="17" x2="12.01" y2="17" />
                      </svg>
                    </span>
                  )}
                </div>
                <div className="service-right">
                  <label className="svc-switch" title={`${isRun ? 'Stop' : 'Run'} ${svc}`}>
                    <input
                      type="checkbox"
                      checked={isRun}
                      disabled={isBusy}
                      onChange={() => {
                        if (isRun) handleStopService(svc);
                        else handleRunService(svc);
                      }}
                      aria-label={`Toggle ${svc}`}
                    />
                    <span className="svc-slider">
                      <span className="svc-title">{isRun ? 'Stop' : 'Run'}</span>
                      <span className="svc-ball">
                        <span className="svc-icon">
                          {isRun ? (
                            <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                              <rect x="6" y="6" width="12" height="12" rx="2" />
                            </svg>
                          ) : (
                            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" aria-hidden="true">
                              <path d="M8 18V6l8 6-8 6Z" />
                            </svg>
                          )}
                        </span>
                      </span>
                    </span>
                  </label>
                  <span className={`svc-state-label ${isRun ? 'running' : 'stopped'}`}>{displayState}</span>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Pinned Footer Action Bar */}
      <div className="card-footer">
        <button
          type="button"
          className="btn btn-primary"
          onClick={handleRunLocal}
          disabled={running || isScriptMissing}
          title={
            isScriptMissing
              ? 'Script file not found on disk'
              : !hasServices
                ? 'No Start functions found'
                : 'Run all start functions'
          }
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinejoin="round">
            <polygon points="6 4 20 12 6 20 6 4" />
          </svg>
          <span>{running ? 'Starting…' : 'Run'}</span>
        </button>

        <div className="split-wrap">
          <button
            type="button"
            className="btn split-main"
            onClick={handleStopAll}
            disabled={stopping || (!hasServices && stopFunctions.length === 0) || !anyRunning}
          >
            <span>{stopping ? 'Stopping…' : 'Stop'}</span>
          </button>
          <button
            ref={caretRef}
            type="button"
            className="btn split-caret"
            onClick={(e) => {
              e.stopPropagation();
              setStopDropdownOpen((prev) => !prev);
            }}
            disabled={!hasServices && stopFunctions.length === 0}
            aria-label="Stop options"
          >
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </button>
        </div>

        <button
          type="button"
          className="btn"
          onClick={() => handleCheck(false)}
          disabled={checking}
        >
          <svg
            key={checkSpinKey}
            className={`check-ico${checking ? ' spin-loop' : checkSpinKey > 0 ? ' spin-once' : ''}`}
            width="13"
            height="13"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path d="M21 12a9 9 0 1 1-2.64-6.36" />
            <polyline points="21 3 21 9 15 9" />
          </svg>
          <span>{checking ? 'Check…' : 'Check'}</span>
        </button>
      </div>

      {/* Floating Portal Dropdown (never clipped by card overflow: hidden) */}
      {stopDropdownOpen &&
        createPortal(
          <div
            ref={dropdownRef}
            className="floating-dropdown open"
            role="menu"
            aria-label="Stop options"
            style={{ top: `${menuPos.top}px`, left: `${menuPos.left}px` }}
          >
            <button
              type="button"
              className="dropdown-item danger"
              onClick={handleStopAll}
              disabled={stopping}
            >
              Stop All
            </button>
            <div className="dropdown-divider" />
            {menuItems.length > 0 ? (
              menuItems.map((fn) => {
                const svcMatch = startFunctions.find((s) => findMatchingStopFn(s, [fn]) === fn);
                const dotRunning = svcMatch ? isRunningText(getServiceStatus(svcMatch)) : false;
                const realStopFn = stopFunctions.includes(fn);
                return (
                  <button
                    key={fn}
                    type="button"
                    className="dropdown-item"
                    disabled={stopping}
                    onClick={() => {
                      if (realStopFn) {
                        handleStopFunction(fn);
                      } else {
                        setStopDropdownOpen(false);
                        setBanner({
                          type: 'warning',
                          message: `${fn} function is missing in ${block.script_path}.`,
                        });
                      }
                    }}
                  >
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{fn}</span>
                    <span
                      style={{
                        width: '6px',
                        height: '6px',
                        borderRadius: '50%',
                        background: dotRunning ? '#10b981' : '#64748b',
                        flexShrink: 0,
                      }}
                    />
                  </button>
                );
              })
            ) : (
              <div style={{ padding: '8px 10px', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                No stop functions parsed
              </div>
            )}
          </div>,
          document.body,
        )}
    </article>
  );
}
