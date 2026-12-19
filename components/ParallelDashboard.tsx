
import React from 'react';
import { ParallelSimulationState } from '../parallel_types';
import { motion } from 'framer-motion';
import { Activity, Zap, BarChart3, Shield, Thermometer } from 'lucide-react';

// Enhanced Metric Card for Phase 1
const MetricCard = ({ label, value, icon, subValue, color = "text-cyan-300", compact = false }: any) => (
    <div className={`flex flex-col bg-slate-950/70 border border-slate-700/80 rounded ${compact ? 'px-2 py-1 w-full' : 'px-1.5 py-0.5 min-w-[74px]'}`}>
        <div className="flex items-center gap-1 mb-0.5">
            <span className="text-cyan-300/80">{icon}</span>
            <span className="text-[8px] text-slate-200 font-bold uppercase tracking-wider truncate">{label}</span>
        </div>
        <div className={`text-[11px] font-mono font-black ${color} whitespace-nowrap`}>{value}</div>
        <div className="text-[8px] text-slate-300 font-medium whitespace-nowrap">{subValue}</div>
    </div>
);

// Digital Gauge Component (Unified Style)
const DigitalMeter = ({ label, value, unit, min, max, alertLow, alertHigh, small = false, compact = false }: any) => {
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
        <div className={`flex flex-col bg-slate-950 border ${borderColor} ${bgGlow} rounded px-2 py-1 ${compact ? 'w-full' : small ? 'min-w-[68px]' : 'min-w-[78px]'} relative overflow-hidden transition-all duration-300`}>
            <div className="text-[9px] text-slate-100 font-bold tracking-wider uppercase mb-0.5 truncate">{label}</div>

            <div className="flex items-baseline gap-0.5 z-10">
                <span className={`${small ? 'text-base' : 'text-lg'} font-mono font-black ${statusColor} leading-none`}>
                    {value.toFixed(0)}
                </span>
                <span className="text-[10px] text-slate-300 font-bold">{unit}</span>
            </div>

            {/* Progress Bar Background */}
            <div className="absolute bottom-0 left-0 w-full h-1 bg-slate-800">
                <motion.div
                    className={`h-full ${value < alertLow || value > alertHigh ? 'bg-red-500' : 'bg-cyan-400'}`}
                    animate={{ width: `${pct}%` }}
                    transition={{ type: "spring", stiffness: 50 }}
                />
            </div>
        </div>
    );
};

// Module Status Block
const ModuleStatus = ({ id, rectifier, inverter }: { id: string, rectifier: string, inverter: string }) => {
    const isReady = rectifier === 'NORMAL' && inverter === 'NORMAL';
    return (
        <div className={`flex flex-col items-center justify-center p-1.5 rounded border ${isReady ? 'bg-green-900/20 border-green-500/40' : 'bg-slate-800 border-slate-700'}`}>
            <div className="text-[10px] font-bold text-slate-100 mb-1">{id}</div>
            <div className="flex gap-1">
                <div className={`w-2 h-2 rounded-full ${rectifier === 'NORMAL' ? 'bg-green-500 shadow-[0_0_5px_lime]' : 'bg-slate-600'}`} title="Rectifier"></div>
                <div className={`w-2 h-2 rounded-full ${inverter === 'NORMAL' ? 'bg-green-500 shadow-[0_0_5px_lime]' : 'bg-slate-600'}`} title="Inverter"></div>
            </div>
        </div>
    );
}

export const ParallelDashboard = ({ state, vertical = false, faultSlot }: { state: ParallelSimulationState; vertical?: boolean; faultSlot?: React.ReactNode }) => {
    // Determine overall system load percentage based on 50kW capacity per module (100kW total) 
    // Simplified: assuming totalOutput A is approx X kW.
    const loadPct = (state.currents.totalOutput / 400) * 100; 

    // Calculate Load Share Imbalance
    const i1 = state.modules.module1.inverter.loadPct;
    const i2 = state.modules.module2.inverter.loadPct;
    const totalLoadPct = i1 + i2 || 1;
    const share1 = (i1 / totalLoadPct) * 100;
    
    // Determine System Status Text
    let sysStatus = "SYSTEM NORMAL";
    let sysColor = "text-green-400";

    if (state.alarms.length > 0) {
        sysStatus = state.alarms[0].substring(0, 18); // Show first alarm
        sysColor = "text-red-500 animate-pulse";
    } else if (state.systemMode !== 'ONLINE_PARALLEL') {
        sysStatus = state.systemMode.replace(/_/g, ' ');
        sysColor = "text-amber-400";
    }

    if (vertical) {
        return (
            <div className="dashboard flex flex-col gap-1 p-1.5 bg-slate-900/95 h-full w-full overflow-y-auto scrollbar-none">
                <DigitalMeter label="Mains" value={state.voltages.utilityInput} unit="V" min={0} max={500} alertLow={400} alertHigh={440} small compact />
                <DigitalMeter label="Bus" value={state.voltages.loadBus} unit="V" min={0} max={150} alertLow={99} alertHigh={121} small compact />
                <DigitalMeter label="Load" value={state.currents.totalOutput} unit="A" min={0} max={800} alertLow={-1} alertHigh={700} small compact />

                {faultSlot && <div className="my-auto py-1">{faultSlot}</div>}

                {/* Compact M1 / M2 Share */}
                <div className="flex flex-col bg-slate-950/80 border border-slate-700/80 rounded px-1.5 py-1">
                    <div className="flex justify-between text-[8px] font-mono text-slate-200 mb-0.5">
                        <span>M1 {share1.toFixed(0)}%</span>
                        <span>M2 {(100-share1).toFixed(0)}%</span>
                    </div>
                    <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden relative border border-white/10">
                        <div className="absolute left-1/2 top-0 h-full w-px bg-white/30 -translate-x-1/2 z-10"></div>
                        <motion.div
                            className={`h-full ${Math.abs(share1 - 50) > 10 ? 'bg-amber-500' : 'bg-blue-500'}`}
                            animate={{ width: `${share1}%` }}
                        />
                    </div>
                </div>

                <div className="flex flex-col bg-slate-950/80 border border-slate-700/80 rounded px-1.5 py-1">
                    <div className="flex justify-between items-center text-[8px] font-bold text-slate-200 uppercase">
                        <span>kW</span>
                        <span className="font-mono font-black text-white">{state.loadKW.toFixed(0)}</span>
                    </div>
                    <div className="flex justify-between items-center text-[8px] font-bold text-slate-200 uppercase mt-0.5">
                        <span>kVA</span>
                        <span className="font-mono font-black text-cyan-300">{(state.kva || 0).toFixed(0)}</span>
                    </div>
                    <div className="flex justify-between items-center text-[8px] font-bold text-slate-200 uppercase mt-0.5">
                        <span>THD</span>
                        <span className={`font-mono font-black ${state.thd < 5 ? 'text-green-400' : 'text-orange-400'}`}>{(state.thd || 0).toFixed(1)}%</span>
                    </div>
                </div>

                <div className="flex flex-col bg-slate-950/80 border border-slate-700/80 rounded px-1.5 py-1 text-center">
                    <div className={`text-[8px] font-black uppercase ${state.redundancyOK ? 'text-green-400' : 'text-red-400'}`}>
                        {state.redundancyOK ? 'N+1 OK' : 'NO N+1'}
                    </div>
                    <div className={`text-[8px] font-bold uppercase ${sysColor} truncate`} title={sysStatus}>
                        {sysStatus}
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="dashboard flex items-center justify-between gap-2 px-3 py-1 bg-slate-900 h-full w-full">
             {/* Key Metrics */}
            <DigitalMeter
                label="Mains"
                value={state.voltages.utilityInput}
                unit="V"
                min={0} max={500}
                alertLow={400} alertHigh={440}
                small
            />
             <DigitalMeter
                label="Total Load"
                value={state.currents.totalOutput}
                unit="A"
                min={0} max={800}
                alertLow={-1} alertHigh={700}
                small
            />
             <DigitalMeter
                label="Bus"
                value={state.voltages.loadBus}
                unit="V"
                min={0} max={150}
                alertLow={99} alertHigh={121}
                small
            />

            <div className="h-10 w-px bg-slate-700 mx-1"></div>

             {/* Module Status & Share */}
             <div className="flex gap-1.5 items-center">
                 <ModuleStatus id="M1" rectifier={state.modules.module1.rectifier.status} inverter={state.modules.module1.inverter.status} />
                 
                 {/* Share Bar */}
                <div className="flex flex-col justify-center w-16">
                    <div className="flex justify-between text-[8px] font-mono text-slate-400 mb-0.5">
                        <span>{share1.toFixed(0)}%</span>
                        <span>{(100-share1).toFixed(0)}%</span>
                    </div>
                    <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden relative border border-white/5">
                        <div className="absolute left-1/2 top-0 h-full w-px bg-white/20 -translate-x-1/2 z-10"></div>
                        <motion.div 
                            className={`h-full ${Math.abs(share1 - 50) > 10 ? 'bg-amber-500' : 'bg-blue-500'}`}
                            animate={{ width: `${share1}%` }}
                        />
                    </div>
                </div>

                <ModuleStatus id="M2" rectifier={state.modules.module2.rectifier.status} inverter={state.modules.module2.inverter.status} />
             </div>

             {/* System Primary Metrics */}
            <MetricCard label="Load" value={`${state.loadKW.toFixed(1)} kW`} icon={<Activity size={11} />} subValue={`${((state.loadKW / Math.max(1, state.totalCapacityKW)) * 100).toFixed(0)}% Cap`} />
            <MetricCard label="Apparent" value={`${(state.kva || 0).toFixed(0)} kVA`} icon={<Zap size={11} />} subValue={`PF ${(state.pf || 0.95).toFixed(2)}`} color="text-cyan-400" />
            <MetricCard label="THD" value={`${(state.thd || 0).toFixed(1)}%`} icon={<BarChart3 size={11} />} subValue={state.thd < 3 ? "Clean" : "Harm."} color={state.thd < 5 ? "text-green-400" : "text-orange-400"} />

             <div className="h-8 w-px bg-slate-700 mx-0.5"></div>

             {/* System Status Text */}
             <div className="flex flex-col justify-center min-w-[92px]">
                <div className="text-[8px] text-slate-500 font-bold uppercase tracking-wider mb-0.5">Logic</div>
                <div className={`text-[10px] font-black tracking-tighter uppercase ${sysColor} truncate`}>{sysStatus}</div>
                <div className="text-[9px] text-slate-400 font-mono">
                    <span className={state.redundancyOK ? "text-green-400" : "text-red-400"}>{state.redundancyOK ? 'N+1 OK' : 'NO N+1'}</span>
                </div>
            </div>

        </div>
    );
};
