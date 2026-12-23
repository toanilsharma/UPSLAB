import React, { useState } from 'react';
import { Zap, Activity, RotateCcw } from 'lucide-react';

interface LHSGridControlsProps {
    mainsV: number;
    mainsBV?: number;
    bypassV: number;
    freqHz?: number;
    mainsBFreqHz?: number;
    bypassFreqHz?: number;
    onChangeMains: (v: number) => void;
    onChangeMainsB?: (v: number) => void;
    onChangeBypass: (v: number) => void;
    onChangeFreq?: (f: number) => void;
    onChangeMainsBFreq?: (f: number) => void;
    onChangeBypassFreq?: (f: number) => void;
}

export const LHSGridControls: React.FC<LHSGridControlsProps> = ({
    mainsV,
    mainsBV,
    bypassV,
    freqHz = 50.0,
    mainsBFreqHz,
    bypassFreqHz = 50.0,
    onChangeMains,
    onChangeMainsB,
    onChangeBypass,
    onChangeFreq,
    onChangeMainsBFreq,
    onChangeBypassFreq,
}) => {
    const [tab, setTab] = useState<'VOLT' | 'FREQ'>('VOLT');
    const [dipActive, setDipActive] = useState(false);

    const triggerDip = () => {
        if (dipActive) return;
        const prev = mainsV;
        setDipActive(true);
        onChangeMains(Math.round(prev * 0.7)); // -30% momentary dip
        setTimeout(() => {
            onChangeMains(prev);
            setDipActive(false);
        }, 1600);
    };

    const mainsOK = mainsV >= 353 && mainsV <= 477;
    const mainsBOK = (mainsBV ?? 415) >= 353 && (mainsBV ?? 415) <= 477;
    const bypOK = bypassV >= 374 && bypassV <= 456;
    const bypSec = (bypassV * (110 / 415)).toFixed(0);

    const mainsFreqOK = freqHz >= 47.5 && freqHz <= 52.5;
    const mainsBFreqOK = (mainsBFreqHz ?? 50.0) >= 47.5 && (mainsBFreqHz ?? 50.0) <= 52.5;
    const bypFreqOK = bypassFreqHz >= 49.5 && bypassFreqHz <= 50.5;
    const anyVoltAlert = !mainsOK || !bypOK || (onChangeMainsB && !mainsBOK);
    const anyFreqAlert = !mainsFreqOK || !bypFreqOK || (onChangeMainsBFreq && !mainsBFreqOK);

    return (
        <div className="mt-1.5 bg-gradient-to-b from-slate-950 to-[#071022] border border-cyan-500/35 rounded-md p-1.5 space-y-1.5 text-left shadow-[0_0_12px_rgba(6,182,212,0.12)]">
            {/* Header + Segmented VOLT | FREQ Pill */}
            <div className="flex items-center justify-between gap-1 border-b border-slate-800/90 pb-1">
                <span className="text-[8px] font-black uppercase tracking-wider text-cyan-300 flex items-center gap-0.5 shrink-0">
                    {tab === 'VOLT' ? <Zap size={9} /> : <Activity size={9} />} GRID
                </span>
                <div className="flex items-center bg-slate-900 border border-slate-700 rounded p-0.5 text-[7.5px] font-black">
                    <button
                        onClick={() => setTab('VOLT')}
                        className={`px-1.5 py-0.5 rounded transition-colors ${
                            tab === 'VOLT'
                                ? 'bg-cyan-500 text-slate-950'
                                : anyVoltAlert
                                ? 'text-red-400 animate-pulse'
                                : 'text-slate-300 hover:text-white'
                        }`}
                    >
                        VOLT
                    </button>
                    <button
                        onClick={() => setTab('FREQ')}
                        className={`px-1.5 py-0.5 rounded transition-colors ${
                            tab === 'FREQ'
                                ? 'bg-emerald-400 text-slate-950'
                                : anyFreqAlert
                                ? 'text-amber-300 animate-pulse'
                                : 'text-slate-300 hover:text-white'
                        }`}
                    >
                        FREQ
                    </button>
                </div>
                <button
                    onClick={() => {
                        onChangeMains(415);
                        onChangeMainsB?.(415);
                        onChangeBypass(415);
                        onChangeFreq?.(50.0);
                        onChangeMainsBFreq?.(50.0);
                        onChangeBypassFreq?.(50.0);
                    }}
                    className="p-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600"
                    title="Reset All Grid Voltages (415V) & Frequencies (50.0Hz) to Nominal"
                >
                    <RotateCcw size={9} />
                </button>
            </div>

            {tab === 'VOLT' ? (
                <div className="space-y-1.5">
                    {/* Mains Voltage */}
                    <div>
                        <div className="flex justify-between items-center text-[8px] font-bold">
                            <span className="text-slate-300">{onChangeMainsB ? 'MAINS A' : 'MAINS'}</span>
                            <span className={`font-mono ${mainsOK ? 'text-cyan-300' : 'text-red-400 animate-pulse'}`}>
                                {mainsV}V {mainsV < 353 ? 'UV' : mainsV > 477 ? 'OV' : ''}
                            </span>
                        </div>
                        <input
                            type="range"
                            min={0}
                            max={500}
                            step={5}
                            value={mainsV}
                            onChange={(e) => onChangeMains(Number(e.target.value))}
                            className="w-full h-1.5 accent-cyan-400 cursor-pointer"
                            title="3-Phase Mains Input Voltage (IEC 62040-3 ±15%: 353-477V)"
                        />
                    </div>

                    {/* Independent Mains B (2N Dual Only) */}
                    {onChangeMainsB && mainsBV !== undefined && (
                        <div>
                            <div className="flex justify-between items-center text-[8px] font-bold">
                                <span className="text-slate-300">MAINS B</span>
                                <span className={`font-mono ${mainsBOK ? 'text-emerald-300' : 'text-red-400 animate-pulse'}`}>
                                    {mainsBV}V {mainsBV < 353 ? 'UV' : mainsBV > 477 ? 'OV' : ''}
                                </span>
                            </div>
                            <input
                                type="range"
                                min={0}
                                max={500}
                                step={5}
                                value={mainsBV}
                                onChange={(e) => onChangeMainsB(Number(e.target.value))}
                                className="w-full h-1.5 accent-emerald-400 cursor-pointer"
                                title="Train-B Mains Input Voltage (±15%: 353-477V)"
                            />
                        </div>
                    )}

                    {/* Bypass Voltage */}
                    <div>
                        <div className="flex justify-between items-center text-[8px] font-bold">
                            <span className="text-slate-300">BYP→{bypSec}V</span>
                            <span className={`font-mono ${bypOK ? 'text-amber-300' : 'text-red-400 animate-pulse'}`}>
                                {bypassV}V {bypOK ? '' : 'OOT'}
                            </span>
                        </div>
                        <input
                            type="range"
                            min={0}
                            max={500}
                            step={5}
                            value={bypassV}
                            onChange={(e) => onChangeBypass(Number(e.target.value))}
                            className="w-full h-1.5 accent-amber-400 cursor-pointer"
                            title="3-Phase Bypass Input Voltage (±10%: 374-456V)"
                        />
                    </div>

                    {/* Quick Voltage Drills */}
                    <div className="grid grid-cols-2 gap-1 pt-0.5">
                        <button
                            onClick={() => onChangeMains(mainsOK ? 340 : 415)}
                            className={`text-[7.5px] py-0.5 rounded border font-bold ${!mainsOK ? 'bg-red-900 border-red-400 text-white' : 'bg-slate-800 hover:bg-red-950 text-red-300 border-slate-700'}`}
                            title="Toggle Mains Undervoltage Sag (340V < -15%)"
                        >
                            {!mainsOK ? '415V OK' : 'SAG 340V'}
                        </button>
                        <button
                            onClick={triggerDip}
                            disabled={dipActive}
                            className={`text-[7.5px] py-0.5 rounded border font-bold ${dipActive ? 'bg-amber-700 border-amber-400 text-white animate-pulse' : 'bg-cyan-950 hover:bg-cyan-900 border-cyan-600 text-cyan-200'}`}
                            title="1.6s -30% Momentary Voltage Dip"
                        >
                            {dipActive ? 'DIPPING' : '1.6s DIP'}
                        </button>
                    </div>
                </div>
            ) : (
                <div className="space-y-1.5">
                    {/* Mains Frequency */}
                    <div>
                        <div className="flex justify-between items-center text-[8px] font-bold">
                            <span className="text-slate-300">{onChangeMainsBFreq ? 'MAINS A' : 'MAINS'} Hz</span>
                            <span className={`font-mono ${mainsFreqOK ? 'text-cyan-300' : 'text-red-400 animate-pulse'}`}>
                                {freqHz.toFixed(1)}Hz {mainsFreqOK ? '' : 'RECT'}
                            </span>
                        </div>
                        <input
                            type="range"
                            min={46.0}
                            max={54.0}
                            step={0.1}
                            value={freqHz}
                            onChange={(e) => onChangeFreq?.(Number(e.target.value))}
                            className="w-full h-1.5 accent-cyan-400 cursor-pointer"
                            title="Mains Rectifier Frequency (IEC 62040-3 ±5%: 47.5-52.5Hz)"
                        />
                    </div>

                    {/* Mains B Frequency (2N Dual Only) */}
                    {onChangeMainsBFreq && mainsBFreqHz !== undefined && (
                        <div>
                            <div className="flex justify-between items-center text-[8px] font-bold">
                                <span className="text-slate-300">MAINS B Hz</span>
                                <span className={`font-mono ${mainsBFreqOK ? 'text-emerald-300' : 'text-red-400 animate-pulse'}`}>
                                    {mainsBFreqHz.toFixed(1)}Hz {mainsBFreqOK ? '' : 'RECT'}
                                </span>
                            </div>
                            <input
                                type="range"
                                min={46.0}
                                max={54.0}
                                step={0.1}
                                value={mainsBFreqHz}
                                onChange={(e) => onChangeMainsBFreq(Number(e.target.value))}
                                className="w-full h-1.5 accent-emerald-400 cursor-pointer"
                                title="Train-B Mains Frequency (±5%: 47.5-52.5Hz)"
                            />
                        </div>
                    )}

                    {/* Independent Bypass Frequency */}
                    <div>
                        <div className="flex justify-between items-center text-[8px] font-bold">
                            <span className="text-slate-300">BYPASS Hz</span>
                            <span className={`font-mono ${bypFreqOK ? 'text-amber-300' : 'text-red-400 animate-pulse'}`}>
                                {bypassFreqHz.toFixed(1)}Hz {bypFreqOK ? 'PLL' : 'XTAL'}
                            </span>
                        </div>
                        <input
                            type="range"
                            min={46.0}
                            max={54.0}
                            step={0.1}
                            value={bypassFreqHz}
                            onChange={(e) => onChangeBypassFreq?.(Number(e.target.value))}
                            className="w-full h-1.5 accent-amber-400 cursor-pointer"
                            title="Bypass Frequency (±1%: 49.5-50.5Hz; outside triggers 50.0Hz Crystal Lock)"
                        />
                    </div>

                    {/* Quick Frequency Drills */}
                    <div className="grid grid-cols-2 gap-1 pt-0.5">
                        <button
                            onClick={() => onChangeBypassFreq?.(bypFreqOK ? 48.5 : 50.0)}
                            className={`text-[7.5px] py-0.5 rounded border font-bold ${!bypFreqOK ? 'bg-amber-700 border-amber-400 text-white' : 'bg-slate-800 hover:bg-amber-950 text-amber-300 border-slate-700'}`}
                            title="Set Bypass to 48.5Hz (Triggers Internal 50.00Hz Crystal Lock)"
                        >
                            {!bypFreqOK ? 'BYP 50Hz' : 'BYP 48.5'}
                        </button>
                        <button
                            onClick={() => onChangeFreq?.(mainsFreqOK ? 46.8 : 50.0)}
                            className={`text-[7.5px] py-0.5 rounded border font-bold ${!mainsFreqOK ? 'bg-red-800 border-red-400 text-white' : 'bg-slate-800 hover:bg-red-950 text-red-300 border-slate-700'}`}
                            title="Set Mains to 46.8Hz (Trips Rectifier → Battery Mode)"
                        >
                            {!mainsFreqOK ? 'MAIN 50Hz' : 'MAIN 46.8'}
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
};
