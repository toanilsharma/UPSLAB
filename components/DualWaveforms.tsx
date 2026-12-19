import React, { useMemo } from 'react';
import { DualSimulationState } from '../dual_types';

export const DualWaveforms: React.FC<{ state: DualSimulationState }> = ({ state }) => {
    const { busAPath, busBPath, dstsPath } = useMemo(() => {
        const ptsA: string[] = [];
        const ptsB: string[] = [];
        const ptsD: string[] = [];
        const w = 240;
        const h = 64;
        const mid = h / 2;
        const ampA = state.voltages.busA > 50 ? 22 : 0;
        const ampB = state.voltages.busB > 50 ? 22 : 0;
        const ampD = state.dsts.outputVolts > 50 ? 22 : 0;
        const pA = (state.voltages.busAPhase * Math.PI) / 180;
        const pB = (state.voltages.busBPhase * Math.PI) / 180;
        const pD = state.dsts.selectedSource === 'A' ? pA : pB;

        for (let x = 0; x <= w; x += 4) {
            const t = (x / w) * Math.PI * 4;
            ptsA.push(`${x === 0 ? 'M' : 'L'}${x},${(mid - Math.sin(t + pA) * ampA).toFixed(1)}`);
            ptsB.push(`${x === 0 ? 'M' : 'L'}${x},${(mid - Math.sin(t + pB) * ampB).toFixed(1)}`);
            ptsD.push(`${x === 0 ? 'M' : 'L'}${x},${(mid - Math.sin(t + pD) * ampD).toFixed(1)}`);
        }
        return { busAPath: ptsA.join(' '), busBPath: ptsB.join(' '), dstsPath: ptsD.join(' ') };
    }, [state.voltages.busA, state.voltages.busB, state.voltages.busAPhase, state.voltages.busBPhase, state.dsts.outputVolts, state.dsts.selectedSource]);

    return (
        <div className="h-full w-full flex flex-col justify-center px-3 py-1.5 bg-slate-950/60">
            <div className="flex items-center justify-between text-[9px] font-mono mb-1">
                <span className="text-cyan-300 font-bold">2N POWER ANALYZER (ACDB-A / ACDB-B / DSTS-1)</span>
                <span className="text-slate-300">SYNC ΔΦ: {state.dsts.syncError.toFixed(1)}°</span>
            </div>
            <div className="grid grid-cols-3 gap-2 flex-1 min-h-0">
                <div className="bg-slate-900 border border-slate-800 rounded p-1 flex flex-col">
                    <div className="flex justify-between text-[8px] font-mono text-cyan-300">
                        <span>ACDB-A</span>
                        <span>{state.voltages.busA.toFixed(0)}V</span>
                    </div>
                    <svg viewBox="0 0 240 64" className="w-full flex-1">
                        <path d={busAPath} fill="none" stroke="#22d3ee" strokeWidth="2" />
                    </svg>
                </div>
                <div className="bg-slate-900 border border-slate-800 rounded p-1 flex flex-col">
                    <div className="flex justify-between text-[8px] font-mono text-emerald-300">
                        <span>ACDB-B</span>
                        <span>{state.voltages.busB.toFixed(0)}V</span>
                    </div>
                    <svg viewBox="0 0 240 64" className="w-full flex-1">
                        <path d={busBPath} fill="none" stroke="#34d399" strokeWidth="2" />
                    </svg>
                </div>
                <div className="bg-slate-900 border border-slate-800 rounded p-1 flex flex-col">
                    <div className="flex justify-between text-[8px] font-mono text-amber-300">
                        <span>DSTS-1 ({state.dsts.selectedSource})</span>
                        <span>{state.dsts.outputVolts.toFixed(0)}V</span>
                    </div>
                    <svg viewBox="0 0 240 64" className="w-full flex-1">
                        <path d={dstsPath} fill="none" stroke="#fbbf24" strokeWidth="2" />
                    </svg>
                </div>
            </div>
        </div>
    );
};
