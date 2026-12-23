import React, { useState } from 'react';
import { DualProcedure, DualSimulationState } from '../dual_types';
import { CheckCircle2, AlertTriangle, Play } from 'lucide-react';

interface DualProcedurePanelProps {
    procedure: DualProcedure | null;
    currentStepIndex: number;
    state: DualSimulationState;
    onNextStep: () => void;
    onSelectProcedure: (id: string) => void;
    completed: boolean;
    procedures: DualProcedure[];
}

const getDualSopStyle = (id: string, isActive: boolean) => {
    if (id.includes('restore')) {
        return {
            badge: 'RESTORE',
            badgeCls: 'bg-emerald-500/20 text-emerald-300',
            btnCls: isActive
                ? 'bg-emerald-900/80 border-emerald-400 border-l-4 border-l-emerald-300 text-white ring-1 ring-emerald-400/50'
                : 'bg-emerald-950/45 hover:bg-emerald-900/60 border-emerald-500/40 border-l-4 border-l-emerald-400 text-slate-100',
        };
    }
    if (id.includes('maint') || id.includes('isolate')) {
        return {
            badge: 'ISOLATE',
            badgeCls: 'bg-amber-500/20 text-amber-300',
            btnCls: isActive
                ? 'bg-amber-900/80 border-amber-400 border-l-4 border-l-amber-300 text-white ring-1 ring-amber-400/50'
                : 'bg-amber-950/45 hover:bg-amber-900/60 border-amber-500/40 border-l-4 border-l-amber-400 text-slate-100',
        };
    }
    if (id.includes('fault') || id.includes('mains_fail')) {
        return {
            badge: 'DRILL',
            badgeCls: 'bg-rose-500/20 text-rose-300',
            btnCls: isActive
                ? 'bg-rose-900/80 border-rose-400 border-l-4 border-l-rose-300 text-white ring-1 ring-rose-400/50'
                : 'bg-rose-950/45 hover:bg-rose-900/60 border-rose-500/40 border-l-4 border-l-rose-400 text-slate-100',
        };
    }
    return {
        badge: 'SWITCH',
        badgeCls: 'bg-cyan-500/20 text-cyan-300',
        btnCls: isActive
            ? 'bg-cyan-900/80 border-cyan-400 border-l-4 border-l-cyan-300 text-white ring-1 ring-cyan-400/50'
            : 'bg-cyan-950/45 hover:bg-cyan-900/60 border-cyan-500/40 border-l-4 border-l-cyan-400 text-slate-100',
    };
};

export const DualProcedurePanel: React.FC<DualProcedurePanelProps> = ({
    procedure,
    currentStepIndex,
    state,
    onNextStep,
    onSelectProcedure,
    completed,
    procedures,
}) => {
    const [showTip, setShowTip] = useState(true);
    const currentStep = procedure?.steps[currentStepIndex];
    const stepValid = currentStep ? currentStep.validationFn(state) : false;

    return (
        <div className="flex flex-col h-full p-1.5 text-slate-200 overflow-y-auto">
            <h2 className="text-[10.5px] font-black uppercase tracking-wider text-cyan-300 mb-1">2N Dual-Redundant SOPs</h2>

            <div className="space-y-1 mb-1.5">
                {procedures.map(p => {
                    const style = getDualSopStyle(p.id, procedure?.id === p.id);
                    return (
                        <button
                            key={p.id}
                            onClick={() => onSelectProcedure(p.id)}
                            title={`${p.name} — ${p.description}`}
                            className={`w-full text-left px-2 py-1 rounded border transition-all ${style.btnCls}`}
                        >
                            <div className="flex items-center justify-between gap-1">
                                <span className="text-[10px] font-bold leading-tight whitespace-normal break-words">{p.name}</span>
                                <span className={`text-[7.5px] font-black px-1 py-0.5 rounded shrink-0 ${style.badgeCls}`}>{style.badge}</span>
                            </div>
                            <div className="text-[8.5px] text-slate-300 mt-0.5 leading-tight whitespace-normal break-words">{p.description}</div>
                        </button>
                    );
                })}
            </div>

            {procedure ? (
                <div className="mt-auto bg-slate-950/80 border border-slate-800 rounded-lg p-2.5 space-y-2">
                    {completed ? (
                        <div className="flex items-center gap-2 text-emerald-400 text-xs font-black">
                            <CheckCircle2 size={16} />
                            <span>SOP COMPLETED SUCCESSFULLY</span>
                        </div>
                    ) : currentStep ? (
                        <>
                            <div className="text-[10px] font-black text-cyan-300 uppercase">
                                Step {currentStepIndex + 1} of {procedure.steps.length}
                            </div>
                            <div className="text-[11px] font-semibold text-white leading-snug">
                                {currentStep.description}
                            </div>
                            {currentStep.hint && (
                                <div className="text-[9.5px] text-amber-300/90 bg-amber-950/30 border border-amber-500/30 rounded p-1.5">
                                    💡 {currentStep.hint}
                                </div>
                            )}
                            <button
                                onClick={onNextStep}
                                disabled={!stepValid}
                                className={`w-full py-1.5 rounded font-black text-[11px] flex items-center justify-center gap-1 transition-all ${
                                    stepValid
                                        ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                                        : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                                }`}
                            >
                                <Play size={12} /> {currentStepIndex === procedure.steps.length - 1 ? 'FINISH SOP' : 'NEXT STEP'}
                            </button>
                        </>
                    ) : null}
                </div>
            ) : showTip ? (
                <div className="mt-auto bg-amber-950/20 border border-amber-500/30 rounded px-2 py-1.5 text-[9px] text-amber-200 flex items-center justify-between gap-1.5">
                    <span className="flex items-center gap-1.5 leading-tight">
                        <AlertTriangle size={12} className="shrink-0 text-amber-400" />
                        Select an SOP or operate breakers directly.
                    </span>
                    <button onClick={() => setShowTip(false)} className="text-amber-300/70 hover:text-white text-[10px] font-bold px-1" title="Dismiss">✕</button>
                </div>
            ) : null}
        </div>
    );
};
