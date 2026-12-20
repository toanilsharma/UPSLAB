import React from 'react';

interface BatteryDischargeCurveProps {
    chargeLevel: number;
    currentAmps: number;
    tempC: number;
    soh?: number;
}

export const BatteryDischargeCurve: React.FC<BatteryDischargeCurveProps> = ({
    chargeLevel,
    currentAmps,
    tempC,
    soh = 98,
}) => {
    const dischargeAmps = currentAmps < -0.5 ? Math.abs(currentAmps) : 50;
    const peukertCap = 100 * Math.pow(10 / Math.max(5, dischargeAmps), 0.15) * (1 + 0.006 * (tempC - 25)) * (soh / 100);
    const estMinutes = Math.round(((peukertCap * (chargeLevel / 100)) / Math.max(1, dischargeAmps)) * 60);

    // Build VRLA discharge curve (212V -> 155V LVD knee)
    const pts: string[] = [];
    for (let i = 0; i <= 20; i++) {
        const frac = i / 20;
        const x = 14 + frac * 196;
        const v = 212 - 32 * frac - (frac > 0.8 ? (frac - 0.8) * 125 : 0);
        const y = 62 - ((v - 150) / 70) * 52;
        pts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
    }
    const curFrac = 1 - Math.min(1, Math.max(0, chargeLevel / 100));
    const curX = 14 + curFrac * 196;
    const curV = 212 - 32 * curFrac - (curFrac > 0.8 ? (curFrac - 0.8) * 125 : 0);
    const curY = 62 - ((curV - 150) / 70) * 52;

    return (
        <div className="bg-slate-950 border border-slate-800 rounded p-2 mt-2">
            <div className="flex justify-between items-center text-[9px] font-mono mb-1">
                <span className="text-cyan-300 font-bold uppercase">Peukert Discharge Curve</span>
                <span className={currentAmps < -0.5 ? 'text-amber-300 font-black' : 'text-emerald-300 font-bold'}>
                    ETR ~{estMinutes} min (@{dischargeAmps.toFixed(0)}A)
                </span>
            </div>
            <svg viewBox="0 0 220 72" className="w-full h-16">
                <line x1="14" y1="58" x2="210" y2="58" stroke="#ef4444" strokeWidth="0.8" strokeDasharray="3 3" />
                <text x="16" y="55" className="fill-red-400 text-[6px] font-mono">155V LVD</text>
                <path d={pts.join(' ')} fill="none" stroke="#eab308" strokeWidth="1.8" />
                <circle cx={curX} cy={curY} r="3.5" fill="#22d3ee" stroke="#0f172a" strokeWidth="1" />
            </svg>
        </div>
    );
};
