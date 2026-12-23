
import React from 'react';
import { BatteryDischargeCurve } from './BatteryDischargeCurve';
import { BatteryRuntimeBadge } from './BatteryRuntimeBadge';
import { ComponentDetail, ComponentStatus } from '../types';

interface FaceplateProps {
  type: string;
  data: ComponentDetail | any;
  onClose: () => void;
  onAction: (action: string) => void;
}

export const Faceplate: React.FC<FaceplateProps> = ({ type, data, onClose, onAction }) => {
  const title =
    type === 'rectifier'
      ? 'RECTIFIER MODULE A'
      : type === 'inverter'
      ? 'INVERTER MODULE A'
      : type === 'battery'
      ? 'VRLA BATTERY BANK (IEEE 1188)'
      : 'STATIC TRANSFER SWITCH';
  
  // Helpers to format data safely
  const temp = data.temperature !== undefined ? data.temperature.toFixed(1) : data.temp !== undefined ? data.temp.toFixed(1) : '--';
  const load = data.loadPct !== undefined ? data.loadPct.toFixed(1) : '--';
  const eff = data.efficiency !== undefined ? (data.efficiency * 100).toFixed(1) : '96.5';
  const volt = data.voltageOut !== undefined ? data.voltageOut.toFixed(1) : data.voltage !== undefined ? data.voltage.toFixed(1) : '--';
  const displayStatus =
    type === 'staticSwitch'
      ? (data.mode || 'UNKNOWN')
      : type === 'battery'
      ? (data.current < -0.5 ? 'DISCHARGING' : data.chargeLevel < 100 ? 'CHARGING' : 'FLOAT READY')
      : (data.status || 'UNKNOWN');

  const batteryEtrMin =
    type === 'battery' && data.current < -0.5
      ? Math.round(((data.effectiveCapacityAh * (data.chargeLevel / 100)) / Math.abs(data.current)) * 60)
      : null;

  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
        <div className="bg-slate-800 border border-slate-600 w-96 rounded shadow-2xl overflow-hidden" onClick={e => e.stopPropagation()}>
            {/* Header */}
            <div className="bg-slate-700 p-3 flex justify-between items-center border-b border-slate-600">
                <h3 className="text-white font-bold text-sm tracking-wider">{title}</h3>
                <button onClick={onClose} className="text-slate-400 hover:text-white">✕</button>
            </div>

            {/* Content */}
            <div className="p-6">
                
                {/* Status Indicator */}
                <div className="flex items-center gap-4 mb-6 bg-slate-900/50 p-3 rounded border border-slate-700">
                    <div className={`w-3 h-3 rounded-full ${displayStatus === 'NORMAL' || displayStatus === 'INVERTER' || displayStatus === 'FLOAT READY' ? 'bg-green-500 shadow-[0_0_10px_#22c55e]' : displayStatus === 'STARTING' || displayStatus === 'CHARGING' ? 'bg-blue-500 animate-pulse' : displayStatus === 'BYPASS' || displayStatus === 'DISCHARGING' ? 'bg-amber-500 shadow-[0_0_10px_#f59e0b]' : 'bg-red-500'}`}></div>
                    <div className="flex-1">
                        <div className="text-[10px] text-slate-500 uppercase">{type === 'staticSwitch' ? 'Active Source' : type === 'battery' ? 'Bank State' : 'Current Status'}</div>
                        <div className="text-lg font-mono font-bold text-white">{displayStatus}</div>
                    </div>
                    {displayStatus === 'STARTING' && data.startTimer !== undefined && (
                        <div className="text-right">
                            <div className="text-[10px] text-blue-400 uppercase font-bold">Time to Ready</div>
                            <div className="text-xl font-mono font-black text-blue-400">{data.startTimer.toFixed(1)}s</div>
                        </div>
                    )}
                    {batteryEtrMin !== null && (
                        <div className="text-right">
                            <div className="text-[10px] text-amber-400 uppercase font-bold">Est. Runtime</div>
                            <div className="text-xl font-mono font-black text-amber-400">{batteryEtrMin}m</div>
                        </div>
                    )}
                </div>

                {/* Telemetry Grid */}
                <div className="grid grid-cols-2 gap-4 mb-6">
                    {type === 'battery' ? (
                        <>
                            <div className="bg-slate-900 p-2 rounded">
                                <div className="text-[10px] text-slate-500">STATE OF CHARGE</div>
                                <div className={`text-sm font-mono ${data.chargeLevel < 20 ? 'text-red-400' : 'text-green-400'}`}>{data.chargeLevel.toFixed(1)}%</div>
                            </div>
                            <div className="bg-slate-900 p-2 rounded">
                                <div className="text-[10px] text-slate-500">STATE OF HEALTH</div>
                                <div className="text-sm font-mono text-cyan-400">{data.health.toFixed(1)}%</div>
                            </div>
                            <div className="bg-slate-900 p-2 rounded">
                                <div className="text-[10px] text-slate-500">TERMINAL VOLT</div>
                                <div className="text-sm font-mono text-cyan-400">{volt}V</div>
                            </div>
                            <div className="bg-slate-900 p-2 rounded">
                                <div className="text-[10px] text-slate-500">DC CURRENT</div>
                                <div className={`text-sm font-mono ${data.current < -0.5 ? 'text-amber-400' : 'text-cyan-400'}`}>{data.current >= 0 ? '+' : ''}{data.current.toFixed(1)}A</div>
                            </div>
                            <div className="bg-slate-900 p-2 rounded">
                                <div className="text-[10px] text-slate-500">INT. RESISTANCE</div>
                                <div className="text-sm font-mono text-cyan-400">{(data.ri * 1000).toFixed(1)} mΩ</div>
                            </div>
                            <div className="bg-slate-900 p-2 rounded">
                                <div className="text-[10px] text-slate-500">PEUKERT CAP.</div>
                                <div className="text-sm font-mono text-cyan-400">{data.effectiveCapacityAh.toFixed(1)} Ah</div>
                            </div>
                            <div className="bg-slate-900 p-2 rounded col-span-2">
                                <div className="text-[10px] text-slate-500">MID-POINT VOLTAGE</div>
                                <div className="text-xs font-mono text-emerald-400">+112.5V / -112.5V (BALANCED)</div>
                            </div>
                        </>
                    ) : type !== 'staticSwitch' ? (
                        <>
                            <div className="bg-slate-900 p-2 rounded">
                                <div className="text-[10px] text-slate-500">TEMPERATURE</div>
                                <div className="text-sm font-mono text-cyan-400">{temp}°C</div>
                            </div>
                            <div className="bg-slate-900 p-2 rounded">
                                <div className="text-[10px] text-slate-500">LOAD PCT</div>
                                <div className="text-sm font-mono text-cyan-400">{load}%</div>
                            </div>
                            <div className="bg-slate-900 p-2 rounded">
                                <div className="text-[10px] text-slate-500">OUTPUT VOLT</div>
                                <div className="text-sm font-mono text-cyan-400">{volt}V</div>
                            </div>
                             <div className="bg-slate-900 p-2 rounded">
                                <div className="text-[10px] text-slate-500">EFFICIENCY</div>
                                <div className="text-sm font-mono text-cyan-400">{eff}%</div>
                            </div>
                            {type === 'inverter' && (
                                <>
                                    <div className="col-span-2 bg-slate-900 p-2 rounded flex justify-between items-center text-[11px] font-mono">
                                        <span className="text-slate-500">SYNC CLOCK</span>
                                        <span className={data.syncError < 2 ? 'text-emerald-400 font-bold' : 'text-amber-300 font-bold'}>
                                            {data.syncError < 2 ? 'PLL LOCKED (BYP)' : 'CRYSTAL 50.00 Hz'}
                                        </span>
                                    </div>
                                    <div className="col-span-2 bg-slate-900 p-2 rounded flex justify-between items-center text-[11px] font-mono">
                                        <span className="text-slate-500">3Ø VOLT</span>
                                        <span className="text-green-400">
                                            L1:{volt}V · L2:{(Number(volt) > 0 ? Number(volt) - 0.2 : 0).toFixed(1)}V · L3:{(Number(volt) > 0 ? Number(volt) + 0.1 : 0).toFixed(1)}V
                                        </span>
                                    </div>
                                    <div className="col-span-2 bg-slate-900 p-2 rounded flex justify-between items-center text-[11px] font-mono">
                                        <span className="text-slate-500">NEUTRAL CURRENT (I_N)</span>
                                        <span className={data.thd > 3 ? 'text-amber-400 font-bold' : 'text-cyan-400'}>
                                            {data.loadPct > 0 ? ((data.loadPct * 1.2) * (data.thd > 3 ? 0.35 : 0.03)).toFixed(1) : '0.0'} A {data.thd > 3 ? '(3rd Harm.)' : '(Balanced)'}
                                        </span>
                                    </div>
                                </>
                            )}
                        </>
                    ) : (
                        <div className="col-span-2 bg-slate-900 p-2 rounded">
                             <div className="text-[10px] text-slate-500">SYNC STATUS</div>
                             <div className={`text-sm font-mono ${data.syncError < 5 ? 'text-green-400' : 'text-orange-400'}`}>
                                 {data.syncError < 5 ? 'SYNCHRONIZED' : `PHASE DEV: ${data.syncError.toFixed(1)}°`}
                             </div>
                        </div>
                    )}
                </div>

                {/* Controls */}
                <div className="grid grid-cols-2 gap-3">
                    {type === 'battery' ? (
                        <div className="col-span-2 space-y-2">
                            <BatteryRuntimeBadge chargeLevel={data.chargeLevel} currentAmps={data.current} soh={data.soh} />
                            <BatteryDischargeCurve chargeLevel={data.chargeLevel} currentAmps={data.current} tempC={data.temp} soh={data.soh} />
                            <button onClick={onClose} className="w-full bg-slate-700 hover:bg-cyan-600 text-white py-2 rounded text-xs font-bold border border-slate-600 transition-colors">
                                CLOSE DIAGNOSTICS
                            </button>
                        </div>
                    ) : type === 'staticSwitch' ? (
                         <>
                            <div className="col-span-2 bg-slate-900/90 border border-slate-700 rounded p-2 text-[10px] font-mono flex items-center justify-between">
                                <span className="text-slate-400">STS PATH:</span>
                                <span className={`font-black ${data.mode === 'BYPASS' ? 'text-amber-300' : 'text-emerald-300'}`}>
                                    {data.mode === 'BYPASS'
                                        ? (data.forceBypass ? 'MANUAL FORCE BYPASS' : 'AUTO / ECO BYPASS')
                                        : 'INVERTER (VFI ONLINE)'}
                                </span>
                            </div>
                            <button onClick={() => onAction('TO_INVERTER')} className="bg-slate-700 hover:bg-cyan-600 text-white py-2 rounded text-xs font-bold border border-slate-600 transition-colors">
                                FORCE INVERTER
                            </button>
                            <button onClick={() => onAction('TO_BYPASS')} className="bg-slate-700 hover:bg-amber-600 text-white py-2 rounded text-xs font-bold border border-slate-600 transition-colors">
                                FORCE BYPASS
                            </button>
                         </>
                    ) : (
                        <>
                            <button 
                                onClick={() => onAction('START')} 
                                disabled={displayStatus === 'NORMAL' || displayStatus === 'STARTING'}
                                className="bg-green-900/50 hover:bg-green-600 disabled:opacity-30 text-green-100 py-3 rounded text-xs font-bold border border-green-800 transition-colors"
                            >
                                START
                            </button>
                            <button 
                                onClick={() => onAction('STOP')} 
                                disabled={displayStatus === 'OFF'}
                                className="bg-red-900/50 hover:bg-red-600 disabled:opacity-30 text-red-100 py-3 rounded text-xs font-bold border border-red-800 transition-colors"
                            >
                                STOP
                            </button>
                             <button 
                                onClick={() => onAction('RESET')} 
                                className="col-span-2 bg-blue-900/30 hover:bg-blue-600 text-blue-100 py-2 rounded text-xs font-bold border border-blue-800 transition-colors"
                            >
                                FAULT RESET / ACKNOWLEDGE
                            </button>
                            {type === 'rectifier' && (
                                <button 
                                    onClick={() => onAction(data.boostCharge ? 'BOOST_OFF' : 'BOOST')} 
                                    disabled={displayStatus !== 'NORMAL'}
                                    className={`col-span-2 py-2 rounded text-xs font-bold border transition-colors ${data.boostCharge ? 'bg-amber-600 border-amber-400 text-white animate-pulse' : 'bg-slate-700 hover:bg-amber-700 border-slate-600 text-amber-200'}`}
                                >
                                    {data.boostCharge ? '⚡ BOOST CHARGE ACTIVE' : '🚀 ENABLE BOOST CHARGE'}
                                </button>
                            )}
                        </>
                    )}
                </div>
            </div>
            
            <div className="bg-slate-950 p-2 text-[10px] text-slate-600 text-center font-mono">
                DEVICE ID: {type.toUpperCase()}_001 | FW: v4.2.1
            </div>
        </div>
    </div>
  );
};
