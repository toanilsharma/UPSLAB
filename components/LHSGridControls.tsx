import React, { useState } from 'react';
import { Zap } from 'lucide-react';

interface LHSGridControlsProps {
    mainsV: number;
    bypassV: number;
    onChangeMains: (v: number) => void;
    onChangeBypass: (v: number) => void;
}

export const LHSGridControls: React.FC<LHSGridControlsProps> = ({
    mainsV,
    bypassV,
    onChangeMains,
    onChangeBypass,
}) => {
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
    const bypOK = bypassV >= 374 && bypassV <= 456;
    const bypSec = (bypassV * (110 / 415)).toFixed(0);

    return (
        <div className="mt-2 bg-slate-950/90 border border-slate-700/80 rounded p-1.5 space-y-1.5 text-left">
            <div className="flex items-center justify-between border-b border-slate-800 pb-1">
                <span className="text-[8.5px] font-black uppercase tracking-wider text-cyan-300 flex items-center gap-0.5">
                    <Zap size={9} /> 415V Grid
                </span>
                <button
                    onClick={() => { onChangeMains(415); onChangeBypass(415); }}
                    className="text-[8px] font-bold px-1 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600"
                    title="Reset Mains & Bypass to 415V Nominal"
                >
                    415V
                </button>
            </div>

            {/* Mains 3-Phase */}
            <div>
                <div className="flex justify-between items-center text-[8.5px] font-bold">
                    <span className="text-slate-300">MAINS</span>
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
                    title="Adjust 3-Phase Mains Input (IEC 62040-3 ±15%: 353-477V)"
                />
            </div>

            {/* Bypass 3-Phase */}
            <div>
                <div className="flex justify-between items-center text-[8.5px] font-bold">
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
                    title="Adjust 3-Phase Bypass Input (±10%: 374-456V)"
                />
            </div>

            {/* Quick Sag / Dip Buttons */}
            <div className="grid grid-cols-2 gap-1 pt-0.5">
                <button
                    onClick={() => onChangeMains(340)}
                    className="text-[8px] py-0.5 rounded bg-slate-800 hover:bg-red-950 text-red-300 border border-slate-700 font-bold"
                    title="Drop Mains below -15% (340V) to test Battery Ride-Through"
                >
                    SAG 340V
                </button>
                <button
                    onClick={triggerDip}
                    disabled={dipActive}
                    className={`text-[8px] py-0.5 rounded border font-bold ${dipActive ? 'bg-amber-700 border-amber-400 text-white animate-pulse' : 'bg-cyan-950 hover:bg-cyan-900 border-cyan-600 text-cyan-200'}`}
                    title="Trigger 1.6s -30% Momentary Voltage Dip"
                >
                    {dipActive ? 'DIPPING' : '1.6s DIP'}
                </button>
            </div>
        </div>
    );
};
