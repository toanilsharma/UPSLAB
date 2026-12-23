import React from 'react';
import { DualSimulationState } from '../dual_types';

const DigitalMeter = ({ label, value, unit, min, max, alertLow, alertHigh }: any) => {
    let statusColor = 'text-cyan-300';
    let borderColor = 'border-cyan-500/40';
    if (value < alertLow || value > alertHigh) {
        statusColor = 'text-red-400 animate-pulse';
        borderColor = 'border-red-500';
    } else if (value > max * 0.9) {
        statusColor = 'text-amber-300';
        borderColor = 'border-amber-500';
    }
    const pct = Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100));

    return (
        <div className={`flex flex-col bg-slate-950 border ${borderColor} rounded px-2 py-1.5 w-full relative overflow-hidden`}>
            <div className="text-[9px] text-slate-100 font-bold tracking-wider uppercase mb-0.5 truncate">{label}</div>
            <div className="flex items-baseline gap-0.5 z-10">
                <span className={`text-base font-mono font-black ${statusColor} leading-none`}>{value.toFixed(0)}</span>
                <span className="text-[10px] text-slate-300 font-bold">{unit}</span>
            </div>
            <div className="absolute bottom-0 left-0 w-full h-1 bg-slate-800">
                <div className={`h-full transition-all duration-500 ${value < alertLow || value > alertHigh ? 'bg-red-500' : 'bg-cyan-400'}`} style={{ width: `${pct}%` }} />
            </div>
        </div>
    );
};

export const DualDashboard = ({ state, vertical = false, faultSlot }: { state: DualSimulationState; vertical?: boolean; faultSlot?: React.ReactNode }) => {
    const sysColor = state.alarms.length > 0 ? 'text-red-400 animate-pulse' : state.redundancy2NOK ? 'text-emerald-400' : 'text-amber-400';
    const sysLabel = state.alarms.length > 0 ? state.alarms[0] : state.redundancy2NOK ? '2N REDUNDANT OK' : state.systemMode.replace(/_/g, ' ');

    if (vertical) {
        return (
            <div className="dashboard flex flex-col gap-1.5 p-1.5 bg-slate-900/95 h-full w-full overflow-y-auto scrollbar-none">
                <DigitalMeter label="Bus A" value={state.voltages.busA} unit="V" min={0} max={150} alertLow={99} alertHigh={121} />
                <DigitalMeter label="Bus B" value={state.voltages.busB} unit="V" min={0} max={150} alertLow={99} alertHigh={121} />
                <DigitalMeter label="DSTS Out" value={state.dsts.outputVolts} unit="V" min={0} max={150} alertLow={99} alertHigh={121} />

                {faultSlot && <div className="py-0.5">{faultSlot}</div>}

                <div className="flex flex-col bg-slate-950/80 border border-slate-700/80 rounded px-1.5 py-1">
                    <div className="flex justify-between items-center text-[8px] font-bold text-slate-200 uppercase">
                        <span>BATT A</span>
                        <span className={`font-mono font-black ${state.trains.trainA.battery.chargeLevel > 25 ? 'text-emerald-400' : 'text-red-400'}`}>
                            {state.trains.trainA.battery.chargeLevel.toFixed(0)}%
                        </span>
                    </div>
                    <div className="flex justify-between items-center text-[8px] font-bold text-slate-200 uppercase mt-0.5">
                        <span>BATT B</span>
                        <span className={`font-mono font-black ${state.trains.trainB.battery.chargeLevel > 25 ? 'text-emerald-400' : 'text-red-400'}`}>
                            {state.trains.trainB.battery.chargeLevel.toFixed(0)}%
                        </span>
                    </div>
                    <div className="flex justify-between items-center text-[8px] font-bold text-slate-200 uppercase mt-0.5">
                        <span>DCS 24V</span>
                        <span className={`font-mono font-black ${state.loads.dcsDualLive ? 'text-emerald-400' : 'text-red-400'}`}>
                            {state.loads.dcs24VBus.toFixed(1)}V
                        </span>
                    </div>
                    <div className="flex justify-between items-center text-[8px] font-bold text-slate-200 uppercase mt-0.5">
                        <span>LOAD</span>
                        <span className="font-mono font-black text-white">{state.totalKW.toFixed(0)}kW</span>
                    </div>
                </div>

                <div className="flex flex-col bg-slate-950/80 border border-slate-700/80 rounded px-1.5 py-1 text-center">
                    <div className={`text-[8px] font-black uppercase ${state.redundancy2NOK ? 'text-emerald-400' : 'text-amber-400'}`}>
                        A:{state.trains.trainA.staticSwitch.mode === 'BYPASS' ? 'BYP' : state.trains.trainA.battery.current < -0.5 ? 'BATT' : 'INV'} · B:{state.trains.trainB.staticSwitch.mode === 'BYPASS' ? 'BYP' : state.trains.trainB.battery.current < -0.5 ? 'BATT' : 'INV'}
                    </div>
                    <div className={`text-[8px] font-bold uppercase ${sysColor} truncate`} title={sysLabel}>
                        {sysLabel}
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="grid grid-cols-2 gap-2 p-2 bg-slate-900 rounded-xl border border-slate-800">
            <DigitalMeter label="Bus A" value={state.voltages.busA} unit="V" min={0} max={150} alertLow={99} alertHigh={121} />
            <DigitalMeter label="Bus B" value={state.voltages.busB} unit="V" min={0} max={150} alertLow={99} alertHigh={121} />
            <DigitalMeter label="DSTS Out" value={state.dsts.outputVolts} unit="V" min={0} max={150} alertLow={99} alertHigh={121} />
            <DigitalMeter label="Load" value={state.totalKW} unit="kW" min={0} max={160} alertLow={-1} alertHigh={140} />
        </div>
    );
};
