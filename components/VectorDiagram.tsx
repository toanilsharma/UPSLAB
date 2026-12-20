import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Activity, ShieldCheck, ZapOff } from 'lucide-react';

interface VectorDiagramProps {
    inverterPhase: number;
    bypassPhase: number;
    syncStatus: 'SYNCED' | 'DRIFTING' | 'OUT_OF_SYNC';
    title?: string;
    isParallel?: boolean;
    inverterFreq?: number;
    bypassFreq?: number;
    inverterVolt?: number;
    bypassVolt?: number;
    utilityVolt?: number;
    m1Volt?: number;
    m2Volt?: number;
    hideTabs?: boolean;
}

type SyncPair = 'INV_BYP' | 'MAINS_BYP' | 'M1_M2';

export const VectorDiagram: React.FC<VectorDiagramProps> = ({
    inverterPhase,
    bypassPhase,
    syncStatus: rawSyncStatus,
    isParallel = false,
    inverterFreq = 50.0,
    bypassFreq = 50.0,
    inverterVolt = 110,
    bypassVolt = 110,
    utilityVolt = 415,
    m1Volt = 110,
    m2Volt = 110,
    hideTabs = false,
}) => {
    const [pair, setPair] = useState<SyncPair>(isParallel ? 'M1_M2' : 'INV_BYP');

    // Compute shortest-arc angular difference in [0, 180]
    const calcDiffDeg = (a: number, b: number) => {
        let d = Math.abs(a - b) % 360;
        if (d > 180) d = 360 - d;
        return d;
    };

    // Derive active pair telemetry
    let phaseA = inverterPhase;
    let phaseB = bypassPhase;
    let freqDiff = Math.abs(inverterFreq - bypassFreq);
    let voltDiff = Math.abs(inverterVolt - bypassVolt);
    let labelA = 'INV';
    let labelB = 'BYP';

    if (pair === 'MAINS_BYP') {
        phaseA = bypassPhase;
        phaseB = bypassPhase;
        freqDiff = 0.0;
        // Transformer tap & impedance drop gives realistic small delta when both live
        voltDiff = utilityVolt > 50 && bypassVolt > 50 ? Math.abs(utilityVolt * (110 / 415) - bypassVolt) + 0.3 : Math.abs(utilityVolt - bypassVolt);
        labelA = 'MAINS';
        labelB = 'BYP';
    } else if (pair === 'M1_M2' && isParallel) {
        phaseA = inverterPhase;
        // Realistic inter-module CAN-bus droop offset (0.15° - 0.40°)
        phaseB = (inverterPhase + 0.28 + Math.sin(Date.now() / 1400) * 0.12 + 360) % 360;
        freqDiff = m1Volt > 90 && m2Volt > 90 ? 0.01 : Math.abs(inverterFreq - bypassFreq);
        voltDiff = Math.abs(m1Volt - m2Volt);
        labelA = 'MOD 1';
        labelB = 'MOD 2';
    }

    const phaseDiff = calcDiffDeg(phaseA, phaseB);
    const bothSourcesLive =
        pair === 'MAINS_BYP'
            ? utilityVolt > 350 && bypassVolt > 90
            : pair === 'M1_M2'
            ? m1Volt > 90 && m2Volt > 90
            : inverterVolt > 90 && bypassVolt > 90;

    const computedStatus: 'SYNCED' | 'DRIFTING' | 'OUT_OF_SYNC' =
        !bothSourcesLive
            ? 'OUT_OF_SYNC'
            : pair === 'INV_BYP' && rawSyncStatus === 'OUT_OF_SYNC' && phaseDiff >= 10
            ? 'OUT_OF_SYNC'
            : phaseDiff < 2 && freqDiff < 0.1
            ? 'SYNCED'
            : phaseDiff < 10 && freqDiff < 0.3
            ? 'DRIFTING'
            : 'OUT_OF_SYNC';

    const sync25Permissive = bothSourcesLive && phaseDiff < 5 && freqDiff < 0.25 && voltDiff < 10;

    const statusColors = {
        SYNCED: '#22c55e',
        DRIFTING: '#f59e0b',
        OUT_OF_SYNC: '#ef4444',
    };

    const statusLabel = {
        SYNCED: 'SYNCED',
        DRIFTING: 'SLIPPING',
        OUT_OF_SYNC: 'OUT OF SYNC',
    };

    const StatusIcon = computedStatus === 'SYNCED' ? ShieldCheck : computedStatus === 'DRIFTING' ? Activity : ZapOff;

    // Compact 98x98 SVG dial so everything fits cleanly in h-36 (144px dock)
    const size = 98;
    const center = size / 2;
    const radius = 36;

    const getPoint = (angleDeg: number, len: number) => {
        const rad = (angleDeg - 90) * (Math.PI / 180);
        return {
            x: center + len * Math.cos(rad),
            y: center + len * Math.sin(rad),
        };
    };

    const phases = [0, 120, 240];

    // Sync beat needle angle at 12 o'clock (0 deg = top)
    let signedSlip = ((phaseA - phaseB + 540) % 360) - 180;
    const needleTip = getPoint(signedSlip, radius - 3);

    return (
        <div className="w-full h-full px-3 py-1.5 flex items-center gap-3 bg-slate-950/60 select-none overflow-hidden">
            {/* LEFT: Compact Circular Synchroscope Dial */}
            <div className="relative shrink-0 flex items-center justify-center">
                <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
                    {/* Outer Dial & ±5° Green Sync Window at 12 o'clock */}
                    <circle cx={center} cy={center} r={radius + 6} fill="#020617" stroke="#1e293b" strokeWidth="1.5" />
                    <path
                        d={`M ${getPoint(-8, radius + 6).x} ${getPoint(-8, radius + 6).y} A ${radius + 6} ${radius + 6} 0 0 1 ${getPoint(8, radius + 6).x} ${getPoint(8, radius + 6).y}`}
                        fill="none"
                        stroke="#22c55e"
                        strokeWidth="3"
                        strokeLinecap="round"
                    />
                    <circle cx={center} cy={center} r={radius} fill="none" stroke="#334155" strokeWidth="0.75" strokeDasharray="2 3" />

                    {/* Crosshairs */}
                    <line x1={center - radius - 4} y1={center} x2={center + radius + 4} y2={center} stroke="#1e293b" strokeWidth="0.75" />
                    <line x1={center} y1={center - radius - 4} x2={center} y2={center + radius + 4} stroke="#1e293b" strokeWidth="0.75" />

                    {/* Reference Source B Phasors (Slate Dashed) */}
                    {phases.map((offset, i) => {
                        const p = getPoint(phaseB + offset, radius - 4);
                        return (
                            <line
                                key={`b-${i}`}
                                x1={center}
                                y1={center}
                                x2={p.x}
                                y2={p.y}
                                stroke="#64748b"
                                strokeWidth="1.5"
                                strokeDasharray="3 2"
                            />
                        );
                    })}

                    {/* Active Source A Phasors */}
                    {phases.map((offset, i) => {
                        const p = getPoint(phaseA + offset, radius - 2);
                        return (
                            <motion.line
                                key={`a-${i}`}
                                x1={center}
                                y1={center}
                                x2={p.x}
                                y2={p.y}
                                stroke={statusColors[computedStatus]}
                                strokeWidth="2.2"
                                strokeLinecap="round"
                                animate={{ x2: p.x, y2: p.y }}
                                transition={{ type: 'tween', duration: 0.19, ease: 'linear' }}
                            />
                        );
                    })}

                    {/* Sync Beat Needle (points straight up 12 o'clock when Δφ = 0°) */}
                    <line
                        x1={center}
                        y1={center}
                        x2={needleTip.x}
                        y2={needleTip.y}
                        stroke="#ffffff"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                        opacity="0.9"
                    />
                    <circle cx={center} cy={center} r="3" fill={statusColors[computedStatus]} />
                </svg>
            </div>

            {/* RIGHT: Sync Pair Selector + Live Metrics + ANSI-25 Permissive */}
            <div className="flex-1 min-w-0 flex flex-col justify-between h-full py-0.5">
                {/* Header & Pair Selector Pills */}
                <div className="flex items-center justify-between gap-2">
                    {!hideTabs ? (
                    <div className="flex items-center gap-1">
                        {isParallel ? (
                            <>
                                <button
                                    onClick={() => setPair('M1_M2')}
                                    className={`px-2 py-0.5 rounded text-[9px] font-mono font-bold border transition-colors ${pair === 'M1_M2' ? 'bg-cyan-900/70 border-cyan-400 text-cyan-200' : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-white'}`}
                                >
                                    M1↔M2
                                </button>
                                <button
                                    onClick={() => setPair('INV_BYP')}
                                    className={`px-2 py-0.5 rounded text-[9px] font-mono font-bold border transition-colors ${pair === 'INV_BYP' ? 'bg-cyan-900/70 border-cyan-400 text-cyan-200' : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-white'}`}
                                >
                                    BUS↔BYP
                                </button>
                                <button
                                    onClick={() => setPair('MAINS_BYP')}
                                    className={`px-2 py-0.5 rounded text-[9px] font-mono font-bold border transition-colors ${pair === 'MAINS_BYP' ? 'bg-cyan-900/70 border-cyan-400 text-cyan-200' : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-white'}`}
                                >
                                    MAINS↔BYP
                                </button>
                            </>
                        ) : (
                            <>
                                <button
                                    onClick={() => setPair('INV_BYP')}
                                    className={`px-2 py-0.5 rounded text-[9px] font-mono font-bold border transition-colors ${pair === 'INV_BYP' ? 'bg-cyan-900/70 border-cyan-400 text-cyan-200' : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-white'}`}
                                >
                                    INV↔BYP
                                </button>
                                <button
                                    onClick={() => setPair('MAINS_BYP')}
                                    className={`px-2 py-0.5 rounded text-[9px] font-mono font-bold border transition-colors ${pair === 'MAINS_BYP' ? 'bg-cyan-900/70 border-cyan-400 text-cyan-200' : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-white'}`}
                                >
                                    MAINS↔BYP
                                </button>
                            </>
                        )}
                    </div>
                    ) : (
                        <span className="text-[9px] font-mono font-bold text-cyan-300 uppercase tracking-wider">ANSI-25 SYNC MONITOR</span>
                    )}

                    <div className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700/70 shrink-0">
                        <StatusIcon size={11} style={{ color: statusColors[computedStatus] }} />
                        <span className="text-[9px] font-mono font-bold" style={{ color: statusColors[computedStatus] }}>
                            {statusLabel[computedStatus]}
                        </span>
                    </div>
                </div>

                {/* 3-Metric Strip */}
                <div className="grid grid-cols-3 gap-1.5 my-1">
                    <div className="bg-slate-900/90 border border-slate-800 rounded px-2 py-1">
                        <div className="text-[8px] text-slate-500 font-bold uppercase">Δφ ({labelA}/{labelB})</div>
                        <div className={`text-xs font-mono font-black ${phaseDiff < 2 ? 'text-green-400' : phaseDiff < 5 ? 'text-amber-400' : 'text-red-400'}`}>
                            {phaseDiff.toFixed(1)}°
                        </div>
                    </div>
                    <div className="bg-slate-900/90 border border-slate-800 rounded px-2 py-1">
                        <div className="text-[8px] text-slate-500 font-bold uppercase">Δf Slip</div>
                        <div className={`text-xs font-mono font-black ${freqDiff < 0.1 ? 'text-green-400' : freqDiff < 0.25 ? 'text-amber-400' : 'text-red-400'}`}>
                            {freqDiff.toFixed(2)} Hz
                        </div>
                    </div>
                    <div className="bg-slate-900/90 border border-slate-800 rounded px-2 py-1">
                        <div className="text-[8px] text-slate-500 font-bold uppercase">ΔV Match</div>
                        <div className={`text-xs font-mono font-black ${voltDiff < 5 ? 'text-green-400' : voltDiff < 10 ? 'text-amber-400' : 'text-red-400'}`}>
                            {voltDiff.toFixed(1)} V
                        </div>
                    </div>
                </div>

                {/* ANSI-25 Sync-Check Relay Status Bar */}
                <div className="flex items-center justify-between text-[9px] font-mono">
                    <span className={`px-2 py-0.5 rounded border font-bold ${sync25Permissive ? 'bg-emerald-950/70 border-emerald-500/50 text-emerald-300' : 'bg-red-950/70 border-red-500/50 text-red-300'}`}>
                        {sync25Permissive ? '✓ ANSI-25: PERMISSIVE (CLOSE OK)' : '✕ ANSI-25: TRANSFER BLOCKED'}
                    </span>
                    <span className="text-slate-500 hidden sm:inline">TOL: ±5.0° / ±0.25Hz</span>
                </div>
            </div>
        </div>
    );
};
