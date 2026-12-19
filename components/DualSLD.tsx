import React, { useState } from 'react';
import { DualSimulationState, DualBreakerId, ComponentStatus } from '../dual_types';

interface DualSLDProps {
    state: DualSimulationState;
    onBreakerToggle: (id: DualBreakerId) => void;
    onComponentClick: (comp: string) => void;
    blockedBreakerId?: string | null;
    highlightTarget?: string | null;
}

const PowerLine = ({ d, energized, voltageLevel = '110V', thick = false, warning = false }: {
    d: string; energized: boolean; voltageLevel?: '415V' | '225DC' | '110V' | 'BYP' | '24DC'; thick?: boolean; warning?: boolean;
}) => {
    let color = '#334155';
    if (energized) {
        if (warning || voltageLevel === 'BYP') color = '#f59e0b';
        else if (voltageLevel === '415V') color = '#38bdf8';
        else if (voltageLevel === '225DC') color = '#eab308';
        else if (voltageLevel === '24DC') color = '#a855f7';
        else color = '#22c55e';
    }
    return <path d={d} fill="none" stroke={color} strokeWidth={thick ? 3 : 2} strokeLinecap="round" strokeLinejoin="round" className="transition-colors duration-200" />;
};

const FlowDots = ({ d, energized, color = '#ecfdf5' }: { d: string; energized: boolean; color?: string }) => {
    if (!energized) return null;
    return (
        <g pointerEvents="none">
            <circle r="2.2" fill={color} opacity="0.95">
                <animateMotion dur="1.4s" repeatCount="indefinite" path={d} />
            </circle>
            <circle r="2.2" fill={color} opacity="0.75">
                <animateMotion dur="1.4s" begin="0.7s" repeatCount="indefinite" path={d} />
            </circle>
        </g>
    );
};

const Transformer = ({ x, y, energized }: { x: number; y: number; energized: boolean }) => (
    <g transform={`translate(${x}, ${y})`}>
        <circle cx="-4" cy="0" r="7" fill="none" stroke={energized ? '#38bdf8' : '#475569'} strokeWidth="1.6" />
        <circle cx="4" cy="0" r="7" fill="none" stroke={energized ? '#f59e0b' : '#475569'} strokeWidth="1.6" />
        {energized && <text x="0" y="-11" textAnchor="middle" className="fill-amber-300 text-[6px] font-mono font-bold">CHARGED</text>}
    </g>
);

const Breaker = ({ x, y, label, isOpen, isEnergized, isBlocked, isHighlighted, ansiColors, onClick }: {
    x: number; y: number; label: string; isOpen: boolean; isEnergized: boolean; isBlocked?: boolean; isHighlighted?: boolean; ansiColors?: boolean; onClick: () => void;
}) => {
    const closedColor = ansiColors ? '#ef4444' : '#22c55e';
    const openColor = ansiColors ? '#22c55e' : '#ef4444';
    const stroke = isBlocked ? '#f59e0b' : isOpen ? openColor : closedColor;

    return (
        <g transform={`translate(${x}, ${y})`} onClick={onClick} className="cursor-pointer group">
            <rect x="-18" y="-14" width="36" height="28" fill="transparent" />
            {isHighlighted && <rect x="-16" y="-12" width="32" height="24" rx="4" fill="none" stroke="#22d3ee" strokeWidth="1.5" className="animate-pulse" />}
            <line x1="-14" y1="0" x2="-7" y2="0" stroke={isEnergized ? '#94a3b8' : '#475569'} strokeWidth="2" />
            <line x1="7" y1="0" x2="14" y2="0" stroke={isEnergized && !isOpen ? '#94a3b8' : '#475569'} strokeWidth="2" />
            <rect x="-10" y="-9" width="20" height="18" rx="2.5" fill="#0f172a" stroke={stroke} strokeWidth="1.8" />
            {isOpen ? (
                <line x1="-6" y1="5" x2="6" y2="-5" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" />
            ) : (
                <line x1="-7" y1="0" x2="7" y2="0" stroke={stroke} strokeWidth="2.4" strokeLinecap="round" />
            )}
            <text x="0" y="-12" textAnchor="middle" className="fill-slate-100 text-[8.5px] font-bold group-hover:fill-cyan-300">{label}</text>
        </g>
    );
};

const BoxComp = ({ x, y, w, h, label, status, onClick, children }: any) => {
    const border = status === ComponentStatus.FAULT ? '#ef4444' : status === ComponentStatus.NORMAL ? '#22c55e' : status === ComponentStatus.STARTING ? '#f59e0b' : '#475569';
    return (
        <g transform={`translate(${x}, ${y})`} onClick={onClick} className="cursor-pointer group">
            <rect width={w} height={h} rx="4" fill="#0f172a" stroke={border} strokeWidth="1.8" />
            <text x={w / 2} y="-5" textAnchor="middle" className="fill-slate-200 text-[8.5px] font-black group-hover:fill-cyan-300">{label}</text>
            {children}
        </g>
    );
};

export const DualSLD: React.FC<DualSLDProps> = ({ state, onBreakerToggle, onComponentClick, blockedBreakerId, highlightTarget }) => {
    const [ansiColors, setAnsiColors] = useState(false);
    const [showValues, setShowValues] = useState(false);
    const [showThermal, setShowThermal] = useState(false);
    const [showHints, setShowHints] = useState(true);
    const [zoom, setZoom] = useState(1);

    const { breakers, voltages, trains, dsts, loads, faults } = state;

    const renderTrain = (
        key: 'trainA' | 'trainB',
        yOff: number,
        title: string,
        uV: number,
        bypV: number,
        bIds: { q1: DualBreakerId; q2: DualBreakerId; q3: DualBreakerId; q4: DualBreakerId; qf1: DualBreakerId },
        dcShort: boolean
    ) => {
        const t = trains[key];
        const uLive = uV > 50;
        const bypLive = bypV > 50;
        const invLive = t.inverter.status === ComponentStatus.NORMAL;
        const stsByp = t.staticSwitch.mode === 'BYPASS';
        const q2Live = bypLive && breakers[bIds.q2];
        const stsOutLive = stsByp ? q2Live : invLive;
        const busOutLive = key === 'trainA' ? voltages.busA > 50 : voltages.busB > 50;

        return (
            <g transform={`translate(0, ${yOff})`}>
                <rect x="8" y="8" width="600" height="218" rx="6" fill="#0f172a" fillOpacity="0.35" stroke="#1e293b" strokeWidth="1" />
                <rect x="14" y="13" width="64" height="16" rx="3" fill="#0c4a6e" />
                <text x="46" y="24" textAnchor="middle" className="fill-cyan-300 text-[10px] font-black">{title}</text>

                {/* Utility B (Bypass) */}
                <rect x="14" y="38" width="68" height="20" rx="2" fill={bypLive ? '#78350f' : '#1e293b'} fillOpacity="0.5" stroke={bypLive ? '#f59e0b' : '#475569'} />
                <circle cx="22" cy="48" r="2.8" fill={bypLive ? '#22c55e' : '#ef4444'} />
                <text x="51" y="51" textAnchor="middle" className={`text-[9px] font-bold ${bypLive ? 'fill-amber-300' : 'fill-slate-500'}`}>UTILITY-B</text>

                {/* Utility A (Mains) */}
                <rect x="14" y="96" width="68" height="20" rx="2" fill={uLive ? '#164e63' : '#1e293b'} fillOpacity="0.5" stroke={uLive ? '#22d3ee' : '#475569'} />
                <circle cx="22" cy="106" r="2.8" fill={uLive ? '#22c55e' : '#ef4444'} />
                <text x="51" y="109" textAnchor="middle" className={`text-[9px] font-bold ${uLive ? 'fill-cyan-300' : 'fill-slate-500'}`}>UTILITY-A</text>

                {/* Bypass Path */}
                <PowerLine d="M82,48 L96,48" energized={bypLive} voltageLevel="415V" thick />
                <Transformer x={105} y={48} energized={bypLive} />
                <PowerLine d="M114,48 L188,48" energized={bypLive} voltageLevel="BYP" thick />
                <Breaker x={202} y={48} label={bIds.q2.replace('_', '-')} isOpen={!breakers[bIds.q2]} isEnergized={bypLive} isBlocked={blockedBreakerId === bIds.q2} isHighlighted={highlightTarget === bIds.q2} ansiColors={ansiColors} onClick={() => onBreakerToggle(bIds.q2)} />
                <PowerLine d="M216,48 L468,48 L468,75" energized={q2Live} voltageLevel="BYP" thick />
                <FlowDots d="M82,48 L468,48 L468,75" energized={q2Live && stsByp} color="#fbbf24" />

                {/* Maintenance Bypass (Q3) */}
                <PowerLine d="M132,48 L132,26 L296,26" energized={bypLive} voltageLevel="BYP" />
                <Breaker x={310} y={26} label={bIds.q3.replace('_', '-')} isOpen={!breakers[bIds.q3]} isEnergized={bypLive} isBlocked={blockedBreakerId === bIds.q3} isHighlighted={highlightTarget === bIds.q3} ansiColors={ansiColors} onClick={() => onBreakerToggle(bIds.q3)} />
                <PowerLine d="M324,26 L596,26 L596,106" energized={breakers[bIds.q3] && bypLive} voltageLevel="BYP" thick />
                <FlowDots d="M132,48 L132,26 L596,26 L596,106" energized={breakers[bIds.q3] && bypLive} color="#fbbf24" />

                {/* Mains -> Q1 -> Rectifier */}
                <PowerLine d="M82,106 L126,106" energized={uLive} voltageLevel="415V" thick />
                <Breaker x={140} y={106} label={bIds.q1.replace('_', '-')} isOpen={!breakers[bIds.q1]} isEnergized={uLive} isBlocked={blockedBreakerId === bIds.q1} isHighlighted={highlightTarget === bIds.q1} ansiColors={ansiColors} onClick={() => onBreakerToggle(bIds.q1)} />
                <PowerLine d="M154,106 L205,106" energized={uLive && breakers[bIds.q1]} voltageLevel="415V" thick />
                <FlowDots d="M82,106 L205,106" energized={uLive && breakers[bIds.q1] && t.rectifier.status === ComponentStatus.NORMAL} color="#38bdf8" />

                <BoxComp x={205} y={84} w={48} h={44} label="RECT" status={t.rectifier.status} onClick={() => onComponentClick(`${key}.rectifier`)}>
                    <path d="M12,30 L36,14 M16,16 L24,16 M24,28 L32,28" stroke="#94a3b8" strokeWidth="1.8" />
                    {showThermal && <text x="24" y="40" textAnchor="middle" className="fill-amber-300 text-[7.5px] font-mono">{t.rectifier.temperature.toFixed(0)}°C</text>}
                </BoxComp>

                {/* DC Link & Battery */}
                <PowerLine d="M253,106 L365,106" energized={t.dcBusVoltage > 50} voltageLevel="225DC" thick />
                <PowerLine d="M308,106 L308,142" energized={t.dcBusVoltage > 50} voltageLevel="225DC" thick />
                <Breaker x={308} y={156} label={bIds.qf1.replace('_', '-')} isOpen={!breakers[bIds.qf1]} isEnergized={t.dcBusVoltage > 50 || t.battery.chargeLevel > 0} isBlocked={blockedBreakerId === bIds.qf1} isHighlighted={highlightTarget === bIds.qf1} ansiColors={ansiColors} onClick={() => onBreakerToggle(bIds.qf1)} />
                <PowerLine d="M308,170 L308,180" energized={t.battery.chargeLevel > 0} voltageLevel="225DC" thick />
                <BoxComp x={284} y={180} w={48} h={32} label="" status={faults.batteryFault ? ComponentStatus.FAULT : ComponentStatus.NORMAL} onClick={() => onComponentClick(`${key}.battery`)}>
                    <text x="24" y="14" textAnchor="middle" className="fill-emerald-300 text-[9px] font-black">{t.battery.chargeLevel.toFixed(0)}%</text>
                    <text x="24" y="25" textAnchor="middle" className="fill-slate-300 text-[7px] font-mono">BATT</text>
                </BoxComp>
                {dcShort && (
                    <g transform="translate(308, 90)">
                        <rect x="-34" y="-8" width="68" height="14" rx="2" fill="#7f1d1d" stroke="#ef4444" className="animate-pulse" />
                        <text x="0" y="2" textAnchor="middle" className="fill-red-200 text-[7.5px] font-black">⚡ DC SHORT</text>
                    </g>
                )}

                {/* Inverter */}
                <BoxComp x={365} y={84} w={48} h={44} label="INV" status={t.inverter.status} onClick={() => onComponentClick(`${key}.inverter`)}>
                    <path d="M12,30 L36,14 M12,18 Q18,12 24,18 T36,18" fill="none" stroke="#4ade80" strokeWidth="1.6" />
                    {showThermal && <text x="24" y="40" textAnchor="middle" className="fill-amber-300 text-[7.5px] font-mono">{t.inverter.temperature.toFixed(0)}°C</text>}
                </BoxComp>
                <PowerLine d="M413,106 L445,106" energized={invLive} voltageLevel="110V" thick />
                <FlowDots d="M413,106 L445,106" energized={invLive && !stsByp} />

                {/* STS */}
                <BoxComp x={445} y={66} w={48} h={64} label="STS" status={ComponentStatus.NORMAL} onClick={() => onComponentClick(`${key}.staticSwitch`)}>
                    <line x1="24" y1="9" x2="24" y2="20" stroke={q2Live ? '#f59e0b' : '#475569'} strokeWidth="2" />
                    <line x1="0" y1="40" x2="18" y2="40" stroke={invLive ? '#22c55e' : '#475569'} strokeWidth="2" />
                    <line x1="24" y1="32" x2="48" y2="32" stroke={stsOutLive ? (stsByp ? '#f59e0b' : '#22c55e') : '#475569'} strokeWidth="2.2" />
                    <circle cx="24" cy="32" r="3" fill={stsByp ? '#f59e0b' : '#22c55e'} />
                    <text x="24" y="55" textAnchor="middle" className="fill-cyan-300 text-[7.5px] font-black">{stsByp ? 'BYP' : 'INV'}</text>
                </BoxComp>

                {/* STS -> Q4 -> ACDB */}
                <PowerLine d="M493,106 L526,106" energized={stsOutLive} voltageLevel={stsByp ? 'BYP' : '110V'} thick />
                <Breaker x={540} y={106} label={bIds.q4.replace('_', '-')} isOpen={!breakers[bIds.q4]} isEnergized={stsOutLive} isBlocked={blockedBreakerId === bIds.q4} isHighlighted={highlightTarget === bIds.q4} ansiColors={ansiColors} onClick={() => onBreakerToggle(bIds.q4)} />
                <PowerLine d="M554,106 L640,106" energized={busOutLive} voltageLevel={stsByp || breakers[bIds.q3] ? 'BYP' : '110V'} thick />
                <FlowDots d="M493,106 L640,106" energized={busOutLive && breakers[bIds.q4]} />
                {showValues && (
                    <text x="585" y="96" textAnchor="middle" className="fill-cyan-300 text-[8px] font-mono font-bold">
                        {(key === 'trainA' ? voltages.busA : voltages.busB).toFixed(0)}V
                    </text>
                )}
            </g>
        );
    };

    const busALive = voltages.busA > 50;
    const busBLive = voltages.busB > 50;
    const dstsFeedALive = busALive && breakers[DualBreakerId.CB_DSTS_A];
    const dstsFeedBLive = busBLive && breakers[DualBreakerId.CB_DSTS_B];
    const dstsOutLive = dsts.outputVolts > 50;

    return (
        <div className="relative w-full h-full bg-slate-950 flex items-center justify-center overflow-hidden">
            {/* Top-Right Controls */}
            <div className="absolute top-2 right-2 z-20 flex items-center gap-1.5">
                <button onClick={() => setAnsiColors(a => !a)} className="px-2 py-1 rounded text-[10px] font-bold border bg-slate-900/90 border-slate-700 text-slate-200 hover:border-cyan-400">
                    {ansiColors ? 'ANSI' : 'IEC'}
                </button>
                <button onClick={() => setShowValues(v => !v)} className={`px-2 py-1 rounded text-[10px] font-bold border ${showValues ? 'bg-cyan-800 border-cyan-400 text-white' : 'bg-slate-900/90 border-slate-700 text-slate-200'}`}>
                    {showValues ? 'VALUES ON' : 'VALUES OFF'}
                </button>
                <button onClick={() => setShowThermal(t => !t)} className={`px-2 py-1 rounded text-[10px] font-bold border ${showThermal ? 'bg-amber-800 border-amber-400 text-white' : 'bg-slate-900/90 border-slate-700 text-slate-200'}`}>
                    {showThermal ? 'THERMAL ON' : 'THERMAL OFF'}
                </button>
                <button onClick={() => setShowHints(h => !h)} className={`px-2 py-1 rounded text-[10px] font-bold border ${showHints ? 'bg-cyan-700 border-cyan-400 text-white' : 'bg-slate-900/90 border-slate-700 text-slate-200'}`}>
                    {showHints ? 'HINTS ON' : 'HINTS OFF'}
                </button>
            </div>

            {/* Bottom-Right Zoom */}
            <div className="absolute bottom-2 right-2 z-20 flex items-center gap-1 bg-slate-900/90 border border-slate-700 rounded px-1.5 py-0.5 text-[10px] font-bold">
                <button onClick={() => setZoom(z => Math.max(0.75, +(z - 0.1).toFixed(2)))} className="px-1.5 text-slate-200 hover:text-white">-</button>
                <button onClick={() => setZoom(1)} className="px-1.5 text-cyan-300">FIT</button>
                <button onClick={() => setZoom(z => Math.min(1.4, +(z + 0.1).toFixed(2)))} className="px-1.5 text-slate-200 hover:text-white">+</button>
            </div>

            {showHints && (
                <div className="absolute bottom-2 left-2 z-20 bg-slate-800/90 px-2.5 py-1 rounded border border-cyan-500/40 text-[10px] font-bold text-cyan-300">
                    💡 Click breakers, DSTS-1, DCS, or UPS blocks to operate
                </div>
            )}

            <svg viewBox="0 0 1160 540" className="w-full h-full select-none transition-transform duration-150" style={{ transform: `scale(${zoom})` }}>
                <text x="580" y="16" textAnchor="middle" className="fill-slate-200 text-[11px] font-black tracking-widest uppercase">
                    2N DUAL REDUNDANT UPS &amp; DOWNSTREAM DISTRIBUTION (ACDB-A/B · DSTS-1 · DCS · FIELD)
                </text>

                {/* UPSTREAM TRAINS */}
                {renderTrain('trainA', 22, 'UPS-A (TRAIN A)', voltages.utilityAInput, voltages.bypassAInput, { q1: DualBreakerId.Q1_A, q2: DualBreakerId.Q2_A, q3: DualBreakerId.Q3_A, q4: DualBreakerId.Q4_A, qf1: DualBreakerId.QF1_A }, faults.dcBusAShortCircuit)}
                {renderTrain('trainB', 268, 'UPS-B (TRAIN B)', voltages.utilityBInput, voltages.bypassBInput, { q1: DualBreakerId.Q1_B, q2: DualBreakerId.Q2_B, q3: DualBreakerId.Q3_B, q4: DualBreakerId.Q4_B, qf1: DualBreakerId.QF1_B }, faults.dcBusBShortCircuit)}

                {/* ACDB-A BUSBAR (x=640, y=68..235) */}
                <line x1="640" y1="68" x2="640" y2="235" stroke={busALive ? '#22c55e' : '#475569'} strokeWidth="5" strokeLinecap="round" />
                <text x="640" y="58" textAnchor="middle" className={`text-[9px] font-black ${busALive ? 'fill-emerald-300' : 'fill-slate-500'}`}>ACDB-A</text>
                {faults.busAShortCircuit && (
                    <g transform="translate(640, 155)">
                        <rect x="-38" y="-9" width="76" height="15" rx="2" fill="#7f1d1d" stroke="#ef4444" className="animate-pulse" />
                        <text x="0" y="2" textAnchor="middle" className="fill-red-200 text-[7.5px] font-black">⚡ BUS-A SHORT</text>
                    </g>
                )}

                {/* ACDB-B BUSBAR (x=640, y=300..470) */}
                <line x1="640" y1="300" x2="640" y2="470" stroke={busBLive ? '#22c55e' : '#475569'} strokeWidth="5" strokeLinecap="round" />
                <text x="640" y="290" textAnchor="middle" className={`text-[9px] font-black ${busBLive ? 'fill-emerald-300' : 'fill-slate-500'}`}>ACDB-B</text>
                {faults.busBShortCircuit && (
                    <g transform="translate(640, 385)">
                        <rect x="-38" y="-9" width="76" height="15" rx="2" fill="#7f1d1d" stroke="#ef4444" className="animate-pulse" />
                        <text x="0" y="2" textAnchor="middle" className="fill-red-200 text-[7.5px] font-black">⚡ BUS-B SHORT</text>
                    </g>
                )}

                {/* FEEDER 1: ACDB-A & ACDB-B -> DCS / SIS DUAL-PSU CABINET (y=75 & y=125) */}
                <PowerLine d="M640,78 L690,78" energized={busALive} thick />
                <Breaker x={704} y={78} label="CB-DCS-A" isOpen={!breakers[DualBreakerId.CB_DCS_A]} isEnergized={busALive} ansiColors={ansiColors} onClick={() => onBreakerToggle(DualBreakerId.CB_DCS_A)} />
                <PowerLine d="M718,78 L800,78" energized={loads.dcsPsuA} thick />
                <FlowDots d="M640,78 L800,78" energized={loads.dcsPsuA} />

                <PowerLine d="M640,320 L672,320 L672,120 L690,120" energized={busBLive} thick />
                <Breaker x={704} y={120} label="CB-DCS-B" isOpen={!breakers[DualBreakerId.CB_DCS_B]} isEnergized={busBLive} ansiColors={ansiColors} onClick={() => onBreakerToggle(DualBreakerId.CB_DCS_B)} />
                <PowerLine d="M718,120 L800,120" energized={loads.dcsPsuB} thick />
                <FlowDots d="M640,320 L672,320 L672,120 L800,120" energized={loads.dcsPsuB} />

                {/* DCS / SIS CABINET */}
                <g transform="translate(800, 52)" onClick={() => onComponentClick('dcs')} className="cursor-pointer group">
                    <rect width="165" height="96" rx="6" fill="#0f172a" stroke={loads.dcsDualLive ? '#22c55e' : '#ef4444'} strokeWidth="2" />
                    <text x="82" y="16" textAnchor="middle" className="fill-white text-[10px] font-black group-hover:fill-cyan-300">DCS / SIS CABINET</text>
                    <rect x="10" y="24" width="66" height="22" rx="3" fill={loads.dcsPsuA ? '#064e3b' : '#1e293b'} stroke={loads.dcsPsuA ? '#34d399' : '#475569'} />
                    <text x="43" y="38" textAnchor="middle" className="fill-slate-100 text-[8px] font-bold">PSU-A {loads.dcsPsuA ? 'ON' : 'OFF'}</text>
                    <rect x="10" y="56" width="66" height="22" rx="3" fill={loads.dcsPsuB ? '#064e3b' : '#1e293b'} stroke={loads.dcsPsuB ? '#34d399' : '#475569'} />
                    <text x="43" y="70" textAnchor="middle" className="fill-slate-100 text-[8px] font-bold">PSU-B {loads.dcsPsuB ? 'ON' : 'OFF'}</text>
                    <rect x="92" y="28" width="62" height="46" rx="3" fill="#020617" stroke={loads.dcsDualLive ? '#a855f7' : '#475569'} />
                    <text x="123" y="47" textAnchor="middle" className="fill-purple-300 text-[9px] font-black">{loads.dcs24VBus.toFixed(1)}V DC</text>
                    <text x="123" y="61" textAnchor="middle" className="fill-emerald-400 text-[8px] font-bold">{loads.dcsDualLive ? 'RUNNING' : 'DEAD'}</text>
                </g>

                {/* FEEDER 2: ACDB-A & ACDB-B -> DOWNSTREAM STATIC SWITCH (DSTS-1) */}
                <PowerLine d="M640,185 L710,185 L710,242" energized={busALive} thick />
                <Breaker x={745} y={242} label="CB-DSTS-A" isOpen={!breakers[DualBreakerId.CB_DSTS_A]} isEnergized={busALive} isHighlighted={highlightTarget === DualBreakerId.CB_DSTS_A} ansiColors={ansiColors} onClick={() => onBreakerToggle(DualBreakerId.CB_DSTS_A)} />
                <PowerLine d="M759,242 L808,242" energized={dstsFeedALive} thick />
                <FlowDots d="M640,185 L710,185 L710,242 L808,242" energized={dstsFeedALive && dsts.selectedSource === 'A' && dstsOutLive} />

                <PowerLine d="M640,355 L710,355 L710,295" energized={busBLive} thick />
                <Breaker x={745} y={295} label="CB-DSTS-B" isOpen={!breakers[DualBreakerId.CB_DSTS_B]} isEnergized={busBLive} ansiColors={ansiColors} onClick={() => onBreakerToggle(DualBreakerId.CB_DSTS_B)} />
                <PowerLine d="M759,295 L808,295" energized={dstsFeedBLive} thick />
                <FlowDots d="M640,355 L710,355 L710,295 L808,295" energized={dstsFeedBLive && dsts.selectedSource === 'B' && dstsOutLive} />

                {/* DOWNSTREAM STATIC TRANSFER SWITCH (DSTS-1) */}
                <g transform="translate(808, 212)" onClick={() => onComponentClick('dsts')} className="cursor-pointer group">
                    <rect width="102" height="114" rx="6" fill="#0f172a" stroke={dsts.faulted ? '#ef4444' : dstsOutLive ? '#22d3ee' : '#475569'} strokeWidth="2.2" />
                    <text x="51" y="15" textAnchor="middle" className="fill-cyan-300 text-[9.5px] font-black group-hover:text-white">DSTS-1 (STS)</text>
                    <text x="51" y="26" textAnchor="middle" className="fill-slate-300 text-[7.5px] font-mono">&lt;4ms · ΔΦ {dsts.syncError.toFixed(1)}°</text>
                    <line x1="0" y1="30" x2="36" y2="30" stroke={dstsFeedALive ? '#22c55e' : '#475569'} strokeWidth="2.2" />
                    <line x1="0" y1="83" x2="36" y2="83" stroke={dstsFeedBLive ? '#22c55e' : '#475569'} strokeWidth="2.2" />
                    <line x1="36" y1={dsts.selectedSource === 'A' ? 30 : 83} x2="68" y2="57" stroke={dstsOutLive ? '#22d3ee' : '#ef4444'} strokeWidth="2.6" />
                    <line x1="68" y1="57" x2="102" y2="57" stroke={dstsOutLive ? '#22c55e' : '#475569'} strokeWidth="2.4" />
                    <circle cx="36" cy="30" r="3" fill={dsts.selectedSource === 'A' ? '#22c55e' : '#475569'} />
                    <circle cx="36" cy="83" r="3" fill={dsts.selectedSource === 'B' ? '#22c55e' : '#475569'} />
                    <text x="51" y="104" textAnchor="middle" className="fill-emerald-300 text-[8.5px] font-black">
                        {dsts.faulted ? 'FAULTED' : `ACTIVE: BUS ${dsts.selectedSource}`}
                    </text>
                </g>

                {/* DSTS-1 -> CB-FIELD -> FIELD INSTRUMENTS */}
                <PowerLine d="M910,269 L940,269" energized={dstsOutLive} thick />
                <Breaker x={954} y={269} label="CB-FIELD" isOpen={!breakers[DualBreakerId.CB_FIELD]} isEnergized={dstsOutLive} ansiColors={ansiColors} onClick={() => onBreakerToggle(DualBreakerId.CB_FIELD)} />
                <PowerLine d="M968,269 L1005,269" energized={loads.fieldLive} thick />
                <FlowDots d="M910,269 L1005,269" energized={loads.fieldLive} />

                <g transform="translate(1005, 222)" onClick={() => onComponentClick('field')} className="cursor-pointer group">
                    <rect width="140" height="94" rx="6" fill="#0f172a" stroke={loads.fieldLive ? '#22c55e' : '#ef4444'} strokeWidth="2" />
                    <text x="70" y="18" textAnchor="middle" className="fill-white text-[9.5px] font-black group-hover:fill-cyan-300">FIELD INSTRUMENTS</text>
                    <text x="70" y="34" textAnchor="middle" className="fill-slate-300 text-[8px]">Transmitters · Solenoids</text>
                    <text x="70" y="47" textAnchor="middle" className="fill-slate-300 text-[8px]">Analyzers · F&amp;G Panel</text>
                    <text x="70" y="68" textAnchor="middle" className={`text-[9.5px] font-black ${loads.fieldLive ? 'fill-emerald-400' : 'fill-red-400'}`}>
                        {loads.fieldLive ? `ENERGIZED (${loads.fieldKW.toFixed(0)} kW)` : 'POWER LOSS'}
                    </text>
                    <text x="70" y="82" textAnchor="middle" className="fill-cyan-300 text-[7.5px] font-mono">VIA DSTS-1 (BUS {dsts.selectedSource})</text>
                </g>

                {/* FEEDER 3: SINGLE-CORD ESSENTIAL LOAD (ACDB-A ONLY - NO DSTS) */}
                <PowerLine d="M640,225 L678,225 L678,430 L820,430" energized={busALive} thick />
                <Breaker x={834} y={430} label="CB-SINGLE" isOpen={!breakers[DualBreakerId.CB_SINGLE]} isEnergized={busALive} ansiColors={ansiColors} onClick={() => onBreakerToggle(DualBreakerId.CB_SINGLE)} />
                <PowerLine d="M848,430 L965,430" energized={loads.singleCordLive} thick />
                <FlowDots d="M640,225 L678,225 L678,430 L965,430" energized={loads.singleCordLive} />

                <g transform="translate(965, 392)">
                    <rect width="175" height="76" rx="6" fill="#0f172a" stroke={loads.singleCordLive ? '#22c55e' : '#ef4444'} strokeWidth="1.8" />
                    <text x="87" y="18" textAnchor="middle" className="fill-white text-[9px] font-black">SINGLE-CORD LOAD</text>
                    <text x="87" y="32" textAnchor="middle" className="fill-slate-400 text-[8px]">ACDB-A Only (No DSTS)</text>
                    <text x="87" y="52" textAnchor="middle" className={`text-[9px] font-black ${loads.singleCordLive ? 'fill-emerald-400' : 'fill-red-400 animate-pulse'}`}>
                        {loads.singleCordLive ? `ONLINE (${loads.singleCordKW.toFixed(0)} kW)` : 'LOST ON BUS-A FAIL'}
                    </text>
                </g>
            </svg>
        </div>
    );
};
