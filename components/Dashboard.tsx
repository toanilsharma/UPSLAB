import React from 'react';
import { Activity, Zap, BarChart3, Shield } from 'lucide-react';

const MetricCard = ({ label, value, icon, subValue, color = "text-cyan-300", compact = false }: any) => (
    <div className={`flex flex-col bg-slate-950/70 border border-slate-700/80 rounded ${compact ? 'px-2 py-1 w-full' : 'px-2 py-1 min-w-[92px]'}`}>
        <div className="flex items-center gap-1 mb-0.5">
            <span className="text-cyan-300/80">{icon}</span>
            <span className="text-[9px] text-slate-200 font-bold uppercase tracking-wider truncate">{label}</span>
        </div>
        <div className={`text-xs font-mono font-black ${color} leading-tight`}>{value}</div>
        <div className="text-[9px] text-slate-300 font-medium truncate">{subValue}</div>
    </div>
);

const DigitalMeter = ({ label, value, unit, min, max, alertLow, alertHigh, compact = false }: any) => {
    let statusColor = 'text-cyan-300';
    let borderColor = 'border-cyan-500/40';
    let bgGlow = 'shadow-[0_0_10px_rgba(34,211,238,0.12)]';

    if (value < alertLow || value > alertHigh) {
        statusColor = 'text-red-400 animate-pulse';
        borderColor = 'border-red-500';
        bgGlow = 'shadow-[0_0_15px_rgba(239,68,68,0.4)]';
    } else if (value > max * 0.9) {
        statusColor = 'text-amber-300';
        borderColor = 'border-amber-500';
    }

    const pct = Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100));

    return (
        <div className={`flex flex-col bg-slate-950 border ${borderColor} ${bgGlow} rounded ${compact ? 'px-2 py-1.5 w-full' : 'px-2 py-1.5 min-w-[78px]'} relative overflow-hidden transition-all duration-300`}>
            <div className="text-[9px] text-slate-100 font-bold tracking-wider uppercase mb-0.5 whitespace-nowrap truncate">{label}</div>

            <div className="flex items-baseline gap-0.5 z-10">
                <span className={`${compact ? 'text-base' : 'text-lg'} font-mono font-black ${statusColor} leading-none`}>
                    {value.toFixed(0)}
                </span>
                <span className="text-[10px] text-slate-300 font-bold">{unit}</span>
            </div>

            {/* Progress Bar Background */}
            <div className="absolute bottom-0 left-0 w-full h-1 bg-slate-800">
                <div
                    className={`h-full transition-all duration-500 ${value < alertLow || value > alertHigh ? 'bg-red-500' : 'bg-cyan-400'}`}
                    style={{ width: `${pct}%` }}
                />
            </div>
        </div>
    );
}

export const Dashboard = ({ state, vertical = false, faultSlot }: { state: any; vertical?: boolean; faultSlot?: React.ReactNode }) => {
    // Determine System Status Text
    let sysStatus = "SYSTEM NORMAL";
    let sysColor = "text-green-400";

    if (state.alarms.length > 0) {
        // Show the highest priority alarm (Last added usually, or specific check)
        // Prioritize "CRITICAL" alarms
        const critAlarm = state.alarms.find((a: string) => a.includes('CRITICAL'));
        sysStatus = critAlarm || state.alarms[0]; // Show specific alarm text
        sysColor = "text-red-500 animate-pulse";
    } else if (state.components.staticSwitch.mode === 'BYPASS') {
        sysStatus = "ON BYPASS";
        sysColor = "text-amber-400";
    } else if (state.components.rectifier.voltageOut < 150 && state.battery.chargeLevel > 0 && state.currents.output > 0) {
        sysStatus = "BATTERY DISCHARGE";
        sysColor = "text-orange-500";
    }

    if (vertical) {
        return (
            <div className="dashboard flex flex-col gap-1 p-1.5 bg-slate-900/95 h-full w-full overflow-y-auto scrollbar-none">
                <DigitalMeter label="Mains" value={state.voltages.utilityInput} unit="V" min={0} max={500} alertLow={400} alertHigh={440} compact />
                <DigitalMeter label="DC Bus" value={state.voltages.dcBus} unit="V" min={0} max={300} alertLow={155} alertHigh={250} compact />
                <DigitalMeter label="Output" value={state.voltages.loadBus} unit="V" min={0} max={150} alertLow={99} alertHigh={121} compact />
                <DigitalMeter label="Battery" value={state.battery.chargeLevel} unit="%" min={0} max={100} alertLow={20} alertHigh={110} compact />

                {faultSlot && <div className="my-auto py-1">{faultSlot}</div>}

                <div className="flex flex-col bg-slate-950/80 border border-slate-700/80 rounded px-1.5 py-1">
                    <div className="flex justify-between items-center text-[8px] font-bold text-slate-200 uppercase">
                        <span>THD</span>
                        <span className={`font-mono font-black ${state.components.inverter.thd < 5 ? 'text-green-400' : 'text-amber-400'}`}>
                            {(state.components.inverter.thd || 0).toFixed(1)}%
                        </span>
                    </div>
                    <div className="flex justify-between items-center text-[8px] font-bold text-slate-200 uppercase mt-0.5">
                        <span>kVA</span>
                        <span className="font-mono font-black text-cyan-300">
                            {(state.components.inverter.kva || 0).toFixed(1)}
                        </span>
                    </div>
                    <div className="flex justify-between items-center text-[8px] font-bold text-slate-200 uppercase mt-0.5">
                        <span>LOAD</span>
                        <span className="font-mono font-black text-white">
                            {(((state.currents.output * state.voltages.loadBus * Math.sqrt(3)) / 1000) * (state.components.inverter.pf || 0.9)).toFixed(1)}kW
                        </span>
                    </div>
                    {state.currents.battery < -0.5 && (
                        <div className="text-[8px] text-amber-300 font-mono font-bold mt-0.5 text-center border-t border-slate-800 pt-0.5">
                            ETR {Math.round(((state.battery.effectiveCapacityAh * (state.battery.chargeLevel / 100)) / Math.abs(state.currents.battery)) * 60)}m
                        </div>
                    )}
                </div>

                <div className="flex flex-col bg-slate-950/80 border border-slate-700/80 rounded px-1.5 py-1 text-center">
                    <div className={`text-[8.5px] font-black tracking-tight uppercase ${sysColor} leading-tight truncate`} title={sysStatus}>
                        {sysStatus}
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="dashboard flex items-center justify-between gap-2 px-3 py-1 bg-slate-900 h-full w-full">
            <DigitalMeter
                label="Mains Input"
                value={state.voltages.utilityInput}
                unit="V"
                min={0} max={500}
                alertLow={400} alertHigh={440}
            />
            <DigitalMeter
                label="DC Link"
                value={state.voltages.dcBus}
                unit="V"
                min={0} max={300}
                alertLow={155} alertHigh={250}
            />
            <DigitalMeter
                label="Output"
                value={state.voltages.loadBus}
                unit="V"
                min={0} max={150}
                alertLow={99} alertHigh={121}
            />
            <DigitalMeter
                label="Battery"
                value={state.battery.chargeLevel}
                unit="%"
                min={0} max={100}
                alertLow={20} alertHigh={110}
            />

            <div className="h-8 w-px bg-slate-700 mx-0.5"></div>

            <MetricCard label="System THD" value={`${(state.components.inverter.thd || 0).toFixed(1)}%`} icon={<BarChart3 size={12} />} subValue={state.components.inverter.thd < 3 ? "Clean" : "Harmonics"} color={state.components.inverter.thd < 5 ? "text-green-400" : "text-amber-400"} />
            <MetricCard label="Apparent" value={`${(state.components.inverter.kva || 0).toFixed(1)} kVA`} icon={<Zap size={12} />} subValue={`PF: ${(state.components.inverter.pf || 0.90).toFixed(2)}`} />

            <div className="h-8 w-px bg-slate-700 mx-0.5"></div>

            <div className="flex flex-col justify-center min-w-[105px]">
                <div className="text-[9px] text-slate-500 font-bold uppercase tracking-wider mb-0.5">Status</div>
                <div className={`text-[11px] font-black tracking-tighter uppercase ${sysColor} truncate`}>{sysStatus}</div>
                <div className="text-[11px] text-slate-400 font-mono mt-1">
                    LOAD: <span className="text-white">{((state.currents.output * state.voltages.loadBus * Math.sqrt(3)) / 1000).toFixed(1)} kW</span>
                    {state.currents.battery < -0.5 && (
                        <span className="ml-2 text-amber-400 font-bold">
                            · ETR {Math.round(((state.battery.effectiveCapacityAh * (state.battery.chargeLevel / 100)) / Math.abs(state.currents.battery)) * 60)}m
                        </span>
                    )}
                </div>
            </div>
        </div>
    );
};
