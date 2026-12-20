
import React, { useEffect, useRef, useState } from 'react';
import { ParallelSimulationState, ComponentStatus } from '../parallel_types';
import { HarmonicFFTView } from './HarmonicFFTView';

interface WaveformsProps {
    state: ParallelSimulationState;
}

export const ParallelWaveforms: React.FC<WaveformsProps> = ({ state }) => {
    const inputCanvasRef = useRef<HTMLCanvasElement>(null);
    const outputCanvasRef = useRef<HTMLCanvasElement>(null);
    const timeRef = useRef(0);
    const [showFFT, setShowFFT] = useState(false);
    const stateRef = useRef(state);
    stateRef.current = state;

    useEffect(() => {
        const inputCanvas = inputCanvasRef.current;
        const outputCanvas = outputCanvasRef.current;
        if (!inputCanvas || !outputCanvas) return;

        const inputCtx = inputCanvas.getContext('2d');
        const outputCtx = outputCanvas.getContext('2d');
        if (!inputCtx || !outputCtx) return;

        let animationId: number;

        const drawGrid = (ctx: CanvasRenderingContext2D, w: number, h: number) => {
            ctx.fillStyle = '#020617'; // Darker Slate-950
            ctx.fillRect(0, 0, w, h);

            ctx.strokeStyle = '#1e293b';
            ctx.lineWidth = 1;
            ctx.beginPath();
            
            const step = 20;
            for (let x = 0; x < w; x += step) { ctx.moveTo(x, 0); ctx.lineTo(x, h); }
            for (let y = 0; y < h; y += step) { ctx.moveTo(0, y); ctx.lineTo(w, y); }
            ctx.stroke();
            
             // Center crosshair
            ctx.strokeStyle = '#334155'; 
            ctx.lineWidth = 1;
            ctx.setLineDash([4, 2]);
            ctx.beginPath();
            ctx.moveTo(0, h / 2); ctx.lineTo(w, h / 2);
            ctx.moveTo(w / 2, 0); ctx.lineTo(w / 2, h);
            ctx.stroke();
            ctx.setLineDash([]);
        };

        const calculateTHD = (harmonics: number[]) => {
            const fundamental = 1.0;
            const sumSquares = harmonics.reduce((sum, h) => sum + h * h, 0);
            return Math.sqrt(sumSquares) / fundamental * 100;
        };

        const drawDistortedWave = (ctx: CanvasRenderingContext2D, offsetY: number, amplitude: number, color: string, time: number, distorted: boolean) => {
            const w = ctx.canvas.width;
            ctx.beginPath();
            ctx.strokeStyle = color;
            ctx.lineWidth = 2; 
            ctx.lineJoin = 'round';

            const freq = 0.08; 

            for (let x = 0; x < w; x++) {
                let y = 0;
                if (amplitude > 0) {
                    y = Math.sin((x * freq) + time) * amplitude;
                    if (distorted) {
                        y += Math.sin((x * freq * 3) + time) * (amplitude * 0.15);
                        y += Math.sin((x * freq * 5) + time) * (amplitude * 0.10);
                        y *= (1 + Math.sin(time * 0.1) * 0.05); 
                        y += (Math.random() - 0.5) * 2;
                    } else {
                        y += (Math.random() - 0.5) * 0.5;
                    }
                } else {
                    y = (Math.random() - 0.5) * 0.5;
                }
                ctx.lineTo(x, offsetY + y);
            }

            // Glow 
            ctx.shadowBlur = 10;
            ctx.shadowColor = color;
            ctx.stroke();
            
            // Core
            ctx.lineWidth = 1;
            ctx.shadowBlur = 0;
            ctx.strokeStyle = '#ffffff'; 
            ctx.globalAlpha = 0.5;
            ctx.stroke();
            ctx.globalAlpha = 1.0;
        };

        const drawMetrics = (ctx: CanvasRenderingContext2D, w: number, _h: number, voltage: number, freq: number, thd: number, color: string, label: string) => {
             // Top Left: Channel Label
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
            timeRef.current -= 0.2;

            // INPUT
            const iw = inputCanvas.width = inputCanvas.parentElement?.clientWidth || 200;
            const ih = inputCanvas.height = inputCanvas.parentElement?.clientHeight || 100;
            drawGrid(inputCtx, iw, ih);

            const utilVoltage = s.voltages.utilityInput;
            const utilAmp = utilVoltage > 10 ? Math.min(ih * 0.24, (utilVoltage / 415) * (ih * 0.19)) : 0;
            const inputTHD = utilVoltage > 50 ? (s.controls?.nonLinearLoad ?? true ? 5.6 : 4.1) : 0;
            
            drawDistortedWave(inputCtx, ih * 0.56, utilAmp, '#f59e0b', timeRef.current, true);
            drawMetrics(inputCtx, iw, ih, utilVoltage, s.frequencies.utility, inputTHD, '#fbbf24', 'INPUT A (UTIL)');

            // OUTPUT
            const ow = outputCanvas.width = outputCanvas.parentElement?.clientWidth || 200;
            const oh = outputCanvas.height = outputCanvas.parentElement?.clientHeight || 100;
            drawGrid(outputCtx, ow, oh);

            // Parallel Logic: Clean if either inverter is active AND not on bypass
            const m1OnBypass = s.modules.module1.staticSwitch.mode === 'BYPASS';
            const m2OnBypass = s.modules.module2.staticSwitch.mode === 'BYPASS';
            const anyOnBypass = m1OnBypass || m2OnBypass; // In parallel, if one is bypass, system is commonly bypass or segmented
            
            const m1Active = s.modules.module1.inverter.status === ComponentStatus.NORMAL;
            const m2Active = s.modules.module2.inverter.status === ComponentStatus.NORMAL;
            const anyInverterActive = m1Active || m2Active;

            const outputIsClean = anyInverterActive && !anyOnBypass;
            
            const loadVoltage = s.voltages.loadBus;
            const loadAmp = loadVoltage > 10 ? Math.min(oh * 0.24, (loadVoltage / 110) * (oh * 0.19)) : 0;
            const outputTHD = loadVoltage > 50 ? (outputIsClean ? 1.5 : inputTHD) : 0;
            const outputColor = outputIsClean ? '#22c55e' : '#f59e0b';

            drawDistortedWave(outputCtx, oh * 0.56, loadAmp, outputColor, timeRef.current, !outputIsClean);
            drawMetrics(outputCtx, ow, oh, loadVoltage, s.frequencies.load, outputTHD, outputColor, outputIsClean ? 'OUTPUT B (INV)' : 'OUTPUT B (BYP)');

            animationId = requestAnimationFrame(draw);
        };

        draw();
        return () => cancelAnimationFrame(animationId);
    }, []);

   return (
        <div className="bg-slate-900 border border-slate-700/50 rounded-md p-1.5 h-32 flex flex-col shadow-lg"> {/* Compact Height: h-32 (128px) */}
            <div className="flex flex-col px-2 mb-1 flex-none space-y-1 mt-1">
                <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                         <div className="w-3 h-3 rounded-full bg-green-500 animate-pulse shadow-[0_0_10px_lime]"></div>
                         <span className="text-[13px] text-slate-300 font-bold tracking-widest uppercase">System Power Analyzer</span>
                    </div>
                    <div className="flex items-center gap-2">
                        <button
                            onClick={() => setShowFFT(f => !f)}
                            className={`px-2 py-0.5 rounded text-[9px] font-mono font-bold border transition-colors ${showFFT ? 'bg-cyan-800/80 border-cyan-400 text-white' : 'bg-slate-800 border-slate-700 text-slate-300 hover:text-white'}`}
                        >
                            {showFFT ? 'FFT VIEW' : 'TIME VIEW'}
                        </button>
                        <div className="text-[11px] text-slate-400 font-mono">500ms/div</div>
                    </div>
                </div>
                <div className="text-[10px] text-slate-300 font-mono leading-tight uppercase hidden md:block">
                    * NOTE: Input grid supply may contain harmonics, ripples, and impurities &gt;5% THDi (Ref: IEEE 519 / IEC 61000-2-4). Topologically isolated to provide clean Class 1 VFI power to critical load.
                </div>
            </div>

            {showFFT ? (
                <HarmonicFFTView inputTHD={5.6} outputTHD={state.thd || 1.5} nonLinear={Boolean(state.controls?.nonLinearLoad)} />
            ) : (
            <div className="flex-1 grid grid-cols-2 gap-2 h-full min-h-0 px-1 pb-1">
                {/* Channel 1: Input */}
                <div className="relative rounded overflow-hidden border border-slate-700/50 bg-black shadow-inner group">
                    <canvas ref={inputCanvasRef} className="w-full h-full block" />
                     <div className="absolute top-0 left-0 w-2 h-2 border-t border-l border-amber-500/30"></div>
                     <div className="absolute bottom-0 right-0 w-2 h-2 border-b border-r border-amber-500/30"></div>
                </div>

                {/* Channel 2: Output */}
                <div className="relative rounded overflow-hidden border border-slate-700/50 bg-black shadow-inner group">
                    <canvas ref={outputCanvasRef} className="w-full h-full block" />
                     <div className="absolute top-0 left-0 w-2 h-2 border-t border-l border-green-500/30"></div>
                     <div className="absolute bottom-0 right-0 w-2 h-2 border-b border-r border-green-500/30"></div>
                </div>
            </div>
            )}
        </div>
    );
};
