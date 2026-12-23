
import React, { useState, useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import { BreakerId, SimulationState, ComponentStatus } from '../types';
import { ComponentTooltip, TOOLTIP_CONTENT } from './ComponentTooltip';

interface SLDProps {
    state: SimulationState;
    onBreakerToggle: (id: BreakerId) => void;
    onComponentClick: (component: string) => void;
    blockedBreakerId?: BreakerId | null;
    highlightTarget?: string | null;
}

// --- SVG SYMBOLS ---

const Node = ({ x, y }: { x: number, y: number }) => (
    <circle cx={x} cy={y} r={3} className="fill-slate-200" />
);

const DiodeBridge = ({ size, color, active = false }: { size: number, color: string, active?: boolean }) => (
    <g stroke={color} fill="none" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
        {/* IEC 60617 AC/DC Converter Diagonal Split */}
        <line x1={0} y1={size} x2={size} y2={0} strokeOpacity="0.4" strokeWidth="1.5" />
        {/* AC Sine (~) top-left */}
        <path d={`M${size * 0.08},${size * 0.28} Q${size * 0.2},${size * 0.08} ${size * 0.3},${size * 0.28} T${size * 0.52},${size * 0.28}`} />
        {/* DC (=) bottom-right */}
        <line x1={size * 0.48} y1={size * 0.68} x2={size * 0.92} y2={size * 0.68} />
        <line x1={size * 0.48} y1={size * 0.84} x2={size * 0.92} y2={size * 0.84} strokeDasharray="3,2" />
        {active && (
            <circle cx={size * 0.85} cy={size * 0.15} r="2.5" fill="#22c55e" stroke="none" className="animate-ping" />
        )}
    </g>
);

const IGBT = ({ size, color, active = false }: { size: number, color: string, active?: boolean }) => (
    <g stroke={color} fill="none" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
        {/* IEC 60617 DC/AC Inverter Diagonal Split */}
        <line x1={0} y1={size} x2={size} y2={0} strokeOpacity="0.4" strokeWidth="1.5" />
        {/* DC (=) top-left */}
        <line x1={size * 0.08} y1={size * 0.2} x2={size * 0.5} y2={size * 0.2} />
        <line x1={size * 0.08} y1={size * 0.36} x2={size * 0.5} y2={size * 0.36} strokeDasharray="3,2" />
        {/* AC Sine (~) bottom-right */}
        <path d={`M${size * 0.48},${size * 0.72} Q${size * 0.6},${size * 0.52} ${size * 0.7},${size * 0.72} T${size * 0.92},${size * 0.72}`} />
        {active && (
            <circle cx={size * 0.85} cy={size * 0.15} r="2.5" fill="#22c55e" stroke="none" className="animate-ping" />
        )}
    </g>
);

const StaticSwitchInternal = ({ mode, syncStatus, bypassLive = true, invLive = true }: { mode: 'INVERTER' | 'BYPASS', syncStatus?: string, bypassLive?: boolean, invLive?: boolean }) => {
    const invColor = '#22c55e';
    const bypColor = '#f59e0b';
    const offColor = '#475569';
    const isBypass = mode === 'BYPASS';
    const syncColor = syncStatus === 'SYNCED' ? '#22c55e' : syncStatus === 'DRIFTING' ? '#f59e0b' : '#ef4444';

    const bypFired = isBypass && bypassLive;
    const invFired = !isBypass && invLive;

    return (
        <g>
            {/* SYNC LED Indicator */}
            <circle cx="28" cy="-18" r="3" fill={syncColor} />
            <text x="22" y="-15" className="fill-slate-400 text-[7px] font-mono font-bold" textAnchor="end">SYNC</text>

            {/* BYPASS INPUT TERMINAL & LABEL */}
            <circle cx="-10" cy="-10" r="3" fill={bypassLive ? bypColor : offColor} />
            <text x="-18" y="-17" className={`text-[9px] font-mono font-bold ${bypassLive ? 'fill-amber-400' : 'fill-slate-500'}`} textAnchor="end">BYP</text>

            {/* INVERTER INPUT TERMINAL & LABEL */}
            <circle cx="-10" cy="40" r="3" fill={invLive ? invColor : offColor} />
            <text x="-18" y="53" className={`text-[9px] font-mono font-bold ${invLive ? 'fill-green-400' : 'fill-slate-500'}`} textAnchor="end">INV</text>

            {/* BYPASS LEG: Input -> SCR -> Common Bus */}
            <path d="M-10,-10 L18,15" stroke={bypFired ? bypColor : (bypassLive ? '#78350f' : offColor)} strokeWidth={bypFired ? 3.5 : 2} />
            {bypFired && (
                <motion.path
                    d="M-10,-10 L18,15"
                    stroke="#fef08a"
                    strokeWidth="2.5"
                    strokeDasharray="5,6"
                    initial={{ strokeDashoffset: 0 }}
                    animate={{ strokeDashoffset: -11 }}
                    transition={{ duration: 0.6, repeat: Infinity, ease: 'linear' }}
                />
            )}

            {/* INVERTER LEG: Input -> SCR -> Common Bus */}
            <path d="M-10,40 L18,15" stroke={invFired ? invColor : (invLive ? '#14532d' : offColor)} strokeWidth={invFired ? 3.5 : 2} />
            {invFired && (
                <motion.path
                    d="M-10,40 L18,15"
                    stroke="#ffffff"
                    strokeWidth="2.5"
                    strokeDasharray="5,6"
                    initial={{ strokeDashoffset: 0 }}
                    animate={{ strokeDashoffset: -11 }}
                    transition={{ duration: 0.6, repeat: Infinity, ease: 'linear' }}
                />
            )}

            {/* Anti-Parallel SCR Thyristor Pair - BYPASS (with Gate Trigger) */}
            <g transform="translate(3, 2) rotate(40)">
                <rect x="-7" y="-8" width="14" height="16" rx="2" fill="#020617" stroke={bypFired ? bypColor : offColor} strokeWidth="1" />
                <path d="M-4,-5 L4,-1 L-4,3 Z" fill={bypFired ? bypColor : 'none'} stroke={bypFired ? bypColor : offColor} strokeWidth="1.2" />
                <path d="M4,5 L-4,1 L4,-3 Z" fill={bypFired ? bypColor : 'none'} stroke={bypFired ? bypColor : offColor} strokeWidth="1.2" />
                {/* Gate lead */}
                <line x1="2" y1="-8" x2="6" y2="-12" stroke={bypFired ? '#fef08a' : offColor} strokeWidth="1.2" />
                {bypFired && <circle cx="6" cy="-12" r="2" fill="#fef08a" className="animate-ping" />}
            </g>
            <text x="14" y="-5" className={`text-[8.5px] font-mono font-bold ${bypFired ? 'fill-amber-300' : 'fill-slate-400'}`}>{bypFired ? 'ON' : 'OFF'}</text>

            {/* Anti-Parallel SCR Thyristor Pair - INVERTER (with Gate Trigger) */}
            <g transform="translate(3, 28) rotate(-40)">
                <rect x="-7" y="-8" width="14" height="16" rx="2" fill="#020617" stroke={invFired ? invColor : offColor} strokeWidth="1" />
                <path d="M-4,-5 L4,-1 L-4,3 Z" fill={invFired ? invColor : 'none'} stroke={invFired ? invColor : offColor} strokeWidth="1.2" />
                <path d="M4,5 L-4,1 L4,-3 Z" fill={invFired ? invColor : 'none'} stroke={invFired ? invColor : offColor} strokeWidth="1.2" />
                {/* Gate lead */}
                <line x1="2" y1="8" x2="6" y2="12" stroke={invFired ? '#86efac' : offColor} strokeWidth="1.2" />
                {invFired && <circle cx="6" cy="12" r="2" fill="#86efac" className="animate-ping" />}
            </g>
            <text x="14" y="42" className={`text-[8.5px] font-mono font-bold ${invFired ? 'fill-green-300' : 'fill-slate-400'}`}>{invFired ? 'ON' : 'OFF'}</text>

            {/* Common Output Point & Bus */}
            <circle cx="18" cy="15" r="3.5" fill="white" />
            <line x1="18" y1="15" x2="36" y2="15" stroke={bypFired ? bypColor : invFired ? invColor : offColor} strokeWidth="3.5" />
        </g>
    );
};

const Capacitor = ({ x, y, fault = false }: { x: number, y: number, fault?: boolean }) => (
    <g transform={`translate(${x},${y})`}>
        {/* Shunt tap from +DC Bus */}
        <line x1="0" y1="0" x2="-28" y2="0" stroke={fault ? '#ef4444' : '#94a3b8'} strokeWidth="2.5" />
        <circle cx="0" cy="0" r="3" className="fill-slate-200" />
        {fault && (
            <circle cx="-28" cy="14" r="18" fill="none" stroke="#ef4444" strokeWidth="2" strokeDasharray="4,3" className="animate-ping opacity-75" />
        )}
        <g transform="translate(-28, 0)" stroke={fault ? '#ef4444' : '#94a3b8'} strokeWidth="2.5">
            <line x1="0" y1="0" x2="0" y2="10" />
            <line x1="-12" y1="10" x2="12" y2="10" />
            <line x1="-12" y1="17" x2="12" y2="17" />
            <line x1="0" y1="17" x2="0" y2="27" />
            {/* -DC Bus Return Bar */}
            <line x1="-9" y1="27" x2="9" y2="27" stroke="#eab308" strokeWidth="2.5" />
        </g>
        <text x="-28" y="39" textAnchor="middle" className="fill-yellow-500/80 text-[8px] font-mono font-bold">−DC</text>
        {fault && (
            <text x="-48" y="18" textAnchor="end" className="fill-red-400 text-[9px] font-mono font-bold animate-pulse">100Hz RIPPLE</text>
        )}
    </g>
);

// IEC 60617 3-Phase Feeder Slash Marks (///)
const ThreePhaseTick = ({ x, y, color = '#94a3b8' }: { x: number; y: number; color?: string }) => (
    <g transform={`translate(${x}, ${y})`} stroke={color} strokeWidth="1.5" strokeLinecap="round" opacity="0.85">
        <line x1="-5" y1="5" x2="-1" y2="-5" />
        <line x1="0" y1="5" x2="4" y2="-5" />
        <line x1="5" y1="5" x2="9" y2="-5" />
    </g>
);

const GroundIndicator = ({ x, y, fault }: { x: number, y: number, fault: boolean }) => (
    <g transform={`translate(${x},${y})`}>
        <line x1="-18" y1="0" x2="0" y2="0" stroke={fault ? '#ef4444' : '#475569'} strokeWidth="1.5" strokeDasharray="3,2" />
        <line x1="0" y1="0" x2="0" y2="8" stroke={fault ? '#ef4444' : '#22c55e'} strokeWidth="2" />
        <line x1="-8" y1="8" x2="8" y2="8" stroke={fault ? '#ef4444' : '#22c55e'} strokeWidth="2" />
        <line x1="-5" y1="12" x2="5" y2="12" stroke={fault ? '#ef4444' : '#22c55e'} strokeWidth="2" />
        <line x1="-2" y1="16" x2="2" y2="16" stroke={fault ? '#ef4444' : '#22c55e'} strokeWidth="2" />
        <text x="12" y="10" className={`text-[9px] font-mono font-bold ${fault ? 'fill-red-400 animate-pulse' : 'fill-slate-500'}`}>
            {fault ? 'GND FAULT (IEEE 142)' : 'HRG OK'}
        </text>
    </g>
);

const Transformer = ({ x, y, energized = false }: { x: number, y: number, energized?: boolean }) => (
    <g transform={`translate(${x},${y})`}>
        {energized && (
            <circle cx="0" cy="0" r="18" fill="#f59e0b" opacity="0.12" className="animate-pulse" />
        )}
        <g strokeWidth="2.5" fill="#020617">
            <circle cx="-8" cy="0" r="11" stroke={energized ? '#38bdf8' : '#64748b'} />
            <circle cx="8" cy="0" r="11" stroke={energized ? '#f59e0b' : '#64748b'} />
        </g>
        {/* IEEE 142 N-PE Secondary Star-Point Earth Bond */}
        <line x1="12" y1="10" x2="12" y2="18" stroke="#22c55e" strokeWidth="1.5" />
        <line x1="7" y1="18" x2="17" y2="18" stroke="#22c55e" strokeWidth="1.5" />
        <line x1="9" y1="21" x2="15" y2="21" stroke="#22c55e" strokeWidth="1.2" />
        {energized && (
            <text x="0" y="-15" textAnchor="middle" className="fill-amber-300 text-[7px] font-mono font-bold">CHARGED</text>
        )}
    </g>
);

const Breaker = ({ id, x, y, isOpen, onClick, onHover, onLeave, label, vertical = false, isEnergized = false, isWarning = false, locked = false, isBlocked = false, isHighlighted = false, ansiColors = false }: any) => {
    const closedColor = ansiColors ? '#ef4444' : '#22c55e';
    const openColor = ansiColors ? '#22c55e' : '#ef4444';
    const bodyColor = isOpen ? openColor : (isWarning ? '#f97316' : closedColor);
    const glow = isOpen ? '' : (isEnergized ? 'filter drop-shadow(0 0 8px currentColor)' : '');
    const labelY = vertical ? -2 : -26;
    const labelX = vertical ? 22 : 0;

    const prevOpenRef = useRef(isOpen);
    const [flashSwitch, setFlashSwitch] = useState(false);
    useEffect(() => {
        if (prevOpenRef.current !== isOpen) {
            prevOpenRef.current = isOpen;
            if (isEnergized) {
                setFlashSwitch(true);
                const t = setTimeout(() => setFlashSwitch(false), 300);
                return () => clearTimeout(t);
            }
        }
    }, [isOpen, isEnergized]);

    return (
        <g
            transform={`translate(${x}, ${y})`}
            className="cursor-pointer group"
            onClick={onClick}
            onMouseEnter={(e) => onHover?.(id, e)}
            onMouseLeave={onLeave}
        >
            <motion.g
                animate={isBlocked ? { x: [0, -5, 5, -4, 4, 0] } : { x: 0 }}
                transition={{ duration: 0.35 }}
            >
            {/* Blocked Lockout Ring */}
            {isBlocked && (
                <circle cx={0} cy={0} r={26} fill="none" stroke="#ef4444" strokeWidth="3" className="animate-ping" />
            )}

            {/* Under-load Switching Transient Flash */}
            {flashSwitch && (
                <circle cx={0} cy={0} r={22} fill="none" stroke="#fbbf24" strokeWidth="3" className="animate-ping" />
            )}

            {/* Guided SOP Target Highlight Ring */}
            {isHighlighted && !isBlocked && (
                <circle cx={0} cy={0} r={28} fill="none" stroke="#22d3ee" strokeWidth="2.5" strokeDasharray="6,4" className="animate-pulse" />
            )}

            {/* Hitbox */}
            <rect x={-40} y={-45} width={80} height={90} fill="transparent" />

            {/* Interaction Cue */}
            <rect x={-28} y={-28} width={56} height={56} rx="6" className="stroke-white stroke-2 fill-none opacity-0 group-hover:opacity-30 transition-opacity" strokeDasharray="4,4" />

            {/* Label */}
            <text x={labelX} y={labelY} textAnchor={vertical ? "start" : "middle"} className="fill-slate-200 text-[15px] font-sans font-extrabold tracking-wide group-hover:fill-white transition-colors" style={{ textShadow: '0 2px 4px rgba(0,0,0,0.8)' }}>{label}</text>

            {/* Switch Housing */}
            <rect x={-14} y={-14} width={28} height={28} rx="4" className={`fill-slate-800 ${isBlocked ? 'stroke-red-500' : 'stroke-slate-400'} stroke-[3px] group-hover:stroke-white transition-colors`} />

            {/* Kirk-Key / Solenoid Interlock Padlock Badge (clear of label) */}
            {locked && (
                <g transform="translate(21, -2)">
                    <rect x="-5" y="-2" width="10" height="8" rx="1.5" fill="#ef4444" stroke="#fecaca" strokeWidth="1" />
                    <path d="M-2.5,-2 V-5 A2.5,2.5 0 0,1 2.5,-5 V-2" fill="none" stroke="#fecaca" strokeWidth="1.2" />
                </g>
            )}

            {vertical ? (
                <>
                    <path d="M0,-40 L0,-14 M0,14 L0,40" stroke={bodyColor} strokeWidth="6" strokeLinecap="round" />
                    <motion.line
                        x1={0} y1={-14} x2={0} y2={14}
                        stroke={bodyColor} strokeWidth="6" strokeLinecap="round"
                        style={{ originX: '0px', originY: '-14px' }}
                        animate={{ rotate: isOpen ? -38 : 0 }}
                        transition={{ type: 'spring', stiffness: 380, damping: 24 }}
                        className={glow}
                    />
                </>
            ) : (
                <>
                    <path d="M-40,0 L-14,0 M14,0 L40,0" stroke={bodyColor} strokeWidth="6" strokeLinecap="round" />
                    <motion.line
                        x1={-14} y1={0} x2={14} y2={0}
                        stroke={bodyColor} strokeWidth="6" strokeLinecap="round"
                        style={{ originX: '-14px', originY: '0px' }}
                        animate={{ rotate: isOpen ? -38 : 0 }}
                        transition={{ type: 'spring', stiffness: 380, damping: 24 }}
                        className={glow}
                    />
                </>
            )}

            {/* Explicit CLOSED / OPEN Micro-Tag */}
            <text x={vertical ? 22 : 0} y={vertical ? 11 : 23} textAnchor={vertical ? "start" : "middle"} className="text-[8px] font-mono font-bold" fill={isOpen ? openColor : closedColor}>
                {isOpen ? 'OPEN' : 'CLOSED'}
            </text>
            </motion.g>
        </g>
    );
};

const AmpRating = ({ x, y, rating }: { x: number, y: number, rating: string }) => (
    <text x={x} y={y} textAnchor="middle" className="fill-blue-300 text-[10px] font-bold font-mono tracking-tighter mix-blend-screen">{rating}</text>
);

const LoadBox = ({ x, y, label, isSwitchedOn, isPowered }: any) => {
    let stroke = 'stroke-slate-600';
    let fill = 'fill-slate-800';
    let text = 'fill-slate-500';
    let glow = '';

    if (isSwitchedOn) {
        if (isPowered) {
            stroke = 'stroke-green-500';
            fill = 'fill-green-900/40';
            text = 'fill-green-400';
            glow = 'filter drop-shadow(0 0 8px rgba(34,197,94,0.4))';
        } else {
            // LOAD DROP (Fault)
            stroke = 'stroke-red-500 animate-pulse';
            fill = 'fill-red-900/40';
            text = 'fill-red-500';
            glow = 'filter drop-shadow(0 0 8px rgba(239,68,68,0.6))';
        }
    }

    return (
        <g transform={`translate(${x}, ${y})`}>
            {/* Server Rack Symbol */}
            <rect x={-20} y={0} width={40} height={35} rx="2" className={`${stroke} ${fill} stroke-2 transition-all duration-300`} style={{ filter: glow }} />

            {/* Status Lights */}
            {isSwitchedOn && isPowered && (
                <g>
                    <circle cx={-10} cy={10} r={2} className="fill-green-400 animate-pulse" />
                    <circle cx={-10} cy={18} r={2} className="fill-green-400 animate-pulse" style={{ animationDelay: '0.2s' }} />
                    <circle cx={-10} cy={26} r={2} className="fill-green-400 animate-pulse" style={{ animationDelay: '0.4s' }} />
                </g>
            )}

            {/* Label */}
            <text x={0} y={50} textAnchor="middle" className={`${text} text-[10px] font-bold tracking-wider break-words`}>{label}</text>
            <text x={0} y={62} textAnchor="middle" className={`${text} text-[10px] font-mono`}>{isSwitchedOn ? (isPowered ? 'RUNNING' : '!! LOST !!') : 'OFF'}</text>
        </g>
    );
}

const LCFilter = ({ x, y, color, spec, label, fault = false }: { x: number; y: number; color: string; spec: string; label: string; fault?: boolean }) => (
    <g transform={`translate(${x}, ${y})`}>
        <rect x="-15" y="-9" width="30" height="18" rx="3" fill="#0f172a" stroke={fault ? '#ef4444' : color} strokeWidth="1.2" />
        {/* 3-arc series choke */}
        <path d="M-11,0 Q-7,-6 -3,0 Q1,-6 5,0 Q9,-6 11,0" fill="none" stroke={fault ? '#ef4444' : color} strokeWidth="1.4" />
        {/* Shunt capacitor stub */}
        <line x1="0" y1="2" x2="0" y2="9" stroke={fault ? '#ef4444' : color} strokeWidth="1.1" />
        <line x1="-5" y1="9" x2="5" y2="9" stroke={fault ? '#ef4444' : color} strokeWidth="1.4" />
        <line x1="-5" y1="12" x2="5" y2="12" stroke={fault ? '#ef4444' : color} strokeWidth="1.4" />
        <text x="0" y="-13" textAnchor="middle" className="fill-slate-200 text-[8.5px] font-mono font-bold">{label}</text>
        <text x="0" y="22" textAnchor="middle" className="fill-cyan-300 text-[7.5px] font-mono font-bold">{spec}</text>
    </g>
);

const PowerLine = ({ d, energized, voltageLevel = '110V', warning = false, thick = false, currentFlow, reverse = false }: { d: string, energized: boolean, voltageLevel?: '415V' | '225DC' | '110V' | 'BYP', warning?: boolean, thick?: boolean, currentFlow?: number, reverse?: boolean }) => {
    const isFlowing = energized && currentFlow !== undefined && Math.abs(currentFlow) > 0;
    const strokeWidth = isFlowing ? (thick ? 5.5 : 3.5) : (energized ? (thick ? 3.5 : 3) : 2.5);
    
    const levelColorMap = {
        '415V': '#38bdf8',   // Cyan-400 (Utility 415V AC)
        'BYP': '#f59e0b',    // Amber-500 (Bypass AC)
        '225DC': '#eab308',  // Yellow-500 (225V DC Link / Battery)
        '110V': '#22c55e',   // Green-500 (Regulated 110V AC Output)
    };

    const baseColor = energized
        ? (warning ? '#f59e0b' : levelColorMap[voltageLevel])
        : '#64748b';

    // 3-tier unmistakable hierarchy:
    // Flowing = 1.0 + packets | Live Potential (no flow) = 0.88 + soft glow | Dead (0V) = 0.48 clear slate
    const baseOpacity = energized ? (isFlowing ? 1.0 : 0.88) : 0.48;
    const flowColor = warning ? '#fef08a' : '#ffffff';
    
    const absFlow = Math.abs(currentFlow || 0);
    let durSec = 2.2;
    if (absFlow > 40) durSec = 1.4;
    if (absFlow > 85) durSec = 0.85;

    return (
        <>
            {/* Soft voltage halo on any live conductor (distinguishes LIVE vs DEAD 0V) */}
            {energized && (
                <path
                    d={d}
                    fill="none"
                    stroke={baseColor}
                    strokeWidth={strokeWidth + 4}
                    opacity={isFlowing ? 0.20 : 0.10}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                />
            )}
            <path 
                d={d} 
                fill="none" 
                stroke={baseColor} 
                strokeWidth={strokeWidth} 
                opacity={baseOpacity}
                strokeLinecap="round"
                strokeLinejoin="round"
                className="transition-all duration-300"
            />
            {isFlowing && (
                <>
                    <circle r={thick ? 3.2 : 2.5} fill={flowColor} opacity={0.95}>
                        <animateMotion
                            dur={`${durSec}s`}
                            repeatCount="indefinite"
                            path={d}
                            keyPoints={reverse ? '1;0' : '0;1'}
                            keyTimes="0;1"
                            calcMode="linear"
                        />
                    </circle>
                    <circle r={thick ? 3.2 : 2.5} fill={flowColor} opacity={0.95}>
                        <animateMotion
                            dur={`${durSec}s`}
                            begin={`${-(durSec / 2).toFixed(2)}s`}
                            repeatCount="indefinite"
                            path={d}
                            keyPoints={reverse ? '1;0' : '0;1'}
                            keyTimes="0;1"
                            calcMode="linear"
                        />
                    </circle>
                </>
            )}
        </>
    );
}

const ComponentBox = ({ x, y, w, h, label, status, onClick, onHover, onLeave, children, type, timer, isHighlighted = false }: any) => {
    let borderColor = 'stroke-slate-500';
    let labelColor = 'fill-slate-400';
    let bgFill = 'fill-slate-800/90';

    if (status === ComponentStatus.NORMAL) {
        borderColor = 'stroke-green-500';
        labelColor = 'fill-green-400';
        bgFill = 'fill-green-900/30';
    } else if (status === ComponentStatus.ALARM) {
        borderColor = 'stroke-amber-500';
        labelColor = 'fill-amber-400';
        bgFill = 'fill-amber-900/30';
    } else if (status === ComponentStatus.FAULT) {
        borderColor = 'stroke-red-500';
        labelColor = 'fill-red-400';
        bgFill = 'fill-red-900/40';
    } else if (status === ComponentStatus.STARTING) {
        borderColor = 'stroke-blue-400';
        labelColor = 'fill-blue-300';
        bgFill = 'fill-blue-900/30';
    }

    return (
        <g
            transform={`translate(${x}, ${y})`}
            onClick={() => onClick(type)}
            onMouseEnter={(e) => onHover?.(type, e)}
            onMouseLeave={onLeave}
            className="cursor-pointer group"
        >
            {isHighlighted && <rect x={-6} y={-6} width={w + 12} height={h + 12} rx="8" fill="none" stroke="#22d3ee" strokeWidth="2.5" strokeDasharray="6,4" className="animate-pulse" />}
            {status === ComponentStatus.NORMAL && <rect x={-4} y={-4} width={w + 8} height={h + 8} rx="6" className="fill-green-500/20 blur-md" />}

            <rect width={w} height={h} rx="6" className={`${borderColor} ${bgFill} stroke-[3px] transition-all duration-300 group-hover:stroke-white`} />
            <text x={w / 2} y={-12} textAnchor="middle" className={`${labelColor} text-[16px] font-bold tracking-widest group-hover:fill-white`}>{label}</text>

            <g transform={`translate(${w / 2 - 15}, ${h / 2 - 15})`}>
                {children}
            </g>

            {status === ComponentStatus.STARTING && timer !== undefined && (
                <g>
                    <rect x={6} y={h - 10} width={w - 12} height={4} rx="2" className="fill-slate-900" />
                    <rect x={6} y={h - 10} width={Math.max(4, (w - 12) * Math.min(1, (10 - timer) / 10))} height={4} rx="2" className="fill-cyan-400 transition-all duration-200" />
                    <text x={w / 2} y={h / 2 + 22} textAnchor="middle" className="fill-white text-[10px] font-mono font-black drop-shadow-lg animate-pulse">
                        {timer.toFixed(1)}s {type.includes('rectifier') ? (timer > 5 ? 'PRE-CHG' : 'WALK-IN') : 'SYNC'}
                    </text>
                </g>
            )}

            <circle cx={w - 12} cy={12} r={4} className={status === ComponentStatus.NORMAL ? 'fill-green-400 animate-pulse' : 'fill-slate-600'} />

            <text x={w / 2} y={h + 18} textAnchor="middle" className="fill-white text-[12px] opacity-0 group-hover:opacity-100 transition-opacity">CLICK TO VIEW</text>
        </g>
    );
};

export const SLD: React.FC<SLDProps> = ({ state, onBreakerToggle, onComponentClick, blockedBreakerId, highlightTarget }) => {
    const { breakers, voltages, components, currents, battery, faults } = state;
    const [showHints, setShowHints] = useState(true);
    const [showThermal, setShowThermal] = useState(false);
    const [showValues, setShowValues] = useState(false);
    const [ansiColors, setAnsiColors] = useState(false);
    const [zoom, setZoom] = useState(1);
    const [hoveredId, setHoveredId] = useState<string | null>(null);
    const [tooltipPos, setTooltipPos] = useState({ x: 0, y: 0 });
    const [hoverPill, setHoverPill] = useState<{ name: string; metrics?: string; interlock?: string; trace?: string } | null>(null);

    const getThermalColor = (temp: number) => {
        if (temp >= 75) return '#ef4444';
        if (temp >= 50) return '#f59e0b';
        return '#22d3ee';
    };

    const handleHover = (id: string, e: React.MouseEvent) => {
        if (showHints) {
            setHoveredId(id);
            setTooltipPos({ x: e.clientX, y: e.clientY });
        }
        const meta: Record<string, { name: string; metrics?: string; interlock?: string }> = {
            Q1: { name: 'Q1 — Rectifier Input Breaker (125A)', metrics: `${voltages.utilityInput.toFixed(0)}V AC · ${inputAmps.toFixed(0)}A`, interlock: faults.dcBusShortCircuit ? 'ANSI 76 LOCKOUT: DC Short Active' : undefined },
            Q2: { name: 'Q2 — Static Bypass Input Breaker (400A)', metrics: bypassLive ? '110V AC Bypass Ready' : '0V Bypass' },
            Q3: { name: 'Q3 — Maintenance Bypass Breaker (400A)', interlock: components.staticSwitch.mode !== 'BYPASS' ? 'INTERLOCK: STS must be in BYPASS before closing Q3' : undefined },
            Q4: { name: 'Q4 — UPS Output Isolating Breaker (400A)', metrics: `${voltages.loadBus.toFixed(0)}V AC · ${outputAmps.toFixed(0)}A`, interlock: faults.outputShortCircuit ? 'ANSI 50 LOCKOUT: Output Short Active' : undefined },
            QF1: { name: 'QF1 — Battery Disconnect Breaker (400A)', metrics: `${battery.voltage.toFixed(1)}V DC · ${currents.battery.toFixed(1)}A`, interlock: components.rectifier.status !== ComponentStatus.NORMAL && !breakers[BreakerId.QF1] ? 'INTERLOCK: Build >=200V DC before closing QF1' : undefined },
            Load1: { name: 'CB-L1 — Critical Rack A Feeder Breaker (400A)', metrics: `${voltages.loadBus.toFixed(0)}V AC` },
            Load2: { name: 'CB-L2 — Critical Rack B Feeder Breaker (300A)', metrics: `${voltages.loadBus.toFixed(0)}V AC` },
            rectifier: { name: 'RECT — Controlled 6-Pulse Rectifier', metrics: `${components.rectifier.voltageOut.toFixed(0)}V DC · ${components.rectifier.temperature.toFixed(1)}°C` },
            inverter: { name: 'INV — IGBT PWM Inverter', metrics: `${components.inverter.voltageOut.toFixed(0)}V AC · ${components.inverter.loadPct.toFixed(0)}% · ${components.inverter.temperature.toFixed(1)}°C` },
            staticSwitch: { name: 'STS — Static Transfer Switch (Dual SCR)', metrics: `Mode: ${components.staticSwitch.mode} · ΔΦ ${components.staticSwitch.syncError.toFixed(1)}°` },
            battery: { name: 'VRLA Battery Bank (100-Cell String)', metrics: `${battery.chargeLevel.toFixed(0)}% SoC · ${battery.voltage.toFixed(1)}V · ${battery.temp.toFixed(1)}°C` },
        };
        if (meta[id]) setHoverPill(meta[id]);
    };
    const handleLeave = () => { setHoveredId(null); setHoverPill(null); };

    // Estimated Battery Runtime (minutes)
    const dischargeAmps = currents.battery < -0.5 ? Math.abs(currents.battery) : 0;
    const etrMinutes = dischargeAmps > 0
        ? Math.round(((battery.effectiveCapacityAh * (battery.chargeLevel / 100)) / dischargeAmps) * 60)
        : null;

    const utilityLive = voltages.utilityInput > 50;
    const inputToRect = utilityLive && breakers[BreakerId.Q1];
    const dcBusLive = voltages.dcBus > 50;

    const invActive = components.inverter.status === ComponentStatus.NORMAL && components.inverter.voltageOut > 10;

    const bypassLive = voltages.bypassInput > 50;
    const bypassPostQ2 = bypassLive && breakers[BreakerId.Q2];
    const q3Live = bypassLive && breakers[BreakerId.Q3];

    const stsInverter = components.staticSwitch.mode === 'INVERTER';
    const staticSwitchLive = (stsInverter && invActive) || (!stsInverter && bypassPostQ2);
    const loadLive = voltages.loadBus > 50;

    // Power Flow Current Estimations for Animation Speed
    const outputAmps = currents.output;
    const inputAmps = outputAmps > 0 ? outputAmps + 10 : 0;
    const battAmps = Math.abs(currents.battery);
    // Discharge if current is negative OR (Input Dead AND Inverter On AND Battery has flow)
    // Using current sign is safest: < 0 is discharge
    const isDischarging = currents.battery < -0.1;
    // console.log('SLD Debug:', { battAmps, battCurrent: currents.battery, isDischarging, reverse: isDischarging });

    return (
        <div className="w-full h-full bg-slate-950 border border-slate-700 rounded-lg shadow-xl overflow-hidden relative select-none sld-container">

            {/* Non-overlapping bottom-center inspector pill */}

            {hoverPill && (
                <div className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 z-30 bg-amber-50/95 text-slate-950 border-2 border-amber-400 rounded-full px-4 py-1 shadow-[0_6px_24px_rgba(251,191,36,0.35)] font-mono flex items-center gap-3 whitespace-nowrap max-w-[92%] overflow-hidden">
                    <span className="text-[11px] font-black text-slate-950">{hoverPill.name}</span>
                    {hoverPill.metrics && <span className="text-[10.5px] font-bold text-blue-800 border-l border-amber-300 pl-2.5">{hoverPill.metrics}</span>}
                    {hoverPill.trace && <span className="text-[10px] font-bold text-emerald-800 border-l border-amber-300 pl-2.5">{hoverPill.trace}</span>}
                    {hoverPill.interlock && <span className="text-[10px] font-black text-red-700 border-l border-amber-300 pl-2.5">🔒 {hoverPill.interlock}</span>}
                </div>
            )}

            {/* Top-Right SLD Overlay Toggles */}
            <div className="absolute top-3 right-3 z-20 flex items-center gap-1.5">
                <button
                    onClick={() => setAnsiColors(a => !a)}
                    className={`px-2 py-1 rounded text-[10px] font-bold border transition-colors ${ansiColors ? 'bg-rose-950/90 border-rose-500/60 text-rose-300' : 'bg-slate-900/80 border-slate-700 text-slate-400 hover:text-white'}`}
                    title="Breaker Color Convention: IEC (Green=Closed) vs ANSI (Red=Closed)"
                >
                    🎨 {ansiColors ? 'ANSI' : 'IEC'}
                </button>
                <button
                    onClick={() => setShowValues(v => !v)}
                    className={`px-2.5 py-1 rounded text-[10px] font-bold border transition-colors ${showValues ? 'bg-emerald-950/90 border-emerald-500/60 text-emerald-300' : 'bg-slate-900/80 border-slate-700 text-slate-500'}`}
                    title="Toggle Live Bus Voltage/Current Badges"
                >
                    📊 VALUES {showValues ? 'ON' : 'OFF'}
                </button>
                <button
                    onClick={() => setShowThermal(t => !t)}
                    className={`px-2.5 py-1 rounded text-[10px] font-bold border transition-colors ${showThermal ? 'bg-orange-950/90 border-orange-500/60 text-orange-300' : 'bg-slate-900/80 border-slate-700 text-slate-500'}`}
                    title="Toggle SLD Thermal Heat-Map Overlay"
                >
                    🌡️ THERMAL {showThermal ? 'ON' : 'OFF'}
                </button>
                <button
                    onClick={() => setShowHints(h => !h)}
                    className={`px-2.5 py-1 rounded text-[10px] font-bold border transition-colors ${showHints ? 'bg-cyan-950/90 border-cyan-500/50 text-cyan-300' : 'bg-slate-900/80 border-slate-700 text-slate-500'}`}
                    title="Toggle Hover Engineering Tooltips"
                >
                    💡 HINTS {showHints ? 'ON' : 'OFF'}
                </button>
            </div>

            {/* Instructions Overlay */}
            <div className="absolute bottom-12 left-4 bg-slate-900/90 p-2.5 rounded border border-slate-700 backdrop-blur pointer-events-none z-10 shadow-lg">
                <div className="text-[10px] text-slate-400 font-bold mb-1.5 border-b border-slate-700 pb-1">LEGEND (BRIGHT = LIVE • SLATE = 0V • DOT = FLOW)</div>
                <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[10px] text-slate-300">
                    <div className="flex items-center gap-1.5"><div className="w-4 h-1 bg-sky-400"></div><span>415V AC</span></div>
                    <div className="flex items-center gap-1.5"><div className="w-4 h-1 bg-amber-500"></div><span>BYPASS</span></div>
                    <div className="flex items-center gap-1.5"><div className="w-4 h-1 bg-yellow-500"></div><span>225V DC</span></div>
                    <div className="flex items-center gap-1.5"><div className="w-4 h-1 bg-green-500"></div><span>110V OUT</span></div>
                    <div className="flex items-center gap-1.5"><div className={`w-2.5 h-2.5 rounded-sm ${ansiColors ? 'bg-red-500' : 'bg-green-500'}`}></div><span>CLOSED</span></div>
                    <div className="flex items-center gap-1.5"><div className={`w-2.5 h-2.5 rounded-sm ${ansiColors ? 'bg-green-500' : 'bg-red-500'}`}></div><span>OPEN</span></div>
                </div>
            </div>


            {/* Zoom / Fit Controls (Bottom Right) */}
            <div className="absolute bottom-3 right-3 z-20 flex items-center gap-1 bg-slate-900/90 border border-slate-700 rounded px-1.5 py-1 text-[10px] font-mono">
                <button onClick={() => setZoom(z => Math.max(0.75, +(z - 0.1).toFixed(2)))} className="px-1.5 py-0.5 text-slate-300 hover:text-white hover:bg-slate-800 rounded" title="Zoom Out">-</button>
                <button onClick={() => setZoom(1)} className="px-1.5 py-0.5 text-cyan-400 hover:text-white hover:bg-slate-800 rounded font-bold" title="Fit to Screen">
                    {zoom === 1 ? 'FIT' : `${Math.round(zoom * 100)}%`}
                </button>
                <button onClick={() => setZoom(z => Math.min(1.5, +(z + 0.1).toFixed(2)))} className="px-1.5 py-0.5 text-slate-300 hover:text-white hover:bg-slate-800 rounded" title="Zoom In">+</button>
            </div>

            <svg viewBox="0 -10 850 420" className="w-full h-full transition-transform duration-200" style={{ transform: `scale(${zoom})`, transformOrigin: 'center center' }}>
                <defs>
                    <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
                        <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#334155" strokeWidth="0.5" opacity="0.3" />
                    </pattern>
                </defs>
                <rect width="100%" height="100%" fill="url(#grid)" />

                {/* --- MAINTENANCE BYPASS ZONE --- */}
                <rect x="20" y="14" width="790" height="62" fill="none" stroke="#f97316" strokeWidth="2" strokeDasharray="8,4" rx="8" className="opacity-40" />
                <text x="32" y="10" className="fill-orange-400 text-[12px] font-bold font-mono tracking-widest uppercase">Maintenance Bypass Interlock Zone</text>
                {q3Live && breakers[BreakerId.Q4] && (
                    <g transform="translate(505, 4)">
                        <rect x="0" y="-8" width="215" height="16" rx="3" fill="#7c2d12" stroke="#fb923c" strokeWidth="1" />
                        <text x="107" y="3" textAnchor="middle" className="fill-amber-200 text-[9px] font-mono font-bold animate-pulse">⚡ MAKE-BEFORE-BREAK PARALLEL LOOP</text>
                    </g>
                )}

                {/* --- POWER LINES --- */}

                {/* Input Feeds */}
                <PowerLine d="M50,140 L160,140" energized={utilityLive} voltageLevel="415V" thick currentFlow={inputToRect && components.rectifier.status === ComponentStatus.NORMAL ? inputAmps : 0} />
                <ThreePhaseTick x={70} y={140} color="#38bdf8" />
                <circle cx="42" cy="121" r="3.5" fill={utilityLive ? (voltages.utilityInput >= 353 && voltages.utilityInput <= 477 ? '#22c55e' : '#ef4444') : '#ef4444'} />
                <text x="50" y="125" className={`text-[10.5px] font-bold ${utilityLive ? (voltages.utilityInput >= 353 && voltages.utilityInput <= 477 ? 'fill-sky-400' : 'fill-red-400') : 'fill-slate-500'}`}>
                    UTILITY {utilityLive ? `${voltages.utilityInput.toFixed(0)}V ${voltages.utilityInput < 353 ? '(UV)' : voltages.utilityInput > 477 ? '(OV)' : '(LIVE)'}` : '0V (OFF)'}
                </text>

                {/* Single Common Bypass Step-Down Transformer (415V -> 110V) feeding both Q3 & Q2 - Always charged when bypass live */}
                <PowerLine d="M50,80 L82,80" energized={bypassLive} voltageLevel="415V" currentFlow={bypassLive && (bypassPostQ2 || q3Live) ? Math.max(25, outputAmps) : (bypassLive ? 15 : 0)} />
                <ThreePhaseTick x={64} y={80} color="#38bdf8" />
                <PowerLine d="M102,80 L160,80" energized={bypassLive} voltageLevel="BYP" warning currentFlow={bypassPostQ2 && !stsInverter && !q3Live ? outputAmps : 0} />
                <text x="142" y="96" textAnchor="middle" className={`text-[8.5px] font-mono font-bold ${bypassLive && (voltages.bypassInput < 374 || voltages.bypassInput > 456) ? 'fill-red-400' : 'fill-amber-300'}`}>
                    {(voltages.bypassInput * (110 / 415)).toFixed(0)}V BYP
                </text>
                <circle cx="28" cy="50" r="3.5" fill={bypassLive ? (voltages.bypassInput >= 374 && voltages.bypassInput <= 456 ? '#22c55e' : '#f59e0b') : '#ef4444'} />
                <text x="36" y="54" className={`text-[11px] font-bold ${bypassLive ? (voltages.bypassInput >= 374 && voltages.bypassInput <= 456 ? 'fill-sky-400' : 'fill-amber-300') : 'fill-slate-500'}`}>
                    BYPASS {bypassLive ? `${voltages.bypassInput.toFixed(0)}V ${voltages.bypassInput >= 374 && voltages.bypassInput <= 456 ? '(LIVE)' : '(OOT)'}` : '0V (OFF)'}
                </text>

                {/* Rectifier Section */}
                <PowerLine d="M160,140 L220,140" energized={inputToRect} voltageLevel="415V" currentFlow={inputToRect && components.rectifier.status === ComponentStatus.NORMAL ? inputAmps : 0} />
                <g onMouseEnter={() => setHoverPill({ name: 'AC Input Harmonic Filter', metrics: '1.8mH / 15µF · IEEE 519 <5% THDi' })} onMouseLeave={() => setHoverPill(null)} className="cursor-help">
                    <LCFilter x={190} y={140} color={inputToRect ? '#38bdf8' : '#64748b'} label="AC FLT" spec="1.8mH/15µF" />
                </g>
                <PowerLine d="M280,140 L350,140" energized={components.rectifier.voltageOut > 50} voltageLevel="225DC" thick currentFlow={components.rectifier.status === ComponentStatus.NORMAL ? inputAmps : 0} />
                <g onMouseEnter={() => setHoverPill({ name: 'DC Link L-C Smoothing Filter', metrics: `2.0mH / 4.7mF · ${voltages.dcBus.toFixed(0)}V DC` })} onMouseLeave={() => setHoverPill(null)} className="cursor-help">
                    <LCFilter x={315} y={140} color={components.rectifier.voltageOut > 50 ? '#eab308' : '#64748b'} label="DC FLT" spec="2mH/4.7mF" fault={faults.dcLinkCapacitorFailure} />
                </g>

                {/* DC Link */}
                <Node x={350} y={140} />
                <PowerLine d="M350,140 L350,260" energized={dcBusLive} voltageLevel="225DC" thick currentFlow={dcBusLive && (invActive || battAmps > 1) ? (invActive ? outputAmps : 0) + battAmps : 0} reverse={isDischarging && !(components.rectifier.status === ComponentStatus.NORMAL && inputToRect)} />
                <g onMouseEnter={() => setHoverPill({ name: 'DC Link Filter Capacitor Bank', metrics: faults.dcLinkCapacitorFailure ? 'FAULT: High 100Hz ESR Ripple' : `${voltages.dcBus.toFixed(0)}V DC Nominal` })} onMouseLeave={() => setHoverPill(null)} className="cursor-help">
                    <Capacitor x={350} y={195} fault={faults.dcLinkCapacitorFailure} />
                </g>
                <text x="366" y="185" className="fill-yellow-400 text-xs font-bold">+ DC LINK 225V</text>
                {faults.dcBusShortCircuit && (
                    <g transform="translate(350, 162)">
                        <rect x="-42" y="-10" width="84" height="16" rx="3" fill="#7f1d1d" stroke="#ef4444" strokeWidth="1.5" className="animate-pulse" />
                        <text x="0" y="2" textAnchor="middle" className="fill-red-200 text-[8.5px] font-black">⚡ DC SHORT</text>
                    </g>
                )}
                {faults.batteryFault && (
                    <g transform="translate(350, 388)">
                        <rect x="-44" y="-8" width="88" height="15" rx="3" fill="#7f1d1d" stroke="#ef4444" strokeWidth="1.2" className="animate-pulse" />
                        <text x="0" y="3" textAnchor="middle" className="fill-red-200 text-[8px] font-black">BATT FAULT</text>
                    </g>
                )}
                <text x="322" y="232" className="fill-slate-400 text-[10px] font-mono font-bold">−</text>
                <g onMouseEnter={() => setHoverPill({ name: 'IEEE 142 High-Resistance Grounding (HRG)', metrics: faults.groundFault ? 'ALARM: Ground Fault Detected (<10A)' : 'HRG OK · Normal Insulation' })} onMouseLeave={() => setHoverPill(null)} className="cursor-help">
                    <GroundIndicator x={368} y={240} fault={faults.groundFault} />
                </g>

                {/* Battery */}
                <Node x={350} y={260} />
                <PowerLine d="M350,260 L350,290" energized={dcBusLive || (breakers[BreakerId.QF1] && state.battery.chargeLevel > 0)} voltageLevel="225DC" thick currentFlow={breakers[BreakerId.QF1] && battAmps > 1 ? battAmps : 0} reverse={isDischarging} />
                <PowerLine d="M350,320 L350,330" energized={state.battery.chargeLevel > 0} voltageLevel="225DC" currentFlow={breakers[BreakerId.QF1] && battAmps > 1 ? battAmps : 0} reverse={isDischarging} />
                {breakers[BreakerId.QF1] && (
                    <text x="372" y="318" className={`text-[8px] font-mono font-bold ${isDischarging ? 'fill-amber-400 animate-pulse' : battAmps > 1 ? 'fill-cyan-400' : 'fill-slate-500'}`}>
                        {isDischarging ? '▲ DISCHG' : battAmps > 1 ? '▼ CHG' : 'FLOAT'}
                    </text>
                )}

                {/* Inverter Input */}
                <PowerLine d="M350,140 L400,140" energized={dcBusLive} voltageLevel="225DC" currentFlow={(stsInverter && invActive && !q3Live) ? outputAmps : 0} />

                {/* Inverter Output */}
                <PowerLine d="M460,140 L520,140" energized={invActive} voltageLevel="110V" currentFlow={(stsInverter && invActive && !q3Live) ? outputAmps : 0} />
                <g onMouseEnter={() => setHoverPill({ name: 'Inverter Sine-Wave Output LC Filter', metrics: '0.25mH / 180µF · THD <2%' })} onMouseLeave={() => setHoverPill(null)} className="cursor-help">
                    <LCFilter x={490} y={140} color={invActive ? '#22c55e' : '#64748b'} label="LC FLT" spec="0.25mH/180µF" />
                </g>

                {/* Bypass Path (110V secondary after common transformer - live & available up to STS BYP input) */}
                <PowerLine d="M160,80 L520,80" energized={bypassPostQ2} voltageLevel="BYP" currentFlow={bypassPostQ2 && !stsInverter && !q3Live ? outputAmps : 0} />
                <PowerLine d="M125,80 L125,40 L350,40" energized={bypassLive} voltageLevel="BYP" warning thick currentFlow={q3Live ? outputAmps : 0} />
                <PowerLine d="M350,40 L650,40 L650,110" energized={q3Live} voltageLevel="BYP" warning thick currentFlow={q3Live ? outputAmps : 0} />
                <Node x={125} y={80} />
                <Node x={650} y={110} />

                {/* STS Output */}
                <Node x={570} y={110} />
                <PowerLine d="M570,110 L620,110" energized={staticSwitchLive} voltageLevel={stsInverter ? '110V' : 'BYP'} thick currentFlow={staticSwitchLive && breakers[BreakerId.Q4] ? outputAmps : 0} />

                {/* Load Bus */}
                <Node x={620} y={110} />
                <PowerLine d="M620,110 L790,110" energized={loadLive} voltageLevel={q3Live || !stsInverter ? 'BYP' : '110V'} thick currentFlow={loadLive ? outputAmps : 0} />
                <ThreePhaseTick x={720} y={110} color={q3Live || !stsInverter ? '#f59e0b' : '#4ade80'} />
                {faults.outputShortCircuit && (
                    <g transform="translate(720, 90)">
                        <rect x="-48" y="-9" width="96" height="16" rx="3" fill="#7f1d1d" stroke="#ef4444" strokeWidth="1.5" className="animate-pulse" />
                        <text x="0" y="2" textAnchor="middle" className="fill-red-200 text-[8.5px] font-black">⚡ OUTPUT SHORT</text>
                    </g>
                )}

                {/* Load Drops (Breakers to Loads) */}
                <Node x={670} y={110} />
                <PowerLine d="M670,110 L670,160" energized={loadLive} voltageLevel={q3Live || !stsInverter ? 'BYP' : '110V'} currentFlow={loadLive && breakers[BreakerId.Load1] ? outputAmps / 2 : 0} />
                <PowerLine d="M670,240 L670,260" energized={loadLive && breakers[BreakerId.Load1]} voltageLevel={q3Live || !stsInverter ? 'BYP' : '110V'} currentFlow={loadLive && breakers[BreakerId.Load1] ? outputAmps / 2 : 0} />

                <Node x={770} y={110} />
                <PowerLine d="M770,110 L770,160" energized={loadLive} voltageLevel={q3Live || !stsInverter ? 'BYP' : '110V'} currentFlow={loadLive && breakers[BreakerId.Load2] ? outputAmps / 2 : 0} />
                <PowerLine d="M770,240 L770,260" energized={loadLive && breakers[BreakerId.Load2]} voltageLevel={q3Live || !stsInverter ? 'BYP' : '110V'} currentFlow={loadLive && breakers[BreakerId.Load2] ? outputAmps / 2 : 0} />

                {/* --- COMPONENTS --- */}

                <ComponentBox x={220} y={110} w={60} h={60} label="RECT" type="rectifier" status={components.rectifier.status} timer={components.rectifier.startTimer} isHighlighted={highlightTarget === 'rectifier'} onClick={onComponentClick} onHover={handleHover} onLeave={handleLeave}>
                    <DiodeBridge size={30} color={components.rectifier.status === ComponentStatus.NORMAL ? '#22c55e' : '#94a3b8'} active={components.rectifier.status === ComponentStatus.NORMAL} />
                </ComponentBox>
                {showThermal && (
                    <g transform="translate(250, 182)" className="pointer-events-none">
                        <rect x="-24" y="-9" width="48" height="16" rx="3" fill="#0f172a" stroke={getThermalColor(components.rectifier.temperature)} strokeWidth="1" />
                        <text x="0" y="3" textAnchor="middle" fill={getThermalColor(components.rectifier.temperature)} className="text-[10px] font-mono font-bold">
                            {components.rectifier.temperature.toFixed(0)}°C
                        </text>
                    </g>
                )}

                <ComponentBox x={400} y={110} w={60} h={60} label="INV" type="inverter" status={components.inverter.status} timer={components.inverter.startTimer} isHighlighted={highlightTarget === 'inverter'} onClick={onComponentClick} onHover={handleHover} onLeave={handleLeave}>
                    <IGBT size={30} color={components.inverter.status === ComponentStatus.NORMAL ? '#22c55e' : '#94a3b8'} active={components.inverter.status === ComponentStatus.NORMAL} />
                </ComponentBox>
                {showThermal && (
                    <g transform="translate(430, 182)" className="pointer-events-none">
                        <rect x="-24" y="-9" width="48" height="16" rx="3" fill="#0f172a" stroke={getThermalColor(components.inverter.temperature)} strokeWidth="1" />
                        <text x="0" y="3" textAnchor="middle" fill={getThermalColor(components.inverter.temperature)} className="text-[10px] font-mono font-bold">
                            {components.inverter.temperature.toFixed(0)}°C
                        </text>
                    </g>
                )}

                {/* Static Switch (STS) */}
                <ComponentBox x={520} y={60} w={50} h={100} label="STS" type="staticSwitch" status={components.staticSwitch.status === 'OK' ? ComponentStatus.NORMAL : ComponentStatus.ALARM} isHighlighted={highlightTarget === 'staticSwitch'} onClick={onComponentClick} onHover={handleHover} onLeave={handleLeave}>
                    <StaticSwitchInternal mode={components.staticSwitch.mode} syncStatus={components.staticSwitch.syncStatus} bypassLive={bypassPostQ2} invLive={invActive} />
                </ComponentBox>

                {/* Battery Visual (IEC Standard - Clickable for Faceplate) */}
                <g
                    transform="translate(320, 330)"
                    onClick={() => onComponentClick('battery')}
                    onMouseEnter={(e) => handleHover('battery', e)}
                    onMouseLeave={handleLeave}
                    className="cursor-pointer group"
                >
                    {/* Outer Box */}
                    <rect width="60" height="40" rx="4" className="fill-slate-800 stroke-slate-500 group-hover:stroke-cyan-400 stroke-2 transition-colors" />
                    <text x="30" y="25" textAnchor="middle" className="fill-slate-300 text-sm font-bold opacity-0 group-hover:opacity-100 transition-opacity">BATT</text>
                    
                    {/* IEC 60617 Battery Symbol Cells */}
                    <g transform="translate(15, 12)" strokeWidth="2">
                        {/* Cell 1 */}
                        <line x1="0" y1="0" x2="0" y2="16" className="stroke-slate-300" />
                        <line x1="8" y1="4" x2="8" y2="12" className="stroke-slate-300 stroke-[4px]" />
                        <line x1="8" y1="8" x2="14" y2="8" className="stroke-slate-500 stroke-1" strokeDasharray="2,2" />
                        {/* Cell 2 */}
                        <line x1="22" y1="0" x2="22" y2="16" className="stroke-slate-300" />
                        <line x1="30" y1="4" x2="30" y2="12" className="stroke-slate-300 stroke-[4px]" />
                        {/* Connections */}
                        <line x1="-10" y1="8" x2="0" y2="8" className="stroke-slate-500 stroke-1" />
                        <line x1="30" y1="8" x2="40" y2="8" className="stroke-slate-500 stroke-1" />
                    </g>
                    
                    {/* Percentage Indicator Below Box */}
                    <rect x="5" y="45" width={50} height="5" className="fill-slate-700" />
                    <rect x="5" y="45" width={50 * (state.battery.chargeLevel / 100)} height="5" className={`${state.battery.chargeLevel < 20 ? 'fill-red-500' : 'fill-green-500'} transition-all duration-1000`} />
                    <text x="30" y="62" textAnchor="middle" className="fill-white text-[12px] font-bold">
                        {state.battery.chargeLevel.toFixed(0)}%{etrMinutes !== null ? ` · ${etrMinutes}m` : ''}
                    </text>
                    {showThermal && (
                        <g transform="translate(30, -10)" className="pointer-events-none">
                            <rect x="-22" y="-9" width="44" height="15" rx="3" fill="#0f172a" stroke={getThermalColor(battery.temp)} strokeWidth="1" />
                            <text x="0" y="2" textAnchor="middle" fill={getThermalColor(battery.temp)} className="text-[9px] font-mono font-bold">
                                {battery.temp.toFixed(0)}°C
                            </text>
                        </g>
                    )}
                </g>

                {/* Single Upstream Bypass Step-Down Transformer (415V -> 110V) */}
                <g onMouseEnter={() => setHoverPill({ name: 'Bypass Isolation Step-Down Transformer', metrics: bypassLive ? '415V → 110V AC (CHARGED)' : '0V (DE-ENERGIZED)' })} onMouseLeave={() => setHoverPill(null)} className="cursor-help">
                    <Transformer x={92} y={80} energized={bypassLive} />
                </g>
                <text x={92} y={108} textAnchor="middle" className="fill-amber-400/90 text-[9px] font-mono font-bold">415/110V</text>

                {/* --- BREAKERS --- */}
                <Breaker id={BreakerId.Q2} x={175} y={80} label="Q2" isOpen={!breakers[BreakerId.Q2]} isEnergized={bypassPostQ2} isBlocked={blockedBreakerId === BreakerId.Q2} isHighlighted={highlightTarget === BreakerId.Q2} ansiColors={ansiColors} onHover={handleHover} onLeave={handleLeave} onClick={() => onBreakerToggle(BreakerId.Q2)} />
                <AmpRating x={208} y={74} rating="400A" />
                <Breaker id={BreakerId.Q1} x={175} y={140} label="Q1" isOpen={!breakers[BreakerId.Q1]} isEnergized={inputToRect} isBlocked={blockedBreakerId === BreakerId.Q1} isHighlighted={highlightTarget === BreakerId.Q1} ansiColors={ansiColors} onHover={handleHover} onLeave={handleLeave} onClick={() => onBreakerToggle(BreakerId.Q1)} />
                <AmpRating x={175} y={176} rating="125A" />

                <g>
                    <rect x={320} y={15} width={60} height={50} className="fill-amber-500/10 stroke-none" />
                    <Breaker id={BreakerId.Q3} x={350} y={40} label="Q3" isOpen={!breakers[BreakerId.Q3]} isEnergized={q3Live} isWarning locked={components.staticSwitch.mode !== 'BYPASS'} isBlocked={blockedBreakerId === BreakerId.Q3} isHighlighted={highlightTarget === BreakerId.Q3} ansiColors={ansiColors} onHover={handleHover} onLeave={handleLeave} onClick={() => onBreakerToggle(BreakerId.Q3)} />
                    <AmpRating x={392} y={32} rating="400A" />
                </g>

                <Breaker id={BreakerId.Q4} x={620} y={110} label="Q4" isOpen={!breakers[BreakerId.Q4]} isEnergized={loadLive && breakers[BreakerId.Q4]} isBlocked={blockedBreakerId === BreakerId.Q4} isHighlighted={highlightTarget === BreakerId.Q4} ansiColors={ansiColors} onHover={handleHover} onLeave={handleLeave} onClick={() => onBreakerToggle(BreakerId.Q4)} />
                <AmpRating x={620} y={146} rating="400A" />
                <Breaker id={BreakerId.QF1} x={350} y={290} label="QF1" vertical isOpen={!breakers[BreakerId.QF1]} isEnergized={breakers[BreakerId.QF1] && (dcBusLive || state.battery.chargeLevel > 0)} isBlocked={blockedBreakerId === BreakerId.QF1} isHighlighted={highlightTarget === BreakerId.QF1} ansiColors={ansiColors} onHover={handleHover} onLeave={handleLeave} onClick={() => onBreakerToggle(BreakerId.QF1)} />
                <AmpRating x={320} y={295} rating="400A" />

                <Breaker id={BreakerId.Load1} x={670} y={200} label="CB-L1" vertical isOpen={!breakers[BreakerId.Load1]} isEnergized={loadLive && breakers[BreakerId.Load1]} isBlocked={blockedBreakerId === BreakerId.Load1} ansiColors={ansiColors} onHover={handleHover} onLeave={handleLeave} onClick={() => onBreakerToggle(BreakerId.Load1)} />
                <AmpRating x={626} y={204} rating="400A" />
                <Breaker id={BreakerId.Load2} x={770} y={200} label="CB-L2" vertical isOpen={!breakers[BreakerId.Load2]} isEnergized={loadLive && breakers[BreakerId.Load2]} isBlocked={blockedBreakerId === BreakerId.Load2} ansiColors={ansiColors} onHover={handleHover} onLeave={handleLeave} onClick={() => onBreakerToggle(BreakerId.Load2)} />
                <AmpRating x={728} y={204} rating="300A" />

                {/* --- LOAD BOXES (End of Line) --- */}
                <g onMouseEnter={() => setHoverPill({ name: 'Server Rack A (Critical Load 1)', metrics: `${voltages.loadBus.toFixed(0)}V AC`, trace: !loadLive || !breakers[BreakerId.Load1] ? 'OFFLINE' : q3Live ? 'TRACE: Bypass → Q3 → CB-L1' : stsInverter ? (isDischarging ? 'TRACE: Battery → QF1 → INV → STS → Q4 → CB-L1' : 'TRACE: Utility-A → Q1 → RECT → INV → STS → Q4 → CB-L1') : 'TRACE: Bypass → Q2 → STS → Q4 → CB-L1' })} onMouseLeave={() => setHoverPill(null)}>
                    <LoadBox x={670} y={260} label="SERVER RACK A" isSwitchedOn={breakers[BreakerId.Load1]} isPowered={loadLive && breakers[BreakerId.Load1]} />
                </g>
                <g onMouseEnter={() => setHoverPill({ name: 'Server Rack B (Critical Load 2)', metrics: `${voltages.loadBus.toFixed(0)}V AC`, trace: !loadLive || !breakers[BreakerId.Load2] ? 'OFFLINE' : q3Live ? 'TRACE: Bypass → Q3 → CB-L2' : stsInverter ? (isDischarging ? 'TRACE: Battery → QF1 → INV → STS → Q4 → CB-L2' : 'TRACE: Utility-A → Q1 → RECT → INV → STS → Q4 → CB-L2') : 'TRACE: Bypass → Q2 → STS → Q4 → CB-L2' })} onMouseLeave={() => setHoverPill(null)}>
                    <LoadBox x={770} y={260} label="SERVER RACK B" isSwitchedOn={breakers[BreakerId.Load2]} isPowered={loadLive && breakers[BreakerId.Load2]} />
                </g>

                {/* Live Wire Telemetry Badges (📊 VALUES) */}
                {showValues && (
                    <g className="pointer-events-none font-mono font-bold text-[9px]">
                        <rect x="65" y="148" width="66" height="15" rx="3" fill="#020617" stroke="#38bdf8" strokeWidth="1" />
                        <text x="98" y="159" textAnchor="middle" fill="#38bdf8">{voltages.utilityInput.toFixed(0)}V · {inputAmps.toFixed(0)}A</text>

                        <rect x="292" y="118" width="52" height="15" rx="3" fill="#020617" stroke="#eab308" strokeWidth="1" />
                        <text x="318" y="129" textAnchor="middle" fill="#facc15">{voltages.dcBus.toFixed(0)}V DC</text>

                        <rect x="688" y="88" width="70" height="15" rx="3" fill="#020617" stroke="#22c55e" strokeWidth="1" />
                        <text x="723" y="99" textAnchor="middle" fill="#4ade80">{voltages.loadBus.toFixed(0)}V · {outputAmps.toFixed(0)}A</text>
                    </g>
                )}

            </svg>
        </div>
    );
};
