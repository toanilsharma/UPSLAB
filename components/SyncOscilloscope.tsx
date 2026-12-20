import React, { useEffect, useState } from 'react';
import { Activity, ShieldCheck, ShieldAlert } from 'lucide-react';

export interface ScopeTrace {
    id: string;
    label: string;
    volts: number;        // Secondary-referenced RMS (e.g., 110V nominal)
    phaseOffsetDeg: number; // Phase offset relative to reference CH1
    color: string;
}

interface SyncOscilloscopeProps {
    traces: ScopeTrace[];
    maxPhaseDiffDeg: number;
    maxFreqDiffHz: number;
    bypassSecVolts: number;
}

export const SyncOscilloscope: React.FC<SyncOscilloscopeProps> = ({
    traces,
    maxPhaseDiffDeg,
    maxFreqDiffHz,
    bypassSecVolts,
}) => {
    const [enabled, setEnabled] = useState<Record<string, boolean>>({});
    const [tickPhase, setTickPhase] = useState(0);

    useEffect(() => {
        const timer = setInterval(() => {
            setTickPhase(p => (p + 0.35) % (Math.PI * 2));
        }, 50);
        return () => clearInterval(timer);
    }, []);

    const isOn = (id: string) => enabled[id] !== false;
    const toggleTrace = (id: string) => setEnabled(prev => ({ ...prev, [id]: prev[id] === false }));

    const absPhase = Math.abs(maxPhaseDiffDeg);
    const absFreq = Math.abs(maxFreqDiffHz);
    const activeVolts = traces.filter(t => isOn(t.id) && t.volts > 5).map(t => t.volts);
    const deltaV = activeVolts.length >= 2 ? Math.max(...activeVolts) - Math.min(...activeVolts) : 0;
    const bypassOutOfTol = bypassSecVolts > 1 && (bypassSecVolts < 99 || bypassSecVolts > 121);
    const inSync = absPhase <= 5 && absFreq <= 0.25 && deltaV <= 11 && !bypassOutOfTol;

    const W = 240;
    const H = 92;
    const MID = H / 2;
    const MAX_AMP = 33;

    const buildWave = (volts: number, phaseOffsetDeg: number) => {
        const amp = Math.min(MAX_AMP * 1.25, (volts / 110) * MAX_AMP);
        const radOffset = (phaseOffsetDeg * Math.PI) / 180;
        const pts: string[] = [];
        for (let x = 0; x <= W; x += 4) {
            const theta = (x / W) * Math.PI * 4 + tickPhase + radOffset;
            const y = MID - amp * Math.sin(theta);
            pts.push(`${x === 0 ? 'M' : 'L'}${x},${y.toFixed(1)}`);
        }
        return pts.join(' ');
    };

    return (
        <div className="border-t border-slate-800 bg-slate-950/90 p-2.5 shrink-0">
            <div className="flex items-center justify-between mb-1.5">
                <div className="flex items-center gap-1.5">
                    <Activity size={12} className="text-cyan-400" />
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-200">
                        4-CH Sync Scope
                    </span>
                </div>
                <span className={`flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-black border ${
                    inSync
                        ? 'bg-emerald-950/80 border-emerald-500/60 text-emerald-300'
                        : 'bg-red-950/80 border-red-500/60 text-red-300 animate-pulse'
                }`}>
                    {inSync ? <ShieldCheck size={10} /> : <ShieldAlert size={10} />}
                    {bypassOutOfTol ? 'BYP OOT' : inSync ? 'ANSI-25 OK' : 'OUT OF SYNC'}
                </span>
            </div>

            {/* 4-Channel Interactive Legend / Toggle Pills */}
            <div className="grid grid-cols-2 gap-1 mb-1.5">
                {traces.map((tr, idx) => {
                    const active = isOn(tr.id);
                    return (
                        <button
                            key={tr.id}
                            onClick={() => toggleTrace(tr.id)}
                            className={`flex items-center justify-between px-1.5 py-0.5 rounded text-[9px] font-mono font-bold border transition-opacity ${
                                active
                                    ? 'bg-slate-900 border-slate-700 text-slate-100'
                                    : 'bg-slate-950 border-slate-800/60 text-slate-500 opacity-50'
                            }`}
                            title={`Toggle CH${idx + 1} (${tr.label})`}
                        >
                            <span className="flex items-center gap-1 truncate">
                                <span className="inline-block w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: tr.color }} />
                                CH{idx + 1} {tr.label}
                            </span>
                            <span style={{ color: active ? tr.color : '#64748b' }}>{tr.volts.toFixed(0)}V</span>
                        </button>
                    );
                })}
            </div>

            {/* 4-Channel Simultaneous Oscilloscope Screen */}
            <div className="rounded border border-slate-800 bg-[#020617] p-1 relative overflow-hidden">
                <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-[84px] block">
                    {/* Graticule Grid */}
                    <line x1="0" y1={MID} x2={W} y2={MID} stroke="#1e293b" strokeWidth="1" />
                    <line x1={W / 4} y1="0" x2={W / 4} y2={H} stroke="#0f172a" strokeWidth="1" />
                    <line x1={W / 2} y1="0" x2={W / 2} y2={H} stroke="#1e293b" strokeWidth="1" />
                    <line x1={(3 * W) / 4} y1="0" x2={(3 * W) / 4} y2={H} stroke="#0f172a" strokeWidth="1" />
                    <line x1="0" y1={MID - MAX_AMP} x2={W} y2={MID - MAX_AMP} stroke="#0f172a" strokeWidth="0.8" strokeDasharray="3 3" />
                    <line x1="0" y1={MID + MAX_AMP} x2={W} y2={MID + MAX_AMP} stroke="#0f172a" strokeWidth="0.8" strokeDasharray="3 3" />

                    {traces.map((tr, idx) =>
                        isOn(tr.id) ? (
                            <path
                                key={tr.id}
                                d={buildWave(tr.volts, tr.phaseOffsetDeg)}
                                fill="none"
                                stroke={tr.color}
                                strokeWidth={idx === 0 ? '2' : '1.6'}
                                strokeDasharray={idx === 3 ? '4 2' : undefined}
                                opacity="0.92"
                            />
                        ) : null
                    )}
                </svg>
            </div>

            {/* Delta Telemetry */}
            <div className="grid grid-cols-3 gap-1 mt-1.5 text-center font-mono">
                <div className="bg-slate-900/90 border border-slate-800 rounded px-1 py-0.5">
                    <div className="text-[8px] text-slate-400">MAX ΔΦ</div>
                    <div className={`text-[10px] font-black ${absPhase > 5 ? 'text-red-400' : 'text-emerald-300'}`}>
                        {absPhase.toFixed(1)}°
                    </div>
                </div>
                <div className="bg-slate-900/90 border border-slate-800 rounded px-1 py-0.5">
                    <div className="text-[8px] text-slate-400">MAX ΔV</div>
                    <div className={`text-[10px] font-black ${deltaV > 11 ? 'text-amber-300' : 'text-cyan-300'}`}>
                        {deltaV.toFixed(1)}V
                    </div>
                </div>
                <div className="bg-slate-900/90 border border-slate-800 rounded px-1 py-0.5">
                    <div className="text-[8px] text-slate-400">MAX Δf</div>
                    <div className={`text-[10px] font-black ${absFreq > 0.25 ? 'text-red-400' : 'text-emerald-300'}`}>
                        {absFreq.toFixed(2)}Hz
                    </div>
                </div>
            </div>
        </div>
    );
};
