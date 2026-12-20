import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { DualSimulationState, DualBreakerId, ComponentStatus } from '../dual_types';

interface DualSLDProps {
    state: DualSimulationState;
    onBreakerToggle: (id: DualBreakerId) => void;
    onComponentClick: (comp: string) => void;
    blockedBreakerId?: string | null;
    highlightTarget?: string | null;
}

const Node = ({ x, y, color = '#22c55e' }: { x: number; y: number; color?: string }) => (
    <circle cx={x} cy={y} r="3.2" fill={color} stroke="#0f172a" strokeWidth="1" />
);

const Capacitor = ({ x, y, fault }: { x: number; y: number; fault?: boolean }) => (
    <g transform={`translate(${x}, ${y})`}>
        <line x1="-8" y1="-3" x2="8" y2="-3" stroke={fault ? '#ef4444' : '#eab308'} strokeWidth="2" />
        <line x1="-8" y1="3" x2="8" y2="3" stroke={fault ? '#ef4444' : '#eab308'} strokeWidth="2" />
        {fault && <text x="12" y="3" className="fill-red-400 text-[6.5px] font-black animate-pulse">RIPPLE</text>}
    </g>
);

const GroundIndicator = ({ x, y, fault }: { x: number; y: number; fault?: boolean }) => (
    <g transform={`translate(${x}, ${y})`}>
        <line x1="0" y1="0" x2="10" y2="0" stroke={fault ? '#ef4444' : '#22c55e'} strokeWidth="1.4" />
        <line x1="10" y1="-5" x2="10" y2="5" stroke={fault ? '#ef4444' : '#22c55e'} strokeWidth="1.6" />
        <line x1="13" y1="-3" x2="13" y2="3" stroke={fault ? '#ef4444' : '#22c55e'} strokeWidth="1.4" />
        <line x1="16" y1="-1.5" x2="16" y2="1.5" stroke={fault ? '#ef4444' : '#22c55e'} strokeWidth="1.2" />
        <text x="20" y="3" className={`text-[6.5px] font-mono font-bold ${fault ? 'fill-red-400 animate-pulse' : 'fill-emerald-400/90'}`}>
            {fault ? 'GND FAULT' : 'HRG OK'}
        </text>
    </g>
);

const ThreePhaseTick = ({ x, y, color }: { x: number; y: number; color: string }) => (
    <g transform={`translate(${x}, ${y})`} stroke={color} strokeWidth="1.2" opacity="0.8">
        <line x1="-4" y1="-5" x2="0" y2="5" />
        <line x1="0" y1="-5" x2="4" y2="5" />
        <line x1="4" y1="-5" x2="8" y2="5" />
    </g>
);

const PowerLine = ({ d, energized, voltageLevel = '110V', thick = false, warning = false }: {
    d: string; energized: boolean; voltageLevel?: '415V' | '225DC' | '110V' | 'BYP' | '24DC'; thick?: boolean; warning?: boolean;
}) => {
    const levelColorMap: Record<string, string> = {
        '415V': '#38bdf8',   // 415V AC Utility Input (Cyan)
        'BYP': '#f59e0b',    // Bypass AC (Amber)
        '225DC': '#eab308',  // 225V DC Link / Battery (Gold)
        '110V': '#22c55e',   // 110V AC Regulated Output (Green)
        '24DC': '#a855f7',   // 24V DC DCS / Control Bus (Violet)
    };
    const color = energized ? (warning ? '#f59e0b' : (levelColorMap[voltageLevel] || '#22c55e')) : '#64748b';
    const w = thick ? 3.5 : 2.5;
    return (
        <>
            {energized && (
                <path d={d} fill="none" stroke={color} strokeWidth={w + 4} opacity={0.14} strokeLinecap="round" strokeLinejoin="round" />
            )}
            <path d={d} fill="none" stroke={color} strokeWidth={w} opacity={energized ? 0.96 : 0.48} strokeLinecap="round" strokeLinejoin="round" className="transition-colors duration-200" />
        </>
    );
};

const FlowDots = ({ d, energized, color = '#ecfdf5' }: { d: string; energized: boolean; color?: string }) => {
    if (!energized) return null;
    return (
        <g pointerEvents="none">
            <circle r="2.4" fill={color} opacity="0.95">
                <animateMotion dur="1.4s" repeatCount="indefinite" path={d} />
            </circle>
            <circle r="2.4" fill={color} opacity="0.75">
                <animateMotion dur="1.4s" begin="0.7s" repeatCount="indefinite" path={d} />
            </circle>
        </g>
    );
};

const Transformer = ({ x, y, energized }: { x: number; y: number; energized: boolean }) => (
    <g transform={`translate(${x}, ${y})`}>
        <circle cx="-5" cy="0" r="8" fill="#0f172a" stroke={energized ? '#38bdf8' : '#475569'} strokeWidth="1.8" />
        <circle cx="5" cy="0" r="8" fill="#0f172a" stroke={energized ? '#f59e0b' : '#475569'} strokeWidth="1.8" />
        {energized && <text x="0" y="-12" textAnchor="middle" className="fill-amber-300 text-[6.5px] font-mono font-bold">CHARGED</text>}
        <text x="0" y="16" textAnchor="middle" className="fill-slate-400 text-[6.5px] font-mono">415/110V</text>
    </g>
);

const Breaker = ({ x, y, label, rating, isOpen, isEnergized, isBlocked, isHighlighted, locked, tripped, vertical = false, ansiColors, onClick }: {
    x: number; y: number; label: string; rating?: string; isOpen: boolean; isEnergized: boolean; isBlocked?: boolean; isHighlighted?: boolean; locked?: boolean; tripped?: boolean; vertical?: boolean; ansiColors?: boolean; onClick: () => void;
}) => {
    const closedColor = ansiColors ? '#ef4444' : '#22c55e';
    const openColor = ansiColors ? '#22c55e' : '#ef4444';
    const color = isBlocked ? '#f59e0b' : isOpen ? openColor : closedColor;

    return (
        <g transform={`translate(${x}, ${y})`} onClick={onClick} className="cursor-pointer group">
            <rect x="-20" y="-20" width="40" height="40" fill="transparent" />
            {isHighlighted && <rect x="-17" y="-17" width="34" height="34" rx="4" fill="none" stroke="#22d3ee" strokeWidth="1.6" className="animate-pulse" />}

            {vertical ? (
                <>
                    <line x1="0" y1="-15" x2="0" y2="-7" stroke={isEnergized ? '#94a3b8' : '#475569'} strokeWidth="2.4" />
                    <line x1="0" y1="7" x2="0" y2="15" stroke={isEnergized && !isOpen ? '#94a3b8' : '#475569'} strokeWidth="2.4" />
                    <rect x="-10" y="-11" width="20" height="22" rx="3" fill="#0f172a" stroke={color} strokeWidth="1.8" />
                    <motion.line
                        x1="0" y1="-6" x2="0" y2="6"
                        stroke={color} strokeWidth="2.6" strokeLinecap="round"
                        animate={{ rotate: isOpen ? 38 : 0 }}
                        style={{ originX: '0px', originY: '-6px' }}
                        transition={{ type: 'spring', stiffness: 260, damping: 20 }}
                    />
                    <circle cx="0" cy="-6" r="1.8" fill={color} />
                    <circle cx="0" cy="6" r="1.8" fill={isOpen ? '#475569' : color} />
                    <text x="-15" y="-2" textAnchor="end" className="fill-slate-100 text-[8.5px] font-bold group-hover:fill-cyan-300">{label}</text>
                    {rating && <text x="-15" y="9" textAnchor="end" className="fill-amber-300/90 text-[7px] font-mono font-bold">{rating}</text>}
                </>
            ) : (
                <>
                    <line x1="-15" y1="0" x2="-7" y2="0" stroke={isEnergized ? '#94a3b8' : '#475569'} strokeWidth="2.4" />
                    <line x1="7" y1="0" x2="15" y2="0" stroke={isEnergized && !isOpen ? '#94a3b8' : '#475569'} strokeWidth="2.4" />
                    <rect x="-11" y="-10" width="22" height="20" rx="3" fill="#0f172a" stroke={color} strokeWidth="1.8" />
                    <motion.line
                        x1="-6" y1="0" x2="6" y2="0"
                        stroke={color} strokeWidth="2.6" strokeLinecap="round"
                        animate={{ rotate: isOpen ? -38 : 0 }}
                        style={{ originX: '-6px', originY: '0px' }}
                        transition={{ type: 'spring', stiffness: 260, damping: 20 }}
                    />
                    <circle cx="-6" cy="0" r="1.8" fill={color} />
                    <circle cx="6" cy="0" r="1.8" fill={isOpen ? '#475569' : color} />
                    {locked && (
                        <g transform="translate(10, -10)">
                            <circle r="4.5" fill="#7f1d1d" stroke="#ef4444" strokeWidth="1" />
                            <text x="0" y="2.2" textAnchor="middle" className="fill-white text-[5.5px] font-black">L</text>
                        </g>
                    )}
                    {tripped && (
                        <g transform="translate(0, 26)">
                            <rect x="-13" y="-6" width="26" height="10" rx="2" fill="#991b1b" stroke="#ef4444" strokeWidth="0.8" />
                            <text x="0" y="1.5" textAnchor="middle" className="fill-white text-[6px] font-black animate-pulse">TRIP</text>
                        </g>
                    )}
                    <text x="0" y="-13" textAnchor="middle" className="fill-slate-100 text-[8.5px] font-bold group-hover:fill-cyan-300">{label}</text>
                    {rating && <text x="0" y="19" textAnchor="middle" className="fill-amber-300/90 text-[7px] font-mono font-bold">{rating}</text>}
                </>
            )}
        </g>
    );
};

const StaticSwitchInternal = ({ mode, inFlowing, byFlowing, bypassLive, invLive }: {
    mode: 'INVERTER' | 'BYPASS'; inFlowing: boolean; byFlowing: boolean; bypassLive: boolean; invLive: boolean;
}) => (
    <g>
        {/* Top Bypass SCR pair (connects at x=28, y=0) */}
        <line x1="28" y1="0" x2="28" y2="16" stroke={bypassLive ? '#f59e0b' : '#475569'} strokeWidth="2.2" />
        <polygon points="21,16 35,16 28,28" fill={byFlowing ? '#f59e0b' : '#1e293b'} stroke={bypassLive ? '#f59e0b' : '#475569'} strokeWidth="1.2" />
        {byFlowing && <circle cx="28" cy="21" r="7" fill="#f59e0b" opacity="0.2" className="animate-ping" />}
        <line x1="28" y1="28" x2="42" y2="40" stroke={byFlowing ? '#f59e0b' : '#475569'} strokeWidth="2" />
        <text x="8" y="14" className={`text-[6.5px] font-black ${byFlowing ? 'fill-amber-300' : 'fill-slate-500'}`}>BYP</text>

        {/* Bottom Inverter SCR pair (connects at x=0, y=50) */}
        <line x1="0" y1="50" x2="16" y2="50" stroke={invLive ? '#22c55e' : '#475569'} strokeWidth="2.2" />
        <polygon points="16,43 16,57 28,50" fill={inFlowing ? '#22c55e' : '#1e293b'} stroke={invLive ? '#22c55e' : '#475569'} strokeWidth="1.2" />
        {inFlowing && <circle cx="21" cy="50" r="7" fill="#22c55e" opacity="0.2" className="animate-ping" />}
        <line x1="28" y1="50" x2="42" y2="40" stroke={inFlowing ? '#22c55e' : '#475569'} strokeWidth="2" />
        <text x="8" y="69" className={`text-[6.5px] font-black ${inFlowing ? 'fill-emerald-300' : 'fill-slate-500'}`}>INV</text>

        {/* Common output (exits at x=56, y=40) */}
        <circle cx="42" cy="40" r="3.2" fill={mode === 'BYPASS' ? (byFlowing ? '#f59e0b' : '#475569') : (inFlowing ? '#22c55e' : '#475569')} />
        <line x1="42" y1="40" x2="56" y2="40" stroke={mode === 'BYPASS' ? (byFlowing ? '#f59e0b' : '#475569') : (inFlowing ? '#22c55e' : '#475569')} strokeWidth="2.4" />
        <text x="45" y="72" textAnchor="middle" className={`text-[6px] font-black ${mode === 'BYPASS' ? 'fill-amber-300' : 'fill-emerald-300'}`}>
            {mode === 'BYPASS' ? 'ON BYP' : 'ON INV'}
        </text>
    </g>
);

const BoxComp = ({ x, y, w, h, label, status, onClick, children }: any) => {
    const border = status === ComponentStatus.FAULT ? '#ef4444' : status === ComponentStatus.NORMAL ? '#22c55e' : status === ComponentStatus.STARTING ? '#f59e0b' : '#475569';
    return (
        <g transform={`translate(${x}, ${y})`} onClick={onClick} className="cursor-pointer group">
            <rect width={w} height={h} rx="5" fill="#0f172a" stroke={border} strokeWidth="2" />
            {label && <text x={w / 2} y="-6" textAnchor="middle" className="fill-slate-100 text-[9px] font-black group-hover:fill-cyan-300">{label}</text>}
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

    // Hero UPS Trains occupy x = 10..760 (65% of 1160px width)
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
        const isDischarging = t.battery.current < -0.5;
        const isCharging = t.battery.current > 0.5;

        return (
            <g transform={`translate(0, ${yOff})`}>
                <rect x="8" y="4" width="750" height="226" rx="7" fill="#0f172a" fillOpacity="0.45" stroke="#1e293b" strokeWidth="1.2" />
                {/* Maintenance Bypass Interlock Zone */}
                <rect x="225" y="10" width="490" height="62" rx="4" fill="none" stroke="#f59e0b" strokeOpacity="0.28" strokeWidth="1" strokeDasharray="4 3" />
                <rect x="16" y="10" width="96" height="17" rx="3" fill="#0c4a6e" />
                <text x="64" y="22" textAnchor="middle" className="fill-cyan-300 text-[10.5px] font-black">{title}</text>

                {/* Utility B (Bypass) */}
                <rect x="16" y="40" width="78" height="22" rx="3" fill={bypLive ? '#78350f' : '#1e293b'} fillOpacity="0.55" stroke={bypLive ? '#f59e0b' : '#475569'} />
                <circle cx="25" cy="51" r="3" fill={bypLive ? '#22c55e' : '#ef4444'} />
                <text x="58" y="54" textAnchor="middle" className={`text-[9.5px] font-bold ${bypLive ? 'fill-amber-300' : 'fill-slate-500'}`}>UTILITY-B</text>

                {/* Utility A (Mains) */}
                <rect x="16" y="104" width="78" height="22" rx="3" fill={uLive ? '#164e63' : '#1e293b'} fillOpacity="0.55" stroke={uLive ? '#22d3ee' : '#475569'} />
                <circle cx="25" cy="115" r="3" fill={uLive ? '#22c55e' : '#ef4444'} />
                <text x="58" y="118" textAnchor="middle" className={`text-[9.5px] font-bold ${uLive ? 'fill-cyan-300' : 'fill-slate-500'}`}>UTILITY-A</text>

                {/* Bypass Path (y=51) -> Transformer (x=130) -> Q2 (x=250) -> STS top (x=618, y=68) */}
                <PowerLine d="M94,51 L118,51" energized={bypLive} voltageLevel="415V" thick />
                <ThreePhaseTick x={103} y={51} color="#38bdf8" />
                <Transformer x={128} y={51} energized={bypLive} />
                <PowerLine d="M138,51 L235,51" energized={bypLive} voltageLevel="BYP" thick />
                <Node x={172} y={51} color={bypLive ? '#f59e0b' : '#475569'} />
                <text x="205" y="65" textAnchor="middle" className="fill-amber-400/90 text-[7.5px] font-mono font-bold">110V BYP</text>
                <Breaker x={250} y={51} label={bIds.q2.replace('_', '-')} rating="400A" isOpen={!breakers[bIds.q2]} isEnergized={bypLive} isBlocked={blockedBreakerId === bIds.q2} isHighlighted={highlightTarget === bIds.q2} ansiColors={ansiColors} onClick={() => onBreakerToggle(bIds.q2)} />
                <PowerLine d="M265,51 L618,51 L618,68" energized={q2Live} voltageLevel="BYP" thick />
                <FlowDots d="M94,51 L618,51 L618,68" energized={q2Live && stsByp} color="#fbbf24" />

                {/* Maintenance Bypass (y=26, Q3 at x=400, joins STS output bus at x=738, y=108) */}
                <text x="505" y="19" textAnchor="middle" className="fill-orange-400 text-[9px] font-bold">MAINT BYPASS</text>
                <PowerLine d="M172,51 L172,26 L385,26" energized={bypLive} voltageLevel="BYP" />
                <Breaker x={400} y={26} label={bIds.q3.replace('_', '-')} rating="400A" isOpen={!breakers[bIds.q3]} isEnergized={bypLive} isBlocked={blockedBreakerId === bIds.q3} isHighlighted={highlightTarget === bIds.q3} locked={t.staticSwitch.mode !== 'BYPASS'} ansiColors={ansiColors} onClick={() => onBreakerToggle(bIds.q3)} />
                <PowerLine d="M415,26 L738,26 L738,108" energized={breakers[bIds.q3] && bypLive} voltageLevel="BYP" thick />
                <FlowDots d="M172,51 L172,26 L738,26 L738,108" energized={breakers[bIds.q3] && bypLive} color="#fbbf24" />

                {/* Mains -> Q1 (x=172) -> Rectifier (x=250..314) */}
                <PowerLine d="M94,115 L157,115" energized={uLive} voltageLevel="415V" thick />
                <ThreePhaseTick x={122} y={115} color="#38bdf8" />
                <Breaker x={172} y={115} label={bIds.q1.replace('_', '-')} rating="250A" isOpen={!breakers[bIds.q1]} isEnergized={uLive} isBlocked={blockedBreakerId === bIds.q1} isHighlighted={highlightTarget === bIds.q1} tripped={dcShort} ansiColors={ansiColors} onClick={() => onBreakerToggle(bIds.q1)} />
                <PowerLine d="M187,115 L250,115" energized={uLive && breakers[bIds.q1]} voltageLevel="415V" thick />
                <FlowDots d="M94,115 L250,115" energized={uLive && breakers[bIds.q1] && t.rectifier.status === ComponentStatus.NORMAL} color="#38bdf8" />

                <BoxComp x={250} y={89} w={64} h={52} label="RECT" status={t.rectifier.status} onClick={() => onComponentClick(`${key}.rectifier`)}>
                    <path d="M18,34 L32,16 L46,34 Z" fill="none" stroke={t.rectifier.status === ComponentStatus.NORMAL ? '#22c55e' : '#64748b'} strokeWidth="1.8" />
                    <line x1="18" y1="16" x2="46" y2="16" stroke="#94a3b8" strokeWidth="1.5" />
                    {showThermal && <text x="32" y="46" textAnchor="middle" className="fill-amber-300 text-[8px] font-mono">{t.rectifier.temperature.toFixed(0)}°C</text>}
                </BoxComp>

                {/* DC Link (x=314..468) & Vertical Battery Breaker QF1 (x=391, y=156) */}
                <PowerLine d="M314,115 L468,115" energized={t.dcBusVoltage > 50} voltageLevel="225DC" thick />
                <Node x={391} y={115} color={t.dcBusVoltage > 50 ? '#eab308' : '#475569'} />
                <text x="391" y="103" textAnchor="middle" className="fill-yellow-400 text-[8px] font-mono font-bold">⚡ +225VDC</text>
                <PowerLine d="M391,115 L391,141" energized={t.dcBusVoltage > 50} voltageLevel="225DC" thick />
                <Capacitor x={356} y={115} fault={faults.dcLinkCapacitorFailure} />
                <GroundIndicator x={412} y={134} fault={faults.groundFault} />
                <Breaker x={391} y={156} label={bIds.qf1.replace('_', '-')} rating="400A" vertical isOpen={!breakers[bIds.qf1]} isEnergized={t.dcBusVoltage > 50 || t.battery.chargeLevel > 0} isBlocked={blockedBreakerId === bIds.qf1} isHighlighted={highlightTarget === bIds.qf1} tripped={dcShort} ansiColors={ansiColors} onClick={() => onBreakerToggle(bIds.qf1)} />
                <PowerLine d="M391,171 L391,184" energized={t.battery.chargeLevel > 0} voltageLevel="225DC" thick />
                {breakers[bIds.qf1] && (
                    <text x="415" y="160" className={`text-[7.5px] font-mono font-bold ${isDischarging ? 'fill-amber-400 animate-pulse' : isCharging ? 'fill-cyan-300' : 'fill-slate-400'}`}>
                        {isDischarging ? '▲ DISCHG' : isCharging ? '▼ CHG' : 'FLOAT'}
                    </text>
                )}
                <BoxComp x={362} y={184} w={58} h={36} label="" status={faults.batteryFault ? ComponentStatus.FAULT : ComponentStatus.NORMAL} onClick={() => onComponentClick(`${key}.battery`)}>
                    <rect x="7" y="7" width="44" height="9" rx="1.5" fill="#1e293b" />
                    <rect x="7" y="7" width={Math.max(2, (44 * t.battery.chargeLevel) / 100)} height="9" rx="1.5" fill={t.battery.chargeLevel > 25 ? '#22c55e' : '#ef4444'} />
                    <text x="29" y="28" textAnchor="middle" className="fill-emerald-300 text-[9px] font-black">{t.battery.chargeLevel.toFixed(0)}% BATT</text>
                </BoxComp>
                {dcShort && (
                    <g transform="translate(391, 86)">
                        <rect x="-36" y="-8" width="72" height="14" rx="2" fill="#7f1d1d" stroke="#ef4444" className="animate-pulse" />
                        <text x="0" y="2" textAnchor="middle" className="fill-red-200 text-[7.5px] font-black">⚡ DC SHORT</text>
                    </g>
                )}

                {/* Inverter (x=468..532) -> STS bottom (x=590, y=118) */}
                <BoxComp x={468} y={89} w={64} h={52} label="INV" status={t.inverter.status} onClick={() => onComponentClick(`${key}.inverter`)}>
                    <circle cx="32" cy="23" r="12" fill="none" stroke={invLive ? '#4ade80' : '#64748b'} strokeWidth="1.6" />
                    <path d="M24,23 Q28,16 32,23 T40,23" fill="none" stroke={invLive ? '#4ade80' : '#64748b'} strokeWidth="1.8" />
                    <rect x="14" y="38" width="36" height="11" rx="2" fill="#166534" />
                    <text x="32" y="46.5" textAnchor="middle" className="fill-white text-[7.5px] font-black">{t.inverter.loadPct.toFixed(0)}% LOAD</text>
                    {showThermal && <text x="32" y="62" textAnchor="middle" className="fill-amber-300 text-[8px] font-mono">{t.inverter.temperature.toFixed(0)}°C</text>}
                </BoxComp>
                <PowerLine d="M532,118 L590,118" energized={invLive} voltageLevel="110V" thick />
                <FlowDots d="M532,118 L590,118" energized={invLive && !stsByp} />

                {/* STS (x=590..646, y=68..146) */}
                <BoxComp x={590} y={68} w={56} h={78} label="STS" status={ComponentStatus.NORMAL} onClick={() => onComponentClick(`${key}.staticSwitch`)}>
                    <StaticSwitchInternal
                        mode={t.staticSwitch.mode}
                        inFlowing={!stsByp && invLive}
                        byFlowing={stsByp && q2Live}
                        bypassLive={q2Live}
                        invLive={invLive}
                    />
                </BoxComp>

                {/* STS out (x=646, y=108) -> Q4 (x=692, y=108) -> Maint tie (x=738, y=108) -> ACDB (x=786, y=108) */}
                <PowerLine d="M646,108 L677,108" energized={stsOutLive} voltageLevel={stsByp ? 'BYP' : '110V'} thick />
                <circle cx="670" cy="92" r="3.5" fill={t.staticSwitch.syncError < 5 && invLive ? '#22c55e' : '#ef4444'} />
                <text x="670" y="85" textAnchor="middle" className="fill-slate-400 text-[6.5px] font-mono font-bold">25</text>
                <Breaker x={692} y={108} label={bIds.q4.replace('_', '-')} rating="400A" isOpen={!breakers[bIds.q4]} isEnergized={stsOutLive} isBlocked={blockedBreakerId === bIds.q4} isHighlighted={highlightTarget === bIds.q4} tripped={key === 'trainA' ? faults.busAShortCircuit : faults.busBShortCircuit} ansiColors={ansiColors} onClick={() => onBreakerToggle(bIds.q4)} />
                <PowerLine d="M707,108 L786,108" energized={busOutLive} voltageLevel={stsByp || breakers[bIds.q3] ? 'BYP' : '110V'} thick />
                <Node x={738} y={108} color={busOutLive ? '#22c55e' : '#475569'} />
                <FlowDots d="M646,108 L786,108" energized={busOutLive && breakers[bIds.q4]} />
                {showValues && (
                    <text x="762" y="96" textAnchor="middle" className="fill-cyan-300 text-[8.5px] font-mono font-bold">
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
        <div className="relative w-full h-full bg-[#060d1b] flex items-center justify-center overflow-hidden">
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

            <svg viewBox="0 0 1160 550" className="w-full h-full select-none transition-transform duration-150" style={{ transform: `scale(${zoom})` }}>
                <defs>
                    <pattern id="dual-grid" width="28" height="28" patternUnits="userSpaceOnUse">
                        <path d="M 28 0 L 0 0 0 28" fill="none" stroke="#1e293b" strokeWidth="0.6" />
                    </pattern>
                </defs>
                <rect width="1160" height="550" fill="url(#dual-grid)" />

                <text x="580" y="16" textAnchor="middle" className="fill-slate-200 text-[11px] font-black tracking-widest uppercase">
                    2N DUAL REDUNDANT UPS &amp; DOWNSTREAM DISTRIBUTION (ACDB-A/B · DSTS-1 · DCS · FIELD)
                </text>

                {/* HERO UPSTREAM UPS TRAINS (65% width) */}
                {renderTrain('trainA', 22, 'UPS-A (TRAIN A)', voltages.utilityAInput, voltages.bypassAInput, { q1: DualBreakerId.Q1_A, q2: DualBreakerId.Q2_A, q3: DualBreakerId.Q3_A, q4: DualBreakerId.Q4_A, qf1: DualBreakerId.QF1_A }, faults.dcBusAShortCircuit)}
                {renderTrain('trainB', 268, 'UPS-B (TRAIN B)', voltages.utilityBInput, voltages.bypassBInput, { q1: DualBreakerId.Q1_B, q2: DualBreakerId.Q2_B, q3: DualBreakerId.Q3_B, q4: DualBreakerId.Q4_B, qf1: DualBreakerId.QF1_B }, faults.dcBusBShortCircuit)}

                {/* ACDB-A BUSBAR (x=786, y=68..235) */}
                <line x1="786" y1="68" x2="786" y2="235" stroke={busALive ? '#22c55e' : '#475569'} strokeWidth="5.5" strokeLinecap="round" />
                <Node x={786} y={130} color={busALive ? '#22c55e' : '#475569'} />
                <text x="786" y="57" textAnchor="middle" className={`text-[9.5px] font-black ${busALive ? 'fill-emerald-300' : 'fill-slate-500'}`}>ACDB-A</text>
                {showValues && <text x="786" y="47" textAnchor="middle" className="fill-cyan-300 text-[7.5px] font-mono font-bold">{state.busAAmps.toFixed(0)}A</text>}
                {faults.busAShortCircuit && (
                    <g transform="translate(786, 155)">
                        <rect x="-38" y="-9" width="76" height="15" rx="2" fill="#7f1d1d" stroke="#ef4444" className="animate-pulse" />
                        <text x="0" y="2" textAnchor="middle" className="fill-red-200 text-[7.5px] font-black">⚡ BUS-A SHORT</text>
                    </g>
                )}

                {/* ACDB-B BUSBAR (x=786, y=300..470) */}
                <line x1="786" y1="300" x2="786" y2="470" stroke={busBLive ? '#22c55e' : '#475569'} strokeWidth="5.5" strokeLinecap="round" />
                <Node x={786} y={376} color={busBLive ? '#22c55e' : '#475569'} />
                <text x="786" y="290" textAnchor="middle" className={`text-[9.5px] font-black ${busBLive ? 'fill-emerald-300' : 'fill-slate-500'}`}>ACDB-B</text>
                {showValues && <text x="786" y="280" textAnchor="middle" className="fill-cyan-300 text-[7.5px] font-mono font-bold">{state.busBAmps.toFixed(0)}A</text>}
                {faults.busBShortCircuit && (
                    <g transform="translate(786, 385)">
                        <rect x="-38" y="-9" width="76" height="15" rx="2" fill="#7f1d1d" stroke="#ef4444" className="animate-pulse" />
                        <text x="0" y="2" textAnchor="middle" className="fill-red-200 text-[7.5px] font-black">⚡ BUS-B SHORT</text>
                    </g>
                )}

                {/* FEEDER 1: DCS / SIS DUAL-PSU CABINET (Compact x=925..1142) */}
                <PowerLine d="M786,74 L845,74" energized={busALive} thick />
                <Node x={786} y={74} color={busALive ? '#22c55e' : '#475569'} />
                <Breaker x={860} y={74} label="CB-DCS-A" rating="100A" isOpen={!breakers[DualBreakerId.CB_DCS_A]} isEnergized={busALive} tripped={Boolean(faults.dcsShortCircuit)} ansiColors={ansiColors} onClick={() => onBreakerToggle(DualBreakerId.CB_DCS_A)} />
                <PowerLine d="M875,74 L925,74" energized={loads.dcsPsuA} thick />
                <FlowDots d="M786,74 L925,74" energized={loads.dcsPsuA} />

                {/* Bridge hop arcs where CB-DCS-B crosses CB-DSTS-A (y=184) and CB-SINGLE (y=225) */}
                <PowerLine d="M786,312 L814,312 L814,230 M814,220 A5,5 0 0 1 814,230 M814,220 L814,189 M814,179 A5,5 0 0 1 814,189 M814,179 L814,116 L845,116" energized={busBLive} thick />
                <Node x={786} y={312} color={busBLive ? '#22c55e' : '#475569'} />
                <Breaker x={860} y={116} label="CB-DCS-B" rating="100A" isOpen={!breakers[DualBreakerId.CB_DCS_B]} isEnergized={busBLive} tripped={Boolean(faults.dcsShortCircuit)} ansiColors={ansiColors} onClick={() => onBreakerToggle(DualBreakerId.CB_DCS_B)} />
                <PowerLine d="M875,116 L925,116" energized={loads.dcsPsuB} thick />
                <FlowDots d="M786,312 L814,312 L814,116 L925,116" energized={loads.dcsPsuB} />

                <g transform="translate(925, 48)" onClick={() => onComponentClick('dcs')} className="cursor-pointer group">
                    <rect width="215" height="92" rx="6" fill="#0f172a" stroke={loads.dcsDualLive ? '#22c55e' : '#ef4444'} strokeWidth="2" />
                    <text x="107" y="15" textAnchor="middle" className="fill-white text-[9.5px] font-black group-hover:fill-cyan-300">DCS / SIS CABINET (24V)</text>
                    <rect x="10" y="23" width="76" height="24" rx="3" fill={loads.dcsPsuA ? '#064e3b' : '#1e293b'} stroke={loads.dcsPsuA ? '#34d399' : '#475569'} />
                    <text x="48" y="38" textAnchor="middle" className="fill-slate-100 text-[7.5px] font-bold">PSU-A {loads.dcsPsuA ? 'ON' : 'OFF'}</text>
                    <rect x="10" y="55" width="76" height="24" rx="3" fill={loads.dcsPsuB ? '#064e3b' : '#1e293b'} stroke={loads.dcsPsuB ? '#34d399' : '#475569'} />
                    <text x="48" y="70" textAnchor="middle" className="fill-slate-100 text-[7.5px] font-bold">PSU-B {loads.dcsPsuB ? 'ON' : 'OFF'}</text>
                    {/* Redundant OR-ing diodes */}
                    <line x1="86" y1="35" x2="108" y2="46" stroke={loads.dcsPsuA ? '#a855f7' : '#475569'} strokeWidth="1.6" />
                    <polygon points="94,35 94,43 101,40" fill={loads.dcsPsuA ? '#a855f7' : '#475569'} />
                    <line x1="86" y1="67" x2="108" y2="56" stroke={loads.dcsPsuB ? '#a855f7' : '#475569'} strokeWidth="1.6" />
                    <polygon points="94,59 94,67 101,62" fill={loads.dcsPsuB ? '#a855f7' : '#475569'} />
                    <rect x="108" y="24" width="96" height="54" rx="3" fill="#020617" stroke={loads.dcsDualLive ? '#a855f7' : '#475569'} />
                    <text x="156" y="43" textAnchor="middle" className="fill-purple-300 text-[10px] font-black">{loads.dcs24VBus.toFixed(1)}V DC</text>
                    <text x="156" y="57" textAnchor="middle" className="fill-emerald-400 text-[8px] font-bold">{loads.dcsDualLive ? 'RUNNING' : 'DEAD'}</text>
                    <text x="156" y="71" textAnchor="middle" className="fill-slate-300 text-[7px] font-mono">
                        {showValues ? `${((loads.dcsPsuAAmps || 0) + (loads.dcsPsuBAmps || 0)).toFixed(0)}A` : `${loads.dcsKW.toFixed(0)} kW`}
                    </text>
                </g>

                {/* FEEDER 2: DSTS-1 (Pixel-exact connections: ACDB -> CB-DSTS -> DSTS-1 -> CB-FIELD -> FIELD) */}
                <PowerLine d="M786,184 L828,184 L828,236 L845,236" energized={busALive} thick />
                <Node x={786} y={184} color={busALive ? '#22c55e' : '#475569'} />
                <Node x={828} y={184} color={busALive ? '#22c55e' : '#475569'} />

                {/* DSTS-1 Wrap-Around Maintenance Bypass (CB-DSTS-MBP) */}
                <PowerLine d="M828,184 L935,184" energized={busALive} warning />
                <Breaker x={950} y={184} label="DSTS-MBP" rating="200A" isOpen={!breakers[DualBreakerId.CB_DSTS_MBP]} isEnergized={busALive} locked={dsts.selectedSource !== 'A'} ansiColors={ansiColors} onClick={() => onBreakerToggle(DualBreakerId.CB_DSTS_MBP)} />
                <PowerLine d="M965,184 L1004,184 L1004,264" energized={busALive && breakers[DualBreakerId.CB_DSTS_MBP]} warning thick />
                <FlowDots d="M828,184 L1004,184 L1004,264" energized={busALive && breakers[DualBreakerId.CB_DSTS_MBP]} color="#fbbf24" />
                <Node x={1004} y={264} color={dstsOutLive ? '#22c55e' : '#475569'} />
                <Breaker x={860} y={236} label="CB-DSTS-A" rating="200A" isOpen={!breakers[DualBreakerId.CB_DSTS_A]} isEnergized={busALive} isHighlighted={highlightTarget === DualBreakerId.CB_DSTS_A} ansiColors={ansiColors} onClick={() => onBreakerToggle(DualBreakerId.CB_DSTS_A)} />
                <PowerLine d="M875,236 L906,236" energized={dstsFeedALive} thick />
                <FlowDots d="M786,184 L828,184 L828,236 L906,236" energized={dstsFeedALive && dsts.selectedSource === 'A' && dstsOutLive} />

                <PowerLine d="M786,348 L828,348 L828,292 L845,292" energized={busBLive} thick />
                <Node x={786} y={348} color={busBLive ? '#22c55e' : '#475569'} />
                <Breaker x={860} y={292} label="CB-DSTS-B" rating="200A" isOpen={!breakers[DualBreakerId.CB_DSTS_B]} isEnergized={busBLive} ansiColors={ansiColors} onClick={() => onBreakerToggle(DualBreakerId.CB_DSTS_B)} />
                <PowerLine d="M875,292 L906,292" energized={dstsFeedBLive} thick />
                <FlowDots d="M786,348 L828,348 L828,292 L906,292" energized={dstsFeedBLive && dsts.selectedSource === 'B' && dstsOutLive} />

                {/* DSTS-1 (x=906..996, y=204..324) */}
                <g transform="translate(906, 204)" onClick={() => onComponentClick('dsts')} className="cursor-pointer group">
                    <rect width="90" height="120" rx="6" fill="#0f172a" stroke={dsts.faulted ? '#ef4444' : dstsOutLive ? '#22d3ee' : '#475569'} strokeWidth="2.2" />
                    <text x="45" y="14" textAnchor="middle" className="fill-cyan-300 text-[9px] font-black group-hover:text-white">DSTS-1</text>
                    <text x="45" y="24" textAnchor="middle" className={`text-[6.5px] font-mono font-bold ${dsts.syncError > 5 ? 'fill-amber-300' : 'fill-slate-300'}`}>
                        {dsts.syncError > 5 ? '18.5ms BBM' : '<4ms FAST'} · {dsts.syncError.toFixed(1)}°
                    </text>

                    {/* Feed A SCR (y=32) */}
                    <line x1="0" y1="32" x2="22" y2="32" stroke={dstsFeedALive ? '#22c55e' : '#475569'} strokeWidth="2.2" />
                    <polygon points="22,26 22,38 33,32" fill={dsts.selectedSource === 'A' && dstsOutLive ? '#22c55e' : '#1e293b'} stroke={dstsFeedALive ? '#22c55e' : '#475569'} strokeWidth="1.2" />
                    {dsts.selectedSource === 'A' && dstsOutLive && <circle cx="26" cy="32" r="6" fill="#22c55e" opacity="0.22" className="animate-ping" />}
                    <line x1="33" y1="32" x2="56" y2="60" stroke={dsts.selectedSource === 'A' && dstsOutLive ? '#22d3ee' : '#475569'} strokeWidth="2" />
                    <text x="10" y="45" className="fill-slate-300 text-[6.5px] font-bold">A</text>

                    {/* Feed B SCR (y=88) */}
                    <line x1="0" y1="88" x2="22" y2="88" stroke={dstsFeedBLive ? '#22c55e' : '#475569'} strokeWidth="2.2" />
                    <polygon points="22,82 22,94 33,88" fill={dsts.selectedSource === 'B' && dstsOutLive ? '#22c55e' : '#1e293b'} stroke={dstsFeedBLive ? '#22c55e' : '#475569'} strokeWidth="1.2" />
                    {dsts.selectedSource === 'B' && dstsOutLive && <circle cx="26" cy="88" r="6" fill="#22c55e" opacity="0.22" className="animate-ping" />}
                    <line x1="33" y1="88" x2="56" y2="60" stroke={dsts.selectedSource === 'B' && dstsOutLive ? '#22d3ee' : '#475569'} strokeWidth="2" />
                    <text x="10" y="80" className="fill-slate-300 text-[6.5px] font-bold">B</text>

                    <circle cx="56" cy="60" r="3.2" fill={dstsOutLive ? '#22d3ee' : '#475569'} />
                    <line x1="56" y1="60" x2="90" y2="60" stroke={dstsOutLive ? '#22c55e' : '#475569'} strokeWidth="2.4" />
                    <text x="45" y="106" textAnchor="middle" className={`text-[7px] font-black ${dsts.preferredSource !== dsts.selectedSource ? 'fill-amber-300' : 'fill-slate-400'}`}>
                        PREF:{dsts.preferredSource} | ACT:{dsts.selectedSource}
                    </text>
                    <text x="45" y="116" textAnchor="middle" className={`text-[7.5px] font-black ${dsts.faulted ? 'fill-red-400' : 'fill-emerald-300'}`}>
                        {dsts.faulted ? 'FAULTED' : `XFER:${dsts.transferCount}`}
                    </text>
                </g>

                {/* DSTS-1 -> CB-FIELD (x=1024) -> FIELD INSTRUMENTS (x=1048..1146) */}
                <PowerLine d="M996,264 L1009,264" energized={dstsOutLive} thick />
                {showValues && <text x="1002" y="253" textAnchor="middle" className="fill-cyan-300 text-[7px] font-mono font-bold">{dsts.outputAmps.toFixed(0)}A</text>}
                <Breaker x={1024} y={264} label="CB-FLD" rating="150A" isOpen={!breakers[DualBreakerId.CB_FIELD]} isEnergized={dstsOutLive} tripped={Boolean(faults.fieldShortCircuit)} ansiColors={ansiColors} onClick={() => onBreakerToggle(DualBreakerId.CB_FIELD)} />
                <PowerLine d="M1039,264 L1052,264" energized={loads.fieldLive} thick />
                <FlowDots d="M996,264 L1052,264" energized={loads.fieldLive} />

                <g transform="translate(1052, 218)" onClick={() => onComponentClick('field')} className="cursor-pointer group">
                    <rect width="98" height="92" rx="6" fill="#0f172a" stroke={loads.fieldLive ? '#22c55e' : '#ef4444'} strokeWidth="2" />
                    <text x="49" y="16" textAnchor="middle" className="fill-white text-[8.5px] font-black group-hover:fill-cyan-300">FIELD INST.</text>
                    <rect x="10" y="24" width="78" height="22" rx="3" fill="#020617" stroke="#1e293b" />
                    <circle cx="20" cy="35" r="2.5" fill={loads.fieldLive ? '#22c55e' : '#475569'} />
                    <circle cx="31" cy="35" r="2.5" fill={loads.fieldLive ? '#22c55e' : '#475569'} />
                    <text x="58" y="38" textAnchor="middle" className="fill-slate-300 text-[7px] font-mono">TX/F&amp;G</text>
                    <text x="49" y="64" textAnchor="middle" className={`text-[9px] font-black ${loads.fieldLive ? 'fill-emerald-400' : 'fill-red-400'}`}>
                        {loads.fieldLive ? `${loads.fieldKW.toFixed(0)} kW` : 'DEAD'}
                    </text>
                    <text x="49" y="79" textAnchor="middle" className="fill-cyan-300 text-[7px] font-mono">BUS {dsts.selectedSource}</text>
                </g>

                {/* FEEDER 3: SINGLE-CORD ESSENTIAL LOAD (ACDB-A ONLY) */}
                <PowerLine d="M786,225 L802,225 L802,430 L885,430" energized={busALive} thick />
                <Node x={786} y={225} color={busALive ? '#22c55e' : '#475569'} />
                <Breaker x={900} y={430} label="CB-SINGLE" rating="63A" isOpen={!breakers[DualBreakerId.CB_SINGLE]} isEnergized={busALive} ansiColors={ansiColors} onClick={() => onBreakerToggle(DualBreakerId.CB_SINGLE)} />
                <PowerLine d="M915,430 L965,430" energized={loads.singleCordLive} thick />
                <FlowDots d="M786,225 L802,225 L802,430 L965,430" energized={loads.singleCordLive} />

                <g transform="translate(965, 396)">
                    <rect width="180" height="68" rx="6" fill="#0f172a" stroke={loads.singleCordLive ? '#22c55e' : '#ef4444'} strokeWidth="1.8" />
                    <text x="90" y="17" textAnchor="middle" className="fill-white text-[9px] font-black">SINGLE-CORD LOAD</text>
                    <text x="90" y="31" textAnchor="middle" className="fill-slate-400 text-[7.5px]">ACDB-A Only (No DSTS)</text>
                    <text x="90" y="50" textAnchor="middle" className={`text-[9px] font-black ${loads.singleCordLive ? 'fill-emerald-400' : 'fill-red-400 animate-pulse'}`}>
                        {loads.singleCordLive ? `ONLINE (${loads.singleCordKW.toFixed(0)} kW)` : 'LOST ON BUS-A FAIL'}
                    </text>
                </g>

                {/* Legend Bar */}
                <text x="580" y="534" textAnchor="middle" className="fill-slate-400 text-[8.5px] font-mono font-bold">
                    415VAC IN (CYAN) | BYPASS (AMBER) | 225VDC (GOLD) | 110VAC OUT (GREEN) | 24VDC DCS (PURPLE)
                </text>
            </svg>
        </div>
    );
};
