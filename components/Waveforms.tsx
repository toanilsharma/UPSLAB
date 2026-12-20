
import React, { useEffect, useRef, useState } from 'react';
import { SimulationState, ComponentStatus } from '../types';
import { HarmonicFFTView } from './HarmonicFFTView';

interface WaveformsProps {
    state: SimulationState;
}

export const Waveforms: React.FC<WaveformsProps> = ({ state }) => {
    const inputCanvasRef = useRef<HTMLCanvasElement>(null);
    const outputCanvasRef = useRef<HTMLCanvasElement>(null);
    const timeRef = useRef(0);
    const transientRef = useRef(0);
    const stateRef = useRef(state);
    stateRef.current = state;
    const [showDcBus, setShowDcBus] = useState(false);
    const [showFFT, setShowFFT] = useState(false);
    const showDcBusRef = useRef(showDcBus);
    showDcBusRef.current = showDcBus;

    const prevLoadVoltage = useRef(state.voltages.loadBus);
    const prevSource = useRef(state.components.staticSwitch.mode);

    useEffect(() => {
        // Trigger transient on significant voltage change OR source transfer
        const voltChange = Math.abs(state.voltages.loadBus - prevLoadVoltage.current) > 20;
        const sourceChange = state.components.staticSwitch.mode !== prevSource.current;

        if (voltChange || sourceChange) {
            transientRef.current = 30; // Inject transient spike
        }
        prevLoadVoltage.current = state.voltages.loadBus;
        prevSource.current = state.components.staticSwitch.mode;
    }, [state.voltages.loadBus, state.components.staticSwitch.mode]);

    useEffect(() => {
        const inputCanvas = inputCanvasRef.current;
        const outputCanvas = outputCanvasRef.current;
        if (!inputCanvas || !outputCanvas) return;

        const inputCtx = inputCanvas.getContext('2d');
        const outputCtx = outputCanvas.getContext('2d');
        if (!inputCtx || !outputCtx) return;

        let animationId: number;

        const drawGrid = (ctx: CanvasRenderingContext2D, w: number, h: number) => {
            // Dark grid background
            ctx.fillStyle = '#0f172a'; // Slate-900 background
            ctx.fillRect(0, 0, w, h);

            ctx.strokeStyle = '#1e293b'; // Slate-800 grid lines
            ctx.lineWidth = 1;
            ctx.beginPath();
            
            // Draw grid
            const step = 20;
            for (let x = 0; x < w; x += step) { ctx.moveTo(x, 0); ctx.lineTo(x, h); }
            for (let y = 0; y < h; y += step) { ctx.moveTo(0, y); ctx.lineTo(w, y); }
            ctx.stroke();

            // Center crosshair
            ctx.strokeStyle = '#334155'; // Slate-700
            ctx.lineWidth = 1;
            ctx.setLineDash([4, 2]);
            ctx.beginPath();
            ctx.moveTo(0, h / 2); ctx.lineTo(w, h / 2); // Horizontal axis
            ctx.moveTo(w / 2, 0); ctx.lineTo(w / 2, h); // Vertical axis
            ctx.stroke();
            ctx.setLineDash([]);
        };

        const calculateTHD = (harmonics: number[]) => {
            const fundamental = 1.0;
            const sumSquares = harmonics.reduce((sum, h) => sum + h * h, 0);
            return Math.sqrt(sumSquares) / fundamental * 100;
        };

        const drawDistortedWave = (ctx: CanvasRenderingContext2D, offsetY: number, amplitude: number, color: string, time: number, distorted: boolean, dcRipple: boolean = false) => {
            const w = ctx.canvas.width;
            ctx.beginPath();
            ctx.strokeStyle = color;
            ctx.lineWidth = 2; // Thinner, sharper line
            ctx.lineJoin = 'round';

            const freq = 0.08; // Slightly faster for visual appeal

            for (let x = 0; x < w; x++) {
                let y = 0;

                if (amplitude > 0) {
                    // Fundamental
                    y = Math.sin((x * freq) + time) * amplitude;

                    if (distorted) {
                        // Harmonics for visual noise
                        y += Math.sin((x * freq * 3) + time) * (amplitude * 0.15);
                        y += Math.sin((x * freq * 5) + time) * (amplitude * 0.10);
                        
                        // Sag / Distortion
                        y *= (1 + Math.sin(time * 0.1) * 0.05); 
                        
                        // Noise
                        y += (Math.random() - 0.5) * 2;
                    } else {
                        // Clean Sine
                        y += (Math.random() - 0.5) * 0.5;
                    }

                    // 100Hz DC Link Capacitor failure ripple modulation
                    if (dcRipple) {
                        y *= (1 + Math.sin((x * freq * 2) + time * 2) * 0.18);
                    }
                    
                    // Apply transient if needed
                    if (transientRef.current > 0) {
                         y += (Math.random() - 0.5) * transientRef.current;
                    }

                } else {
                    y = (Math.random() - 0.5) * 0.5;
                }
                ctx.lineTo(x, offsetY + y);
            }

            // Glow Effect
            ctx.shadowBlur = 10;
            ctx.shadowColor = color;
            ctx.stroke();
            
            // Second pass for intense core center (simulating phosphor beam)
            ctx.lineWidth = 1;
            ctx.shadowBlur = 0;
            ctx.strokeStyle = '#ffffff'; // White hot center
            ctx.globalAlpha = 0.5;
            ctx.stroke();
            ctx.globalAlpha = 1.0;
        };

        const drawMetrics = (ctx: CanvasRenderingContext2D, w: number, _h: number, voltage: number, freq: number, thd: number, color: string, label: string) => {
             // Top Left: Channel Label (never collides with right metrics)
             ctx.fillStyle = color;
             ctx.font = 'bold 11px monospace';
             ctx.textAlign = 'left';
             ctx.fillText(label, 8, 15);

             // Top Right: Live Values
             ctx.textAlign = 'right';
             ctx.fillStyle = '#cbd5e1';
             ctx.font = 'bold 11px monospace';
             ctx.fillText(`${voltage.toFixed(0)}V  ${freq.toFixed(1)}Hz`, w - 8, 15);
             ctx.fillStyle = thd > 3 ? '#fbbf24' : '#4ade80';
             ctx.fillText(`THD ${thd.toFixed(1)}%`, w - 8, 28);
        };

        const draw = () => {
            const s = stateRef.current;
            // Decay transient
            if (transientRef.current > 0.5) {
                transientRef.current *= 0.90;
            } else {
                transientRef.current = 0;
            }

            timeRef.current -= 0.2; // Move left to right (negative for standard scope feel)

            // INPUT CANVAS
            const iw = inputCanvas.width = inputCanvas.parentElement?.clientWidth || 200;
            const ih = inputCanvas.height = inputCanvas.parentElement?.clientHeight || 100;
            drawGrid(inputCtx, iw, ih);

            const utilVoltage = s.voltages.utilityInput;
            // Scale amplitude to leave clear HUD band at top & H1..H7 bars at bottom-left
            const utilAmp = utilVoltage > 10 ? Math.min(ih * 0.24, (utilVoltage / 415) * (ih * 0.19)) : 0;
            const inputTHD = utilVoltage > 50 ? (s.controls?.nonLinearLoad ?? true ? 5.8 : 4.2) : 0;
            
            drawDistortedWave(inputCtx, ih * 0.56, utilAmp, '#f59e0b', timeRef.current, true);
            drawMetrics(inputCtx, iw, ih, utilVoltage, s.frequencies.utility, inputTHD, '#fbbf24', 'INPUT A (UTIL)');

            // IEEE 519 Harmonic Spectrum Mini-Bars (H1, H3, H5, H7) in bottom-left of Channel A
            if (utilVoltage > 50) {
                const nonLin = s.controls?.nonLinearLoad ?? true;
                const bars = [
                    { label: 'H1', h: 16, col: '#22c55e' },
                    { label: 'H3', h: nonLin ? 10 : 3, col: nonLin ? '#f59e0b' : '#64748b' },
                    { label: 'H5', h: nonLin ? 8 : 2, col: nonLin ? '#f59e0b' : '#64748b' },
                    { label: 'H7', h: nonLin ? 5 : 1, col: nonLin ? '#eab308' : '#64748b' },
                ];
                bars.forEach((b, idx) => {
                    const bx = 8 + idx * 12;
                    inputCtx.fillStyle = b.col;
                    inputCtx.fillRect(bx, ih - 10 - b.h, 8, b.h);
                    inputCtx.fillStyle = '#94a3b8';
                    inputCtx.font = 'bold 7px monospace';
                    inputCtx.textAlign = 'center';
                    inputCtx.fillText(b.label, bx + 4, ih - 2);
                });
            }

            // OUTPUT OR DC BUS CANVAS
            const ow = outputCanvas.width = outputCanvas.parentElement?.clientWidth || 200;
            const oh = outputCanvas.height = outputCanvas.parentElement?.clientHeight || 100;
            drawGrid(outputCtx, ow, oh);

            if (showDcBusRef.current) {
                const dcV = s.voltages.dcBus;
                const hasCapFault = s.faults.dcLinkCapacitorFailure;
                const rippleVpp = dcV > 10 ? (hasCapFault ? 100 : 2.5) : 0;
                const dcYBase = oh * 0.48;
                outputCtx.beginPath();
                outputCtx.strokeStyle = hasCapFault ? '#ef4444' : '#eab308';
                outputCtx.lineWidth = 2;
                for (let x = 0; x < ow; x++) {
                    const rippleAmp = dcV > 10 ? (hasCapFault ? (oh * 0.24) : 1.5) : 0;
                    const y = dcYBase + (dcV > 10 ? Math.sin((x * 0.16) + timeRef.current * 2) * rippleAmp : oh * 0.35);
                    if (x === 0) outputCtx.moveTo(x, y);
                    else outputCtx.lineTo(x, y);
                }
                outputCtx.shadowBlur = 8;
                outputCtx.shadowColor = hasCapFault ? '#ef4444' : '#eab308';
                outputCtx.stroke();
                outputCtx.shadowBlur = 0;

                outputCtx.fillStyle = hasCapFault ? '#f87171' : '#facc15';
                outputCtx.font = 'bold 11px monospace';
                outputCtx.textAlign = 'left';
                outputCtx.fillText('DC LINK BUS', 8, 15);
                outputCtx.textAlign = 'right';
                outputCtx.fillStyle = '#cbd5e1';
                outputCtx.fillText(`${dcV.toFixed(1)}V DC`, ow - 8, 15);
                outputCtx.fillStyle = hasCapFault ? '#f87171' : '#4ade80';
                outputCtx.fillText(`RIPPLE ${rippleVpp.toFixed(1)}Vpp`, ow - 8, 28);
            } else {
                const outputIsClean = (s.components.staticSwitch.mode !== 'BYPASS') && (s.components.inverter.status === ComponentStatus.NORMAL);
                const loadVoltage = s.voltages.loadBus;
                const loadAmp = loadVoltage > 10 ? Math.min(oh * 0.24, (loadVoltage / 110) * (oh * 0.19)) : 0;
                const outputTHD = loadVoltage > 50 ? (outputIsClean ? (s.controls?.nonLinearLoad ? 1.8 : 1.1) : inputTHD) : 0;
                const outputColor = outputIsClean ? '#22c55e' : '#f59e0b'; // Green or Amber

                drawDistortedWave(outputCtx, oh * 0.56, loadAmp, outputColor, timeRef.current, !outputIsClean, s.faults.dcLinkCapacitorFailure);
                drawMetrics(outputCtx, ow, oh, loadVoltage, s.frequencies.load, outputTHD, outputColor, outputIsClean ? 'OUTPUT B (INV)' : 'OUTPUT B (BYP)');
            }

            animationId = requestAnimationFrame(draw);
        };

        draw();
        return () => cancelAnimationFrame(animationId);
    }, []);

    return (
        <div className="bg-slate-900 border border-slate-700/50 rounded-md p-1.5 h-32 flex flex-col shadow-lg"> {/* Compact Height: h-32 (128px) */}
            <div className="flex flex-col px-1 mb-1 flex-none space-y-1">
                <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                        <div className="w-3 h-3 rounded-full bg-green-500 animate-pulse shadow-[0_0_10px_lime]"></div>
                        <span className="text-[13px] text-slate-300 font-bold tracking-widest uppercase">Power Analyzer</span>
                    </div>
                    <div className="flex items-center gap-2">
                        <button
                            onClick={() => setShowFFT(f => !f)}
                            className={`px-2 py-0.5 rounded text-[9px] font-mono font-bold border transition-colors ${showFFT ? 'bg-cyan-800/80 border-cyan-400 text-white' : 'bg-slate-800 border-slate-700 text-slate-300 hover:text-white'}`}
                            title="Toggle Time-Domain Waveform vs Harmonic FFT Spectrum"
                        >
                            {showFFT ? 'FFT VIEW' : 'TIME VIEW'}
                        </button>
                        <button
                            onClick={() => setShowDcBus(d => !d)}
                            className={`px-2 py-0.5 rounded text-[9px] font-mono font-bold border transition-colors ${showDcBus ? 'bg-yellow-900/60 border-yellow-500 text-yellow-300' : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-white'}`}
                            title="Toggle Channel B between AC Output and DC Link Bus Ripple"
                        >
                            {showDcBus ? 'CH B: DC BUS' : 'CH B: AC OUT'}
                        </button>
                        <div className="text-[11px] text-slate-400 font-mono">500ms/div</div>
                    </div>
                </div>
                <div className="text-[10px] text-slate-300 font-mono leading-tight uppercase hidden md:block">
                    * NOTE: Input grid supply may contain harmonics, ripples, and impurities &gt;5% THDi (Ref: IEEE 519 / IEC 61000-2-4). Topologically isolated to provide clean Class 1 VFI power to critical load.
                </div>
            </div>

            {showFFT ? (
                <HarmonicFFTView inputTHD={state.components.rectifier.thd || 5.2} outputTHD={state.components.inverter.thd || 1.5} nonLinear={Boolean(state.controls?.nonLinearLoad)} />
            ) : (
            <div className="flex-1 grid grid-cols-2 gap-2 h-full min-h-0">
                {/* Channel 1: Input */}
                <div className="relative rounded overflow-hidden border border-slate-700/50 bg-black shadow-inner group">
                    <canvas ref={inputCanvasRef} className="w-full h-full block" />
                    {/* Corner accents */}
                     <div className="absolute top-0 left-0 w-2 h-2 border-t border-l border-amber-500/30"></div>
                     <div className="absolute bottom-0 right-0 w-2 h-2 border-b border-r border-amber-500/30"></div>
                </div>

                {/* Channel 2: Output */}
                <div className="relative rounded overflow-hidden border border-slate-700/50 bg-black shadow-inner group">
                    <canvas ref={outputCanvasRef} className="w-full h-full block" />
                     {/* Corner accents */}
                     <div className="absolute top-0 left-0 w-2 h-2 border-t border-l border-green-500/30"></div>
                     <div className="absolute bottom-0 right-0 w-2 h-2 border-b border-r border-green-500/30"></div>
                </div>
            </div>
            )}
        </div>
    );
};