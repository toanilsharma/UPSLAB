import React from 'react';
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

export const DualProcedurePanel: React.FC<DualProcedurePanelProps> = ({
    procedure,
    currentStepIndex,
    state,
    onNextStep,
    onSelectProcedure,
    completed,
    procedures,
}) => {
    const currentStep = procedure?.steps[currentStepIndex];
    const stepValid = currentStep ? currentStep.validationFn(state) : false;

    return (
        <div className="flex flex-col h-full p-3 text-slate-200 overflow-y-auto">
            <h2 className="text-xs font-black uppercase tracking-wider text-cyan-300 mb-2">2N Dual-Redundant SOPs</h2>

            <div className="space-y-1.5 mb-3">
                {procedures.map(p => (
                    <button
                        key={p.id}
                        onClick={() => onSelectProcedure(p.id)}
                        className={`w-full text-left p-2 rounded border transition-all ${
                            procedure?.id === p.id
                                ? 'bg-cyan-950/70 border-cyan-400 text-white'
                                : 'bg-slate-800/80 hover:bg-slate-800 border-slate-700 text-slate-200'
                        }`}
                    >
                        <div className="text-[11px] font-bold leading-tight">{p.name}</div>
                        <div className="text-[9px] text-slate-400 mt-0.5 leading-snug">{p.description}</div>
                    </button>
                ))}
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
            ) : (
                <div className="mt-auto bg-amber-950/20 border border-amber-500/30 rounded-lg p-2.5 text-[10px] text-amber-200 flex items-start gap-2">
                    <AlertTriangle size={14} className="shrink-0 mt-0.5 text-amber-400" />
                    <span>Select a 2N SOP above, or toggle breakers, DSTS-1, and FAULTS ▼ directly to test Dual-Redundant failover.</span>
                </div>
            )}
        </div>
    );
};
