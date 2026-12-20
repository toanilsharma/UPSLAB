import React, { useState } from 'react';
import { Zap } from 'lucide-react';

interface VoltageControlCardProps {
    mainsV: number;
    bypassV: number;
    onChangeMains: (v: number) => void;
    onChangeBypass: (v: number) => void;
}

export const VoltageControlCard: React.FC<VoltageControlCardProps> = ({
    mainsV,
    bypassV,
    onChangeMains,
    onChangeBypass,
}) => {
    const [dipActive, setDipActive] = useState(false);

    const triggerMomentaryDip = () => {
        if (dipActive) return;
        const prev = mainsV;
        setDipActive(true);
        onChangeMains(Math.round(prev * 0.7)); // -30% momentary voltage dip
        setTimeout(() => {
            onChangeMains(prev);
            setDipActive(false);
        }, 1600);
    };

    const mainsInTol = mainsV >= 353 && mainsV <= 477;
    const bypInTol = bypassV >= 374 && bypassV <= 456;
    const bypSecV = (bypassV * (110 / 415)).toFixed(1);

    return (
        <div className="bg-slate-950/90 border border-slate-700/80 rounded-lg p-2.5 space-y-2.5">
            <div className="flex items-center justify-between border-b border-slate-800 pb-1">
                <span className="text-[10px] font-black uppercase tracking-wider text-cyan-300 flex items-center gap-1">
                    <Zap size={11} /> 415V Source &amp; Dip Lab
                </span>
                <button
                    onClick={() => { onChangeMains(415); onChangeBypass(415); }}
                    className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600"
                >
                    415V NOM
                </button>
            </div>

            {/* Mains Input (Utility-A) */}
            <div>
                <div className="flex justify-between items-center text-[10px] font-bold mb-1">
                    <span className="text-slate-200">MAINS 3Φ (RECT ±15%)</span>
                    <span className={mainsInTol ? 'text-cyan-300 font-mono' : 'text-red-400 font-mono animate-pulse'}>
                        {mainsV}V {mainsV < 353 ? '(UV TRIP)' : mainsV > 477 ? '(OV TRIP)' : 'OK'}
                    </span>
                </div>
                <input
                    type="range"
                    min={0}
                    max={500}
                    step={5}
                    value={mainsV}
                    onChange={(e) => onChangeMains(Number(e.target.value))}
                    className="w-full accent-cyan-400"
                />
                <div className="grid grid-cols-4 gap-1 mt-1">
                    <button onClick={() => onChangeMains(353)} className="text-[8.5px] py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 font-bold">-15%</button>
                    <button onClick={() => onChangeMains(310)} className="text-[8.5px] py-0.5 rounded bg-slate-800 hover:bg-red-950 text-red-300 border border-slate-700 font-bold">-25% DIP</button>
                    <button onClick={() => onChangeMains(485)} className="text-[8.5px] py-0.5 rounded bg-slate-800 hover:bg-red-950 text-red-300 border border-slate-700 font-bold">+17% OV</button>
                    <button
                        onClick={triggerMomentaryDip}
                        disabled={dipActive}
                        className={`text-[8.5px] py-0.5 rounded border font-bold ${dipActive ? 'bg-amber-700 border-amber-400 text-white animate-pulse' : 'bg-cyan-950 hover:bg-cyan-900 border-cyan-600 text-cyan-200'}`}
                    >
                        {dipActive ? 'DIPPING' : '1.6s DIP'}
                    </button>
                </div>
            </div>

            {/* Bypass Input (Utility-B -> 415/110V Step-Down XFMR) */}
            <div>
                <div className="flex justify-between items-center text-[10px] font-bold mb-1">
                    <span className="text-slate-200">BYPASS 3Φ (±10% → {bypSecV}V)</span>
                    <span className={bypInTol ? 'text-amber-300 font-mono' : 'text-red-400 font-mono animate-pulse'}>
                        {bypassV}V {bypInTol ? 'OK' : 'OOT'}
                    </span>
                </div>
                <input
                    type="range"
                    min={0}
                    max={500}
                    step={5}
                    value={bypassV}
                    onChange={(e) => onChangeBypass(Number(e.target.value))}
                    className="w-full accent-amber-400"
                />
                <div className="grid grid-cols-3 gap-1 mt-1">
                    <button onClick={() => onChangeBypass(365)} className="text-[8.5px] py-0.5 rounded bg-slate-800 hover:bg-red-950 text-red-300 border border-slate-700 font-bold">-12% SAG</button>
                    <button onClick={() => onChangeBypass(415)} className="text-[8.5px] py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-slate-700 font-bold">415V</button>
                    <button onClick={() => onChangeBypass(465)} className="text-[8.5px] py-0.5 rounded bg-slate-800 hover:bg-red-950 text-red-300 border border-slate-700 font-bold">+12% SURGE</button>
                </div>
            </div>
        </div>
    );
};
