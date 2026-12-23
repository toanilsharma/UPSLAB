import React, { useEffect, useRef } from 'react';
import { Procedure, SimulationState } from '../types';

interface ProcedurePanelProps {
  procedure: Procedure | null;
  currentStepIndex: number;
  state: SimulationState;
  onNextStep: () => void;
  onSelectProcedure: (procId: string) => void;
  completed: boolean;
  failedReason: string | null;
  mistakeCount: number;
  examMode?: boolean;
  onToggleExamMode?: () => void;
}

export const ProcedurePanel: React.FC<ProcedurePanelProps> = ({
  procedure, currentStepIndex, state, onNextStep, onSelectProcedure, completed, failedReason, mistakeCount, examMode = false, onToggleExamMode
}) => {
  const activeStepRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (activeStepRef.current) {
      activeStepRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [currentStepIndex]);

  if (!procedure) {
    return (
      <div className="procedure-panel h-full p-3 pl-4 flex flex-col gap-1.5 overflow-y-auto">
        <h2 className="text-sm font-black uppercase tracking-wider text-slate-200 mb-0.5">Standard Operating Procedures</h2>
        <button onClick={() => onSelectProcedure('maint_bypass')} className="bg-amber-950/50 hover:bg-amber-900/60 py-1.5 px-2.5 rounded text-left border border-amber-500/40 border-l-4 border-l-amber-400 transition-colors">
          <div className="flex items-center justify-between gap-1.5">
            <span className="font-bold text-xs text-white leading-tight">SOP-01: Maint. Bypass Transfer</span>
            <span className="text-[8.5px] font-black px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 shrink-0">ISOLATE</span>
          </div>
          <div className="text-[10px] text-slate-300 leading-tight mt-0.5">Normal -&gt; Maintenance (UPS Isolation)</div>
        </button>
        <button onClick={() => onSelectProcedure('return_bypass')} className="bg-emerald-950/50 hover:bg-emerald-900/60 py-1.5 px-2.5 rounded text-left border border-emerald-500/40 border-l-4 border-l-emerald-400 transition-colors">
          <div className="flex items-center justify-between gap-1.5">
            <span className="font-bold text-xs text-white leading-tight">SOP-02: Return from Bypass</span>
            <span className="text-[8.5px] font-black px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 shrink-0">RESTORE</span>
          </div>
          <div className="text-[10px] text-slate-300 leading-tight mt-0.5">Maintenance -&gt; Normal (Make-Before-Break)</div>
        </button>
        <button onClick={() => onSelectProcedure('black_start')} className="bg-cyan-950/50 hover:bg-cyan-900/60 py-1.5 px-2.5 rounded text-left border border-cyan-500/40 border-l-4 border-l-cyan-400 transition-colors">
          <div className="flex items-center justify-between gap-1.5">
            <span className="font-bold text-xs text-white leading-tight">SOP-03: Black Start</span>
            <span className="text-[8.5px] font-black px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 shrink-0">START</span>
          </div>
          <div className="text-[10px] text-slate-300 leading-tight mt-0.5">Dead Bus Recovery via Battery</div>
        </button>
        <button onClick={() => onSelectProcedure('cold_start')} className="bg-cyan-950/50 hover:bg-cyan-900/60 py-1.5 px-2.5 rounded text-left border border-cyan-500/40 border-l-4 border-l-cyan-400 transition-colors">
          <div className="flex items-center justify-between gap-1.5">
            <span className="font-bold text-xs text-white leading-tight">SOP-04: Cold Start</span>
            <span className="text-[8.5px] font-black px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 shrink-0">START</span>
          </div>
          <div className="text-[10px] text-slate-300 leading-tight mt-0.5">Energize from Total Shutdown</div>
        </button>
        <button onClick={() => onSelectProcedure('emergency')} className="bg-rose-950/55 hover:bg-rose-900/65 py-1.5 px-2.5 rounded text-left border border-rose-500/50 border-l-4 border-l-rose-400 transition-colors">
          <div className="flex items-center justify-between gap-1.5">
            <span className="font-bold text-xs text-white leading-tight">SOP-05: EMERGENCY ISOLATION</span>
            <span className="text-[8.5px] font-black px-1.5 py-0.5 rounded bg-rose-500/25 text-rose-300 shrink-0">EMERG</span>
          </div>
          <div className="text-[10px] text-slate-300 leading-tight mt-0.5">Fire / Overload Response</div>
        </button>
        <button onClick={() => onSelectProcedure('failure_recovery')} className="bg-rose-950/45 hover:bg-rose-900/60 py-1.5 px-2.5 rounded text-left border border-rose-500/40 border-l-4 border-l-rose-400 transition-colors">
          <div className="flex items-center justify-between gap-1.5">
            <span className="font-bold text-xs text-white leading-tight">SOP-06: RECTIFIER FAULT</span>
            <span className="text-[8.5px] font-black px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 shrink-0">DRILL</span>
          </div>
          <div className="text-[10px] text-slate-300 leading-tight mt-0.5">Live Failure Recovery Drill</div>
        </button>
        <div className="mt-1 p-2.5 bg-yellow-900/20 border border-yellow-700/50 rounded text-[11px] text-yellow-200 leading-snug">
          WARNING: Select a procedure to begin training. Deviations from SOP may result in simulated equipment damage or load loss.
        </div>
      </div>
    );
  }

  const currentStep = procedure.steps[currentStepIndex];
  const isStepValid = currentStep ? currentStep.validationFn(state) : false;

  return (
    <div className="procedure-panel h-full flex flex-col h-full bg-slate-800/50">
      <div className="p-4 bg-slate-800 border-b border-slate-700">
        <div className="flex justify-between items-center mb-2">
          <h2 className="font-bold text-blue-400">{procedure.id.toUpperCase()}</h2>
          <div className="flex items-center gap-2">
            {onToggleExamMode && (
              <button
                onClick={onToggleExamMode}
                className={`text-[10px] font-bold px-2 py-0.5 rounded border transition-colors ${examMode ? 'bg-purple-900/70 border-purple-400 text-purple-200' : 'bg-cyan-900/50 border-cyan-500/50 text-cyan-300'}`}
                title="Guided Mode shows hints & target highlights; Exam Mode hides all hints"
              >
                {examMode ? '🎓 EXAM' : '💡 GUIDED'}
              </button>
            )}
            <button onClick={() => onSelectProcedure('')} className="text-xs text-slate-400 hover:text-white underline">EXIT</button>
          </div>
        </div>
        <div className="flex justify-between items-start">
          <p className="text-sm text-slate-300 w-3/4">{procedure.description}</p>
          <div className={`text-xs font-bold px-2 py-1 rounded ${mistakeCount > 0 ? 'bg-red-900 text-red-200' : 'bg-green-900 text-green-200'}`}>
            ERRORS: {mistakeCount}
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {procedure.steps.map((step, idx) => {
          const isCurrent = idx === currentStepIndex;
          const isDone = idx < currentStepIndex;

          return (
            <div
              key={step.id}
              ref={isCurrent ? activeStepRef : null}
              className={`p-3 rounded border ${isCurrent ? 'bg-blue-900/30 border-blue-500 ring-1 ring-blue-500' : isDone ? 'bg-slate-800 border-slate-700 opacity-60' : 'bg-slate-800/30 border-slate-700 opacity-40'}`}
            >
              <div className="flex items-center gap-2 mb-1">
                <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${isDone ? 'bg-green-500 text-black' : isCurrent ? 'bg-blue-500 text-white' : 'bg-slate-600 text-slate-400'}`}>
                  {isDone ? '✓' : step.id}
                </div>
                <span className={`text-sm font-semibold ${isCurrent ? 'text-white' : 'text-slate-400'}`}>Step {step.id}</span>
              </div>
              <p className="text-sm text-slate-300 ml-8">{step.description}</p>
              {isCurrent && step.hint && !examMode && (
                <div className="mt-2 ml-8 text-xs text-blue-300 italic">Hint: {step.hint}</div>
              )}
            </div>
          );
        })}

        {completed && (
          <div className="p-4 bg-green-900/50 border border-green-500 rounded text-center">
            <h3 className="text-lg font-bold text-green-400">PROCEDURE COMPLETE</h3>
            <p className="text-sm text-green-200">System is stable in desired configuration.</p>
            <div className="mt-2 text-xs font-mono text-slate-300">Mode: <span className="font-bold text-white">{examMode ? 'EXAM CERTIFICATION' : 'GUIDED TRAINING'}</span></div>
            <div className="mt-1 text-sm">
              Grade: <span className={mistakeCount === 0 ? 'text-green-300 font-bold' : mistakeCount <= 2 ? 'text-yellow-300 font-bold' : 'text-red-300 font-bold'}>
                {mistakeCount === 0 ? 'GRADE A (PERFECT)' : mistakeCount <= 2 ? `GRADE B (${mistakeCount} ERRORS)` : `NEEDS REVIEW (${mistakeCount} ERRORS)`}
              </span>
            </div>
            <div className="mt-3 flex gap-2 justify-center">
              <button
                onClick={() => {
                  const report = {
                    simulator: 'SafeOps UPS Single',
                    procedureId: procedure.id,
                    procedureName: procedure.name,
                    mode: examMode ? 'EXAM CERTIFICATION' : 'GUIDED TRAINING',
                    grade: mistakeCount === 0 ? 'GRADE A (PERFECT)' : mistakeCount <= 2 ? 'GRADE B' : 'NEEDS REVIEW',
                    errors: mistakeCount,
                    completedAt: new Date().toISOString(),
                  };
                  const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `SafeOps-SOP-${procedure.id}.json`;
                  a.click();
                  URL.revokeObjectURL(url);
                }}
                className="bg-cyan-700 px-3 py-1.5 rounded hover:bg-cyan-600 text-xs font-bold"
              >
                ⬇ EXPORT REPORT
              </button>
              <button onClick={() => onSelectProcedure('')} className="bg-green-700 px-4 py-1.5 rounded hover:bg-green-600 text-xs font-bold">Return to Menu</button>
            </div>
          </div>
        )}

        {failedReason && (
          <div className="p-4 bg-red-900/50 border border-red-500 rounded text-center animate-pulse">
            <h3 className="text-lg font-bold text-red-400">PROCEDURE FAILED</h3>
            <p className="text-sm text-red-200">{failedReason}</p>
            <button onClick={() => window.location.reload()} className="mt-2 bg-red-700 px-4 py-1 rounded hover:bg-red-600 text-sm font-bold">RESET SIMULATOR</button>
          </div>
        )}
      </div>

      <div className="p-4 border-t border-slate-700 bg-slate-900">
        <button
          disabled={!isStepValid || completed || !!failedReason}
          onClick={onNextStep}
          className={`w-full py-3 rounded font-bold transition-all ${isStepValid ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg shadow-emerald-500/30 animate-pulse' : 'bg-slate-700 text-slate-500 cursor-not-allowed'}`}
        >
          {isStepValid ? '✓ STEP VALIDATED — CLICK NEXT' : 'AWAITING ACTION...'}
        </button>
      </div>
    </div>
  );
};