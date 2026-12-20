import React from 'react';
import { Clock } from 'lucide-react';

interface BatteryRuntimeBadgeProps {
    chargeLevel: number;
    currentAmps: number;
    soh?: number;
    nominalAh?: number;
    fallbackAmps?: number;
}

export const BatteryRuntimeBadge: React.FC<BatteryRuntimeBadgeProps> = ({
    chargeLevel,
    currentAmps,
    soh = 100,
    nominalAh = 100,
    fallbackAmps = 45,
}) => {
    const isDischarging = currentAmps < -0.5;
    const drawAmps = Math.max(5, isDischarging ? Math.abs(currentAmps) : fallbackAmps);
    const peukertExp = 1.15;
    const nominalRate = nominalAh / 10;
    const effAh = nominalAh * Math.pow(nominalRate / drawAmps, peukertExp - 1) * (soh / 100);
    const remainingAh = effAh * (chargeLevel / 100);
    const runtimeMin = Math.max(0, (remainingAh / drawAmps) * 60);

    return (
        <div className={`p-2 rounded border font-mono text-[11px] flex items-center justify-between ${
            isDischarging
                ? runtimeMin < 10
                    ? 'bg-red-950/60 border-red-500/60 text-red-300'
                    : 'bg-amber-950/60 border-amber-500/60 text-amber-200'
                : 'bg-slate-900 border-slate-700 text-cyan-300'
        }`}>
            <span className="flex items-center gap-1.5 text-[10px] font-bold text-slate-300">
                <Clock size={12} className={isDischarging ? 'text-amber-400 animate-pulse' : 'text-cyan-400'} />
                {isDischarging ? 'AUTONOMY REMAINING' : 'EST. BACKUP RUNTIME'}
            </span>
            <span className="font-black">
                {runtimeMin.toFixed(1)} min <span className="text-[9px] text-slate-400 font-normal">(@{drawAmps.toFixed(0)}A)</span>
            </span>
        </div>
    );
};
