import React from 'react';
import { DualSimulationState, DualBreakerId, ComponentStatus } from '../dual_types';
import { X, Power, RefreshCw, ArrowLeftRight } from 'lucide-react';
import { BatteryDischargeCurve } from './BatteryDischargeCurve';
import { BatteryRuntimeBadge } from './BatteryRuntimeBadge';

interface DualFaceplateProps {
    componentId: string | null;
    state: DualSimulationState;
    onClose: () => void;
    onAction: (target: string, action: string, value?: any) => void;
}

export const DualFaceplate: React.FC<DualFaceplateProps> = ({ componentId, state, onClose, onAction }) => {
    if (!componentId) return null;

    const isDSTS = componentId === 'dsts';
    const isTrainA = componentId.startsWith('trainA.');
    const isTrainB = componentId.startsWith('trainB.');
    const train = isTrainA ? state.trains.trainA : state.trains.trainB;
    const trainLabel = isTrainA ? 'UPS-A' : 'UPS-B';
    const subType = componentId.split('.')[1];

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
            <div className="bg-slate-900 border border-cyan-500/50 rounded-xl shadow-2xl w-80 p-4 text-slate-100" onClick={e => e.stopPropagation()}>
                <div className="flex items-center justify-between pb-2 mb-3 border-b border-slate-800">
                    <h3 className="text-sm font-black uppercase tracking-wider text-cyan-300">
                        {isDSTS ? 'Downstream STS (DSTS-1)' :
                         componentId === 'dcs' ? 'DCS / SIS Dual-PSU Cabinet' :
                         componentId === 'field' ? 'Field Instruments & Transmitters' :
                         `${trainLabel} ${subType?.toUpperCase()}`}
                    </h3>
                    <button onClick={onClose} className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white">
                        <X size={15} />
                    </button>
                </div>

                {isDSTS && (
                    <div className="space-y-3 text-xs">
                        <div className="grid grid-cols-2 gap-2 bg-slate-950 p-2.5 rounded border border-slate-800 font-mono">
                            <div>
                                <div className="text-[9px] text-slate-400">ACTIVE FEED</div>
                                <div className="text-sm font-black text-emerald-400">BUS {state.dsts.selectedSource}</div>
                            </div>
                            <div>
                                <div className="text-[9px] text-slate-400">BUS A ↔ B SYNC</div>
                                <div className={`text-sm font-black ${state.dsts.syncError < 5 ? 'text-cyan-300' : 'text-red-400'}`}>
                                    {state.dsts.syncError.toFixed(1)}°
                                </div>
                            </div>
                            <div>
                                <div className="text-[9px] text-slate-400">OUTPUT</div>
                                <div className="text-white font-bold">{state.dsts.outputVolts.toFixed(0)}V · {state.dsts.outputAmps.toFixed(0)}A</div>
                            </div>
                            <div>
                                <div className="text-[9px] text-slate-400">TRANSFERS</div>
                                <div className="text-amber-300 font-bold">{state.dsts.transferCount} ({state.dsts.lastTransferMs}ms)</div>
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                            <button
                                onClick={() => onAction('dsts', 'TRANSFER', 'A')}
                                disabled={state.voltages.busA < 90 || !state.breakers[DualBreakerId.CB_DSTS_A]}
                                className={`py-2 px-2 rounded font-bold border flex items-center justify-center gap-1 ${state.dsts.selectedSource === 'A' ? 'bg-emerald-700 border-emerald-400 text-white' : 'bg-slate-800 hover:bg-slate-700 border-slate-600 text-slate-200 disabled:opacity-40'}`}
                            >
                                <ArrowLeftRight size={13} /> BUS A
                            </button>
                            <button
                                onClick={() => onAction('dsts', 'TRANSFER', 'B')}
                                disabled={state.voltages.busB < 90 || !state.breakers[DualBreakerId.CB_DSTS_B]}
                                className={`py-2 px-2 rounded font-bold border flex items-center justify-center gap-1 ${state.dsts.selectedSource === 'B' ? 'bg-emerald-700 border-emerald-400 text-white' : 'bg-slate-800 hover:bg-slate-700 border-slate-600 text-slate-200 disabled:opacity-40'}`}
                            >
                                <ArrowLeftRight size={13} /> BUS B
                            </button>
                        </div>

                        <button
                            onClick={() => onAction('dsts', 'TOGGLE_AUTO_RETRANSFER')}
                            className={`w-full py-1.5 rounded font-bold border text-[11px] ${state.dsts.autoRetransfer ? 'bg-cyan-800/80 border-cyan-400 text-white' : 'bg-slate-800 border-slate-600 text-slate-300'}`}
                        >
                            AUTO-RETRANSFER: {state.dsts.autoRetransfer ? 'ENABLED' : 'MANUAL'}
                        </button>
                        <button
                            onClick={() => onAction('dsts', 'TOGGLE_LOCAL_MODE')}
                            className={`w-full py-1.5 rounded font-bold border text-[11px] ${state.dsts.localMode ? 'bg-amber-800/80 border-amber-400 text-white' : 'bg-slate-800 border-slate-600 text-slate-300'}`}
                        >
                            CONTROL SELECTOR: {state.dsts.localMode ? 'LOCAL (SCADA LOCKED)' : 'REMOTE (SCADA)'}
                        </button>
                    </div>
                )}

                {componentId === 'dcs' && (
                    <div className="space-y-2 text-xs font-mono">
                        <div className="bg-slate-950 p-3 rounded border border-slate-800 space-y-1.5">
                            <div className="flex justify-between"><span>PSU-A (ACDB-A):</span><span className={state.loads.dcsPsuA ? 'text-emerald-400 font-bold' : 'text-red-400 font-bold'}>{state.loads.dcsPsuA ? 'ONLINE' : 'OFFLINE'}</span></div>
                            <div className="flex justify-between"><span>PSU-B (ACDB-B):</span><span className={state.loads.dcsPsuB ? 'text-emerald-400 font-bold' : 'text-red-400 font-bold'}>{state.loads.dcsPsuB ? 'ONLINE' : 'OFFLINE'}</span></div>
                            <div className="flex justify-between border-t border-slate-800 pt-1"><span>24V DC Rail:</span><span className="text-cyan-300 font-black">{state.loads.dcs24VBus.toFixed(1)} V</span></div>
                            <div className="flex justify-between"><span>DCS Load:</span><span className="text-white font-bold">{state.loads.dcsKW.toFixed(1)} kW</span></div>
                        </div>
                    </div>
                )}

                {componentId === 'field' && (
                    <div className="space-y-2 text-xs font-mono">
                        <div className="bg-slate-950 p-3 rounded border border-slate-800 space-y-1.5">
                            <div className="flex justify-between"><span>Fed From:</span><span className="text-cyan-300 font-bold">DSTS-1 (BUS {state.dsts.selectedSource})</span></div>
                            <div className="flex justify-between"><span>Status:</span><span className={state.loads.fieldLive ? 'text-emerald-400 font-bold' : 'text-red-400 font-bold'}>{state.loads.fieldLive ? 'ENERGIZED' : 'DEAD'}</span></div>
                            <div className="flex justify-between"><span>Instrument Load:</span><span className="text-white font-bold">{state.loads.fieldKW.toFixed(1)} kW</span></div>
                        </div>
                    </div>
                )}

                {(isTrainA || isTrainB) && subType === 'staticSwitch' && (
                    <div className="space-y-2.5 text-xs">
                        <div className="bg-slate-950 p-2.5 rounded border border-slate-800 font-mono space-y-1">
                            <div className="flex justify-between"><span>Mode:</span><span className="text-cyan-300 font-bold">{train.staticSwitch.mode}</span></div>
                            <div className="flex justify-between"><span>Sync Error:</span><span className="text-white">{train.staticSwitch.syncError.toFixed(2)}°</span></div>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                            <button onClick={() => onAction(componentId, 'FORCE_INVERTER')} className="py-2 rounded bg-emerald-700 hover:bg-emerald-600 font-bold text-white flex items-center justify-center gap-1">
                                <RefreshCw size={13} /> INVERTER
                            </button>
                            <button onClick={() => onAction(componentId, 'FORCE_BYPASS')} className="py-2 rounded bg-amber-700 hover:bg-amber-600 font-bold text-white flex items-center justify-center gap-1">
                                <ArrowLeftRight size={13} /> FORCE BYP
                            </button>
                        </div>
                    </div>
                )}

                {(isTrainA || isTrainB) && (subType === 'rectifier' || subType === 'inverter') && (
                    <div className="space-y-2.5 text-xs">
                        <div className="bg-slate-950 p-2.5 rounded border border-slate-800 font-mono space-y-1">
                            <div className="flex justify-between"><span>Status:</span><span className={train[subType].status === ComponentStatus.NORMAL ? 'text-emerald-400 font-bold' : 'text-amber-300 font-bold'}>{train[subType].status}</span></div>
                            <div className="flex justify-between"><span>Output:</span><span className="text-white">{train[subType].voltageOut.toFixed(1)} V</span></div>
                            <div className="flex justify-between"><span>Temp:</span><span className="text-cyan-300">{train[subType].temperature.toFixed(1)} °C</span></div>
                            {subType === 'inverter' && (
                                <div className="flex justify-between">
                                    <span>Sync Clock:</span>
                                    <span className={train.staticSwitch.syncError < 2 ? 'text-emerald-400 font-bold' : 'text-amber-300 font-bold'}>
                                        {train.staticSwitch.syncError < 2 ? 'PLL LOCKED' : 'CRYSTAL 50.00Hz'}
                                    </span>
                                </div>
                            )}
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                            <button onClick={() => onAction(componentId, 'START')} className="py-2 rounded bg-emerald-700 hover:bg-emerald-600 font-bold text-white flex items-center justify-center gap-1">
                                <Power size={13} /> START
                            </button>
                            <button onClick={() => onAction(componentId, 'STOP')} className="py-2 rounded bg-red-700 hover:bg-red-600 font-bold text-white flex items-center justify-center gap-1">
                                <Power size={13} /> STOP
                            </button>
                        </div>
                    </div>
                )}

                {(isTrainA || isTrainB) && subType === 'battery' && (
                    <div className="bg-slate-950 p-3 rounded border border-slate-800 text-xs font-mono space-y-1.5">
                        <div className="flex justify-between"><span>SoC:</span><span className="text-emerald-400 font-bold">{train.battery.chargeLevel.toFixed(1)}%</span></div>
                        <div className="flex justify-between"><span>Terminal V:</span><span className="text-cyan-300">{train.battery.voltage.toFixed(1)} V</span></div>
                        <div className="flex justify-between"><span>Current:</span><span className="text-white">{train.battery.current.toFixed(1)} A</span></div>
                        <div className="flex justify-between"><span>Temp:</span><span className="text-amber-300">{train.battery.temp.toFixed(1)} °C</span></div>
                        <div className="flex justify-between"><span>Mid-Point V:</span><span className={state.faults.groundFault ? 'text-red-400 font-bold' : 'text-emerald-300'}>{state.faults.groundFault ? '+126V / -99V (SKEW)' : '+112.5V / -112.5V'}</span></div>
                        <BatteryRuntimeBadge chargeLevel={train.battery.chargeLevel} currentAmps={train.battery.current} soh={train.battery.soh} />
                        <BatteryDischargeCurve chargeLevel={train.battery.chargeLevel} currentAmps={train.battery.current} tempC={train.battery.temp} soh={train.battery.soh} />
                    </div>
                )}
            </div>
        </div>
    );
};
