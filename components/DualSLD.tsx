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

const LCFilter = ({ x, y, color, spec, label, fault = false, onHover, onLeave }: { x: number; y: number; color: string; spec: string; label: string; fault?: boolean; onHover?: (e: React.MouseEvent) => void; onLeave?: () => void }) => (
    <g transform={`translate(${x}, ${y})`} onMouseEnter={onHover} onMouseLeave={onLeave} className="cursor-help">
        <rect x="-14" y="-8" width="28" height="16" rx="2.5" fill="#0f172a" stroke={fault ? '#ef4444' : color} strokeWidth="1.2" />
        <path d="M-10,0 Q-6,-5 -2,0 Q2,-5 6,0 Q9,-5 10,0" fill="none" stroke={fault ? '#ef4444' : color} strokeWidth="1.3" />
        <line x1="0" y1="2" x2="0" y2="8" stroke={fault ? '#ef4444' : color} strokeWidth="1" />
        <line x1="-4" y1="8" x2="4" y2="8" stroke={fault ? '#ef4444' : color} strokeWidth="1.3" />
        <line x1="-4" y1="11" x2="4" y2="11" stroke={fault ? '#ef4444' : color} strokeWidth="1.3" />
        <text x="0" y="-12" textAnchor="middle" className="fill-slate-200 text-[8px] font-mono font-bold">{label}</text>
        <text x="0" y="21" textAnchor="middle" className="fill-cyan-300 text-[7px] font-mono font-bold">{spec}</text>
    </g>
);

const Capacitor = ({ x, y, fault }: { x: number; y: number; fault?: boolean }) => (
    <g transform={`translate(${x}, ${y})`}>
        <line x1="-8" y1="-3" x2="8" y2="-3" stroke={fault ? '#ef4444' : '#eab308'} strokeWidth="2" />
        <line x1="-8" y1="3" x2="8" y2="3" stroke={fault ? '#ef4444' : '#eab308'} strokeWidth="2" />
        {fault && <text x="12" y="3" className="fill-red-400 text-[8.5px] font-black animate-pulse">RIPPLE</text>}
    </g>
);

const GroundIndicator = ({ x, y, fault }: { x: number; y: number; fault?: boolean }) => (
    <g transform={`translate(${x}, ${y})`}>
        <line x1="0" y1="0" x2="10" y2="0" stroke={fault ? '#ef4444' : '#22c55e'} strokeWidth="1.4" />
        <line x1="10" y1="-5" x2="10" y2="5" stroke={fault ? '#ef4444' : '#22c55e'} strokeWidth="1.6" />
        <line x1="13" y1="-3" x2="13" y2="3" stroke={fault ? '#ef4444' : '#22c55e'} strokeWidth="1.4" />
        <line x1="16" y1="-1.5" x2="16" y2="1.5" stroke={fault ? '#ef4444' : '#22c55e'} strokeWidth="1.2" />
        <text x="20" y="3.5" className={`text-[8.5px] font-mono font-bold ${fault ? 'fill-red-400 animate-pulse' : 'fill-emerald-300'}`}>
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

const FlowDots = ({ d, energized, color = '#ecfdf5', amps = 120, reverse = false }: { d: string; energized: boolean; color?: string; amps?: number; reverse?: boolean }) => {
    if (!energized) return null;
    const dur = amps > 260 ? '0.75s' : amps > 110 ? '1.15s' : '1.65s';
    const half = amps > 260 ? '0.375s' : amps > 110 ? '0.575s' : '0.825s';
    return (
        <g pointerEvents="none">
            <circle r="2.4" fill={color} opacity="0.95">
                <animateMotion dur={dur} repeatCount="indefinite" path={d} keyPoints={reverse ? '1;0' : '0;1'} keyTimes="0;1" calcMode="linear" />
            </circle>
            <circle r="2.4" fill={color} opacity="0.75">
                <animateMotion dur={dur} begin={half} repeatCount="indefinite" path={d} keyPoints={reverse ? '1;0' : '0;1'} keyTimes="0;1" calcMode="linear" />
            </circle>
        </g>
    );
};

const Transformer = ({ x, y, energized, onHover, onLeave }: { x: number; y: number; energized: boolean; onHover?: (e: React.MouseEvent) => void; onLeave?: () => void }) => (
    <g transform={`translate(${x}, ${y})`} onMouseEnter={onHover} onMouseLeave={onLeave} className="cursor-help">
        {energized && <ellipse cx="0" cy="0" rx="10" ry="7" fill="#f59e0b" opacity="0.16" className="animate-pulse" />}
        <circle cx="-5" cy="0" r="8" fill="#0f172a" stroke={energized ? '#38bdf8' : '#475569'} strokeWidth="1.8" />
        <circle cx="5" cy="0" r="8" fill="#0f172a" stroke={energized ? '#f59e0b' : '#475569'} strokeWidth="1.8" />
        {/* IEEE 142 N-PE Grounding on Secondary */}
        <line x1="9" y1="6" x2="9" y2="12" stroke={energized ? '#22c55e' : '#475569'} strokeWidth="1.1" />
        <line x1="5" y1="12" x2="13" y2="12" stroke={energized ? '#22c55e' : '#475569'} strokeWidth="1.2" />
        <line x1="7" y1="14.5" x2="11" y2="14.5" stroke={energized ? '#22c55e' : '#475569'} strokeWidth="1" />
        {energized && <text x="0" y="-13" textAnchor="middle" className="fill-amber-300 text-[8.5px] font-mono font-bold">CHARGED</text>}
        <text x="0" y="23" textAnchor="middle" className="fill-slate-200 text-[8px] font-mono font-bold">415/110V</text>
    </g>
);

const Breaker = ({ x, y, label, rating, isOpen, isEnergized, isBlocked, isHighlighted, locked, tripped, vertical = false, ansiColors, onClick, onHover, onLeave }: {
    x: number; y: number; label: string; rating?: string; isOpen: boolean; isEnergized: boolean; isBlocked?: boolean; isHighlighted?: boolean; locked?: boolean; tripped?: boolean; vertical?: boolean; ansiColors?: boolean; onClick: () => void; onHover?: (e: React.MouseEvent) => void; onLeave?: () => void;
}) => {
    const closedColor = ansiColors ? '#ef4444' : '#22c55e';
    const openColor = ansiColors ? '#22c55e' : '#ef4444';
    const color = isBlocked ? '#f59e0b' : isOpen ? openColor : closedColor;
    const [arcFlash, setArcFlash] = React.useState(false);
    const prevOpenRef = React.useRef(isOpen);

    React.useEffect(() => {
        if (!prevOpenRef.current && isOpen && isEnergized) {
            setArcFlash(true);
            const t = setTimeout(() => setArcFlash(false), 280);
            prevOpenRef.current = isOpen;
            return () => clearTimeout(t);
        }
        prevOpenRef.current = isOpen;
    }, [isOpen, isEnergized]);

    return (
        <g transform={`translate(${x}, ${y})`} onClick={onClick} onMouseEnter={onHover} onMouseLeave={onLeave} className="cursor-pointer group">
            {arcFlash && <circle cx="0" cy="0" r="14" fill="#fef08a" opacity="0.75" className="animate-ping" />}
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
                    <text x="-15" y="-2" textAnchor="end" className="fill-white text-[10px] font-bold group-hover:fill-cyan-300">{label}</text>
                    {rating && <text x="-15" y="10" textAnchor="end" className="fill-amber-300 text-[9px] font-mono font-bold">{rating}</text>}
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
                            <circle r="5" fill="#7f1d1d" stroke="#ef4444" strokeWidth="1" />
                            <text x="0" y="2.5" textAnchor="middle" className="fill-white text-[7.5px] font-black">L</text>
                        </g>
                    )}
                    {tripped && (
                        <g transform="translate(0, 27)">
                            <rect x="-15" y="-7" width="30" height="12" rx="2" fill="#991b1b" stroke="#ef4444" strokeWidth="0.8" />
                            <text x="0" y="2" textAnchor="middle" className="fill-white text-[8px] font-black animate-pulse">TRIP</text>
                        </g>
                    )}
                    <text x="0" y="-13" textAnchor="middle" className="fill-white text-[10px] font-bold group-hover:fill-cyan-300">{label}</text>
                    {rating && <text x="0" y="20" textAnchor="middle" className="fill-amber-300 text-[9px] font-mono font-bold">{rating}</text>}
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
        <text x="6" y="15" className={`text-[8.5px] font-black ${byFlowing ? 'fill-amber-300' : 'fill-slate-400'}`}>BYP</text>

        {/* Bottom Inverter SCR pair (connects at x=0, y=50) */}
        <line x1="0" y1="50" x2="16" y2="50" stroke={invLive ? '#22c55e' : '#475569'} strokeWidth="2.2" />
        <polygon points="16,43 16,57 28,50" fill={inFlowing ? '#22c55e' : '#1e293b'} stroke={invLive ? '#22c55e' : '#475569'} strokeWidth="1.2" />
        {inFlowing && <circle cx="21" cy="50" r="7" fill="#22c55e" opacity="0.2" className="animate-ping" />}
        <line x1="28" y1="50" x2="42" y2="40" stroke={inFlowing ? '#22c55e' : '#475569'} strokeWidth="2" />
        <text x="6" y="70" className={`text-[8.5px] font-black ${inFlowing ? 'fill-emerald-300' : 'fill-slate-400'}`}>INV</text>

        {/* Common output (exits at x=56, y=40) */}
        <circle cx="42" cy="40" r="3.2" fill={mode === 'BYPASS' ? (byFlowing ? '#f59e0b' : '#475569') : (inFlowing ? '#22c55e' : '#475569')} />
        <line x1="42" y1="40" x2="56" y2="40" stroke={mode === 'BYPASS' ? (byFlowing ? '#f59e0b' : '#475569') : (inFlowing ? '#22c55e' : '#475569')} strokeWidth="2.4" />
        <text x="41" y="72" textAnchor="middle" className={`text-[8px] font-black ${mode === 'BYPASS' ? 'fill-amber-300' : 'fill-emerald-300'}`}>
            {mode === 'BYPASS' ? 'ON BYP' : 'ON INV'}
        </text>
    </g>
);

const getHeatFill = (temp: number, thermalOn: boolean) => {
    if (!thermalOn) return '#0f172a';
    if (temp >= 80) return '#7f1d1d';
    if (temp >= 55) return '#78350f';
    if (temp >= 32) return '#064e3b';
    return '#0c4a6e';
};

const BoxComp = ({ x, y, w, h, label, status, heatFill = '#0f172a', onClick, onHover, onLeave, children }: any) => {
    const border = status === ComponentStatus.FAULT ? '#ef4444' : status === ComponentStatus.NORMAL ? '#22c55e' : status === ComponentStatus.STARTING ? '#f59e0b' : '#475569';
    return (
        <g transform={`translate(${x}, ${y})`} onClick={onClick} onMouseEnter={onHover} onMouseLeave={onLeave} className="cursor-pointer group">
            <rect width={w} height={h} rx="5" fill={heatFill} stroke={border} strokeWidth="2" className="transition-colors duration-300" />
            {label && <text x={w / 2} y="-6" textAnchor="middle" className="fill-white text-[10.5px] font-black group-hover:fill-cyan-300">{label}</text>}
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
    const [hoverTip, setHoverTip] = useState<{ name: string; metrics?: string; interlock?: string; trace?: string } | null>(null);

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
                <rect x="8" y="4" width="750" height="220" rx="7" fill="#0f172a" fillOpacity="0.45" stroke="#1e293b" strokeWidth="1.2" />
                {/* Maintenance Bypass Interlock Zone */}
                <rect x="225" y="10" width="490" height="62" rx="4" fill="none" stroke="#f59e0b" strokeOpacity="0.28" strokeWidth="1" strokeDasharray="4 3" />
                <rect x="16" y="10" width="96" height="17" rx="3" fill="#0c4a6e" />
                <text x="64" y="22" textAnchor="middle" className="fill-cyan-300 text-[10.5px] font-black">{title}</text>
                {(() => {
                    const mLabel = breakers[bIds.q3] ? 'MAINT BYP' : stsByp ? 'STATIC BYP' : isDischarging ? 'BATT MODE' : invLive && breakers[bIds.q4] ? 'ONLINE' : 'STANDBY';
                    const mBg = breakers[bIds.q3] || stsByp ? '#78350f' : isDischarging ? '#7c2d12' : invLive && breakers[bIds.q4] ? '#064e3b' : '#1e293b';
                    const mTxt = breakers[bIds.q3] || stsByp ? 'fill-amber-300' : isDischarging ? 'fill-orange-300' : invLive && breakers[bIds.q4] ? 'fill-emerald-300' : 'fill-slate-400';
                    return (
                        <g transform="translate(118, 10)">
                            <rect width="66" height="17" rx="3" fill={mBg} />
                            <text x="33" y="11.5" textAnchor="middle" className={`text-[8.5px] font-black ${mTxt}`}>{mLabel}</text>
                        </g>
                    );
                })()}

                {/* Utility B (Bypass) */}
                <g onMouseEnter={() => setHoverTip({ name: `${title} Utility-B Bypass Feed`, metrics: bypLive ? `${bypV.toFixed(0)}V AC (${bypV >= 374 && bypV <= 456 ? 'LIVE' : 'OOT ±10%'})` : '0V (OFF)' })} onMouseLeave={() => setHoverTip(null)} className="cursor-help">
                    <rect x="16" y="40" width="78" height="24" rx="3" fill={bypLive ? '#78350f' : '#1e293b'} fillOpacity="0.55" stroke={bypV >= 374 && bypV <= 456 ? '#f59e0b' : bypLive ? '#ef4444' : '#475569'} />
                    <circle cx="25" cy="52" r="3" fill={bypV >= 374 && bypV <= 456 ? '#22c55e' : bypLive ? '#f59e0b' : '#ef4444'} />
                    <text x="58" y="50" textAnchor="middle" className={`text-[8.5px] font-bold ${bypLive ? 'fill-amber-300' : 'fill-slate-500'}`}>UTILITY-B</text>
                    <text x="58" y="60" textAnchor="middle" className={`text-[8.5px] font-mono font-bold ${bypV >= 374 && bypV <= 456 ? 'fill-amber-200' : bypLive ? 'fill-red-400' : 'fill-slate-500'}`}>{bypV.toFixed(0)}V</text>
                </g>

                {/* Utility A (Mains) */}
                <g onMouseEnter={() => setHoverTip({ name: `${title} Utility-A Mains Feed`, metrics: uLive ? `${uV.toFixed(0)}V AC (${uV >= 353 && uV <= 477 ? 'LIVE' : 'OUT OF ±15%'})` : '0V (OFF)' })} onMouseLeave={() => setHoverTip(null)} className="cursor-help">
                    <rect x="16" y="103" width="78" height="24" rx="3" fill={uLive ? '#164e63' : '#1e293b'} fillOpacity="0.55" stroke={uV >= 353 && uV <= 477 ? '#22d3ee' : uLive ? '#ef4444' : '#475569'} />
                    <circle cx="25" cy="115" r="3" fill={uV >= 353 && uV <= 477 ? '#22c55e' : '#ef4444'} />
                    <text x="58" y="113" textAnchor="middle" className={`text-[8.5px] font-bold ${uLive ? 'fill-cyan-300' : 'fill-slate-500'}`}>UTILITY-A</text>
                    <text x="58" y="123" textAnchor="middle" className={`text-[8.5px] font-mono font-bold ${uV >= 353 && uV <= 477 ? 'fill-cyan-200' : uLive ? 'fill-red-400' : 'fill-slate-500'}`}>{uV.toFixed(0)}V</text>
                </g>

                {/* Bypass Path (y=51) -> Transformer (x=130) -> Q2 (x=250) -> STS top (x=618, y=68) */}
                <PowerLine d="M94,51 L118,51" energized={bypLive} voltageLevel="415V" thick />
                <ThreePhaseTick x={103} y={51} color="#38bdf8" />
                <Transformer x={128} y={51} energized={bypLive} onHover={() => setHoverTip({ name: `${title} Bypass Isolation Transformer`, metrics: bypLive ? '415V → 110V AC (CHARGED)' : '0V (DE-ENERGIZED)' })} onLeave={() => setHoverTip(null)} />
                <PowerLine d="M138,51 L235,51" energized={bypLive} voltageLevel="BYP" thick />
                <Node x={172} y={51} color={bypLive ? '#f59e0b' : '#475569'} />
                <text x="205" y="65" textAnchor="middle" className={`text-[9px] font-mono font-bold ${bypLive && (bypV < 374 || bypV > 456) ? 'fill-red-400' : 'fill-amber-300'}`}>{(bypV * (110 / 415)).toFixed(0)}V BYP</text>
                <Breaker x={250} y={51} label={bIds.q2.replace('_', '-')} rating="400A" isOpen={!breakers[bIds.q2]} isEnergized={bypLive} isBlocked={blockedBreakerId === bIds.q2} isHighlighted={highlightTarget === bIds.q2} ansiColors={ansiColors} onClick={() => onBreakerToggle(bIds.q2)} onHover={() => setHoverTip({ name: `${bIds.q2.replace('_', '-')} — Static Bypass Input Breaker (400A)`, metrics: bypLive ? '110V AC Bypass Ready' : '0V Bypass' })} onLeave={() => setHoverTip(null)} />
                <PowerLine d="M265,51 L618,51 L618,68" energized={q2Live} voltageLevel="BYP" thick />
                <FlowDots d="M94,51 L618,51 L618,68" energized={q2Live && stsByp && breakers[bIds.q4] && busOutLive} color="#fbbf24" />

                {/* Maintenance Bypass (y=26, Q3 at x=400, joins STS output bus at x=738, y=108) */}
                <text x="505" y="19" textAnchor="middle" className="fill-orange-300 text-[10px] font-bold">MAINT BYPASS</text>
                <PowerLine d="M172,51 L172,26 L385,26" energized={bypLive} voltageLevel="BYP" />
                <Breaker x={400} y={26} label={bIds.q3.replace('_', '-')} rating="400A" isOpen={!breakers[bIds.q3]} isEnergized={bypLive} isBlocked={blockedBreakerId === bIds.q3} isHighlighted={highlightTarget === bIds.q3} locked={t.staticSwitch.mode !== 'BYPASS'} ansiColors={ansiColors} onClick={() => onBreakerToggle(bIds.q3)} onHover={() => setHoverTip({ name: `${bIds.q3.replace('_', '-')} — Maintenance Bypass Breaker (400A)`, interlock: t.staticSwitch.mode !== 'BYPASS' ? 'INTERLOCK: STS must be in BYPASS before closing' : undefined })} onLeave={() => setHoverTip(null)} />
                <PowerLine d="M415,26 L738,26 L738,108" energized={breakers[bIds.q3] && bypLive} voltageLevel="BYP" thick />
                <FlowDots d="M172,51 L172,26 L738,26 L738,108" energized={breakers[bIds.q3] && bypLive} color="#fbbf24" />

                {/* Mains -> Q1 (x=172) -> Rectifier (x=250..314) */}
                <PowerLine d="M94,115 L157,115" energized={uLive} voltageLevel="415V" thick />
                <ThreePhaseTick x={122} y={115} color="#38bdf8" />
                <Breaker x={172} y={115} label={bIds.q1.replace('_', '-')} rating="250A" isOpen={!breakers[bIds.q1]} isEnergized={uLive} isBlocked={blockedBreakerId === bIds.q1} isHighlighted={highlightTarget === bIds.q1} tripped={dcShort} ansiColors={ansiColors} onClick={() => onBreakerToggle(bIds.q1)} onHover={() => setHoverTip({ name: `${bIds.q1.replace('_', '-')} — Rectifier Input Breaker (250A)`, metrics: `${uV.toFixed(0)}V AC`, interlock: dcShort ? 'ANSI 76 LOCKOUT: Active DC Short Circuit' : undefined })} onLeave={() => setHoverTip(null)} />
                <PowerLine d="M187,115 L250,115" energized={uLive && breakers[bIds.q1]} voltageLevel="415V" thick />
                <LCFilter x={218} y={115} color={uLive && breakers[bIds.q1] ? '#38bdf8' : '#64748b'} label="AC FLT" spec="0.55mH/48µF" onHover={() => setHoverTip({ name: `${title} AC Input Harmonic Filter`, metrics: '0.55mH / 48µF · IEEE 519 <5% THDi' })} onLeave={() => setHoverTip(null)} />
                <FlowDots d="M94,115 L250,115" energized={uLive && breakers[bIds.q1] && t.rectifier.status === ComponentStatus.NORMAL && ((invLive && !stsByp && breakers[bIds.q4] && busOutLive) || isCharging)} color="#38bdf8" />

                <BoxComp x={250} y={89} w={64} h={52} label="RECT" status={t.rectifier.status} heatFill={getHeatFill(t.rectifier.temperature, showThermal)} onClick={() => onComponentClick(`${key}.rectifier`)} onHover={() => setHoverTip({ name: `${title} Controlled Rectifier`, metrics: `${t.rectifier.voltageOut.toFixed(0)}V DC · ${t.rectifier.temperature.toFixed(1)}°C` })} onLeave={() => setHoverTip(null)}>
                    <path d="M18,34 L32,16 L46,34 Z" fill="none" stroke={t.rectifier.status === ComponentStatus.NORMAL ? '#22c55e' : '#64748b'} strokeWidth="1.8" />
                    <line x1="18" y1="16" x2="46" y2="16" stroke="#94a3b8" strokeWidth="1.5" />
                    {t.rectifier.status === ComponentStatus.STARTING && (
                        <>
                            <rect x="8" y="38" width="48" height="6" rx="2" fill="#1e293b" />
                            <rect x="8" y="38" width={Math.max(4, ((10 - (t.rectifier.startTimer || 0)) / 10) * 48)} height="6" rx="2" fill="#f59e0b" />
                        </>
                    )}
                    {showThermal && <text x="32" y="48" textAnchor="middle" className="fill-amber-300 text-[8px] font-mono">{t.rectifier.temperature.toFixed(0)}°C</text>}
                </BoxComp>

                {/* DC Link (x=314..468) & Vertical Battery Breaker QF1 (x=391, y=156) */}
                <PowerLine d="M314,115 L468,115" energized={t.dcBusVoltage > 50} voltageLevel="225DC" thick />
                <FlowDots d="M314,115 L391,115" energized={uLive && breakers[bIds.q1] && t.rectifier.status === ComponentStatus.NORMAL && ((invLive && !stsByp && breakers[bIds.q4] && busOutLive) || isCharging)} color="#facc15" />
                <FlowDots d="M391,115 L468,115" energized={t.dcBusVoltage > 50 && invLive && !stsByp && breakers[bIds.q4] && busOutLive} color="#facc15" />
                <LCFilter x={338} y={115} color={t.dcBusVoltage > 50 ? '#eab308' : '#64748b'} label="DC FLT" spec="0.75mH/18mF" fault={faults.dcLinkCapacitorFailure} onHover={() => setHoverTip({ name: `${title} DC Link L-C Filter`, metrics: `0.75mH / 18mF · ${t.dcBusVoltage.toFixed(0)}V DC` })} onLeave={() => setHoverTip(null)} />
                <Node x={391} y={115} color={t.dcBusVoltage > 50 ? '#eab308' : '#475569'} />
                <text x="391" y="101" textAnchor="middle" className="fill-yellow-300 text-[9.5px] font-mono font-bold">⚡ +225VDC</text>
                <PowerLine d="M391,115 L391,141" energized={t.dcBusVoltage > 50} voltageLevel="225DC" thick />
                <g onMouseEnter={() => setHoverTip({ name: `${title} DC Capacitor Bank`, metrics: faults.dcLinkCapacitorFailure ? 'FAULT: High 100Hz Ripple' : `${t.dcBusVoltage.toFixed(0)}V DC` })} onMouseLeave={() => setHoverTip(null)} className="cursor-help">
                    <Capacitor x={364} y={115} fault={faults.dcLinkCapacitorFailure} />
                </g>
                <g onMouseEnter={() => setHoverTip({ name: `${title} IEEE 142 HRG Grounding`, metrics: faults.groundFault ? 'ALARM: Ground Fault (<10A)' : 'HRG OK' })} onMouseLeave={() => setHoverTip(null)} className="cursor-help">
                    <GroundIndicator x={412} y={134} fault={faults.groundFault} />
                </g>
                <Breaker x={391} y={156} label={bIds.qf1.replace('_', '-')} rating="400A" vertical isOpen={!breakers[bIds.qf1]} isEnergized={t.dcBusVoltage > 50 || t.battery.chargeLevel > 0} isBlocked={blockedBreakerId === bIds.qf1} isHighlighted={highlightTarget === bIds.qf1} tripped={dcShort} ansiColors={ansiColors} onClick={() => onBreakerToggle(bIds.qf1)} onHover={() => setHoverTip({ name: `${bIds.qf1.replace('_', '-')} — Battery Disconnect Breaker (400A)`, metrics: `${t.battery.voltage.toFixed(0)}V DC · ${t.battery.current.toFixed(1)}A`, interlock: dcShort ? 'ANSI 76 LOCKOUT: DC Short Active' : t.dcBusVoltage < 200 && !breakers[bIds.qf1] ? 'INTERLOCK: Pre-charge DC >=200V before closing' : undefined })} onLeave={() => setHoverTip(null)} />
                <PowerLine d="M391,171 L391,184" energized={t.battery.chargeLevel > 0} voltageLevel="225DC" thick />
                <FlowDots d="M391,115 L391,184" energized={breakers[bIds.qf1] && (isCharging || isDischarging)} reverse={isDischarging} color={isDischarging ? '#fb923c' : '#22d3ee'} amps={Math.abs(t.battery.current)} />
                {breakers[bIds.qf1] && (
                    <text x="415" y="160" className={`text-[9px] font-mono font-bold ${isDischarging ? 'fill-amber-300 animate-pulse' : isCharging ? 'fill-cyan-300' : 'fill-slate-300'}`}>
                        {isDischarging ? '▲ DISCHG' : isCharging ? '▼ CHG' : 'FLOAT'}
                    </text>
                )}
                <BoxComp x={362} y={184} w={58} h={36} label="" status={faults.batteryFault ? ComponentStatus.FAULT : ComponentStatus.NORMAL} heatFill={getHeatFill(t.battery.temp, showThermal)} onClick={() => onComponentClick(`${key}.battery`)} onHover={() => setHoverTip({ name: `${title} VRLA Battery Bank`, metrics: `${t.battery.chargeLevel.toFixed(0)}% SoC · ${t.battery.voltage.toFixed(1)}V · ${t.battery.temp.toFixed(1)}°C` })} onLeave={() => setHoverTip(null)}>
                    <rect x="7" y="7" width="44" height="9" rx="1.5" fill="#1e293b" />
                    <rect x="7" y="7" width={Math.max(2, (44 * t.battery.chargeLevel) / 100)} height="9" rx="1.5" fill={isDischarging ? '#f59e0b' : isCharging ? '#22d3ee' : t.battery.chargeLevel > 25 ? '#22c55e' : '#ef4444'} className={isDischarging || isCharging ? 'animate-pulse' : ''} />
                    <text x="29" y="28" textAnchor="middle" className="fill-emerald-300 text-[9px] font-black">{t.battery.chargeLevel.toFixed(0)}% BATT</text>
                </BoxComp>
                {dcShort && (
                    <g transform="translate(391, 86)">
                        <rect x="-36" y="-8" width="72" height="14" rx="2" fill="#7f1d1d" stroke="#ef4444" className="animate-pulse" />
                        <text x="0" y="2" textAnchor="middle" className="fill-red-200 text-[7.5px] font-black">⚡ DC SHORT</text>
                    </g>
                )}

                {/* Inverter (x=468..532) -> STS bottom (x=590, y=118) */}
                <BoxComp x={468} y={89} w={64} h={52} label="INV" status={t.inverter.status} heatFill={getHeatFill(t.inverter.temperature, showThermal)} onClick={() => onComponentClick(`${key}.inverter`)} onHover={() => setHoverTip({ name: `${title} IGBT Inverter`, metrics: `${t.inverter.voltageOut.toFixed(0)}V AC · ${t.inverter.loadPct.toFixed(0)}% · ${t.inverter.temperature.toFixed(1)}°C` })} onLeave={() => setHoverTip(null)}>
                    <circle cx="32" cy="23" r="12" fill="none" stroke={invLive ? '#4ade80' : '#64748b'} strokeWidth="1.6" />
                    <path d="M24,23 Q28,16 32,23 T40,23" fill="none" stroke={invLive ? '#4ade80' : '#64748b'} strokeWidth="1.8" />
                    {t.inverter.status === ComponentStatus.STARTING ? (
                        <>
                            <rect x="10" y="38" width="44" height="6" rx="2" fill="#1e293b" />
                            <rect x="10" y="38" width={Math.max(4, ((10 - (t.inverter.startTimer || 0)) / 10) * 44)} height="6" rx="2" fill="#22d3ee" />
                        </>
                    ) : (
                        <>
                            <rect x="8" y="38" width="48" height="11" rx="2" fill="#166534" />
                            <text x="32" y="46.5" textAnchor="middle" className="fill-white text-[8.5px] font-black">{t.inverter.loadPct.toFixed(0)}% LOAD</text>
                        </>
                    )}
                    {showThermal && <text x="32" y="62" textAnchor="middle" className="fill-amber-300 text-[8px] font-mono">{t.inverter.temperature.toFixed(0)}°C</text>}
                </BoxComp>
                <PowerLine d="M532,118 L590,118" energized={invLive} voltageLevel="110V" thick />
                <LCFilter x={560} y={118} color={invLive ? '#22c55e' : '#64748b'} label="LC FLT" spec="80µH/600µF" onHover={() => setHoverTip({ name: `${title} Sine-Wave Output LC Filter`, metrics: '80µH / 600µF · THD <2%' })} onLeave={() => setHoverTip(null)} />
                <FlowDots d="M532,118 L590,118" energized={invLive && !stsByp && breakers[bIds.q4] && busOutLive} color="#4ade80" />

                {/* STS (x=590..646, y=68..146) */}
                <BoxComp x={590} y={68} w={56} h={78} label="STS" status={ComponentStatus.NORMAL} onClick={() => onComponentClick(`${key}.staticSwitch`)} onHover={() => setHoverTip({ name: `${title} Static Transfer Switch (STS)`, metrics: `Mode: ${t.staticSwitch.mode} · Sync ΔΦ ${t.staticSwitch.syncError.toFixed(1)}°` })} onLeave={() => setHoverTip(null)}>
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
                <text x="670" y="84" textAnchor="middle" className="fill-slate-300 text-[8.5px] font-mono font-bold">25</text>
                <Breaker x={692} y={108} label={bIds.q4.replace('_', '-')} rating="400A" isOpen={!breakers[bIds.q4]} isEnergized={stsOutLive} isBlocked={blockedBreakerId === bIds.q4} isHighlighted={highlightTarget === bIds.q4} tripped={key === 'trainA' ? faults.busAShortCircuit : faults.busBShortCircuit} ansiColors={ansiColors} onClick={() => onBreakerToggle(bIds.q4)} onHover={() => setHoverTip({ name: `${bIds.q4.replace('_', '-')} — UPS Output Breaker (400A)`, metrics: `${(key === 'trainA' ? voltages.busA : voltages.busB).toFixed(0)}V AC`, interlock: t.staticSwitch.syncError > 5 && !breakers[bIds.q4] ? 'ANSI 25: Sync error >5°' : undefined })} onLeave={() => setHoverTip(null)} />
                <PowerLine d="M707,108 L786,108" energized={busOutLive} voltageLevel={stsByp || breakers[bIds.q3] ? 'BYP' : '110V'} thick />
                <Node x={738} y={108} color={busOutLive ? '#22c55e' : '#475569'} />
                <FlowDots d="M646,108 L786,108" energized={stsOutLive && breakers[bIds.q4] && busOutLive} color={stsByp ? '#fbbf24' : '#4ade80'} amps={key === 'trainA' ? state.busAAmps : state.busBAmps} />
                <FlowDots d="M738,108 L786,108" energized={breakers[bIds.q3] && bypLive && !breakers[bIds.q4] && busOutLive} color="#fbbf24" amps={key === 'trainA' ? state.busAAmps : state.busBAmps} />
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
    const busAIsByp = busALive && (breakers[DualBreakerId.Q3_A] || (trains.trainA.staticSwitch.mode === 'BYPASS' && breakers[DualBreakerId.Q4_A]));
    const busBIsByp = busBLive && (breakers[DualBreakerId.Q3_B] || (trains.trainB.staticSwitch.mode === 'BYPASS' && breakers[DualBreakerId.Q4_B]));
    const busAColor = busALive ? (busAIsByp ? '#f59e0b' : '#22c55e') : '#475569';
    const busBColor = busBLive ? (busBIsByp ? '#f59e0b' : '#22c55e') : '#475569';
    const busALevel: 'BYP' | '110V' = busAIsByp ? 'BYP' : '110V';
    const busBLevel: 'BYP' | '110V' = busBIsByp ? 'BYP' : '110V';
    const dstsFeedALive = busALive && breakers[DualBreakerId.CB_DSTS_A];
    const dstsFeedBLive = busBLive && breakers[DualBreakerId.CB_DSTS_B];
    const dstsOutLive = dsts.outputVolts > 50;
    const dstsOutIsByp = dstsOutLive && (breakers[DualBreakerId.CB_DSTS_MBP] ? busAIsByp : (dsts.selectedSource === 'A' ? busAIsByp : busBIsByp));
    const dstsOutColor = dstsOutLive ? (dstsOutIsByp ? '#f59e0b' : '#22c55e') : '#475569';
    const dstsOutLevel: 'BYP' | '110V' = dstsOutIsByp ? 'BYP' : '110V';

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

            {hoverTip && (
                <div className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 z-30 bg-amber-50/95 text-slate-950 border-2 border-amber-400 rounded-full px-4 py-1 shadow-[0_6px_24px_rgba(251,191,36,0.35)] font-mono flex items-center gap-3 whitespace-nowrap max-w-[92%] overflow-hidden">
                    <span className="text-[11px] font-black text-slate-950">{hoverTip.name}</span>
                    {hoverTip.metrics && <span className="text-[10.5px] font-bold text-blue-800 border-l border-amber-300 pl-2.5">{hoverTip.metrics}</span>}
                    {hoverTip.trace && <span className="text-[10px] font-bold text-emerald-800 border-l border-amber-300 pl-2.5">{hoverTip.trace}</span>}
                    {hoverTip.interlock && <span className="text-[10px] font-black text-red-700 border-l border-amber-300 pl-2.5">🔒 {hoverTip.interlock}</span>}
                </div>
            )}

            <svg viewBox="0 0 1160 532" className="w-full h-full select-none transition-transform duration-150" style={{ transform: `scale(${zoom})` }}>
                <defs>
                    <pattern id="dual-grid" width="28" height="28" patternUnits="userSpaceOnUse">
                        <path d="M 28 0 L 0 0 0 28" fill="none" stroke="#1e293b" strokeWidth="0.6" />
                    </pattern>
                </defs>
                <rect width="1160" height="532" fill="url(#dual-grid)" />

                <text x="580" y="16" textAnchor="middle" className="fill-slate-200 text-[11px] font-black tracking-widest uppercase">
                    2N DUAL REDUNDANT UPS &amp; DOWNSTREAM DISTRIBUTION (ACDB-A/B · DSTS-1 · DCS · FIELD)
                </text>

                {/* HERO UPSTREAM UPS TRAINS (65% width) */}
                {renderTrain('trainA', 22, 'UPS-A (TRAIN A)', voltages.utilityAInput, voltages.bypassAInput, { q1: DualBreakerId.Q1_A, q2: DualBreakerId.Q2_A, q3: DualBreakerId.Q3_A, q4: DualBreakerId.Q4_A, qf1: DualBreakerId.QF1_A }, faults.dcBusAShortCircuit)}
                {renderTrain('trainB', 268, 'UPS-B (TRAIN B)', voltages.utilityBInput, voltages.bypassBInput, { q1: DualBreakerId.Q1_B, q2: DualBreakerId.Q2_B, q3: DualBreakerId.Q3_B, q4: DualBreakerId.Q4_B, qf1: DualBreakerId.QF1_B }, faults.dcBusBShortCircuit)}

                {/* ACDB-A BUSBAR (x=786, y=68..235) */}
                <line x1="786" y1="68" x2="786" y2="235" stroke={busAColor} strokeWidth="5.5" strokeLinecap="round" />
                <FlowDots d="M786,130 L786,74" energized={loads.dcsPsuA} color={busAIsByp ? '#fbbf24' : '#4ade80'} />
                <FlowDots d="M786,130 L786,170" energized={(dstsFeedALive && dsts.selectedSource === 'A' && dstsOutLive) || (breakers[DualBreakerId.CB_DSTS_MBP] && busALive)} color={busAIsByp ? '#fbbf24' : '#4ade80'} />
                <FlowDots d="M786,170 L786,225" energized={loads.singleCordLive} color={busAIsByp ? '#fbbf24' : '#4ade80'} />
                <Node x={786} y={130} color={busAColor} />
                <text x="786" y="57" textAnchor="middle" className={`text-[9.5px] font-black ${busALive ? (busAIsByp ? 'fill-amber-300' : 'fill-emerald-300') : 'fill-slate-500'}`}>ACDB-A</text>
                {showValues && <text x="786" y="45" textAnchor="middle" className="fill-cyan-300 text-[9px] font-mono font-bold">{state.busAAmps.toFixed(0)}A</text>}
                {faults.busAShortCircuit && (
                    <g transform="translate(786, 155)">
                        <rect x="-38" y="-9" width="76" height="15" rx="2" fill="#7f1d1d" stroke="#ef4444" className="animate-pulse" />
                        <text x="0" y="2" textAnchor="middle" className="fill-red-200 text-[7.5px] font-black">⚡ BUS-A SHORT</text>
                    </g>
                )}

                {/* ACDB-B BUSBAR (x=786, y=300..470) */}
                <line x1="786" y1="300" x2="786" y2="470" stroke={busBColor} strokeWidth="5.5" strokeLinecap="round" />
                <FlowDots d="M786,376 L786,312" energized={loads.dcsPsuB} color={busBIsByp ? '#fbbf24' : '#4ade80'} />
                <FlowDots d="M786,376 L786,348" energized={dstsFeedBLive && dsts.selectedSource === 'B' && dstsOutLive} color={busBIsByp ? '#fbbf24' : '#4ade80'} />
                <Node x={786} y={376} color={busBColor} />
                <text x="786" y="290" textAnchor="middle" className={`text-[9.5px] font-black ${busBLive ? (busBIsByp ? 'fill-amber-300' : 'fill-emerald-300') : 'fill-slate-500'}`}>ACDB-B</text>
                {showValues && <text x="786" y="278" textAnchor="middle" className="fill-cyan-300 text-[9px] font-mono font-bold">{state.busBAmps.toFixed(0)}A</text>}
                {faults.busBShortCircuit && (
                    <g transform="translate(786, 385)">
                        <rect x="-38" y="-9" width="76" height="15" rx="2" fill="#7f1d1d" stroke="#ef4444" className="animate-pulse" />
                        <text x="0" y="2" textAnchor="middle" className="fill-red-200 text-[7.5px] font-black">⚡ BUS-B SHORT</text>
                    </g>
                )}

                {/* FEEDER 1: DCS / SIS DUAL-PSU CABINET (20% reduced box) */}
                <PowerLine d="M786,74 L845,74" energized={busALive} voltageLevel={busALevel} thick />
                <Node x={786} y={74} color={busAColor} />
                <Breaker x={860} y={74} label="CB-DCS-A" rating="100A" isOpen={!breakers[DualBreakerId.CB_DCS_A]} isEnergized={busALive} tripped={Boolean(faults.dcsShortCircuit)} ansiColors={ansiColors} onClick={() => onBreakerToggle(DualBreakerId.CB_DCS_A)} onHover={() => setHoverTip({ name: 'CB-DCS-A — ACDB-A to DCS PSU-A Feeder (100A)', metrics: busALive ? '110V AC' : '0V', interlock: faults.dcsShortCircuit ? 'ANSI 50 LOCKOUT: DCS Branch Short' : undefined })} onLeave={() => setHoverTip(null)} />
                <PowerLine d="M875,74 L920,74" energized={loads.dcsPsuA} voltageLevel={busALevel} thick />
                {showValues && loads.dcsPsuA && <text x="898" y="65" textAnchor="middle" className="fill-emerald-300 text-[8.5px] font-mono font-bold">{((loads.dcsKW / 0.92) / (loads.dcsPsuB ? 2 : 1)).toFixed(0)}kW</text>}
                <FlowDots d="M786,74 L920,74" energized={loads.dcsPsuA} color={busAIsByp ? '#fbbf24' : '#4ade80'} />

                {/* Bridge hop arcs where CB-DCS-B crosses CB-DSTS-A (y=170) and CB-SINGLE (y=225) */}
                <PowerLine d="M786,312 L814,312 L814,230 M814,220 A5,5 0 0 1 814,230 M814,220 L814,175 M814,165 A5,5 0 0 1 814,175 M814,165 L814,108 L845,108" energized={busBLive} voltageLevel={busBLevel} thick />
                <Node x={786} y={312} color={busBColor} />
                <Breaker x={860} y={108} label="CB-DCS-B" rating="100A" isOpen={!breakers[DualBreakerId.CB_DCS_B]} isEnergized={busBLive} tripped={Boolean(faults.dcsShortCircuit)} ansiColors={ansiColors} onClick={() => onBreakerToggle(DualBreakerId.CB_DCS_B)} onHover={() => setHoverTip({ name: 'CB-DCS-B — ACDB-B to DCS PSU-B Feeder (100A)', metrics: busBLive ? '110V AC' : '0V', interlock: faults.dcsShortCircuit ? 'ANSI 50 LOCKOUT: DCS Branch Short' : undefined })} onLeave={() => setHoverTip(null)} />
                <PowerLine d="M875,108 L920,108" energized={loads.dcsPsuB} voltageLevel={busBLevel} thick />
                {showValues && loads.dcsPsuB && <text x="898" y="99" textAnchor="middle" className="fill-emerald-300 text-[8.5px] font-mono font-bold">{((loads.dcsKW / 0.92) / (loads.dcsPsuA ? 2 : 1)).toFixed(0)}kW</text>}
                <FlowDots d="M786,312 L814,312 L814,108 L920,108" energized={loads.dcsPsuB} color={busBIsByp ? '#fbbf24' : '#4ade80'} />

                <g transform="translate(920, 55) scale(0.8)" onClick={() => onComponentClick('dcs')} onMouseEnter={() => setHoverTip({ name: 'DCS / SIS Cabinet (Dual-PSU 24V DC)', metrics: `${loads.dcs24VBus.toFixed(1)}V DC · ${loads.dcsKW.toFixed(0)} kW`, trace: `TRACE: ${loads.dcsPsuA ? 'ACDB-A (PSU-A)' : ''}${loads.dcsPsuA && loads.dcsPsuB ? ' + ' : ''}${loads.dcsPsuB ? 'ACDB-B (PSU-B)' : ''}${!loads.dcsDualLive ? 'NO ACTIVE SOURCE' : ''}` })} onMouseLeave={() => setHoverTip(null)} className="cursor-pointer group">
                    <rect width="192" height="84" rx="6" fill="#0f172a" stroke={loads.dcsDualLive ? '#22c55e' : '#ef4444'} strokeWidth="2" />
                    <text x="96" y="15" textAnchor="middle" className="fill-white text-[10px] font-black group-hover:fill-cyan-300">DCS / SIS CABINET (24V)</text>
                    <rect x="8" y="21" width="68" height="22" rx="3" fill={loads.dcsPsuA ? '#064e3b' : '#1e293b'} stroke={loads.dcsPsuA ? '#34d399' : '#475569'} />
                    <text x="42" y="35.5" textAnchor="middle" className="fill-white text-[8.5px] font-bold">PSU-A {loads.dcsPsuA ? 'ON' : 'OFF'}</text>
                    <rect x="8" y="51" width="68" height="22" rx="3" fill={loads.dcsPsuB ? '#064e3b' : '#1e293b'} stroke={loads.dcsPsuB ? '#34d399' : '#475569'} />
                    <text x="42" y="65.5" textAnchor="middle" className="fill-white text-[8.5px] font-bold">PSU-B {loads.dcsPsuB ? 'ON' : 'OFF'}</text>
                    {/* Redundant OR-ing diodes */}
                    <line x1="76" y1="32" x2="96" y2="43" stroke={loads.dcsPsuA ? '#a855f7' : '#475569'} strokeWidth="1.6" />
                    <polygon points="84,32 84,40 91,37" fill={loads.dcsPsuA ? '#a855f7' : '#475569'} />
                    <line x1="76" y1="62" x2="96" y2="52" stroke={loads.dcsPsuB ? '#a855f7' : '#475569'} strokeWidth="1.6" />
                    <polygon points="84,54 84,62 91,57" fill={loads.dcsPsuB ? '#a855f7' : '#475569'} />
                    <rect x="96" y="22" width="88" height="50" rx="3" fill="#020617" stroke={loads.dcsDualLive ? '#a855f7' : '#475569'} />
                    <text x="140" y="39" textAnchor="middle" className="fill-purple-300 text-[10.5px] font-black">{loads.dcs24VBus.toFixed(1)}V DC</text>
                    <text x="140" y="53" textAnchor="middle" className="fill-emerald-400 text-[8.5px] font-bold">{loads.dcsDualLive ? 'RUNNING' : 'DEAD'}</text>
                    <text x="140" y="66" textAnchor="middle" className="fill-slate-200 text-[8.5px] font-mono font-bold">
                        {showValues ? `${((loads.dcsPsuAAmps || 0) + (loads.dcsPsuBAmps || 0)).toFixed(0)}A` : `${loads.dcsKW.toFixed(0)} kW`}
                    </text>
                </g>

                {/* FEEDER 2: DSTS-1 (20% reduced downstream boxes) */}
                <PowerLine d="M786,170 L828,170 L828,244 L845,244" energized={busALive} voltageLevel={busALevel} thick />
                <Node x={786} y={170} color={busAColor} />
                <Node x={828} y={170} color={busAColor} />

                {/* DSTS-1 Wrap-Around Maintenance Bypass (CB-DSTS-MBP at y=170) */}
                <PowerLine d="M828,170 L935,170" energized={busALive} voltageLevel={busALevel} warning />
                <Breaker x={950} y={170} label="DSTS-MBP" rating="200A" isOpen={!breakers[DualBreakerId.CB_DSTS_MBP]} isEnergized={busALive} locked={dsts.selectedSource !== 'A'} ansiColors={ansiColors} onClick={() => onBreakerToggle(DualBreakerId.CB_DSTS_MBP)} onHover={() => setHoverTip({ name: 'DSTS-MBP — Downstream STS Maintenance Bypass (200A)', interlock: dsts.selectedSource !== 'A' ? 'ANSI 25 INTERLOCK: DSTS-1 must be on BUS A before closing' : undefined })} onLeave={() => setHoverTip(null)} />
                <PowerLine d="M965,170 L990,170 L990,266" energized={busALive && breakers[DualBreakerId.CB_DSTS_MBP]} voltageLevel={busALevel} warning thick />
                <FlowDots d="M828,170 L990,170 L990,266" energized={busALive && breakers[DualBreakerId.CB_DSTS_MBP]} color={busAIsByp ? '#fbbf24' : '#4ade80'} />
                <Node x={990} y={266} color={dstsOutColor} />
                <Breaker x={860} y={244} label="CB-DSTS-A" rating="200A" isOpen={!breakers[DualBreakerId.CB_DSTS_A]} isEnergized={busALive} isHighlighted={highlightTarget === DualBreakerId.CB_DSTS_A} ansiColors={ansiColors} onClick={() => onBreakerToggle(DualBreakerId.CB_DSTS_A)} onHover={() => setHoverTip({ name: 'CB-DSTS-A — ACDB-A to DSTS-1 Feed A (200A)', metrics: busALive ? '110V AC' : '0V' })} onLeave={() => setHoverTip(null)} />
                <PowerLine d="M875,244 L906,244" energized={dstsFeedALive} voltageLevel={busALevel} thick />
                <FlowDots d="M786,170 L828,170 L828,244 L906,244" energized={dstsFeedALive && dsts.selectedSource === 'A' && dstsOutLive} color={busAIsByp ? '#fbbf24' : '#4ade80'} />

                <PowerLine d="M786,348 L828,348 L828,289 L845,289" energized={busBLive} voltageLevel={busBLevel} thick />
                <Node x={786} y={348} color={busBColor} />
                <Breaker x={860} y={289} label="CB-DSTS-B" rating="200A" isOpen={!breakers[DualBreakerId.CB_DSTS_B]} isEnergized={busBLive} ansiColors={ansiColors} onClick={() => onBreakerToggle(DualBreakerId.CB_DSTS_B)} onHover={() => setHoverTip({ name: 'CB-DSTS-B — ACDB-B to DSTS-1 Feed B (200A)', metrics: busBLive ? '110V AC' : '0V' })} onLeave={() => setHoverTip(null)} />
                <PowerLine d="M875,289 L906,289" energized={dstsFeedBLive} voltageLevel={busBLevel} thick />
                <FlowDots d="M786,348 L828,348 L828,289 L906,289" energized={dstsFeedBLive && dsts.selectedSource === 'B' && dstsOutLive} color={busBIsByp ? '#fbbf24' : '#4ade80'} />

                {/* DSTS-1 (20% reduced via scale(0.8) at x=906, y=223) */}
                <g transform="translate(906, 223) scale(0.8)" onClick={() => onComponentClick('dsts')} onMouseEnter={() => setHoverTip({ name: 'DSTS-1 — Downstream Static Transfer Switch', metrics: `Active: BUS ${dsts.selectedSource} · ${dsts.outputVolts.toFixed(0)}V · ${dsts.outputAmps.toFixed(0)}A`, interlock: dsts.syncError > 5 ? `ANSI 25: ΔΦ ${dsts.syncError.toFixed(1)}° > 5° (Manual transfer blocked)` : undefined })} onMouseLeave={() => setHoverTip(null)} className="cursor-pointer group">
                    <rect width="84" height="108" rx="6" fill="#0f172a" stroke={dsts.faulted ? '#ef4444' : dstsOutLive ? (dstsOutIsByp ? '#f59e0b' : '#22d3ee') : '#475569'} strokeWidth="2.2" />
                    <text x="42" y="13" textAnchor="middle" className="fill-cyan-300 text-[10px] font-black group-hover:text-white">DSTS-1</text>
                    <text x="42" y="23" textAnchor="middle" className={`text-[7.5px] font-mono font-bold ${dsts.syncError > 5 ? 'fill-amber-300' : 'fill-slate-200'}`}>
                        {dsts.syncError > 5 ? '18.5ms BBM' : '<4ms FAST'} · {dsts.syncError.toFixed(1)}°
                    </text>

                    {/* Feed A SCR (y=26) */}
                    <line x1="0" y1="26" x2="20" y2="26" stroke={dstsFeedALive ? busAColor : '#475569'} strokeWidth="2.2" />
                    <polygon points="20,20 20,32 30,26" fill={dsts.selectedSource === 'A' && dstsOutLive ? busAColor : '#1e293b'} stroke={dstsFeedALive ? busAColor : '#475569'} strokeWidth="1.2" />
                    {dsts.selectedSource === 'A' && dstsOutLive && <circle cx="24" cy="26" r="5.5" fill={busAColor} opacity="0.22" className="animate-ping" />}
                    <line x1="30" y1="26" x2="52" y2="54" stroke={dsts.selectedSource === 'A' && dstsOutLive ? busAColor : '#475569'} strokeWidth="2" />
                    <text x="8" y="40" className="fill-slate-200 text-[8.5px] font-bold">A</text>

                    {/* Feed B SCR (y=82) */}
                    <line x1="0" y1="82" x2="20" y2="82" stroke={dstsFeedBLive ? busBColor : '#475569'} strokeWidth="2.2" />
                    <polygon points="20,76 20,88 30,82" fill={dsts.selectedSource === 'B' && dstsOutLive ? busBColor : '#1e293b'} stroke={dstsFeedBLive ? busBColor : '#475569'} strokeWidth="1.2" />
                    {dsts.selectedSource === 'B' && dstsOutLive && <circle cx="24" cy="82" r="5.5" fill={busBColor} opacity="0.22" className="animate-ping" />}
                    <line x1="30" y1="82" x2="52" y2="54" stroke={dsts.selectedSource === 'B' && dstsOutLive ? busBColor : '#475569'} strokeWidth="2" />
                    <text x="8" y="75" className="fill-slate-200 text-[8.5px] font-bold">B</text>

                    <circle cx="52" cy="54" r="3" fill={dstsOutColor} />
                    <line x1="52" y1="54" x2="84" y2="54" stroke={dstsOutColor} strokeWidth="2.4" />
                    <text x="42" y="95" textAnchor="middle" className={`text-[7.5px] font-black ${dsts.preferredSource !== dsts.selectedSource ? 'fill-amber-300' : 'fill-slate-300'}`}>
                        PREF:{dsts.preferredSource} | ACT:{dsts.selectedSource}
                    </text>
                    <text x="42" y="105" textAnchor="middle" className={`text-[8px] font-black ${dsts.faulted || (!(voltages.busA >= 99 && voltages.busA <= 121 && breakers[DualBreakerId.CB_DSTS_A]) && !(voltages.busB >= 99 && voltages.busB <= 121 && breakers[DualBreakerId.CB_DSTS_B])) ? 'fill-red-400 animate-pulse' : 'fill-emerald-300'}`}>
                        {dsts.faulted ? 'FAULTED' : !(voltages.busA >= 99 && voltages.busA <= 121 && breakers[DualBreakerId.CB_DSTS_A]) && !(voltages.busB >= 99 && voltages.busB <= 121 && breakers[DualBreakerId.CB_DSTS_B]) ? 'BOTH OOT!' : dsts.preferredSource !== dsts.selectedSource && (dsts.retransferHoldTimer ?? 0) > 0 && (dsts.preferredSource === 'A' ? dstsFeedALive : dstsFeedBLive) ? `HOLD:${(dsts.retransferHoldTimer ?? 0).toFixed(1)}s` : `XFER:${dsts.transferCount}`}
                    </text>
                    {dsts.localMode && (
                        <g transform="translate(70, 9)">
                            <rect x="-11" y="-5.5" width="22" height="10" rx="2" fill="#92400e" stroke="#f59e0b" strokeWidth="0.9" />
                            <text x="0" y="2" textAnchor="middle" className="fill-amber-200 text-[7px] font-black">LOC</text>
                        </g>
                    )}
                </g>

                {/* DSTS-1 -> CB-FIELD (x=1016) -> FIELD INSTRUMENTS (20% reduced) */}
                <PowerLine d="M973,266 L1001,266" energized={dstsOutLive} voltageLevel={dstsOutLevel} thick />
                {showValues && <text x="987" y="254" textAnchor="middle" className="fill-cyan-300 text-[8.5px] font-mono font-bold">{dsts.outputAmps.toFixed(0)}A</text>}
                <Breaker x={1016} y={266} label="CB-FLD" rating="150A" isOpen={!breakers[DualBreakerId.CB_FIELD]} isEnergized={dstsOutLive} tripped={Boolean(faults.fieldShortCircuit)} ansiColors={ansiColors} onClick={() => onBreakerToggle(DualBreakerId.CB_FIELD)} onHover={() => setHoverTip({ name: 'CB-FLD — Field Instruments Feeder Breaker (150A)', metrics: `${dsts.outputVolts.toFixed(0)}V · ${dsts.outputAmps.toFixed(0)}A`, interlock: faults.fieldShortCircuit ? 'ANSI 50 LOCKOUT: Field Branch Short' : undefined })} onLeave={() => setHoverTip(null)} />
                <PowerLine d="M1031,266 L1048,266" energized={loads.fieldLive} voltageLevel={dstsOutLevel} thick />
                <FlowDots d="M973,266 L1048,266" energized={loads.fieldLive} color={dstsOutIsByp ? '#fbbf24' : '#4ade80'} />

                <g transform="translate(1048, 232) scale(0.8)" onClick={() => onComponentClick('field')} onMouseEnter={() => setHoverTip({ name: 'Field Instruments & Transmitters', metrics: `${loads.fieldKW.toFixed(0)} kW · ${loads.fieldLive ? 'ENERGIZED' : 'DEAD'}`, trace: breakers[DualBreakerId.CB_DSTS_MBP] ? 'TRACE: ACDB-A → DSTS-MBP → CB-FLD' : `TRACE: ACDB-${dsts.selectedSource} → DSTS-1 → CB-FLD` })} onMouseLeave={() => setHoverTip(null)} className="cursor-pointer group">
                    <rect width="90" height="84" rx="6" fill="#0f172a" stroke={loads.fieldLive ? dstsOutColor : '#ef4444'} strokeWidth="2" />
                    <text x="45" y="15" textAnchor="middle" className="fill-white text-[9.5px] font-black group-hover:fill-cyan-300">FIELD INST.</text>
                    <rect x="8" y="22" width="74" height="20" rx="3" fill="#020617" stroke="#1e293b" />
                    <circle cx="18" cy="32" r="2.4" fill={loads.fieldLive ? dstsOutColor : '#475569'} />
                    <circle cx="28" cy="32" r="2.4" fill={loads.fieldLive ? dstsOutColor : '#475569'} />
                    <text x="54" y="35.5" textAnchor="middle" className="fill-slate-200 text-[8px] font-mono font-bold">TX/F&amp;G</text>
                    <text x="45" y="59" textAnchor="middle" className={`text-[10px] font-black ${loads.fieldLive ? (dstsOutIsByp ? 'fill-amber-300' : 'fill-emerald-400') : 'fill-red-400'}`}>
                        {loads.fieldLive ? `${loads.fieldKW.toFixed(0)} kW` : 'DEAD'}
                    </text>
                    <text x="45" y="73" textAnchor="middle" className="fill-cyan-300 text-[8.5px] font-mono font-bold">BUS {dsts.selectedSource}</text>
                </g>

                {/* FEEDER 3: SINGLE-CORD ESSENTIAL LOAD (ACDB-A ONLY) */}
                <PowerLine d="M786,225 L802,225 L802,430 L885,430" energized={busALive} voltageLevel={busALevel} thick />
                <Node x={786} y={225} color={busAColor} />
                <Breaker x={900} y={430} label="CB-SINGLE" rating="63A" isOpen={!breakers[DualBreakerId.CB_SINGLE]} isEnergized={busALive} ansiColors={ansiColors} onClick={() => onBreakerToggle(DualBreakerId.CB_SINGLE)} onHover={() => setHoverTip({ name: 'CB-SINGLE — Single-Cord Essential Load Breaker (63A)', metrics: busALive ? '110V AC' : '0V' })} onLeave={() => setHoverTip(null)} />
                <PowerLine d="M915,430 L960,430" energized={loads.singleCordLive} voltageLevel={busALevel} thick />
                {showValues && loads.singleCordLive && <text x="938" y="420" textAnchor="middle" className="fill-emerald-300 text-[8.5px] font-mono font-bold">{loads.singleCordKW.toFixed(0)}kW</text>}
                <FlowDots d="M786,225 L802,225 L802,430 L960,430" energized={loads.singleCordLive} color={busAIsByp ? '#fbbf24' : '#4ade80'} />

                <g transform="translate(960, 406) scale(0.8)" onMouseEnter={() => setHoverTip({ name: 'Single-Cord Essential Load (No DSTS)', metrics: `${loads.singleCordKW.toFixed(0)} kW`, trace: loads.singleCordLive ? 'TRACE: ACDB-A → CB-SINGLE (Single Point of Failure)' : 'LOST: ACDB-A Offline' })} onMouseLeave={() => setHoverTip(null)}>
                    <rect width="164" height="60" rx="6" fill="#0f172a" stroke={loads.singleCordLive ? busAColor : '#ef4444'} strokeWidth="1.8" />
                    <text x="82" y="16" textAnchor="middle" className="fill-white text-[10px] font-black">SINGLE-CORD LOAD</text>
                    <text x="82" y="30" textAnchor="middle" className="fill-slate-300 text-[8.5px]">ACDB-A Only (No DSTS)</text>
                    <text x="82" y="48" textAnchor="middle" className={`text-[10px] font-black ${loads.singleCordLive ? (busAIsByp ? 'fill-amber-300' : 'fill-emerald-400') : 'fill-red-400 animate-pulse'}`}>
                        {loads.singleCordLive ? `ONLINE (${loads.singleCordKW.toFixed(0)} kW)` : 'LOST ON BUS-A FAIL'}
                    </text>
                </g>

                {/* Legend Bar */}
                <text x="580" y="518" textAnchor="middle" className="fill-slate-300 text-[9.5px] font-mono font-bold">
                    415VAC IN (CYAN) | BYPASS (AMBER) | 225VDC (GOLD) | 110VAC OUT (GREEN) | 24VDC DCS (PURPLE)
                </text>
            </svg>
        </div>
    );
};
