
import React, { useEffect, useRef } from 'react';
import { ParallelProcedure, ParallelSimulationState } from '../parallel_types';

interface ProcedurePanelProps {
    procedure: ParallelProcedure | null;
    currentStepIndex: number;
    state: ParallelSimulationState;
    onNextStep: () => void;
    onSelectProcedure: (procId: string) => void;
    completed: boolean;
    failedReason: string | null;
    mistakeCount: number;
    examMode?: boolean;
    onToggleExamMode?: () => void;
}

export const ParallelProcedurePanel: React.FC<ProcedurePanelProps> = ({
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
            <div className="h-full p-3 pl-4 flex flex-col gap-1.5 overflow-y-auto">
                <h2 className="text-sm font-black uppercase tracking-wider text-slate-200 mb-0.5">Parallel SOPs</h2>

                <button onClick={() => onSelectProcedure('sys_maint_bypass')} className="bg-amber-950/50 hover:bg-amber-900/60 py-1.5 px-2.5 rounded text-left border border-amber-500/40 border-l-4 border-l-amber-400 transition-colors">
                    <div className="flex items-center justify-between gap-1.5">
                        <span className="font-bold text-xs text-white leading-tight">SOP-01: Maint. Bypass Transfer</span>
                        <span className="text-[8.5px] font-black px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 shrink-0">ISOLATE</span>
                    </div>
                    <div className="text-[10px] text-slate-300 leading-tight mt-0.5">Normal → Maintenance (UPS Isolation)</div>
                </button>

                <button onClick={() => onSelectProcedure('system_return_bypass')} className="bg-emerald-950/50 hover:bg-emerald-900/60 py-1.5 px-2.5 rounded text-left border border-emerald-500/40 border-l-4 border-l-emerald-400 transition-colors">
                    <div className="flex items-center justify-between gap-1.5">
                        <span className="font-bold text-xs text-white leading-tight">SOP-02: Return from Bypass</span>
                        <span className="text-[8.5px] font-black px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 shrink-0">RESTORE</span>
                    </div>
                    <div className="text-[10px] text-slate-300 leading-tight mt-0.5">Maintenance → Normal Operation</div>
                </button>

                <button onClick={() => onSelectProcedure('module_iso')} className="bg-amber-950/50 hover:bg-amber-900/60 py-1.5 px-2.5 rounded text-left border border-amber-500/40 border-l-4 border-l-amber-400 transition-colors">
                    <div className="flex items-center justify-between gap-1.5">
                        <span className="font-bold text-xs text-white leading-tight">SOP-03: Module Isolation</span>
                        <span className="text-[8.5px] font-black px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 shrink-0">ISOLATE</span>
                    </div>
                    <div className="text-[10px] text-slate-300 leading-tight mt-0.5">Isolate Module 1, Maintain Module 2</div>
                </button>

                <button onClick={() => onSelectProcedure('module1_pm')} className="bg-amber-950/50 hover:bg-amber-900/60 py-1.5 px-2.5 rounded text-left border border-amber-500/40 border-l-4 border-l-amber-400 transition-colors">
                    <div className="flex items-center justify-between gap-1.5">
                        <span className="font-bold text-xs text-white leading-tight">SOP-04: M1 Preventive Maint</span>
                        <span className="text-[8.5px] font-black px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 shrink-0">MAINT</span>
                    </div>
                    <div className="text-[10px] text-slate-300 leading-tight mt-0.5">Full Isolation & Safe Discharge</div>
                </button>

                <button onClick={() => onSelectProcedure('module1_restore')} className="bg-emerald-950/50 hover:bg-emerald-900/60 py-1.5 px-2.5 rounded text-left border border-emerald-500/40 border-l-4 border-l-emerald-400 transition-colors">
                    <div className="flex items-center justify-between gap-1.5">
                        <span className="font-bold text-xs text-white leading-tight">SOP-05: M1 Restoration</span>
                        <span className="text-[8.5px] font-black px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 shrink-0">RESTORE</span>
                    </div>
                    <div className="text-[10px] text-slate-300 leading-tight mt-0.5">Return to Service (Sync & Parallel)</div>
                </button>

                <button onClick={() => onSelectProcedure('utility_fail_test')} className="bg-rose-950/45 hover:bg-rose-900/60 py-1.5 px-2.5 rounded text-left border border-rose-500/40 border-l-4 border-l-rose-400 transition-colors">
                    <div className="flex items-center justify-between gap-1.5">
                        <span className="font-bold text-xs text-white leading-tight">SOP-06: Simulation of Mains Failure</span>
                        <span className="text-[8.5px] font-black px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 shrink-0">DRILL</span>
                    </div>
                    <div className="text-[10px] text-slate-300 leading-tight mt-0.5">Battery Backup Verification</div>
                </button>

                <div className="mt-1 p-2.5 bg-yellow-900/20 border border-yellow-700/50 rounded text-[11px] text-yellow-200 leading-snug">
                    ⚠️ <strong>WARNING:</strong> Parallel Switching requires strict synchronization. Ensure Phase Angle &lt; 5° before closing output breakers.
                </div>
            </div>
        );
    }

    const currentStep = procedure.steps[currentStepIndex];
    const isStepValid = currentStep ? currentStep.validationFn(state) : false;

    return (
        <div className="h-full flex flex-col bg-slate-800/50">
            <div className="p-4 bg-slate-800 border-b border-slate-700 shadow-md z-10">
                <div className="flex justify-between items-center mb-2">
                    <h2 className="font-bold text-blue-400 text-lg tracking-tight">{procedure.id.toUpperCase()}</h2>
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
                        <button onClick={() => onSelectProcedure('')} className="text-xs text-slate-400 hover:text-white underline font-bold tracking-wider">EXIT</button>
                    </div>
                </div>
                <div className="flex justify-between items-start gap-2">
                    <p className="text-sm text-slate-300 leading-snug">{procedure.description}</p>
                    <div className={`text-xs font-bold px-2 py-1 rounded whitespace-nowrap ${mistakeCount > 0 ? 'bg-red-900 text-red-200' : 'bg-green-900 text-green-200'}`}>
                        ERRORS: {mistakeCount}
                    </div>
                </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3 custom-scrollbar">
                {procedure.steps.map((step, idx) => {
                    const isCurrent = idx === currentStepIndex;
                    const isDone = idx < currentStepIndex;

                    return (
                        <div
                            key={step.id}
                            ref={isCurrent ? activeStepRef : null}
                            className={`p-3 rounded border transition-all duration-300 ${isCurrent ? 'bg-blue-900/20 border-blue-500/50 shadow-[0_0_15px_rgba(59,130,246,0.15)] ring-1 ring-blue-500/30' : isDone ? 'bg-slate-800/50 border-slate-700 opacity-60' : 'bg-slate-800/20 border-slate-700/50 opacity-40'}`}
                        >
                            <div className="flex items-center gap-3 mb-1">
                                <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0 shadow-sm ${isDone ? 'bg-green-500 text-black' : isCurrent ? 'bg-blue-500 text-white' : 'bg-slate-700 text-slate-400 border border-slate-600'}`}>
                                    {isDone ? '✓' : step.id}
                                </div>
                                <span className={`text-sm font-bold ${isCurrent ? 'text-white' : 'text-slate-400'}`}>Step {step.id}</span>
                            </div>
                            <p className="text-sm text-slate-300 ml-9 leading-relaxed">{step.description}</p>
                            {isCurrent && step.hint && !examMode && (
                                <div className="mt-2 ml-9 text-xs text-blue-300 italic border-l-2 border-blue-500/30 pl-2">
                                    Hint: {step.hint}
                                </div>
                            )}
                        </div>
                    );
                })}

                {completed && (
                    <div className="p-6 bg-green-900/30 border border-green-500/50 rounded-lg text-center shadow-lg transform transition-all animate-fade-in-up">
                        <div className="text-4xl mb-2">🎉</div>
                        <h3 className="text-lg font-black text-green-400 uppercase tracking-widest mb-1">Procedure Complete</h3>
                        <p className="text-sm text-green-200 mb-4">System stabilized in target configuration.</p>
                        
                        <div className="inline-block px-4 py-2 bg-black/30 rounded mb-4">
                            <div className="text-[10px] text-slate-400 font-mono mb-1">{examMode ? 'EXAM CERTIFICATION' : 'GUIDED TRAINING'}</div>
                            <span className="text-xs text-slate-400 uppercase tracking-widest mr-2">Grade</span>
                            <span className={`font-mono font-bold ${mistakeCount === 0 ? 'text-green-400' : mistakeCount <= 2 ? 'text-yellow-400' : 'text-red-400'}`}>
                                {mistakeCount === 0 ? 'GRADE A (PERFECT)' : mistakeCount <= 2 ? `GRADE B (${mistakeCount} ERRORS)` : `NEEDS REVIEW (${mistakeCount} ERRORS)`}
                            </span>
                        </div>
                        
                        <div className="flex gap-2">
                            <button
                                onClick={() => {
                                    const report = {
                                        simulator: 'SafeOps UPS Parallel N+1',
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
                                    a.download = `SafeOps-Parallel-SOP-${procedure.id}.json`;
                                    a.click();
                                    URL.revokeObjectURL(url);
                                }}
                                className="flex-1 bg-cyan-700 hover:bg-cyan-600 text-white font-bold py-2 rounded text-xs transition-all"
                            >
                                ⬇ EXPORT REPORT
                            </button>
                            <button onClick={() => onSelectProcedure('')} className="flex-1 bg-green-600 hover:bg-green-500 text-white font-bold py-2 rounded text-xs shadow-lg shadow-green-500/20 transition-all">
                                RETURN TO MENU
                            </button>
                        </div>
                    </div>
                )}

                {failedReason && (
                    <div className="p-6 bg-red-900/30 border border-red-500/50 rounded-lg text-center shadow-lg animate-pulse">
                        <div className="text-4xl mb-2">💥</div>
                        <h3 className="text-lg font-black text-red-500 uppercase tracking-widest mb-1">CRITICAL FAILURE</h3>
                        <p className="text-sm text-red-200 mb-4">{failedReason}</p>
                        <button onClick={() => window.location.reload()} className="block w-full bg-red-700 hover:bg-red-600 text-white font-bold py-2 rounded shadow-lg shadow-red-500/20 transition-all">
                            EMERGENCY RESET
                        </button>
                    </div>
                )}
            </div>

            <div className="p-4 border-t border-slate-700 bg-slate-900/80 backdrop-blur">
                <button
                    disabled={!isStepValid || completed || !!failedReason}
                    onClick={onNextStep}
                    className={`w-full py-3 rounded font-bold transition-all shadow-lg text-sm tracking-wider uppercase ${isStepValid ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-500/30 animate-pulse' : 'bg-slate-700 text-slate-500 cursor-not-allowed opacity-50'}`}
                >
                    {isStepValid ? '✓ STEP VALIDATED — CLICK NEXT' : 'Awaiting Valid Action...'}
                </button>
            </div>
        </div>
    );
};
