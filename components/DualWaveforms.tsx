import React, { useMemo, useState } from 'react';
import { DualSimulationState } from '../dual_types';
import { HarmonicFFTView } from './HarmonicFFTView';

export const DualWaveforms: React.FC<{ state: DualSimulationState }> = ({ state }) => {
    const [showFFT, setShowFFT] = useState(false);
    const nonLin = Boolean(state.controls?.nonLinearLoad);
    const { busAPath, busBPath, dstsPath } = useMemo(() => {
        const ptsA: string[] = [];
        const ptsB: string[] = [];
        const ptsD: string[] = [];
        const w = 220;
        const h = 56;
        const mid = h / 2;
        const ampA = state.voltages.busA > 10 ? Math.min(24, (state.voltages.busA / 110) * 20) : 0;
        const ampB = state.voltages.busB > 10 ? Math.min(24, (state.voltages.busB / 110) * 20) : 0;
        const ampD = state.dsts.outputVolts > 10 ? Math.min(24, (state.dsts.outputVolts / 110) * 20) : 0;
        const pA = (state.voltages.busAPhase * Math.PI) / 180;
        const pB = (state.voltages.busBPhase * Math.PI) / 180;
        const pD = state.dsts.selectedSource === 'A' ? pA : pB;
        const harm = nonLin ? 0.08 : 0.02;

        for (let x = 0; x <= w; x += 4) {
            const t = (x / w) * Math.PI * 4;
            const yA = mid - (Math.sin(t + pA) + harm * Math.sin(5 * (t + pA))) * ampA;
            const yB = mid - (Math.sin(t + pB) + harm * Math.sin(5 * (t + pB))) * ampB;
            const yD = mid - (Math.sin(t + pD) + harm * Math.sin(5 * (t + pD))) * ampD;
            ptsA.push(`${x === 0 ? 'M' : 'L'}${x},${yA.toFixed(1)}`);
            ptsB.push(`${x === 0 ? 'M' : 'L'}${x},${yB.toFixed(1)}`);
            ptsD.push(`${x === 0 ? 'M' : 'L'}${x},${yD.toFixed(1)}`);
        }
        return { busAPath: ptsA.join(' '), busBPath: ptsB.join(' '), dstsPath: ptsD.join(' ') };
    }, [state.voltages.busA, state.voltages.busB, state.voltages.busAPhase, state.voltages.busBPhase, state.dsts.outputVolts, state.dsts.selectedSource, nonLin]);

    return (
        <div className="h-full w-full flex flex-col justify-center px-3 py-1.5 bg-slate-950/90">
            <div className="flex items-center justify-between text-[9px] font-mono mb-1">
                <div className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                    <span className="text-slate-100 font-black tracking-wider uppercase">SYSTEM POWER ANALYZER (2N)</span>
                </div>
                <div className="flex items-center gap-1.5">
                    <button
                        onClick={() => setShowFFT(f => !f)}
                        className={`px-1.5 py-0.5 rounded text-[8.5px] font-mono font-bold border ${showFFT ? 'bg-cyan-800 border-cyan-400 text-white' : 'bg-slate-800 border-slate-700 text-slate-300'}`}
                    >
                        {showFFT ? 'FFT' : 'TIME'}
                    </button>
                    <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-cyan-300 font-bold">THD {state.thd.toFixed(1)}%</span>
                    <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-slate-300">CF {nonLin ? '2.45' : '1.41'}</span>
                    <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-emerald-300 font-bold">ΔΦ {state.dsts.syncError.toFixed(1)}°</span>
                </div>
            </div>
            {showFFT ? (
                <HarmonicFFTView inputTHD={nonLin ? 5.6 : 2.1} outputTHD={state.thd || 1.5} nonLinear={nonLin} />
            ) : (
            <div className="grid grid-cols-3 gap-2 flex-1 min-h-0">
                {[
                    { title: 'ACDB-A', v: state.voltages.busA, f: state.frequencies.busA, thd: state.trains.trainA.inverter.thd || state.thd, path: busAPath, stroke: '#22d3ee', txt: 'text-cyan-300' },
                    { title: 'ACDB-B', v: state.voltages.busB, f: state.frequencies.busB, thd: state.trains.trainB.inverter.thd || state.thd, path: busBPath, stroke: '#34d399', txt: 'text-emerald-300' },
                    { title: `DSTS-1 (${state.dsts.selectedSource})`, v: state.dsts.outputVolts, f: state.dsts.selectedSource === 'A' ? state.frequencies.busA : state.frequencies.busB, thd: state.thd, path: dstsPath, stroke: '#fbbf24', txt: 'text-amber-300' },
                ].map(ch => (
                    <div key={ch.title} className="bg-[#040914] border border-slate-800 rounded p-1.5 flex flex-col relative overflow-hidden">
                        <div className="flex justify-between text-[8px] font-mono font-bold z-10">
                            <span className={ch.txt}>{ch.title}</span>
                            <span className="text-white">{ch.v.toFixed(0)}V · {ch.f.toFixed(1)}Hz</span>
                        </div>
                        <div className="text-[7px] font-mono text-slate-400 text-right z-10">THD {ch.thd.toFixed(1)}%</div>
                        <svg viewBox="0 0 220 56" className="w-full flex-1">
                            <line x1="0" y1="28" x2="220" y2="28" stroke="#1e293b" strokeWidth="0.8" strokeDasharray="3 3" />
                            <line x1="110" y1="0" x2="110" y2="56" stroke="#1e293b" strokeWidth="0.8" strokeDasharray="3 3" />
                            <path d={ch.path} fill="none" stroke={ch.stroke} strokeWidth="1.8" />
                        </svg>
                    </div>
                ))}
            </div>
            )}
        </div>
    );
};
