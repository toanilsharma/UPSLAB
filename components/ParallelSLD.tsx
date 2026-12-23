
import React, { useState, useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import { ParallelBreakerId, ComponentStatus, ParallelSimulationState } from '../parallel_types';
import { BatteryUnit } from './BatteryUnit';
import { ComponentTooltip, TOOLTIP_CONTENT } from './ComponentTooltip';

interface SLDProps {
    state: ParallelSimulationState;
    onBreakerToggle: (id: ParallelBreakerId) => void;
    onComponentClick: (type: string) => void;
    blockedBreakerId?: string | null;
    highlightTarget?: string | null;
}

// ============================================================================
// CLEAN IEEE/IEC COMPLIANT COMPONENTS - NO BLUR, NO GLOW - SHARP LINES ONLY
// ============================================================================

// Ground Symbol per IEEE Std 315
const GroundSymbol = ({ x, y }: { x: number; y: number }) => (
    <g transform={`translate(${x}, ${y})`}>
        <line x1="0" y1="0" x2="0" y2="8" stroke="#22c55e" strokeWidth="2" />
        <line x1="-8" y1="8" x2="8" y2="8" stroke="#22c55e" strokeWidth="2" />
        <line x1="-5" y1="12" x2="5" y2="12" stroke="#22c55e" strokeWidth="2" />
        <line x1="-2" y1="16" x2="2" y2="16" stroke="#22c55e" strokeWidth="2" />
    </g>
);

// Amp Rating Label - Clean and readable
const AmpRating = ({ x, y, rating }: { x: number; y: number; rating: string }) => (
    <text x={x} y={y} textAnchor="middle" className="fill-amber-400 text-[13px] font-bold">
        {rating}
    </text>
);

// Bypass Transformer Symbol (415V -> 110V, Charged in Normal Running Condition + IEEE 142 N-PE Bond)
const Transformer = ({ x, y, energized = false }: { x: number; y: number; energized?: boolean }) => (
    <g transform={`translate(${x}, ${y})`}>
        {energized && (
            <circle cx="0" cy="0" r="15" fill="#f59e0b" opacity="0.14" className="animate-pulse" />
        )}
        <g strokeWidth="2" fill="#020617">
            <circle cx="-7" cy="0" r="9" stroke={energized ? '#38bdf8' : '#64748b'} />
            <circle cx="7" cy="0" r="9" stroke={energized ? '#f59e0b' : '#64748b'} />
        </g>
        <line x1="10" y1="8" x2="10" y2="14" stroke="#22c55e" strokeWidth="1.2" />
        <line x1="6" y1="14" x2="14" y2="14" stroke="#22c55e" strokeWidth="1.2" />
        {energized && (
            <text x="0" y="-13" textAnchor="middle" className="fill-amber-300 text-[8.5px] font-mono font-bold">CHARGED</text>
        )}
    </g>
);

// IEC 60617 3-Phase Feeder Slash Marks (///)
const ThreePhaseTick = ({ x, y, color = '#94a3b8' }: { x: number; y: number; color?: string }) => (
    <g transform={`translate(${x}, ${y})`} stroke={color} strokeWidth="1.3" strokeLinecap="round" opacity="0.85">
        <line x1="-4" y1="4" x2="-1" y2="-4" />
        <line x1="0" y1="4" x2="3" y2="-4" />
        <line x1="4" y1="4" x2="7" y2="-4" />
    </g>
);

// Power Line with Voltage-Level Color, Flow-vs-No-Flow Differentiation, and Harmonic Noise
const LCFilter = ({ x, y, color, spec, label, fault = false }: { x: number; y: number; color: string; spec: string; label: string; fault?: boolean }) => (
    <g transform={`translate(${x}, ${y})`}>
        <rect x="-14" y="-8" width="28" height="16" rx="2.5" fill="#0f172a" stroke={fault ? '#ef4444' : color} strokeWidth="1.2" />
        <path d="M-10,0 Q-6,-5 -2,0 Q2,-5 6,0 Q9,-5 10,0" fill="none" stroke={fault ? '#ef4444' : color} strokeWidth="1.3" />
        <line x1="0" y1="2" x2="0" y2="8" stroke={fault ? '#ef4444' : color} strokeWidth="1" />
        <line x1="-4" y1="8" x2="4" y2="8" stroke={fault ? '#ef4444' : color} strokeWidth="1.3" />
        <line x1="-4" y1="11" x2="4" y2="11" stroke={fault ? '#ef4444' : color} strokeWidth="1.3" />
        <text x="0" y="-12" textAnchor="middle" className="fill-slate-200 text-[8px] font-mono font-bold">{label}</text>
        <text x="0" y="21" textAnchor="middle" className="fill-cyan-300 text-[7px] font-mono font-bold">{spec}</text>
    </g>
);

const PowerLine = ({ d, energized, voltageLevel = '110V', warning = false, thick = false, currentFlow = 0, reverse = false, thd = 0 }: any) => {
    const isFlowing = energized && currentFlow > 0;
    const levelColorMap: Record<string, string> = {
        '415V': '#38bdf8',
        'BYP': '#f59e0b',
        '225DC': '#eab308',
        '110V': '#22c55e',
    };
    const baseColor = energized
        ? (warning ? '#f59e0b' : (levelColorMap[voltageLevel] || '#22c55e'))
        : '#64748b';

    const baseOpacity = energized ? (isFlowing ? 1.0 : 0.88) : 0.48;
    const strokeWidth = isFlowing ? (thick ? 5.5 : 3.5) : (energized ? (thick ? 3.5 : 3) : 2.5);
    const flowColor = '#ffffff';

    // Speed
    let duration = 2; // slow
    if (currentFlow && currentFlow > 50) duration = 1;
    if (currentFlow && currentFlow > 100) duration = 0.5;

    // Harmonic Noise Visualization (Phase 1)
    // Subtle jitter/wave on the line if THD is high
    const noiseEffect = thd > 5 ? "animate-pulse" : "";

    return (
        <>
            {/* Soft voltage halo on any live conductor */}
            {energized && (
                <path
                    d={d}
                    fill="none"
                    stroke={baseColor}
                    strokeWidth={strokeWidth + 4}
                    opacity={isFlowing ? 0.18 : 0.10}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                />
            )}
            {/* Base Path (Static) */}
            <path
                d={d}
                fill="none"
                stroke={baseColor}
                strokeWidth={strokeWidth}
                opacity={baseOpacity}
                strokeLinecap="round"
                strokeLinejoin="round"
                className={`transition-colors duration-500 ${noiseEffect}`}
            />

            {/* Flow Animation (Overlay) */}
            {isFlowing && (
                <motion.path
                    d={d}
                    fill="none"
                    stroke={flowColor}
                    strokeWidth={strokeWidth}
                    strokeDasharray="10, 10"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    initial={{ strokeDashoffset: 0 }}
                    animate={{ strokeDashoffset: reverse ? [0, 20] : [0, -20] }}
                    transition={{
                        duration: duration,
                        repeat: Infinity,
                        ease: "linear"
                    }}
                    style={{ opacity: 0.8 }}
                />
            )}

            {/* Harmonic Distortion Ghosting (Phase 1) */}
            {thd > 3 && (
                <path
                    d={d}
                    fill="none"
                    stroke={baseColor}
                    strokeWidth={strokeWidth + 2}
                    opacity={0.15}
                    className="animate-pulse blur-sm"
                />
            )}
        </>
    );
};

// 60fps Hardware-Accelerated Energy Packet Flow Indicator
const FlowIndicator = ({ d, energized, reverse = false, color = '#ffffff' }: { d: string, energized: boolean, reverse?: boolean, color?: string }) => {
    if (!energized) return null;

    return (
        <>
            <circle r="2.8" fill={color} opacity="0.95">
                <animateMotion
                    dur="1.2s"
                    repeatCount="indefinite"
                    path={d}
                    keyPoints={reverse ? '1;0' : '0;1'}
                    keyTimes="0;1"
                    calcMode="linear"
                />
            </circle>
            <circle r="2.8" fill="#ffffff" opacity="0.95">
                <animateMotion
                    dur="1.2s"
                    begin="-0.6s"
                    repeatCount="indefinite"
                    path={d}
                    keyPoints={reverse ? '1;0' : '0;1'}
                    keyTimes="0;1"
                    calcMode="linear"
                />
            </circle>
        </>
    );
};



// Junction Node
const Node = ({ x, y }: { x: number, y: number }) => (
    <circle cx={x} cy={y} r={4} fill="#e2e8f0" stroke="#94a3b8" strokeWidth="1" />
);

// Circuit Breaker - Spring-Animated Blade + Padlock + Flash Ring
const Breaker = ({ id, x, y, isOpen, onClick, onHover, onLeave, label, vertical = false, labelLeft = false, isEnergized = false, isBlocked = false, isHighlighted = false, locked = false, ansiColors = false }: any) => {
    const closedColor = ansiColors ? '#ef4444' : '#22c55e';
    const openColor = ansiColors ? '#22c55e' : '#ef4444';
    const bodyColor = isOpen ? openColor : closedColor;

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
            {isBlocked && <circle cx={0} cy={0} r={22} fill="none" stroke="#ef4444" strokeWidth="2.5" className="animate-ping" />}
            {flashSwitch && <circle cx={0} cy={0} r={19} fill="none" stroke="#fbbf24" strokeWidth="2.5" className="animate-ping" />}
            {isHighlighted && !isBlocked && <circle cx={0} cy={0} r={24} fill="none" stroke="#22d3ee" strokeWidth="2" strokeDasharray="5,3" className="animate-pulse" />}

            {/* Hitbox */}
            <rect x="-30" y="-30" width={60} height={60} fill="transparent" />

            {/* Label - Clean white text */}
            <text
                x={vertical ? (labelLeft ? -22 : 25) : 0}
                y={vertical ? 4 : -25}
                textAnchor={vertical ? (labelLeft ? "end" : "start") : "middle"}
                className="fill-white text-[14px] font-bold pointer-events-none"
            >
                {label}
            </text>

            {/* Breaker housing */}
            <rect
                x={-10} y={-10} width={20} height={20} rx="3"
                fill="#1e293b"
                stroke={isEnergized && !isOpen ? closedColor : "#64748b"}
                strokeWidth="2"
                className="group-hover:stroke-white transition-colors"
            />

            {/* Spring-Animated Contact Blade */}
            {vertical ? (
                <>
                    <path d="M0,-24 L0,-10 M0,10 L0,24" stroke={bodyColor} strokeWidth="4" strokeLinecap="round" />
                    <motion.line
                        x1={0} y1={-10} x2={0} y2={10}
                        stroke={bodyColor} strokeWidth="4" strokeLinecap="round"
                        style={{ originX: '0px', originY: '-10px' }}
                        animate={{ rotate: isOpen ? -38 : 0 }}
                        transition={{ type: 'spring', stiffness: 380, damping: 24 }}
                    />
                </>
            ) : (
                <>
                    <path d="M-24,0 L-10,0 M10,0 L24,0" stroke={bodyColor} strokeWidth="4" strokeLinecap="round" />
                    <motion.line
                        x1={-10} y1={0} x2={10} y2={0}
                        stroke={bodyColor} strokeWidth="4" strokeLinecap="round"
                        style={{ originX: '-10px', originY: '0px' }}
                        animate={{ rotate: isOpen ? -38 : 0 }}
                        transition={{ type: 'spring', stiffness: 380, damping: 24 }}
                    />
                </>
            )}

            {/* Kirk-Key Padlock Badge */}
            {locked && (
                <g transform="translate(15, -2)">
                    <rect x="-4" y="-1" width="8" height="6" rx="1" fill="#ef4444" stroke="#fecaca" strokeWidth="0.8" />
                    <path d="M-2,-1 V-3.5 A2,2 0 0,1 2,-3.5 V-1" fill="none" stroke="#fecaca" strokeWidth="1" />
                </g>
            )}

            {/* Status indicator dot */}
            <circle
                cx={12} cy={-12} r={3.5}
                fill={isOpen ? openColor : (isEnergized ? closedColor : "#64748b")}
            />
            </motion.g>
        </g>
    );
};

// Component Box - CLEAN design
const ComponentBox = ({ x, y, w, h, label, status, onClick, onHover, onLeave, children, type, timer, isHighlighted = false }: any) => {
    let borderColor = '#3b82f6';  // Blue default
    if (status === ComponentStatus.OFF) borderColor = '#475569';
    if (status === ComponentStatus.FAULT) borderColor = '#ef4444';
    if (status === ComponentStatus.NORMAL) borderColor = '#22c55e'; // Green
    if (status === ComponentStatus.STARTING) borderColor = '#f59e0b';

    return (
        <g
            transform={`translate(${x}, ${y})`}
            onClick={() => onClick(type)}
            onMouseEnter={(e) => onHover?.(type, e)}
            onMouseLeave={onLeave}
            className="cursor-pointer group"
        >
            {isHighlighted && <rect x={-5} y={-5} width={w + 10} height={h + 10} rx="6" fill="none" stroke="#22d3ee" strokeWidth="2" strokeDasharray="5,3" className="animate-pulse" />}
            <rect
                width={w} height={h} rx="4"
                fill="#0f172a"
                stroke={borderColor}
                strokeWidth="2"
                className="group-hover:stroke-white transition-colors"
            />
            <g transform={`translate(${w / 2}, ${h / 2})`}>{children}</g>
            <text
                x={w / 2} y={-10}
                textAnchor="middle"
                className="fill-white text-[14px] font-bold tracking-wide"
            >
                {label}
            </text>

            {status === ComponentStatus.STARTING && timer !== undefined && (
                <text x={w / 2} y={h / 2 + 20} textAnchor="middle" className="fill-white text-[16px] font-mono font-black drop-shadow-lg animate-pulse">{timer.toFixed(1)}s {type.includes('rect') ? 'DC BLD' : 'AC BLD'}</text>
            )}

            {/* Status LED */}
            {status !== ComponentStatus.OFF && (
                <circle
                    cx={w - 8} cy={8} r={4}
                    fill={status === ComponentStatus.FAULT ? '#ef4444' : '#22c55e'}
                />
            )}
        </g>
    );
};

// IEC 60617 AC/DC Rectifier Symbol
const DiodeBridge = ({ size, color }: { size: number, color: string }) => (
    <g stroke={color} fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <line x1={0} y1={size} x2={size} y2={0} strokeOpacity="0.4" strokeWidth="1.2" />
        <path d={`M${size * 0.08},${size * 0.28} Q${size * 0.2},${size * 0.1} ${size * 0.3},${size * 0.28} T${size * 0.5},${size * 0.28}`} />
        <line x1={size * 0.48} y1={size * 0.68} x2={size * 0.92} y2={size * 0.68} />
        <line x1={size * 0.48} y1={size * 0.84} x2={size * 0.92} y2={size * 0.84} strokeDasharray="2.5,2" />
    </g>
);

// IEC 60617 DC/AC Inverter Symbol
const IGBT = ({ size, color }: { size: number, color: string }) => (
    <g stroke={color} fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <line x1={0} y1={size} x2={size} y2={0} strokeOpacity="0.4" strokeWidth="1.2" />
        <line x1={size * 0.08} y1={size * 0.2} x2={size * 0.5} y2={size * 0.2} />
        <line x1={size * 0.08} y1={size * 0.36} x2={size * 0.5} y2={size * 0.36} strokeDasharray="2.5,2" />
        <path d={`M${size * 0.48},${size * 0.72} Q${size * 0.6},${size * 0.54} ${size * 0.7},${size * 0.72} T${size * 0.92},${size * 0.72}`} />
    </g>
);

// Static Transfer Switch Internal - Dual Anti-Parallel SCR Thyristor Pairs
const StaticSwitchInternal = ({ mode, inFlowing, byFlowing, isIsolated, bypassLive = true, invLive = true }: { mode: 'INVERTER' | 'BYPASS', inFlowing?: boolean, byFlowing?: boolean, isIsolated?: boolean, bypassLive?: boolean, invLive?: boolean }) => {
    const invColor = isIsolated ? '#ef4444' : '#22c55e';
    const bypColor = isIsolated ? '#ef4444' : '#f59e0b';
    const offColor = '#475569';
    const isBypass = mode === 'BYPASS';
    const bypFired = isBypass && !isIsolated && (byFlowing || bypassLive);
    const invFired = !isBypass && !isIsolated && (inFlowing || invLive);

    return (
        <g>
            {/* BYPASS INPUT TERMINAL & LABEL */}
            <circle cx="-25" cy="-48" r="3" fill={bypassLive ? '#f59e0b' : offColor} />
            <text x="-30" y="-54" className={`text-[9px] font-mono font-bold ${bypassLive ? 'fill-amber-400' : 'fill-slate-500'}`} textAnchor="end">BYP</text>

            {/* INVERTER INPUT TERMINAL & LABEL */}
            <circle cx="-25" cy="12" r="3" fill={invLive ? '#22c55e' : offColor} />
            <text x="-30" y="25" className={`text-[9px] font-mono font-bold ${invLive ? 'fill-green-400' : 'fill-slate-500'}`} textAnchor="end">INV</text>

            {isIsolated && <text x="0" y="34" className="fill-red-500 text-[8px] font-black" textAnchor="middle">BLOCKED</text>}

            {/* Bypass leg: M-25,-48 L12,12 */}
            <path d="M-25,-48 L12,12" stroke={bypFired ? bypColor : (bypassLive ? '#78350f' : offColor)} strokeWidth={bypFired ? 3.5 : 2} />
            {bypFired && (
                <motion.path
                    d="M-25,-48 L12,12"
                    fill="none"
                    stroke="#fef08a"
                    strokeWidth={2.5}
                    strokeDasharray="6, 6"
                    initial={{ strokeDashoffset: 0 }}
                    animate={{ strokeDashoffset: [0, -12] }}
                    transition={{ duration: 0.8, repeat: Infinity, ease: "linear" }}
                />
            )}

            {/* Inverter leg: M-25,12 L12,12 */}
            <path d="M-25,12 L12,12" stroke={invFired ? invColor : (invLive ? '#14532d' : offColor)} strokeWidth={invFired ? 3.5 : 2} />
            {invFired && (
                <motion.path
                    d="M-25,12 L12,12"
                    fill="none"
                    stroke="#ffffff"
                    strokeWidth={2.5}
                    strokeDasharray="6, 6"
                    initial={{ strokeDashoffset: 0 }}
                    animate={{ strokeDashoffset: [0, -12] }}
                    transition={{ duration: 0.8, repeat: Infinity, ease: "linear" }}
                />
            )}

            {/* Anti-Parallel SCR Pair - BYPASS */}
            <g transform="translate(-8, -20) rotate(56)">
                <rect x="-6" y="-7" width="12" height="14" rx="1.5" fill="#020617" stroke={bypFired ? bypColor : offColor} strokeWidth="1" />
                <path d="M-3.5,-4.5 L3.5,-1 L-3.5,2.5 Z" fill={bypFired ? bypColor : 'none'} stroke={bypFired ? bypColor : offColor} strokeWidth="1" />
                <path d="M3.5,4.5 L-3.5,1 L3.5,-2.5 Z" fill={bypFired ? bypColor : 'none'} stroke={bypFired ? bypColor : offColor} strokeWidth="1" />
                <line x1="2" y1="-7" x2="5" y2="-11" stroke={bypFired ? '#fef08a' : offColor} strokeWidth="1.2" />
                {bypFired && <circle cx="5" cy="-11" r="2" fill="#fef08a" className="animate-ping" />}
            </g>
            <text x="10" y="-26" className={`text-[8.5px] font-mono font-bold ${bypFired ? 'fill-amber-300' : 'fill-slate-400'}`}>{bypFired ? 'ON' : 'OFF'}</text>

            {/* Anti-Parallel SCR Pair - INVERTER */}
            <g transform="translate(-8, 12)">
                <rect x="-6" y="-7" width="12" height="14" rx="1.5" fill="#020617" stroke={invFired ? invColor : offColor} strokeWidth="1" />
                <path d="M-3.5,-4.5 L3.5,-1 L-3.5,2.5 Z" fill={invFired ? invColor : 'none'} stroke={invFired ? invColor : offColor} strokeWidth="1" />
                <path d="M3.5,4.5 L-3.5,1 L3.5,-2.5 Z" fill={invFired ? invColor : 'none'} stroke={invFired ? invColor : offColor} strokeWidth="1" />
                <line x1="2" y1="7" x2="5" y2="11" stroke={invFired ? '#86efac' : offColor} strokeWidth="1.2" />
                {invFired && <circle cx="5" cy="11" r="2" fill="#86efac" className="animate-ping" />}
            </g>
            <text x="10" y="25" className={`text-[8.5px] font-mono font-bold ${invFired ? 'fill-green-300' : 'fill-slate-400'}`}>{invFired ? 'ON' : 'OFF'}</text>

            {/* Common Output Point */}
            <circle cx="12" cy="12" r="3.5" fill="white" />
            <line x1="12" y1="12" x2="25" y2="12" stroke={bypFired ? bypColor : invFired ? invColor : offColor} strokeWidth="3.5" />
        </g>
    );
};

// Load Symbol - Clean server rack icon
const LoadSymbol = ({ x, y, label, isEnergized, loadKW, onClick }: any) => {
    const borderColor = isEnergized ? '#22c55e' : '#ef4444';
    const fillColor = isEnergized ? '#14532d' : '#7f1d1d';

    return (
        <g transform={`translate(${x}, ${y})`} className="cursor-pointer group" onClick={onClick}>
            <rect x="-20" y="0" width="40" height="50" rx="3"
                fill={fillColor}
                stroke={borderColor}
                strokeWidth="2"
                className="group-hover:stroke-white transition-colors"
            />

            {/* Server rack slots */}
            {[0, 1, 2, 3].map(i => (
                <g key={i}>
                    <rect x="-14" y={8 + i * 10} width="28" height="6" rx="1" fill="#1e293b" />
                    <circle cx="-8" cy={11 + i * 10} r="2" fill={isEnergized ? '#22c55e' : '#ef4444'} className={isEnergized ? "animate-pulse" : ""} style={isEnergized ? {animationDelay: `${i*0.2}s`} : {}} />
                    <circle cx="-2" cy={11 + i * 10} r="2" fill={isEnergized ? '#22c55e' : '#ef4444'} className={isEnergized ? "animate-pulse" : ""} style={isEnergized ? {animationDelay: `${i*0.2}s`} : {}} />
                </g>
            ))}

            <text x="0" y="62" textAnchor="middle" className="fill-white text-[13px] font-bold">{label}</text>
            <text x="0" y="76" textAnchor="middle" className={`text-[12px] font-mono ${isEnergized ? 'fill-green-400' : 'fill-red-400'}`}>
                {isEnergized ? `${loadKW.toFixed(1)} kW` : 'OFFLINE'}
            </text>
        </g>
    );
};

// ============================================================================
// MAIN COMPONENT
// ============================================================================

export const ParallelSLD: React.FC<SLDProps> = ({ state, onBreakerToggle, onComponentClick, blockedBreakerId, highlightTarget }) => {
    const { breakers, voltages, modules } = state;
    const [showHints, setShowHints] = useState(true);
    const [showThermal, setShowThermal] = useState(false);
    const [showValues, setShowValues] = useState(false);
    const [ansiColors, setAnsiColors] = useState(false);
    const [zoom, setZoom] = useState(1);
    const [hoveredKey, setHoveredKey] = useState<string | null>(null);
    const [tooltipPos, setTooltipPos] = useState({ x: 0, y: 0 });
    const [hoverPill, setHoverPill] = useState<{ name: string; metrics?: string; interlock?: string; trace?: string } | null>(null);

    const mapTooltipKey = (id: string) => {
        if (id.startsWith('Q1')) return 'Q1';
        if (id.startsWith('Q2')) return 'Q2';
        if (id.startsWith('Q3')) return 'Q3';
        if (id.startsWith('Q4')) return 'Q4';
        if (id.startsWith('QF1')) return 'QF1';
        if (id.includes('rectifier')) return 'rectifier';
        if (id.includes('inverter')) return 'inverter';
        if (id.includes('staticSwitch')) return 'staticSwitch';
        if (id.includes('battery')) return 'battery';
        return id;
    };

    const handleHover = (id: string, e: React.MouseEvent) => {
        const key = mapTooltipKey(id);
        if (showHints) {
            setHoveredKey(key);
            setTooltipPos({ x: e.clientX, y: e.clientY });
        }
        const meta: Record<string, { name: string; metrics?: string; interlock?: string }> = {
            Q1: { name: `${id.replace('_', '-')} — Rectifier Input Breaker (250A)`, metrics: `${voltages.utilityInput.toFixed(0)}V AC` },
            Q2: { name: `${id.replace('_', '-')} — Static Bypass Input Breaker (400A)`, metrics: voltages.bypassInput > 50 ? '110V AC Bypass Ready' : '0V' },
            Q3: { name: `${id.replace('_', '-')} — Maintenance Bypass Breaker (400A)` },
            Q4: { name: `${id.replace('_', '-')} — Module Output Breaker (400A)`, metrics: `${voltages.loadBus.toFixed(0)}V AC` },
            QF1: { name: `${id.replace('_', '-')} — Battery Disconnect Breaker (400A)` },
            rectifier: { name: `${id.includes('module1') ? 'M1' : 'M2'} Controlled Rectifier`, metrics: `${(id.includes('module1') ? modules.module1 : modules.module2).rectifier.voltageOut.toFixed(0)}V DC` },
            inverter: { name: `${id.includes('module1') ? 'M1' : 'M2'} IGBT Inverter`, metrics: `${(id.includes('module1') ? modules.module1 : modules.module2).inverter.loadPct.toFixed(0)}% Load` },
            staticSwitch: { name: `${id.includes('module1') ? 'M1' : 'M2'} Static Transfer Switch`, metrics: `Mode: ${(id.includes('module1') ? modules.module1 : modules.module2).staticSwitch.mode}` },
            battery: { name: `${id.includes('module1') ? 'M1' : 'M2'} VRLA Battery Bank`, metrics: `${(id.includes('module1') ? modules.module1 : modules.module2).battery.chargeLevel.toFixed(0)}% SoC` },
        };
        if (meta[key]) setHoverPill(meta[key]);
    };
    const handleLeave = () => { setHoveredKey(null); setHoverPill(null); };
    const getThermalColor = (temp: number) => temp >= 75 ? '#ef4444' : temp >= 50 ? '#f59e0b' : '#22d3ee';

    const loadScale = (state.controls?.loadScalePct ?? 100) / 100;
    const load1kW = (breakers[ParallelBreakerId.Load1] && voltages.loadBus > 50) ? 60 * loadScale : 0;
    const load2kW = (breakers[ParallelBreakerId.Load2] && voltages.loadBus > 50) ? 40 * loadScale : 0;

    return (
        <div className="w-full h-full bg-slate-950 rounded-lg overflow-hidden relative select-none">
            {/* Non-overlapping bottom-center inspector pill */}
            {hoverPill && (
                <div className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 z-30 bg-amber-50/95 text-slate-950 border-2 border-amber-400 rounded-full px-4 py-1 shadow-[0_6px_24px_rgba(251,191,36,0.35)] font-mono flex items-center gap-3 whitespace-nowrap max-w-[92%] overflow-hidden">
                    <span className="text-[11px] font-black text-slate-950">{hoverPill.name}</span>
                    {hoverPill.metrics && <span className="text-[10.5px] font-bold text-blue-800 border-l border-amber-300 pl-2.5">{hoverPill.metrics}</span>}
                    {hoverPill.trace && <span className="text-[10px] font-bold text-emerald-800 border-l border-amber-300 pl-2.5">{hoverPill.trace}</span>}
                    {hoverPill.interlock && <span className="text-[10px] font-black text-red-700 border-l border-amber-300 pl-2.5">🔒 {hoverPill.interlock}</span>}
                </div>
            )}
            <div className="absolute top-2.5 right-3 z-20 flex items-center gap-1.5">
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
            {/* Clean grid background */}
            <div className="absolute inset-0 pointer-events-none"
                style={{
                    backgroundImage: 'linear-gradient(#1e293b 1px, transparent 1px), linear-gradient(90deg, #1e293b 1px, transparent 1px)',
                    backgroundSize: '40px 40px',
                    opacity: 0.3
                }}
            />

            {/* Zoom / Fit Controls (Bottom Right) */}
            <div className="absolute bottom-3 right-3 z-20 flex items-center gap-1 bg-slate-900/90 border border-slate-700 rounded px-1.5 py-1 text-[10px] font-mono">
                <button onClick={() => setZoom(z => Math.max(0.75, +(z - 0.1).toFixed(2)))} className="px-1.5 py-0.5 text-slate-300 hover:text-white hover:bg-slate-800 rounded" title="Zoom Out">-</button>
                <button onClick={() => setZoom(1)} className="px-1.5 py-0.5 text-cyan-400 hover:text-white hover:bg-slate-800 rounded font-bold" title="Fit to Screen">
                    {zoom === 1 ? 'FIT' : `${Math.round(zoom * 100)}%`}
                </button>
                <button onClick={() => setZoom(z => Math.min(1.5, +(z + 0.1).toFixed(2)))} className="px-1.5 py-0.5 text-slate-300 hover:text-white hover:bg-slate-800 rounded" title="Zoom In">+</button>
            </div>

            {/* Increased ViewBox Height to prevent bottom clipping after spacing adjustments */}
            <svg viewBox="0 0 900 525" className="w-full h-full min-w-[900px] transition-transform duration-200" style={{ transform: `scale(${zoom})`, transformOrigin: 'center center' }}>

                {/* Drawing title block */}
                <g transform="translate(10, 14)">
                    <text className="fill-slate-300 text-[12px] font-bold">UPS PARALLEL SYSTEM - SINGLE LINE DIAGRAM <tspan className="fill-slate-500 text-[10px] font-mono font-normal"> | DWG: UPS-PARALLEL-001 | IEC 62040-3</tspan></text>
                </g>

                {/* ============ MODULE 1 (TOP) ============ */}
                <g transform="translate(0, 28)">
                    {/* Module label shifted left clear of transformer CHARGED */}
                    <rect x="6" y="12" width="84" height="18" rx="3" fill="#0c4a6e" />
                    <text x="48" y="25" textAnchor="middle" className="fill-cyan-300 text-[12px] font-black">MODULE 1</text>

                    {/* Input source labels with LIVE / 0V indicator dot */}
                    <rect x="5" y="40" width="75" height="24" rx="2" fill={voltages.bypassInput > 50 ? '#78350f' : '#1e293b'} fillOpacity="0.45" stroke={voltages.bypassInput >= 374 && voltages.bypassInput <= 456 ? '#f59e0b' : voltages.bypassInput > 50 ? '#ef4444' : '#475569'} strokeWidth="1" />
                    <circle cx="13" cy="52" r="3" fill={voltages.bypassInput >= 374 && voltages.bypassInput <= 456 ? '#22c55e' : voltages.bypassInput > 50 ? '#f59e0b' : '#ef4444'} />
                    <text x="46" y="51" textAnchor="middle" className={`text-[8.5px] font-bold ${voltages.bypassInput > 50 ? 'fill-amber-300' : 'fill-slate-500'}`}>UTILITY-B</text>
                    <text x="46" y="61" textAnchor="middle" className={`text-[8.5px] font-mono font-bold ${voltages.bypassInput >= 374 && voltages.bypassInput <= 456 ? 'fill-amber-200' : voltages.bypassInput > 50 ? 'fill-red-400' : 'fill-slate-500'}`}>{voltages.bypassInput.toFixed(0)}V</text>

                    <rect x="5" y="100" width="75" height="24" rx="2" fill={voltages.utilityInput > 50 ? '#164e63' : '#1e293b'} fillOpacity="0.45" stroke={voltages.utilityInput >= 353 && voltages.utilityInput <= 477 ? '#22d3ee' : voltages.utilityInput > 50 ? '#ef4444' : '#475569'} strokeWidth="1" />
                    <circle cx="13" cy="112" r="3" fill={voltages.utilityInput >= 353 && voltages.utilityInput <= 477 ? '#22c55e' : '#ef4444'} />
                    <text x="46" y="111" textAnchor="middle" className={`text-[8.5px] font-bold ${voltages.utilityInput > 50 ? 'fill-cyan-300' : 'fill-slate-500'}`}>UTILITY-A</text>
                    <text x="46" y="121" textAnchor="middle" className={`text-[8.5px] font-mono font-bold ${voltages.utilityInput >= 353 && voltages.utilityInput <= 477 ? 'fill-cyan-200' : voltages.utilityInput > 50 ? 'fill-red-400' : 'fill-slate-500'}`}>{voltages.utilityInput.toFixed(0)}V</text>

                    {/* BYPASS PATH (y=52) - Primary 415V (Cyan) -> Charged Transformer -> Secondary 110V (Amber); flow ONLY when STS is in BYPASS */}
                    <PowerLine d="M80,52 L96,52" energized={voltages.bypassInput > 50} voltageLevel="415V" thick />
                    <PowerLine d="M114,52 L196,52" energized={voltages.bypassInput > 50} voltageLevel="BYP" warning thick />
                    <PowerLine d="M244,52 L500,52" energized={voltages.bypassInput > 50 && breakers[ParallelBreakerId.Q2_1]} voltageLevel="BYP" warning thick />
                    <g onMouseEnter={() => setHoverPill({ name: 'Bypass Isolation Transformer (415V/110V)', metrics: voltages.bypassInput > 50 ? '415V → 110V AC (CHARGED)' : '0V' })} onMouseLeave={() => setHoverPill(null)} className="cursor-help">
                        <Transformer x={105} y={52} energized={voltages.bypassInput > 50} />
                    </g>
                    <text x="160" y="68" textAnchor="middle" className={`text-[8.5px] font-mono font-bold ${voltages.bypassInput > 50 && (voltages.bypassInput < 374 || voltages.bypassInput > 456) ? 'fill-red-400' : 'fill-amber-300'}`}>{(voltages.bypassInput * (110 / 415)).toFixed(0)}V BYP</text>
                    <ThreePhaseTick x={86} y={52} color="#38bdf8" />
                    <FlowIndicator d="M80,52 L196,52" energized={voltages.bypassInput > 50 && breakers[ParallelBreakerId.Q2_1] && modules.module1.staticSwitch.mode === 'BYPASS' && !modules.module1.staticSwitch.isIsolated} />
                    <FlowIndicator d="M244,52 L500,52" energized={voltages.bypassInput > 50 && breakers[ParallelBreakerId.Q2_1] && modules.module1.staticSwitch.mode === 'BYPASS' && !modules.module1.staticSwitch.isIsolated} />

                    <Breaker id={ParallelBreakerId.Q2_1} x={220} y={52} label="Q2-1" isOpen={!breakers[ParallelBreakerId.Q2_1]} isEnergized={voltages.bypassInput > 50} isBlocked={blockedBreakerId === ParallelBreakerId.Q2_1} isHighlighted={highlightTarget === 'Q2_1'} ansiColors={ansiColors} onHover={handleHover} onLeave={handleLeave} onClick={() => onBreakerToggle(ParallelBreakerId.Q2_1)} />
                    <AmpRating x={220} y={78} rating="400A" />
                    <Breaker id={ParallelBreakerId.Q1_1} x={140} y={112} label="Q1-1" isOpen={!breakers[ParallelBreakerId.Q1_1]} isEnergized={voltages.utilityInput > 50} isBlocked={blockedBreakerId === ParallelBreakerId.Q1_1} isHighlighted={highlightTarget === 'Q1_1'} ansiColors={ansiColors} onHover={handleHover} onLeave={handleLeave} onClick={() => onBreakerToggle(ParallelBreakerId.Q1_1)} />
                    <AmpRating x={140} y={138} rating="250A" />

                    {/* MAIN PATH (y=112) */}
                    <PowerLine d="M80,112 L116,112" energized={voltages.utilityInput > 50} voltageLevel="415V" thick />
                    <PowerLine d="M164,112 L230,112" energized={voltages.utilityInput > 50 && breakers[ParallelBreakerId.Q1_1]} voltageLevel="415V" thick />
                    <g onMouseEnter={() => setHoverPill({ name: 'M1 AC Input Harmonic Filter', metrics: '0.45mH / 60µF · IEEE 519 <5% THDi' })} onMouseLeave={() => setHoverPill(null)} className="cursor-help">
                        <LCFilter x={197} y={112} color={voltages.utilityInput > 50 && breakers[ParallelBreakerId.Q1_1] ? '#38bdf8' : '#64748b'} label="AC FLT" spec="0.45mH/60µF" />
                    </g>
                    <FlowIndicator d="M80,112 L116,112" energized={voltages.utilityInput > 50 && breakers[ParallelBreakerId.Q1_1] && modules.module1.rectifier.status === ComponentStatus.NORMAL} />
                    <FlowIndicator d="M164,112 L230,112" energized={voltages.utilityInput > 50 && breakers[ParallelBreakerId.Q1_1] && modules.module1.rectifier.status === ComponentStatus.NORMAL} />

                    {/* RECTIFIER */}
                    <ComponentBox x={230} y={88} w={50} h={48} label="RECT" type="module1.rectifier" status={modules.module1.rectifier.status} timer={modules.module1.rectifier.startTimer} isHighlighted={highlightTarget === 'module1.rectifier'} onHover={handleHover} onLeave={handleLeave} onClick={onComponentClick}>
                        <DiodeBridge size={24} color={modules.module1.rectifier.status === ComponentStatus.NORMAL ? '#22c55e' : '#64748b'} />
                    </ComponentBox>
                    {showThermal && (
                        <text x="255" y="150" textAnchor="middle" fill={getThermalColor(modules.module1.rectifier.temperature)} className="text-[9px] font-mono font-bold pointer-events-none">
                            {modules.module1.rectifier.temperature.toFixed(0)}°C
                        </text>
                    )}

                    {/* DC Bus */}
                    <PowerLine d="M280,112 L370,112" energized={modules.module1.dcBusVoltage > 50} voltageLevel="225DC" thick />
                    <g onMouseEnter={() => setHoverPill({ name: 'DC Link L-C Filter (100 kVA)', metrics: '0.6mH / 22mF · 225V DC Bus' })} onMouseLeave={() => setHoverPill(null)} className="cursor-help">
                        <LCFilter x={320} y={112} color={modules.module1.dcBusVoltage > 50 ? '#eab308' : '#64748b'} label="DC FLT" spec="0.6mH/22mF" fault={state.faults.dcLinkCapacitorFailure} />
                    </g>
                    <FlowIndicator d="M280,112 L370,112" energized={modules.module1.rectifier.status === ComponentStatus.NORMAL && voltages.utilityInput > 50 && breakers[ParallelBreakerId.Q1_1] && ((modules.module1.inverter.status === ComponentStatus.NORMAL && modules.module1.staticSwitch.mode === 'INVERTER' && breakers[ParallelBreakerId.Q4_1]) || modules.module1.battery.current > 0.5)} />
                    <text x="325" y="105" textAnchor="middle" className="fill-yellow-400 text-[11px] font-bold">+ 225VDC</text>
                    <ThreePhaseTick x={95} y={112} color="#38bdf8" />
                    <Node x={370} y={112} />

                    {/* Battery branch logic */}
                    {(() => {
                        const isDischarging = modules.module1.battery.current < -0.5 && breakers[ParallelBreakerId.QF1_1];
                        const battFlowActive = breakers[ParallelBreakerId.QF1_1] && (isDischarging || modules.module1.battery.current > 0.5);

                        return (
                            <>
                                <PowerLine d="M370,112 L370,131" energized={modules.module1.dcBusVoltage > 50} voltageLevel="225DC" />
                                <FlowIndicator d="M370,112 L370,131" energized={battFlowActive} reverse={isDischarging} />
                                
                                <Breaker id={ParallelBreakerId.QF1_1} x={370} y={155} label="QF1-1" vertical labelLeft isOpen={!breakers[ParallelBreakerId.QF1_1]} isEnergized={modules.module1.dcBusVoltage > 50} isBlocked={blockedBreakerId === ParallelBreakerId.QF1_1} isHighlighted={highlightTarget === 'QF1_1'} ansiColors={ansiColors} onHover={handleHover} onLeave={handleLeave} onClick={() => onBreakerToggle(ParallelBreakerId.QF1_1)} />
                                <AmpRating x={332} y={173} rating="400A" />

                                <PowerLine d="M370,179 L370,185" energized={modules.module1.dcBusVoltage > 50 || modules.module1.battery.voltage > 10} voltageLevel="225DC" />
                                <FlowIndicator d="M370,179 L370,185" energized={battFlowActive} reverse={isDischarging} />
                                {breakers[ParallelBreakerId.QF1_1] && (
                                    <text x="394" y="175" className={`text-[7.5px] font-mono font-bold ${isDischarging ? 'fill-amber-400 animate-pulse' : battFlowActive ? 'fill-cyan-400' : 'fill-slate-500'}`}>
                                        {isDischarging ? '▲ DISCHG' : battFlowActive ? '▼ CHG' : 'FLOAT'}
                                    </text>
                                )}
                            </>
                        );
                    })()}
                    <BatteryUnit x={370} y={185} label="BATT 1" data={modules.module1.battery} onClick={() => onComponentClick('module1.battery')} />

                    {/* INVERTER */}
                    <PowerLine d="M370,112 L420,112" energized={modules.module1.dcBusVoltage > 50} voltageLevel="225DC" />
                    <FlowIndicator d="M370,112 L420,112" energized={modules.module1.dcBusVoltage > 50 && modules.module1.inverter.status === ComponentStatus.NORMAL && modules.module1.staticSwitch.mode === 'INVERTER' && !modules.module1.staticSwitch.isIsolated && breakers[ParallelBreakerId.Q4_1]} />
                    <ComponentBox x={420} y={88} w={50} h={48} label="INV" type="module1.inverter" status={modules.module1.inverter.status} timer={modules.module1.inverter.startTimer} isHighlighted={highlightTarget === 'module1.inverter'} onHover={handleHover} onLeave={handleLeave} onClick={onComponentClick}>
                        <IGBT size={24} color={modules.module1.inverter.status === ComponentStatus.NORMAL ? '#22c55e' : '#64748b'} />
                    </ComponentBox>
                    {showThermal && (
                        <text x="412" y="150" textAnchor="end" fill={getThermalColor(modules.module1.inverter.temperature)} className="text-[9px] font-mono font-bold pointer-events-none">
                            {modules.module1.inverter.temperature.toFixed(0)}°C
                        </text>
                    )}

                    {/* Load % display */}
                    <g transform="translate(450, 145)">
                        <rect x="-22" y="-10" width="44" height="20" rx="3"
                            fill={modules.module1.inverter.loadPct > 80 ? "#7f1d1d" : "#14532d"}
                            stroke={modules.module1.inverter.loadPct > 80 ? "#ef4444" : "#22c55e"}
                            strokeWidth="1"
                        />
                        <text textAnchor="middle" y="4" className={`text-[13px] font-bold ${modules.module1.inverter.loadPct > 80 ? 'fill-red-400' : 'fill-green-400'}`}>
                            {Math.round(modules.module1.inverter.loadPct)}%
                        </text>
                    </g>

                    {/* INV output to STS */}
                    <PowerLine d="M470,112 L500,112" energized={modules.module1.inverter.status === ComponentStatus.NORMAL} />
                    <g onMouseEnter={() => setHoverPill({ name: 'Sine-Wave Output LC Filter (100 kVA)', metrics: '60µH / 750µF · THD <2%' })} onMouseLeave={() => setHoverPill(null)} className="cursor-help">
                        <LCFilter x={485} y={112} color={modules.module1.inverter.status === ComponentStatus.NORMAL ? '#22c55e' : '#64748b'} label="LC FLT" spec="60µH/750µF" />
                    </g>
                    <FlowIndicator d="M470,112 L500,112" energized={modules.module1.inverter.status === ComponentStatus.NORMAL && modules.module1.staticSwitch.mode === 'INVERTER' && !modules.module1.staticSwitch.isIsolated && breakers[ParallelBreakerId.Q4_1]} />
                    <Node x={500} y={52} />
                    <Node x={500} y={112} />

                    {/* STS */}
                    <ComponentBox x={500} y={55} w={50} h={90} label="STS" type="module1.staticSwitch" status={modules.module1.staticSwitch.isIsolated ? ComponentStatus.ALARM : ComponentStatus.NORMAL} isHighlighted={highlightTarget === 'module1.staticSwitch'} onHover={handleHover} onLeave={handleLeave} onClick={onComponentClick}>
                        <StaticSwitchInternal
                            mode={modules.module1.staticSwitch.mode}
                            inFlowing={modules.module1.staticSwitch.mode === 'INVERTER' && modules.module1.inverter.status === ComponentStatus.NORMAL && !modules.module1.staticSwitch.isIsolated}
                            byFlowing={modules.module1.staticSwitch.mode === 'BYPASS' && voltages.bypassInput > 50 && breakers[ParallelBreakerId.Q2_1] && !modules.module1.staticSwitch.isIsolated}
                            isIsolated={modules.module1.staticSwitch.isIsolated}
                            bypassLive={voltages.bypassInput > 50 && breakers[ParallelBreakerId.Q2_1]}
                            invLive={modules.module1.inverter.status === ComponentStatus.NORMAL}
                        />
                    </ComponentBox>

                    {/* STS output to Q4 - FIX: Enter at terminal x-24 (576) from y=112 directly match STS output */}
                    <PowerLine d="M550,112 L576,112" energized={(modules.module1.staticSwitch.mode === 'INVERTER' ? modules.module1.inverter.status === ComponentStatus.NORMAL : (voltages.bypassInput > 50 && breakers[ParallelBreakerId.Q2_1])) && !modules.module1.staticSwitch.isIsolated} thick />
                    <FlowIndicator d="M550,112 L576,112" energized={(modules.module1.staticSwitch.mode === 'INVERTER' ? modules.module1.inverter.status === ComponentStatus.NORMAL : (voltages.bypassInput > 50 && breakers[ParallelBreakerId.Q2_1])) && !modules.module1.staticSwitch.isIsolated} />

                    <Breaker id={ParallelBreakerId.Q4_1} x={600} y={112} label="Q4-1" isOpen={!breakers[ParallelBreakerId.Q4_1]} isEnergized={modules.module1.staticSwitch.mode === 'INVERTER' ? modules.module1.inverter.status === ComponentStatus.NORMAL : (voltages.bypassInput > 50 && breakers[ParallelBreakerId.Q2_1])} isBlocked={blockedBreakerId === ParallelBreakerId.Q4_1} isHighlighted={highlightTarget === 'Q4_1'} ansiColors={ansiColors} onHover={handleHover} onLeave={handleLeave} onClick={() => onBreakerToggle(ParallelBreakerId.Q4_1)} />
                    <circle cx="578" cy="96" r="4" fill={modules.module1.staticSwitch.syncError < 5 && modules.module1.inverter.status === ComponentStatus.NORMAL ? '#22c55e' : '#ef4444'} />
                    <text x="578" y="88" textAnchor="middle" className="fill-slate-400 text-[7px] font-mono font-bold">25</text>
                    <AmpRating x={600} y={138} rating="400A" />

                    {/* Q4 to bus - aligns flush with Load Bus at y=140 */}
                    <PowerLine d="M624,112 L660,112" energized={breakers[ParallelBreakerId.Q4_1] && voltages.loadBus > 50} thick />
                    <FlowIndicator d="M624,112 L660,112" energized={breakers[ParallelBreakerId.Q4_1] && voltages.loadBus > 50} />

                    {/* MAINTENANCE BYPASS - Flow ONLY when Q3-1 is CLOSED */}
                    <text x="435" y="27" textAnchor="middle" className="fill-orange-400 text-[10px] font-bold">MAINT BYPASS</text>
                    <PowerLine d="M135,52 L135,35 L306,35" energized={voltages.bypassInput > 50} voltageLevel="BYP" warning />
                    <PowerLine d="M354,35 L660,35 L660,112" energized={breakers[ParallelBreakerId.Q3_1] && voltages.bypassInput > 50} voltageLevel="BYP" warning />
                    <FlowIndicator d="M135,52 L135,35 L306,35" energized={breakers[ParallelBreakerId.Q3_1] && voltages.bypassInput > 50} />
                    <FlowIndicator d="M354,35 L660,35 L660,112" energized={breakers[ParallelBreakerId.Q3_1] && voltages.bypassInput > 50} />

                    <Node x={135} y={52} />
                    <Breaker id={ParallelBreakerId.Q3_1} x={330} y={35} label="Q3-1" isOpen={!breakers[ParallelBreakerId.Q3_1]} isEnergized={voltages.bypassInput > 50} isBlocked={blockedBreakerId === ParallelBreakerId.Q3_1} isHighlighted={highlightTarget === 'Q3_1'} locked={modules.module1.staticSwitch.mode !== 'BYPASS'} ansiColors={ansiColors} onHover={handleHover} onLeave={handleLeave} onClick={() => onBreakerToggle(ParallelBreakerId.Q3_1)} />
                    <AmpRating x={374} y={27} rating="400A" />
                </g>

                {/* Load share bus between modules - MOVED to x=480 to avoid INV Box Overlap */}
                <g>
                    <line x1="480" y1="190" x2="480" y2="305" stroke="#22c55e" strokeWidth="2" strokeDasharray="6,4" />
                    <text x="470" y="245" className="fill-green-400 text-[9px] font-bold" transform="rotate(-90, 470, 245)">SYNC</text>
                </g>

                {/* ============ MODULE 2 (BOTTOM) ============ */}
                {/* Moved down by 10px to y=265 to prevent Battery 1 overlap */}
                <g transform="translate(0, 265)">
                    {/* Module label shifted left clear of transformer CHARGED */}
                    <rect x="6" y="12" width="84" height="18" rx="3" fill="#0c4a6e" />
                    <text x="48" y="25" textAnchor="middle" className="fill-cyan-300 text-[12px] font-black">MODULE 2</text>

                    {/* Input source labels with LIVE / 0V indicator dot */}
                    <rect x="5" y="40" width="75" height="24" rx="2" fill={voltages.bypassInput > 50 ? '#78350f' : '#1e293b'} fillOpacity="0.45" stroke={voltages.bypassInput >= 374 && voltages.bypassInput <= 456 ? '#f59e0b' : voltages.bypassInput > 50 ? '#ef4444' : '#475569'} strokeWidth="1" />
                    <circle cx="13" cy="52" r="3" fill={voltages.bypassInput >= 374 && voltages.bypassInput <= 456 ? '#22c55e' : voltages.bypassInput > 50 ? '#f59e0b' : '#ef4444'} />
                    <text x="46" y="51" textAnchor="middle" className={`text-[8.5px] font-bold ${voltages.bypassInput > 50 ? 'fill-amber-300' : 'fill-slate-500'}`}>UTILITY-B</text>
                    <text x="46" y="61" textAnchor="middle" className={`text-[8.5px] font-mono font-bold ${voltages.bypassInput >= 374 && voltages.bypassInput <= 456 ? 'fill-amber-200' : voltages.bypassInput > 50 ? 'fill-red-400' : 'fill-slate-500'}`}>{voltages.bypassInput.toFixed(0)}V</text>

                    <rect x="5" y="100" width="75" height="24" rx="2" fill={voltages.utilityInput > 50 ? '#164e63' : '#1e293b'} fillOpacity="0.45" stroke={voltages.utilityInput >= 353 && voltages.utilityInput <= 477 ? '#22d3ee' : voltages.utilityInput > 50 ? '#ef4444' : '#475569'} strokeWidth="1" />
                    <circle cx="13" cy="112" r="3" fill={voltages.utilityInput >= 353 && voltages.utilityInput <= 477 ? '#22c55e' : '#ef4444'} />
                    <text x="46" y="111" textAnchor="middle" className={`text-[8.5px] font-bold ${voltages.utilityInput > 50 ? 'fill-cyan-300' : 'fill-slate-500'}`}>UTILITY-A</text>
                    <text x="46" y="121" textAnchor="middle" className={`text-[8.5px] font-mono font-bold ${voltages.utilityInput >= 353 && voltages.utilityInput <= 477 ? 'fill-cyan-200' : voltages.utilityInput > 50 ? 'fill-red-400' : 'fill-slate-500'}`}>{voltages.utilityInput.toFixed(0)}V</text>

                    {/* BYPASS PATH - Primary 415V (Cyan) -> Charged Transformer -> Secondary 110V (Amber); flow ONLY when STS is in BYPASS */}
                    <PowerLine d="M80,52 L96,52" energized={voltages.bypassInput > 50} voltageLevel="415V" thick />
                    <PowerLine d="M114,52 L196,52" energized={voltages.bypassInput > 50} voltageLevel="BYP" warning thick />
                    <PowerLine d="M244,52 L500,52" energized={voltages.bypassInput > 50 && breakers[ParallelBreakerId.Q2_2]} voltageLevel="BYP" warning thick />
                    <g onMouseEnter={() => setHoverPill({ name: 'Bypass Isolation Transformer (415V/110V)', metrics: voltages.bypassInput > 50 ? '415V → 110V AC (CHARGED)' : '0V' })} onMouseLeave={() => setHoverPill(null)} className="cursor-help">
                        <Transformer x={105} y={52} energized={voltages.bypassInput > 50} />
                    </g>
                    <text x="160" y="68" textAnchor="middle" className={`text-[8.5px] font-mono font-bold ${voltages.bypassInput > 50 && (voltages.bypassInput < 374 || voltages.bypassInput > 456) ? 'fill-red-400' : 'fill-amber-300'}`}>{(voltages.bypassInput * (110 / 415)).toFixed(0)}V BYP</text>
                    <ThreePhaseTick x={86} y={52} color="#38bdf8" />
                    <FlowIndicator d="M80,52 L196,52" energized={voltages.bypassInput > 50 && breakers[ParallelBreakerId.Q2_2] && modules.module2.staticSwitch.mode === 'BYPASS' && !modules.module2.staticSwitch.isIsolated} />
                    <FlowIndicator d="M244,52 L500,52" energized={voltages.bypassInput > 50 && breakers[ParallelBreakerId.Q2_2] && modules.module2.staticSwitch.mode === 'BYPASS' && !modules.module2.staticSwitch.isIsolated} />

                    <Breaker id={ParallelBreakerId.Q2_2} x={220} y={52} label="Q2-2" isOpen={!breakers[ParallelBreakerId.Q2_2]} isEnergized={voltages.bypassInput > 50} isBlocked={blockedBreakerId === ParallelBreakerId.Q2_2} isHighlighted={highlightTarget === 'Q2_2'} ansiColors={ansiColors} onHover={handleHover} onLeave={handleLeave} onClick={() => onBreakerToggle(ParallelBreakerId.Q2_2)} />
                    <AmpRating x={220} y={78} rating="400A" />
                    <Breaker id={ParallelBreakerId.Q1_2} x={140} y={112} label="Q1-2" isOpen={!breakers[ParallelBreakerId.Q1_2]} isEnergized={voltages.utilityInput > 50} isBlocked={blockedBreakerId === ParallelBreakerId.Q1_2} isHighlighted={highlightTarget === 'Q1_2'} ansiColors={ansiColors} onHover={handleHover} onLeave={handleLeave} onClick={() => onBreakerToggle(ParallelBreakerId.Q1_2)} />
                    <AmpRating x={140} y={138} rating="250A" />

                    {/* MAIN PATH */}
                    <PowerLine d="M80,112 L116,112" energized={voltages.utilityInput > 50} voltageLevel="415V" thick />
                    <PowerLine d="M164,112 L230,112" energized={voltages.utilityInput > 50 && breakers[ParallelBreakerId.Q1_2]} voltageLevel="415V" thick />
                    <g onMouseEnter={() => setHoverPill({ name: 'M2 AC Input Harmonic Filter', metrics: '0.45mH / 60µF · IEEE 519 <5% THDi' })} onMouseLeave={() => setHoverPill(null)} className="cursor-help">
                        <LCFilter x={197} y={112} color={voltages.utilityInput > 50 && breakers[ParallelBreakerId.Q1_2] ? '#38bdf8' : '#64748b'} label="AC FLT" spec="0.45mH/60µF" />
                    </g>
                    <FlowIndicator d="M80,112 L116,112" energized={voltages.utilityInput > 50 && breakers[ParallelBreakerId.Q1_2] && modules.module2.rectifier.status === ComponentStatus.NORMAL} />
                    <FlowIndicator d="M164,112 L230,112" energized={voltages.utilityInput > 50 && breakers[ParallelBreakerId.Q1_2] && modules.module2.rectifier.status === ComponentStatus.NORMAL} />

                    {/* RECTIFIER */}
                    <ComponentBox x={230} y={88} w={50} h={48} label="RECT" type="module2.rectifier" status={modules.module2.rectifier.status} timer={modules.module2.rectifier.startTimer} isHighlighted={highlightTarget === 'module2.rectifier'} onHover={handleHover} onLeave={handleLeave} onClick={onComponentClick}>
                        <DiodeBridge size={24} color={modules.module2.rectifier.status === ComponentStatus.NORMAL ? '#22c55e' : '#64748b'} />
                    </ComponentBox>
                    {showThermal && (
                        <text x="255" y="150" textAnchor="middle" fill={getThermalColor(modules.module2.rectifier.temperature)} className="text-[9px] font-mono font-bold pointer-events-none">
                            {modules.module2.rectifier.temperature.toFixed(0)}°C
                        </text>
                    )}

                    {/* DC Bus */}
                    <PowerLine d="M280,112 L370,112" energized={modules.module2.dcBusVoltage > 50} voltageLevel="225DC" thick />
                    <g onMouseEnter={() => setHoverPill({ name: 'M2 DC Link L-C Filter (100 kVA)', metrics: `0.6mH / 22mF · ${modules.module2.dcBusVoltage.toFixed(0)}V DC` })} onMouseLeave={() => setHoverPill(null)} className="cursor-help">
                        <LCFilter x={320} y={112} color={modules.module2.dcBusVoltage > 50 ? '#eab308' : '#64748b'} label="DC FLT" spec="0.6mH/22mF" fault={state.faults.dcLinkCapacitorFailure} />
                    </g>
                    <FlowIndicator d="M280,112 L370,112" energized={modules.module2.rectifier.status === ComponentStatus.NORMAL && voltages.utilityInput > 50 && breakers[ParallelBreakerId.Q1_2] && ((modules.module2.inverter.status === ComponentStatus.NORMAL && modules.module2.staticSwitch.mode === 'INVERTER' && breakers[ParallelBreakerId.Q4_2]) || modules.module2.battery.current > 0.5)} />
                    <text x="325" y="105" textAnchor="middle" className="fill-yellow-400 text-[11px] font-bold">+ 225VDC</text>
                    <ThreePhaseTick x={95} y={112} color="#38bdf8" />
                    <Node x={370} y={112} />

                    {/* Battery branch logic */}
                    {(() => {
                        const isDischarging = modules.module2.battery.current < -0.5 && breakers[ParallelBreakerId.QF1_2];
                        const battFlowActive = breakers[ParallelBreakerId.QF1_2] && (isDischarging || modules.module2.battery.current > 0.5);

                        return (
                            <>
                                <PowerLine d="M370,112 L370,131" energized={modules.module2.dcBusVoltage > 50} voltageLevel="225DC" />
                                <FlowIndicator d="M370,112 L370,131" energized={battFlowActive} reverse={isDischarging} />
                                
                                <Breaker id={ParallelBreakerId.QF1_2} x={370} y={155} label="QF1-2" vertical labelLeft isOpen={!breakers[ParallelBreakerId.QF1_2]} isEnergized={modules.module2.dcBusVoltage > 50} isBlocked={blockedBreakerId === ParallelBreakerId.QF1_2} isHighlighted={highlightTarget === 'QF1_2'} ansiColors={ansiColors} onHover={handleHover} onLeave={handleLeave} onClick={() => onBreakerToggle(ParallelBreakerId.QF1_2)} />
                                <AmpRating x={332} y={173} rating="400A" />

                                <PowerLine d="M370,179 L370,185" energized={modules.module2.dcBusVoltage > 50 || modules.module2.battery.voltage > 10} voltageLevel="225DC" />
                                <FlowIndicator d="M370,179 L370,185" energized={battFlowActive} reverse={isDischarging} />
                                {breakers[ParallelBreakerId.QF1_2] && (
                                    <text x="394" y="175" className={`text-[7.5px] font-mono font-bold ${isDischarging ? 'fill-amber-400 animate-pulse' : battFlowActive ? 'fill-cyan-400' : 'fill-slate-500'}`}>
                                        {isDischarging ? '▲ DISCHG' : battFlowActive ? '▼ CHG' : 'FLOAT'}
                                    </text>
                                )}
                            </>
                        );
                    })()}
                    <BatteryUnit x={370} y={185} label="BATT 2" data={modules.module2.battery} onClick={() => onComponentClick('module2.battery')} />

                    {/* INVERTER */}
                    <PowerLine d="M370,112 L420,112" energized={modules.module2.dcBusVoltage > 50} voltageLevel="225DC" />
                    <FlowIndicator d="M370,112 L420,112" energized={modules.module2.dcBusVoltage > 50 && modules.module2.inverter.status === ComponentStatus.NORMAL && modules.module2.staticSwitch.mode === 'INVERTER' && !modules.module2.staticSwitch.isIsolated && breakers[ParallelBreakerId.Q4_2]} />
                    <ComponentBox x={420} y={88} w={50} h={48} label="INV" type="module2.inverter" status={modules.module2.inverter.status} timer={modules.module2.inverter.startTimer} isHighlighted={highlightTarget === 'module2.inverter'} onHover={handleHover} onLeave={handleLeave} onClick={onComponentClick}>
                        <IGBT size={24} color={modules.module2.inverter.status === ComponentStatus.NORMAL ? '#22c55e' : '#64748b'} />
                    </ComponentBox>
                    {showThermal && (
                        <text x="412" y="150" textAnchor="end" fill={getThermalColor(modules.module2.inverter.temperature)} className="text-[9px] font-mono font-bold pointer-events-none">
                            {modules.module2.inverter.temperature.toFixed(0)}°C
                        </text>
                    )}

                    {/* Load % display */}
                    <g transform="translate(450, 145)">
                        <rect x="-22" y="-10" width="44" height="20" rx="3"
                            fill={modules.module2.inverter.loadPct > 80 ? "#7f1d1d" : "#14532d"}
                            stroke={modules.module2.inverter.loadPct > 80 ? "#ef4444" : "#22c55e"}
                            strokeWidth="1"
                        />
                        <text textAnchor="middle" y="4" className={`text-[13px] font-bold ${modules.module2.inverter.loadPct > 80 ? 'fill-red-400' : 'fill-green-400'}`}>
                            {Math.round(modules.module2.inverter.loadPct)}%
                        </text>
                    </g>

                    {/* INV output to STS */}
                    <PowerLine d="M470,112 L500,112" energized={modules.module2.inverter.status === ComponentStatus.NORMAL} />
                    <g onMouseEnter={() => setHoverPill({ name: 'M2 Sine-Wave Output LC Filter (100 kVA)', metrics: '60µH / 750µF · THD <2%' })} onMouseLeave={() => setHoverPill(null)} className="cursor-help">
                        <LCFilter x={485} y={112} color={modules.module2.inverter.status === ComponentStatus.NORMAL ? '#22c55e' : '#64748b'} label="LC FLT" spec="60µH/750µF" />
                    </g>
                    <FlowIndicator d="M470,112 L500,112" energized={modules.module2.inverter.status === ComponentStatus.NORMAL && modules.module2.staticSwitch.mode === 'INVERTER' && !modules.module2.staticSwitch.isIsolated && breakers[ParallelBreakerId.Q4_2]} />
                    <Node x={500} y={52} />
                    <Node x={500} y={112} />

                    {/* STS */}
                    <ComponentBox x={500} y={55} w={50} h={90} label="STS" type="module2.staticSwitch" status={modules.module2.staticSwitch.isIsolated ? ComponentStatus.ALARM : ComponentStatus.NORMAL} isHighlighted={highlightTarget === 'module2.staticSwitch'} onHover={handleHover} onLeave={handleLeave} onClick={onComponentClick}>
                        <StaticSwitchInternal
                            mode={modules.module2.staticSwitch.mode}
                            inFlowing={modules.module2.staticSwitch.mode === 'INVERTER' && modules.module2.inverter.status === ComponentStatus.NORMAL && !modules.module2.staticSwitch.isIsolated}
                            byFlowing={modules.module2.staticSwitch.mode === 'BYPASS' && voltages.bypassInput > 50 && breakers[ParallelBreakerId.Q2_2] && !modules.module2.staticSwitch.isIsolated}
                            isIsolated={modules.module2.staticSwitch.isIsolated}
                            bypassLive={voltages.bypassInput > 50 && breakers[ParallelBreakerId.Q2_2]}
                            invLive={modules.module2.inverter.status === ComponentStatus.NORMAL}
                        />
                    </ComponentBox>

                    {/* STS output to Q4 - FIXED BREAK */}
                    <PowerLine d="M550,112 L576,112" energized={(modules.module2.staticSwitch.mode === 'INVERTER' ? modules.module2.inverter.status === ComponentStatus.NORMAL : (voltages.bypassInput > 50 && breakers[ParallelBreakerId.Q2_2])) && !modules.module2.staticSwitch.isIsolated} thick />
                    <FlowIndicator d="M550,112 L576,112" energized={(modules.module2.staticSwitch.mode === 'INVERTER' ? modules.module2.inverter.status === ComponentStatus.NORMAL : (voltages.bypassInput > 50 && breakers[ParallelBreakerId.Q2_2])) && !modules.module2.staticSwitch.isIsolated} />

                    <Breaker id={ParallelBreakerId.Q4_2} x={600} y={112} label="Q4-2" isOpen={!breakers[ParallelBreakerId.Q4_2]} isEnergized={modules.module2.staticSwitch.mode === 'INVERTER' ? modules.module2.inverter.status === ComponentStatus.NORMAL : (voltages.bypassInput > 50 && breakers[ParallelBreakerId.Q2_2])} isBlocked={blockedBreakerId === ParallelBreakerId.Q4_2} isHighlighted={highlightTarget === 'Q4_2'} ansiColors={ansiColors} onHover={handleHover} onLeave={handleLeave} onClick={() => onBreakerToggle(ParallelBreakerId.Q4_2)} />
                    <circle cx="578" cy="96" r="4" fill={modules.module2.staticSwitch.syncError < 5 && modules.module2.inverter.status === ComponentStatus.NORMAL ? '#22c55e' : '#ef4444'} />
                    <text x="578" y="88" textAnchor="middle" className="fill-slate-400 text-[7px] font-mono font-bold">25</text>
                    <AmpRating x={600} y={138} rating="400A" />

                    {/* Q4 to bus */}
                    <PowerLine d="M624,112 L660,112" energized={breakers[ParallelBreakerId.Q4_2] && voltages.loadBus > 50} thick />
                    <FlowIndicator d="M624,112 L660,112" energized={breakers[ParallelBreakerId.Q4_2] && voltages.loadBus > 50} />

                    {/* MAINTENANCE BYPASS - Flow ONLY when Q3-2 is CLOSED */}
                    <text x="435" y="27" textAnchor="middle" className="fill-orange-400 text-[10px] font-bold">MAINT BYPASS</text>
                    <PowerLine d="M135,52 L135,35 L306,35" energized={voltages.bypassInput > 50} voltageLevel="BYP" warning />
                    <PowerLine d="M354,35 L660,35 L660,112" energized={breakers[ParallelBreakerId.Q3_2] && voltages.bypassInput > 50} voltageLevel="BYP" warning />
                    <FlowIndicator d="M135,52 L135,35 L306,35" energized={breakers[ParallelBreakerId.Q3_2] && voltages.bypassInput > 50} />
                    <FlowIndicator d="M354,35 L660,35 L660,112" energized={breakers[ParallelBreakerId.Q3_2] && voltages.bypassInput > 50} />

                    <Node x={135} y={52} />
                    <Breaker id={ParallelBreakerId.Q3_2} x={330} y={35} label="Q3-2" isOpen={!breakers[ParallelBreakerId.Q3_2]} isEnergized={voltages.bypassInput > 50} isBlocked={blockedBreakerId === ParallelBreakerId.Q3_2} isHighlighted={highlightTarget === 'Q3_2'} locked={modules.module2.staticSwitch.mode !== 'BYPASS'} ansiColors={ansiColors} onHover={handleHover} onLeave={handleLeave} onClick={() => onBreakerToggle(ParallelBreakerId.Q3_2)} />
                    <AmpRating x={374} y={27} rating="400A" />
                </g>

                {/* ============ LOAD BUS & DISTRIBUTION ============ */}
                <g transform="translate(660, 0)">
                    {/* Module outputs to bus (M1 @ y=140, M2 @ y=377) */}
                    <PowerLine d="M0,140 L40,140 L40,260" energized={voltages.loadBus > 50} thick />
                    <PowerLine d="M0,377 L40,377 L40,260" energized={voltages.loadBus > 50} thick />
                    <FlowIndicator d="M0,140 L40,140 L40,260" energized={voltages.loadBus > 50} />
                    <FlowIndicator d="M0,377 L40,377 L40,260" energized={voltages.loadBus > 50} />
                    <Node x={40} y={260} />

                    {/* Fault Callout Overlays */}
                    {state.faults.dcBusShortCircuit && (
                        <g transform="translate(-310, 140)">
                            <rect x="-46" y="-10" width="92" height="16" rx="3" fill="#7f1d1d" stroke="#ef4444" strokeWidth="1.5" className="animate-pulse" />
                            <text x="0" y="2" textAnchor="middle" className="fill-red-200 text-[8.5px] font-black">⚡ DC BUS SHORT</text>
                        </g>
                    )}
                    {state.faults.outputShortCircuit && (
                        <g transform="translate(80, 195)">
                            <rect x="-50" y="-10" width="100" height="16" rx="3" fill="#7f1d1d" stroke="#ef4444" strokeWidth="1.5" className="animate-pulse" />
                            <text x="0" y="2" textAnchor="middle" className="fill-red-200 text-[8.5px] font-black">⚡ OUTPUT SHORT</text>
                        </g>
                    )}
                    {state.faults.batteryFault && (
                        <g transform="translate(-310, 225)">
                            <rect x="-44" y="-8" width="88" height="15" rx="3" fill="#7f1d1d" stroke="#ef4444" strokeWidth="1.2" className="animate-pulse" />
                            <text x="0" y="3" textAnchor="middle" className="fill-red-200 text-[8px] font-black">BATT FAULT</text>
                        </g>
                    )}

                    {/* Bus bar & Load branches (Green on Inverter, Amber on Bypass/Maint, Red-Pulse on Mixed Fault, Slate when Dead) */}
                    {(() => {
                        const m1Byp = breakers[ParallelBreakerId.Q3_1] || (breakers[ParallelBreakerId.Q4_1] && modules.module1.staticSwitch.mode === 'BYPASS');
                        const m2Byp = breakers[ParallelBreakerId.Q3_2] || (breakers[ParallelBreakerId.Q4_2] && modules.module2.staticSwitch.mode === 'BYPASS');
                        const m1Inv = !m1Byp && breakers[ParallelBreakerId.Q4_1] && modules.module1.inverter.status === ComponentStatus.NORMAL;
                        const m2Inv = !m2Byp && breakers[ParallelBreakerId.Q4_2] && modules.module2.inverter.status === ComponentStatus.NORMAL;
                        const mixedMode = (m1Byp || m2Byp) && (m1Inv || m2Inv);
                        const onBypass = m1Byp || m2Byp;
                        const busColor = voltages.loadBus > 50 ? (mixedMode ? "#ef4444" : onBypass ? "#f59e0b" : "#22c55e") : "#475569";
                        const busLevel: 'BYP' | '110V' = onBypass ? 'BYP' : '110V';
                        const dotColor = mixedMode ? '#f87171' : onBypass ? '#fbbf24' : '#22c55e';
                        return (
                            <>
                                <rect x="36" y="180" width="8" height="160" fill={busColor} rx="2" className={mixedMode ? 'animate-pulse' : ''} />
                                <text x="54" y="260" textAnchor="middle" transform="rotate(-90, 54, 260)" className={`text-[9px] font-mono font-bold tracking-widest ${voltages.loadBus > 50 ? (mixedMode ? 'fill-red-400 animate-pulse' : onBypass ? 'fill-amber-400' : 'fill-green-400') : 'fill-slate-500'}`}>
                                    {mixedMode ? 'MIXED FAULT' : '800A BUS'}
                                </text>

                                {/* Load 1 branch */}
                                <PowerLine d="M40,220 L76,220" energized={voltages.loadBus > 50} voltageLevel={busLevel} thick={false} />
                                <FlowIndicator d="M40,220 L76,220" energized={voltages.loadBus > 50} color={dotColor} />
                                <Breaker id={ParallelBreakerId.Load1} x={100} y={220} label="CB-L1" isOpen={!breakers[ParallelBreakerId.Load1]} isEnergized={voltages.loadBus > 50} ansiColors={ansiColors} onClick={() => onBreakerToggle(ParallelBreakerId.Load1)} />
                                <AmpRating x={100} y={246} rating="400A" />
                                <PowerLine d="M124,220 L180,220" energized={voltages.loadBus > 50 && breakers[ParallelBreakerId.Load1]} voltageLevel={busLevel} />
                                <FlowIndicator d="M124,220 L180,220" energized={voltages.loadBus > 50 && breakers[ParallelBreakerId.Load1]} color={dotColor} />

                                {/* Load 2 branch */}
                                <PowerLine d="M40,300 L76,300" energized={voltages.loadBus > 50} voltageLevel={busLevel} thick={false} />
                                <FlowIndicator d="M40,300 L76,300" energized={voltages.loadBus > 50} color={dotColor} />
                                <Breaker id={ParallelBreakerId.Load2} x={100} y={300} label="CB-L2" isOpen={!breakers[ParallelBreakerId.Load2]} isEnergized={voltages.loadBus > 50} ansiColors={ansiColors} onClick={() => onBreakerToggle(ParallelBreakerId.Load2)} />
                                <AmpRating x={100} y={326} rating="300A" />
                                <PowerLine d="M124,300 L180,300" energized={voltages.loadBus > 50 && breakers[ParallelBreakerId.Load2]} voltageLevel={busLevel} />
                                <FlowIndicator d="M124,300 L180,300" energized={voltages.loadBus > 50 && breakers[ParallelBreakerId.Load2]} color={dotColor} />
                            </>
                        );
                    })()}
                </g>

                {/* Load equipment */}
                <g onMouseEnter={() => setHoverPill({ name: 'Critical Load A (60 kW Rated)', metrics: `${voltages.loadBus.toFixed(0)}V AC · ${load1kW.toFixed(1)} kW`, trace: voltages.loadBus > 50 && breakers[ParallelBreakerId.Load1] ? `TRACE: ${modules.module1.inverter.status === ComponentStatus.NORMAL ? 'M1' : ''}${modules.module1.inverter.status === ComponentStatus.NORMAL && modules.module2.inverter.status === ComponentStatus.NORMAL ? ' + ' : ''}${modules.module2.inverter.status === ComponentStatus.NORMAL ? 'M2' : ''} → 800A Bus → CB-L1` : 'OFFLINE' })} onMouseLeave={() => setHoverPill(null)}>
                    <LoadSymbol x={840} y={195} label="CRITICAL-A" isEnergized={voltages.loadBus > 50 && breakers[ParallelBreakerId.Load1]} loadKW={load1kW} onClick={() => onComponentClick('load1')} />
                </g>
                <g onMouseEnter={() => setHoverPill({ name: 'Critical Load B (40 kW Rated)', metrics: `${voltages.loadBus.toFixed(0)}V AC · ${load2kW.toFixed(1)} kW`, trace: voltages.loadBus > 50 && breakers[ParallelBreakerId.Load2] ? `TRACE: ${modules.module1.inverter.status === ComponentStatus.NORMAL ? 'M1' : ''}${modules.module1.inverter.status === ComponentStatus.NORMAL && modules.module2.inverter.status === ComponentStatus.NORMAL ? ' + ' : ''}${modules.module2.inverter.status === ComponentStatus.NORMAL ? 'M2' : ''} → 800A Bus → CB-L2` : 'OFFLINE' })} onMouseLeave={() => setHoverPill(null)}>
                    <LoadSymbol x={840} y={275} label="CRITICAL-B" isEnergized={voltages.loadBus > 50 && breakers[ParallelBreakerId.Load2]} loadKW={load2kW} onClick={() => onComponentClick('load2')} />
                </g>

                {/* Legend (shifted right of BATT 2 & hint banner) */}
                <g transform="translate(415, 514)">
                    <text className="fill-slate-400 text-[10px] font-mono">415VAC IN (CYAN) | BYPASS (AMBER) | 225VDC (GOLD) | 110VAC OUT (GREEN)</text>
                </g>

                {/* Live Wire Telemetry Badges (📊 VALUES) */}
                {showValues && (
                    <g className="pointer-events-none font-mono font-bold text-[8.5px]">
                        <rect x="730" y="160" width="76" height="15" rx="3" fill="#020617" stroke="#22c55e" strokeWidth="1" />
                        <text x="768" y="170" textAnchor="middle" fill="#4ade80">{voltages.loadBus.toFixed(0)}V · {state.currents.totalOutput.toFixed(0)}A</text>
                        <rect x="168" y="160" width="48" height="14" rx="3" fill="#020617" stroke="#38bdf8" strokeWidth="1" />
                        <text x="192" y="170" textAnchor="middle" fill="#38bdf8">{voltages.utilityInput.toFixed(0)}V</text>
                    </g>
                )}

            </svg>
        </div>
    );
};
