import React, { useState, useEffect, useCallback } from 'react';
import { Home, RotateCcw, Zap, BookOpen, Volume2, VolumeX, OctagonAlert, SlidersHorizontal, Pause, Play, Undo2, Maximize2 } from 'lucide-react';
import { DualSLD } from './components/DualSLD';
import { DualDashboard } from './components/DualDashboard';
import { DualFaceplate } from './components/DualFaceplate';
import { DualProcedurePanel } from './components/DualProcedurePanel';
import { DualWaveforms } from './components/DualWaveforms';
import { FaultDropdown, FaultOption } from './components/FaultDropdown';
import { VectorDiagram } from './components/VectorDiagram';
import { QuickReferenceCard } from './components/QuickReferenceCard';
import { AlarmCoachModal } from './components/AlarmCoachModal';
import { VoltageControlCard } from './components/VoltageControlCard';
import { SyncOscilloscope } from './components/SyncOscilloscope';
import { LHSGridControls } from './components/LHSGridControls';
import { downloadLogsCSV } from './utils/exportLogs';
import { MobileNav, MobileTab } from './components/MobileNav';
import {
    INITIAL_DUAL_STATE,
    PROC_DUAL_DSTS_TRANSFER,
    PROC_DUAL_TRAIN_A_MAINT,
    PROC_DUAL_BUS_A_FAULT,
    PROC_DUAL_MAINS_FAIL,
    PROC_DUAL_TRAIN_A_RESTORE,
    PROC_DUAL_BOTH_ISOLATE,
    PROC_DUAL_BOTH_RESTORE,
} from './dual_constants';
import {
    DualSimulationState,
    DualBreakerId,
    DualProcedure,
    DualLogEntry,
    DualSystemMode,
    ComponentStatus,
} from './dual_types';
import { calculateDualPowerFlow } from './services/dual_engine';
import { DualUPSController } from './services/DualUPSController';
import { audioService } from './services/audioService';

interface DualRedundantAppProps {
    onReturnToMenu?: () => void;
    onSwitchMode?: (mode: 'SINGLE' | 'PARALLEL' | 'DUAL') => void;
}

const PROCEDURES: DualProcedure[] = [
    PROC_DUAL_DSTS_TRANSFER,
    PROC_DUAL_TRAIN_A_MAINT,
    PROC_DUAL_BUS_A_FAULT,
    PROC_DUAL_MAINS_FAIL,
    PROC_DUAL_TRAIN_A_RESTORE,
    PROC_DUAL_BOTH_ISOLATE,
    PROC_DUAL_BOTH_RESTORE,
];

const DualRedundantApp: React.FC<DualRedundantAppProps> = ({ onReturnToMenu, onSwitchMode }) => {
    const [state, setState] = useState<DualSimulationState>(INITIAL_DUAL_STATE);
    const [activeProcedure, setActiveProcedure] = useState<DualProcedure | null>(null);
    const [stepIndex, setStepIndex] = useState(0);
    const [procedureCompleted, setProcedureCompleted] = useState(false);
    const [selectedComp, setSelectedComp] = useState<string | null>(null);
    const [blockedBreakerId, setBlockedBreakerId] = useState<string | null>(null);
    const [logs, setLogs] = useState<DualLogEntry[]>([]);
    const [showQuickRef, setShowQuickRef] = useState(false);
    const [coachAlarm, setCoachAlarm] = useState<string | null>(null);
    const [showLab, setShowLab] = useState(false);
    const [autoMode, setAutoMode] = useState(true);
    const [simSpeed, setSimSpeed] = useState<0 | 1 | 5>(1);
    const [prevBreakers, setPrevBreakers] = useState<Record<DualBreakerId, boolean> | null>(null);
    const [showShortcuts, setShowShortcuts] = useState(false);
    const [isMobile, setIsMobile] = useState(typeof window !== 'undefined' ? window.innerWidth < 768 : false);
    const [mobileTab, setMobileTab] = useState<MobileTab>('SLD');

    useEffect(() => {
        const onResize = () => setIsMobile(window.innerWidth < 768);
        window.addEventListener('resize', onResize);
        return () => window.removeEventListener('resize', onResize);
    }, []);
    const [muted, setMuted] = useState(false);
    const [alarmsAcked, setAlarmsAcked] = useState(false);
    const [epoArmed, setEpoArmed] = useState(false);
    const [sopCollapsed, setSopCollapsed] = useState(false);
    const [bottomCollapsed, setBottomCollapsed] = useState(false);
    const [rightTab, setRightTab] = useState<'LOGS' | 'HEALTH' | 'SYNC'>('SYNC');
    const [syncMode, setSyncMode] = useState<'BUS_AB' | 'A_BYP' | 'B_BYP'>('BUS_AB');

    const addLog = useCallback((message: string, type: DualLogEntry['type'] = 'INFO') => {
        const now = new Date();
        const ms = String(now.getMilliseconds()).padStart(3, '0');
        setLogs(prev => [{
            id: Math.random().toString(36).slice(2, 9),
            timestamp: `${now.toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' })}.${ms}`,
            message,
            type,
        }, ...prev].slice(0, 40));
    }, []);

    useEffect(() => {
        if (simSpeed === 0) return;
        const ms = simSpeed === 5 ? 40 : 200;
        const timer = setInterval(() => {
            setState(prev => {
                const next = calculateDualPowerFlow(prev);

                // AUTO MODE: Independent Train-A & Train-B automatic recovery when inputs return within IEC 62040-3 tolerance
                if (autoMode && !next.faults.epo) {
                    const mainsAOK = next.voltages.utilityAInput >= 365 && next.voltages.utilityAInput <= 465
                        && next.frequencies.utilityA >= 47.5 && next.frequencies.utilityA <= 52.5
                        && !next.faults.mainsAFailure && !next.faults.trainARectFault && !next.faults.dcBusAShortCircuit;
                    if (mainsAOK && next.breakers[DualBreakerId.Q1_A] && next.trains.trainA.rectifier.status === ComponentStatus.OFF) {
                        next.trains.trainA.rectifier.status = ComponentStatus.STARTING;
                        addLog('AUTO UPS-A: Rectifier Starting (Mains-A Restored)', 'INFO');
                    }
                    if (next.trains.trainA.dcBusVoltage > 180 && next.trains.trainA.rectifier.status === ComponentStatus.NORMAL &&
                        next.trains.trainA.inverter.status === ComponentStatus.OFF &&
                        !next.faults.trainAInvFault && !activeProcedure) {
                        next.trains.trainA.inverter.status = ComponentStatus.STARTING;
                        addLog('AUTO UPS-A: Inverter Starting (DC-A Stable)', 'INFO');
                    }
                    if (next.trains.trainA.inverter.status === ComponentStatus.NORMAL &&
                        next.trains.trainA.inverter.voltageOut > 99 &&
                        next.trains.trainA.staticSwitch.mode === 'BYPASS' &&
                        !next.trains.trainA.staticSwitch.forceBypass &&
                        next.trains.trainA.staticSwitch.syncError < 5 &&
                        !next.faults.busAShortCircuit) {
                        next.trains.trainA.staticSwitch.mode = 'INVERTER';
                        addLog('AUTO UPS-A: STS-A Transferred to Inverter', 'INFO');
                    }

                    const mainsBOK = next.voltages.utilityBInput >= 365 && next.voltages.utilityBInput <= 465
                        && next.frequencies.utilityB >= 47.5 && next.frequencies.utilityB <= 52.5
                        && !next.faults.mainsBFailure && !next.faults.trainBRectFault && !next.faults.dcBusBShortCircuit;
                    if (mainsBOK && next.breakers[DualBreakerId.Q1_B] && next.trains.trainB.rectifier.status === ComponentStatus.OFF) {
                        next.trains.trainB.rectifier.status = ComponentStatus.STARTING;
                        addLog('AUTO UPS-B: Rectifier Starting (Mains-B Restored)', 'INFO');
                    }
                    if (next.trains.trainB.dcBusVoltage > 180 && next.trains.trainB.rectifier.status === ComponentStatus.NORMAL &&
                        next.trains.trainB.inverter.status === ComponentStatus.OFF &&
                        !next.faults.trainBInvFault && !activeProcedure) {
                        next.trains.trainB.inverter.status = ComponentStatus.STARTING;
                        addLog('AUTO UPS-B: Inverter Starting (DC-B Stable)', 'INFO');
                    }
                    if (next.trains.trainB.inverter.status === ComponentStatus.NORMAL &&
                        next.trains.trainB.inverter.voltageOut > 99 &&
                        next.trains.trainB.staticSwitch.mode === 'BYPASS' &&
                        !next.trains.trainB.staticSwitch.forceBypass &&
                        next.trains.trainB.staticSwitch.syncError < 5 &&
                        !next.faults.busBShortCircuit) {
                        next.trains.trainB.staticSwitch.mode = 'INVERTER';
                        addLog('AUTO UPS-B: STS-B Transferred to Inverter', 'INFO');
                    }
                }

                return next;
            });
        }, ms);
        return () => clearInterval(timer);
    }, [simSpeed, autoMode, activeProcedure, addLog]);

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.target instanceof HTMLInputElement) return;
            if (e.key === ' ') { e.preventDefault(); setSimSpeed(s => s === 0 ? 1 : 0); }
            else if (e.key === '?') { setShowShortcuts(s => !s); }
            else if (e.key === '1' && onSwitchMode) onSwitchMode('SINGLE');
            else if (e.key === '2' && onSwitchMode) onSwitchMode('PARALLEL');
            else if (e.key === 'r' || e.key === 'R') selectProcedure('');
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onSwitchMode]);

    const toggleBreaker = (id: DualBreakerId) => {
        const isClosing = !state.breakers[id];
        const check = DualUPSController.checkBreakerPermission(id, isClosing, state);
        if (!check.allowed) {
            audioService.play('alarm_warning');
            setBlockedBreakerId(id);
            setTimeout(() => setBlockedBreakerId(null), 900);
            addLog(`BLOCKED ${id}: ${check.reason}`, 'ERROR');
            return;
        }
        audioService.play('breaker_close');
        setPrevBreakers(state.breakers);
        setState(prev => ({
            ...prev,
            breakers: { ...prev.breakers, [id]: isClosing },
        }));
        addLog(`Breaker ${id.replace('_', '-')} ${isClosing ? 'CLOSED' : 'OPENED'}`, 'ACTION');
    };

    const handleComponentAction = (target: string, action: string, value?: any) => {
        audioService.play('button_click');
        if (target === 'dsts') {
            if (action === 'TOGGLE_LOCAL_MODE') {
                setState(prev => ({ ...prev, dsts: { ...prev.dsts, localMode: !prev.dsts.localMode } }));
                addLog(`DSTS-1 Control Selector -> ${!state.dsts.localMode ? 'LOCAL' : 'REMOTE'}`, 'ACTION');
                return;
            }
            if (state.dsts.localMode) {
                audioService.play('alarm_warning');
                addLog('BLOCKED DSTS-1: Selector is in LOCAL mode (switch to REMOTE)', 'ERROR');
                return;
            }
            if (action === 'TRANSFER' && (value === 'A' || value === 'B')) {
                if (value === 'B' && state.breakers[DualBreakerId.CB_DSTS_MBP]) {
                    audioService.play('alarm_warning');
                    addLog('BLOCKED DSTS-1: Open DSTS-MBP before transferring away from BUS A', 'ERROR');
                    return;
                }
                const currentAlive = state.dsts.selectedSource === 'A'
                    ? (state.voltages.busA > 90 && state.breakers[DualBreakerId.CB_DSTS_A])
                    : (state.voltages.busB > 90 && state.breakers[DualBreakerId.CB_DSTS_B]);
                if (currentAlive && state.dsts.syncError > 5) {
                    audioService.play('alarm_warning');
                    addLog(`BLOCKED DSTS-1 (ANSI 25): Bus A ↔ Bus B sync error ${state.dsts.syncError.toFixed(1)}° > 5°`, 'ERROR');
                    return;
                }
                setState(prev => ({
                    ...prev,
                    dsts: {
                        ...prev.dsts,
                        selectedSource: value,
                        preferredSource: value,
                        transferCount: prev.dsts.transferCount + 1,
                    },
                }));
                addLog(`DSTS-1 Transferred to BUS ${value}`, 'ACTION');
            } else if (action === 'TOGGLE_AUTO_RETRANSFER') {
                setState(prev => ({
                    ...prev,
                    dsts: { ...prev.dsts, autoRetransfer: !prev.dsts.autoRetransfer },
                }));
            }
            return;
        }

        const [trainKey, compKey] = target.split('.') as ['trainA' | 'trainB', 'rectifier' | 'inverter' | 'staticSwitch'];
        if (!trainKey || !compKey) return;

        setState(prev => {
            const train = { ...prev.trains[trainKey] };
            const q1Id = trainKey === 'trainA' ? DualBreakerId.Q1_A : DualBreakerId.Q1_B;
            const q2Id = trainKey === 'trainA' ? DualBreakerId.Q2_A : DualBreakerId.Q2_B;
            const dcShort = trainKey === 'trainA' ? prev.faults.dcBusAShortCircuit : prev.faults.dcBusBShortCircuit;
            const mainsV = trainKey === 'trainA' ? prev.voltages.utilityAInput : prev.voltages.utilityBInput;
            const bypV = trainKey === 'trainA' ? prev.voltages.bypassAInput : prev.voltages.bypassBInput;

            if (compKey === 'staticSwitch') {
                if (action === 'FORCE_BYPASS') {
                    const bypHealthy = prev.breakers[q2Id] && bypV >= 373.5 && bypV <= 456.5;
                    if (!bypHealthy || train.staticSwitch.syncError > 5) {
                        audioService.play('error');
                        addLog(`${target}: Transfer to BYPASS blocked (Bypass OOT/Open Q2 or ΔΦ > 5°)`, 'ERROR');
                        return prev;
                    }
                } else if (train.inverter.status !== ComponentStatus.NORMAL) {
                    audioService.play('error');
                    addLog(`${target}: Transfer to INVERTER blocked (Inverter not ready)`, 'ERROR');
                    return prev;
                }
                const mode = action === 'FORCE_BYPASS' ? 'BYPASS' : 'INVERTER';
                train.staticSwitch = { ...train.staticSwitch, mode, forceBypass: action === 'FORCE_BYPASS' };
            } else if (compKey === 'rectifier') {
                if (action === 'START' && (dcShort || !prev.breakers[q1Id] || mainsV < 352.75 || mainsV > 477.25)) {
                    audioService.play('error');
                    addLog(`${target}: Rectifier START blocked (Check Q1, Mains ±15%, or DC Short)`, 'ERROR');
                    return prev;
                }
                train.rectifier = {
                    ...train.rectifier,
                    status: action === 'START' ? ComponentStatus.STARTING : ComponentStatus.OFF,
                };
            } else if (compKey === 'inverter') {
                if (action === 'START' && (dcShort || train.dcBusVoltage < 155)) {
                    audioService.play('error');
                    addLog(`${target}: Inverter START blocked (Low DC Bus <155V or DC Short)`, 'ERROR');
                    return prev;
                }
                train.inverter = {
                    ...train.inverter,
                    status: action === 'START' ? ComponentStatus.STARTING : ComponentStatus.OFF,
                };
            }
            return { ...prev, trains: { ...prev.trains, [trainKey]: train } };
        });
        addLog(`${target} -> ${action}`, 'ACTION');
    };

    const selectProcedure = (procId: string) => {
        if (!procId) {
            setActiveProcedure(null);
            setState(INITIAL_DUAL_STATE);
            setAlarmsAcked(false);
            addLog('2N Dual-Redundant System Reset to Nominal', 'INFO');
            return;
        }
        const proc = PROCEDURES.find(p => p.id === procId) || null;
        setActiveProcedure(proc);
        setStepIndex(0);
        setProcedureCompleted(false);
        if (proc) {
            const base = JSON.parse(JSON.stringify(INITIAL_DUAL_STATE)) as DualSimulationState;
            const init = proc.initialState || {};
            setState({
                ...base,
                ...init,
                breakers: { ...base.breakers, ...(init.breakers || {}) },
                faults: { ...base.faults, ...(init.faults || {}) },
                controls: { ...base.controls, ...(init.controls || {}) },
                dsts: { ...base.dsts, ...(init.dsts || {}) },
                trains: { ...base.trains, ...(init.trains || {}) },
            });
            addLog(`Started ${proc.name}`, 'INFO');
        }
    };

    const faultOptions: FaultOption[] = [
        {
            id: 'mainsAFailure',
            label: 'Mains-A Fail',
            detail: 'Utility-A 0V → Train A Batt',
            category: 'SOURCE',
            active: state.faults.mainsAFailure,
            onToggle: () => setState(s => ({ ...s, faults: { ...s.faults, mainsAFailure: !s.faults.mainsAFailure } })),
        },
        {
            id: 'mainsBFailure',
            label: 'Mains-B Fail',
            detail: 'Utility-B 0V → Train B Batt',
            category: 'SOURCE',
            active: state.faults.mainsBFailure,
            onToggle: () => setState(s => ({ ...s, faults: { ...s.faults, mainsBFailure: !s.faults.mainsBFailure } })),
        },
        {
            id: 'bypassFailure',
            label: 'Bypass Supply Fail',
            detail: 'Bypass 415V 0V → Byp blocked',
            category: 'SOURCE',
            active: state.faults.bypassFailure,
            onToggle: () => setState(s => ({ ...s, faults: { ...s.faults, bypassFailure: !s.faults.bypassFailure } })),
        },
        {
            id: 'busAShortCircuit',
            label: 'ACDB-A Bus Short',
            detail: 'Trips Q4-A → DSTS to Bus B',
            category: 'SHORT',
            active: state.faults.busAShortCircuit,
            onToggle: () => setState(s => ({ ...s, faults: { ...s.faults, busAShortCircuit: !s.faults.busAShortCircuit } })),
        },
        {
            id: 'busBShortCircuit',
            label: 'ACDB-B Bus Short',
            detail: 'Trips Q4-B → DSTS to Bus A',
            category: 'SHORT',
            active: state.faults.busBShortCircuit,
            onToggle: () => setState(s => ({ ...s, faults: { ...s.faults, busBShortCircuit: !s.faults.busBShortCircuit } })),
        },
        {
            id: 'dcBusAShortCircuit',
            label: 'DC Bus-A Short',
            detail: 'Trips Q1-A & QF1-A',
            category: 'SHORT',
            active: state.faults.dcBusAShortCircuit,
            onToggle: () => setState(s => ({ ...s, faults: { ...s.faults, dcBusAShortCircuit: !s.faults.dcBusAShortCircuit } })),
        },
        {
            id: 'dcBusBShortCircuit',
            label: 'DC Bus-B Short',
            detail: 'Trips Q1-B & QF1-B',
            category: 'SHORT',
            active: state.faults.dcBusBShortCircuit,
            onToggle: () => setState(s => ({ ...s, faults: { ...s.faults, dcBusBShortCircuit: !s.faults.dcBusBShortCircuit } })),
        },
        {
            id: 'fieldShortCircuit',
            label: 'Field Branch Short',
            detail: 'Selective trip CB-FLD only',
            category: 'SHORT',
            active: Boolean(state.faults.fieldShortCircuit),
            onToggle: () => setState(s => ({ ...s, faults: { ...s.faults, fieldShortCircuit: !s.faults.fieldShortCircuit } })),
        },
        {
            id: 'dcsShortCircuit',
            label: 'DCS Branch Short',
            detail: 'Selective trip CB-DCS-A/B',
            category: 'SHORT',
            active: Boolean(state.faults.dcsShortCircuit),
            onToggle: () => setState(s => ({ ...s, faults: { ...s.faults, dcsShortCircuit: !s.faults.dcsShortCircuit } })),
        },
        {
            id: 'dstsFault',
            label: 'DSTS-1 Fault',
            detail: 'Field Instruments power loss',
            category: 'POWER',
            active: state.faults.dstsFault,
            onToggle: () => setState(s => ({ ...s, faults: { ...s.faults, dstsFault: !s.faults.dstsFault } })),
        },
        {
            id: 'trainARectFault',
            label: 'Train-A Rectifier Fault',
            detail: 'Train-A DC to Battery',
            category: 'POWER',
            active: state.faults.trainARectFault,
            onToggle: () => setState(s => ({ ...s, faults: { ...s.faults, trainARectFault: !s.faults.trainARectFault } })),
        },
        {
            id: 'trainAInvFault',
            label: 'Train-A Inverter Fault',
            detail: 'STS-A transfers to Bypass',
            category: 'POWER',
            active: state.faults.trainAInvFault,
            onToggle: () => setState(s => ({ ...s, faults: { ...s.faults, trainAInvFault: !s.faults.trainAInvFault } })),
        },
        {
            id: 'trainBRectFault',
            label: 'Train-B Rectifier Fault',
            detail: 'Train-B DC to Battery',
            category: 'POWER',
            active: state.faults.trainBRectFault,
            onToggle: () => setState(s => ({ ...s, faults: { ...s.faults, trainBRectFault: !s.faults.trainBRectFault } })),
        },
        {
            id: 'trainBInvFault',
            label: 'Train-B Inverter Fault',
            detail: 'STS-B transfers to Bypass',
            category: 'POWER',
            active: state.faults.trainBInvFault,
            onToggle: () => setState(s => ({ ...s, faults: { ...s.faults, trainBInvFault: !s.faults.trainBInvFault } })),
        },
        {
            id: 'batteryFault',
            label: 'Battery String Fault',
            detail: 'Open string / 0V backup',
            category: 'POWER',
            active: state.faults.batteryFault,
            onToggle: () => setState(s => ({ ...s, faults: { ...s.faults, batteryFault: !s.faults.batteryFault } })),
        },
        {
            id: 'dcLinkCapacitorFailure',
            label: 'DC Capacitor Fail',
            detail: 'IEC 62040-3 100Hz ripple',
            category: 'STD',
            active: state.faults.dcLinkCapacitorFailure,
            onToggle: () => setState(s => ({ ...s, faults: { ...s.faults, dcLinkCapacitorFailure: !s.faults.dcLinkCapacitorFailure } })),
        },
        {
            id: 'groundFault',
            label: 'Ground Fault (HRG)',
            detail: 'IEEE 142 High-Res Ground',
            category: 'STD',
            active: state.faults.groundFault,
            onToggle: () => setState(s => ({ ...s, faults: { ...s.faults, groundFault: !s.faults.groundFault } })),
        },
        {
            id: 'syncDrift',
            label: 'Bus-A Sync Drift',
            detail: '±2.5Hz drift → Blocks DSTS',
            category: 'STD',
            active: state.faults.syncDrift,
            onToggle: () => setState(s => ({ ...s, faults: { ...s.faults, syncDrift: !s.faults.syncDrift } })),
        },
        {
            id: 'hvacFailure',
            label: 'HVAC / Overtemp',
            detail: '42°C ambient thermal stress',
            category: 'STD',
            active: state.controls.hvacFailure,
            onToggle: () => setState(s => ({ ...s, controls: { ...s.controls, hvacFailure: !s.controls.hvacFailure } })),
        },
        {
            id: 'trainAFanFailure',
            label: 'Train-A Cooling Fan Fail',
            detail: '+30°C Train-A thermal rise',
            category: 'STD',
            active: Boolean(state.faults.trainAFanFailure),
            onToggle: () => setState(s => ({ ...s, faults: { ...s.faults, trainAFanFailure: !s.faults.trainAFanFailure } })),
        },
    ];

    return (
        <div className={`flex h-screen w-screen overflow-hidden bg-slate-950 text-slate-200 font-sans selection:bg-cyan-500/30 ${isMobile ? 'pt-12 pb-16' : ''}`}>
            {isMobile && (
                <div className="fixed top-0 left-0 right-0 h-12 bg-gradient-to-r from-slate-800 via-[#15233b] to-slate-800 border-b border-cyan-400/50 px-3 flex items-center justify-between z-50">
                    <div className="flex items-center gap-2">
                        <span className="text-sm font-black italic text-white">SafeOps <span className="text-cyan-400">2N</span></span>
                        <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-500/40">
                            DSTS: {state.dsts.selectedSource}
                        </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                        <button onClick={onReturnToMenu} className="px-2 py-1 rounded bg-slate-800 border border-slate-600 text-[10px] font-bold text-white">HOME</button>
                        <button onClick={() => selectProcedure('')} className="px-2 py-1 rounded bg-emerald-700 border border-emerald-400/60 text-[10px] font-bold text-white">RESET</button>
                    </div>
                </div>
            )}

            <div className="flex-1 flex flex-col min-w-0">
                {/* DISTINCT STEEL-NAVY TOP SCADA HEADER */}
                {!isMobile && (
                <div className="flex-none flex flex-col bg-gradient-to-r from-slate-800 via-[#15233b] to-slate-800 border-b-2 border-cyan-400/50 shadow-[0_4px_16px_rgba(0,0,0,0.45)] z-10">
                    <div className="h-11 px-3 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 shrink-0">
                            <div className="flex items-center gap-1.5 cursor-pointer group" onClick={onReturnToMenu} title="Return to Mode Selector">
                                <h1 className="text-base font-black italic text-white tracking-tighter leading-none group-hover:text-cyan-300 transition-colors">
                                    SafeOps <span className="text-cyan-400">UPS</span>
                                </h1>
                            </div>
                            {onSwitchMode && (
                                <div className="flex items-center gap-0.5 bg-slate-950 border-2 border-emerald-400/70 rounded-md p-0.5 text-[10px] font-black shadow-[0_0_12px_rgba(52,211,153,0.25)]">
                                    <button onClick={() => onSwitchMode('SINGLE')} className="px-2 py-0.5 rounded text-slate-100 hover:text-white hover:bg-cyan-600/60 transition-colors">SINGLE</button>
                                    <button onClick={() => onSwitchMode('PARALLEL')} className="px-2 py-0.5 rounded text-slate-100 hover:text-white hover:bg-purple-600/60 transition-colors">PARALLEL</button>
                                    <span className="px-2 py-0.5 rounded bg-emerald-400 text-slate-950 shadow-sm tracking-wide">2N DUAL</span>
                                </div>
                            )}
                            <span className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border flex items-center gap-1.5 ${
                                state.systemMode === DualSystemMode.ONLINE_2N ? 'bg-emerald-950/80 border-emerald-400/60 text-emerald-200' :
                                state.systemMode === DualSystemMode.BATTERY_2N ? 'bg-orange-950/80 border-orange-400/70 text-orange-200 animate-pulse' :
                                state.systemMode === DualSystemMode.EMERGENCY_SHUTDOWN || state.systemMode === DualSystemMode.FAULT_LOCKOUT ? 'bg-red-950/90 border-red-400 text-red-200 animate-pulse' :
                                'bg-amber-950/80 border-amber-400/60 text-amber-200'
                            }`}>
                                <span className="w-1.5 h-1.5 rounded-full bg-current" />
                                {state.systemMode.replace(/_/g, ' ')}
                            </span>
                            <span className="hidden lg:inline-flex items-center gap-1 text-[10px] font-mono font-semibold text-slate-100">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                                110V · {state.frequencies.busA.toFixed(1)}Hz
                            </span>
                        </div>

                        <div className="flex-1 flex justify-center min-w-0 px-2">
                            {state.alarms.length > 0 ? (
                                <div className={`flex items-center gap-2 px-2.5 py-0.5 rounded border text-[10px] font-mono max-w-full ${alarmsAcked ? 'bg-amber-950/70 border-amber-500/60 text-amber-100' : 'bg-red-950/90 border-red-400 text-red-100 animate-pulse'}`}>
                                    <span className="font-black shrink-0">{alarmsAcked ? 'ACK' : `ALARM (${state.alarms.length})`}</span>
                                    <button onClick={() => setCoachAlarm(state.alarms[0])} className="truncate font-bold underline decoration-dotted hover:text-white text-left" title="Click for Why Did This Trigger?">
                                        {state.alarms[0]}
                                    </button>
                                    {!alarmsAcked && (
                                        <button onClick={() => setAlarmsAcked(true)} className="px-1.5 bg-slate-900 border border-white/30 rounded text-[9px] font-bold text-white shrink-0">
                                            ACK
                                        </button>
                                    )}
                                </div>
                            ) : (
                                <span className="hidden xl:inline-flex items-center gap-2 px-2.5 py-0.5 rounded bg-slate-950/60 border border-slate-700/70 text-[10px] font-mono font-bold text-slate-200 tracking-wider uppercase">
                                    <span className="text-cyan-300">LOAD: {state.totalKW.toFixed(0)} kW</span>
                                    <span className="text-slate-600">·</span>
                                    <span className="text-emerald-300">DSTS: BUS {state.dsts.selectedSource}</span>
                                    <span className="text-slate-600">·</span>
                                    <span className="text-emerald-400">0 ALARMS</span>
                                </span>
                            )}
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                            <button
                                onClick={() => {
                                    const full = !(sopCollapsed && bottomCollapsed);
                                    setSopCollapsed(full);
                                    setBottomCollapsed(full);
                                }}
                                className={`flex items-center gap-1 px-2 py-1 rounded border text-[10px] font-bold ${sopCollapsed && bottomCollapsed ? 'bg-cyan-700 border-cyan-400 text-white' : 'bg-slate-800 border-slate-600 text-slate-200 hover:border-cyan-400'}`}
                                title="Toggle Full-Screen SLD (Collapses SOPs & Telemetry Dock)"
                            >
                                <Maximize2 size={11} /> <span className="hidden 2xl:inline">FULL SLD</span>
                            </button>
                            <button
                                onClick={() => setSimSpeed(s => s === 1 ? 5 : s === 5 ? 0 : 1)}
                                className={`flex items-center gap-1 px-2 py-1 rounded border text-[10px] font-mono font-black ${simSpeed === 0 ? 'bg-amber-700 border-amber-400 text-white' : simSpeed === 5 ? 'bg-purple-700 border-purple-400 text-white' : 'bg-slate-800 border-slate-600 text-cyan-300'}`}
                                title="Cycle Simulation Speed: 1x / 5x / PAUSE (Space)"
                            >
                                {simSpeed === 0 ? <Pause size={11} /> : <Play size={11} />}
                                <span>{simSpeed === 0 ? 'PAUSE' : `${simSpeed}×`}</span>
                            </button>
                            {prevBreakers && (
                                <button
                                    onClick={() => { setState(s => ({ ...s, breakers: prevBreakers })); setPrevBreakers(null); addLog('UNDO: Reverted last breaker action', 'ACTION'); }}
                                    className="flex items-center gap-1 px-2 py-1 bg-slate-800 hover:bg-slate-700 border border-slate-600 rounded text-[10px] font-bold text-amber-300"
                                    title="Undo Last Breaker Switch"
                                >
                                    <Undo2 size={12} />
                                </button>
                            )}
                            <button onClick={onReturnToMenu} className="flex items-center gap-1 px-2.5 py-1 bg-slate-800 hover:bg-slate-700 border border-slate-600 hover:border-cyan-400 rounded text-[11px] font-bold text-white">
                                <Home size={13} /> <span className="hidden xl:inline">HOME</span>
                            </button>
                            <button onClick={() => selectProcedure('')} className="flex items-center gap-1 px-2.5 py-1 bg-emerald-700/90 hover:bg-emerald-600 border border-emerald-400/60 rounded text-[11px] font-bold text-white">
                                <RotateCcw size={13} /> <span className="hidden xl:inline">RESET</span>
                            </button>
                            <button onClick={() => setAutoMode(a => !a)} className={`flex items-center gap-1 px-2.5 py-1 rounded border text-[11px] font-bold ${autoMode ? 'bg-cyan-700/90 border-cyan-400/70 text-white' : 'bg-slate-800 border-slate-600 text-slate-200'}`}>
                                <Zap size={13} /> <span>{autoMode ? 'AUTO' : 'MANUAL'}</span>
                            </button>
                            <button onClick={() => setShowLab(l => !l)} className={`flex items-center gap-1 px-2.5 py-1 rounded border text-[11px] font-bold ${showLab ? 'bg-purple-700 border-purple-400 text-white' : 'bg-slate-800 border-slate-600 text-slate-100'}`}>
                                <SlidersHorizontal size={13} /> <span className="hidden lg:inline">LAB</span>
                            </button>
                            <button onClick={() => setShowQuickRef(r => !r)} className={`flex items-center gap-1 px-2.5 py-1 rounded border text-[11px] font-bold ${showQuickRef ? 'bg-cyan-600 border-cyan-300 text-white' : 'bg-slate-800 border-slate-600 text-slate-100'}`}>
                                <BookOpen size={13} /> <span className="hidden lg:inline">REF</span>
                            </button>
                            <button
                                onClick={() => { const m = !muted; setMuted(m); audioService.setEnabled(!m); }}
                                className={`p-1.5 rounded border ${muted ? 'bg-slate-800 border-slate-600 text-slate-300' : 'bg-slate-800 border-slate-600 text-cyan-300'}`}
                            >
                                {muted ? <VolumeX size={13} /> : <Volume2 size={13} />}
                            </button>
                            <button
                                onClick={() => {
                                    if (state.faults.epo) {
                                        setState(prev => ({ ...prev, faults: { ...prev.faults, epo: false } }));
                                        return;
                                    }
                                    if (!epoArmed) {
                                        setEpoArmed(true);
                                        setTimeout(() => setEpoArmed(false), 3000);
                                    } else {
                                        setEpoArmed(false);
                                        audioService.play('alarm_critical');
                                        setState(prev => ({ ...prev, faults: { ...prev.faults, epo: true } }));
                                        addLog('CRITICAL: 2N EPO ACTIVATED', 'ALARM');
                                    }
                                }}
                                className={`flex items-center gap-1 px-2.5 py-1 rounded border text-[11px] font-black ${state.faults.epo || epoArmed ? 'bg-red-600 border-white text-white animate-pulse' : 'bg-red-950/80 hover:bg-red-900 border-red-500/70 text-red-200'}`}
                            >
                                <OctagonAlert size={13} /> <span>{state.faults.epo ? 'RESET EPO' : epoArmed ? 'CONFIRM EPO' : 'EPO'}</span>
                            </button>
                        </div>
                    </div>
                </div>
                )}

                {/* MAIN WORKSPACE: MOBILE TABS OR DESKTOP LHS + SLD + DOCK */}
                {isMobile ? (
                    <div className="flex-1 overflow-auto">
                        {mobileTab === 'SLD' && (
                            <div className="h-full relative bg-slate-950 overflow-hidden">
                                <DualSLD
                                    state={state}
                                    onBreakerToggle={toggleBreaker}
                                    onComponentClick={setSelectedComp}
                                    blockedBreakerId={blockedBreakerId}
                                    highlightTarget={activeProcedure && !procedureCompleted ? activeProcedure.steps[stepIndex]?.expectedAction?.target : null}
                                />
                            </div>
                        )}
                        {mobileTab === 'METRICS' && (
                            <div className="p-3 space-y-3">
                                <DualDashboard state={state} />
                                <div className="h-44 rounded-xl overflow-hidden border border-slate-800">
                                    <DualWaveforms state={state} />
                                </div>
                            </div>
                        )}
                        {mobileTab === 'LOGS' && (
                            <div className="p-3 space-y-3">
                                <div className="bg-slate-900 rounded-xl p-3 border border-slate-800 h-56 overflow-auto font-mono text-[10px] space-y-1">
                                    {logs.map(l => (
                                        <div key={l.id} className="flex gap-2 text-slate-300">
                                            <span className="text-slate-500">{l.timestamp}</span>
                                            <span className={l.type === 'ALARM' || l.type === 'ERROR' ? 'text-red-400 font-bold' : 'text-cyan-300'}>{l.message}</span>
                                        </div>
                                    ))}
                                </div>
                                <div className="bg-slate-900 rounded-xl p-3 border border-slate-800 h-44">
                                    <VectorDiagram
                                        inverterPhase={state.voltages.busAPhase}
                                        bypassPhase={state.voltages.busBPhase}
                                        syncStatus={state.dsts.syncStatus}
                                        inverterFreq={state.frequencies.busA}
                                        bypassFreq={state.frequencies.busB}
                                        inverterVolt={state.voltages.busA}
                                        bypassVolt={state.voltages.busB}
                                        hideTabs
                                    />
                                </div>
                            </div>
                        )}
                        {mobileTab === 'PROCEDURES' && (
                            <div className="p-2">
                                <DualProcedurePanel
                                    procedure={activeProcedure}
                                    currentStepIndex={stepIndex}
                                    state={state}
                                    onNextStep={() => {
                                        if (!activeProcedure) return;
                                        if (stepIndex < activeProcedure.steps.length - 1) setStepIndex(i => i + 1);
                                        else setProcedureCompleted(true);
                                    }}
                                    onSelectProcedure={selectProcedure}
                                    completed={procedureCompleted}
                                    procedures={PROCEDURES}
                                />
                            </div>
                        )}
                    </div>
                ) : (
                <div className="flex-1 flex min-h-0">
                    <div className="w-[156px] flex-none bg-slate-900/95 border-r border-slate-800">
                        <DualDashboard
                            state={state}
                            vertical
                            faultSlot={
                                <>
                                <FaultDropdown
                                    options={faultOptions}
                                    onClearAll={() => { setState(INITIAL_DUAL_STATE); addLog('All 2N Faults Cleared', 'INFO'); }}
                                />
                                <LHSGridControls
                                    mainsV={state.controls.mainsSetpointV ?? 415}
                                    mainsBV={state.controls.mainsBSetpointV ?? 415}
                                    bypassV={state.controls.bypassSetpointV ?? 415}
                                    freqHz={state.controls.freqSetpointHz ?? 50.0}
                                    mainsBFreqHz={state.controls.mainsBFreqHz ?? 50.0}
                                    bypassFreqHz={state.controls.bypassFreqHz ?? 50.0}
                                    onChangeMains={(v) => setState(s => ({ ...s, controls: { ...s.controls, mainsSetpointV: v } }))}
                                    onChangeMainsB={(v) => setState(s => ({ ...s, controls: { ...s.controls, mainsBSetpointV: v } }))}
                                    onChangeBypass={(v) => setState(s => ({ ...s, controls: { ...s.controls, bypassSetpointV: v } }))}
                                    onChangeFreq={(f) => setState(s => ({ ...s, controls: { ...s.controls, freqSetpointHz: f } }))}
                                    onChangeMainsBFreq={(f) => setState(s => ({ ...s, controls: { ...s.controls, mainsBFreqHz: f } }))}
                                    onChangeBypassFreq={(f) => setState(s => ({ ...s, controls: { ...s.controls, bypassFreqHz: f } }))}
                                />
                                </>
                            }
                        />
                    </div>

                    <div className="flex-1 flex flex-col min-w-0">
                        <div className="flex-1 min-h-0 relative bg-slate-950 overflow-hidden">
                            <DualSLD
                                state={state}
                                onBreakerToggle={toggleBreaker}
                                onComponentClick={setSelectedComp}
                                blockedBreakerId={blockedBreakerId}
                                highlightTarget={activeProcedure && !procedureCompleted ? activeProcedure.steps[stepIndex]?.expectedAction?.target : null}
                            />
                        </div>

                        {/* BOTTOM DOCK */}
                        <div className={`flex-none flex flex-col border-t border-slate-800 bg-slate-900 transition-all duration-200 ${bottomCollapsed ? 'h-8' : 'h-36'}`}>
                            {bottomCollapsed ? (
                                <div className="h-8 px-4 flex items-center justify-between bg-slate-900/95">
                                    <div className="flex items-center gap-4 text-[10px] font-mono text-slate-300">
                                        <span className="font-bold text-cyan-400">2N TELEMETRY DOCK</span>
                                        <span>BUS A: {state.voltages.busA.toFixed(0)}V</span>
                                        <span>BUS B: {state.voltages.busB.toFixed(0)}V</span>
                                        <span>DSTS: BUS {state.dsts.selectedSource} ({state.dsts.syncError.toFixed(1)}°)</span>
                                    </div>
                                    <button onClick={() => setBottomCollapsed(false)} className="text-[10px] font-bold text-cyan-400 px-2 py-0.5 rounded bg-slate-800 border border-slate-700">
                                        EXPAND ▲
                                    </button>
                                </div>
                            ) : (
                                <div className="flex-1 flex min-h-0">
                                    <div className="w-1/2 h-full border-r border-slate-800">
                                        <DualWaveforms state={state} />
                                    </div>
                                    <div className="w-1/2 h-full bg-slate-900 flex flex-col min-h-0">
                                        <div className="flex bg-slate-800/50 border-b border-slate-800">
                                            <button onClick={() => setRightTab('LOGS')} className={`flex-1 py-1 text-[10px] font-bold ${rightTab === 'LOGS' ? 'bg-slate-900 text-cyan-400 border-b-2 border-cyan-400' : 'text-slate-400'}`}>
                                                EVENT LOG
                                            </button>
                                            <button onClick={() => setRightTab('HEALTH')} className={`flex-1 py-1 text-[10px] font-bold ${rightTab === 'HEALTH' ? 'bg-slate-900 text-cyan-400 border-b-2 border-cyan-400' : 'text-slate-400'}`}>
                                                MODULE HEALTH
                                            </button>
                                            <button onClick={() => setRightTab('SYNC')} className={`flex-1 py-1 text-[10px] font-bold ${rightTab === 'SYNC' ? 'bg-slate-900 text-cyan-400 border-b-2 border-cyan-400' : 'text-slate-400'}`}>
                                                PHASE SYNC
                                            </button>
                                            <button onClick={() => setBottomCollapsed(true)} className="px-3 py-1 text-[10px] font-bold text-slate-400 hover:text-white border-l border-slate-800">
                                                ▼
                                            </button>
                                        </div>
                                        {rightTab === 'LOGS' ? (
                                            <div className="flex-1 overflow-auto p-2 font-mono text-[10px] space-y-1 relative">
                                                {logs.length > 0 && (
                                                    <div className="sticky top-0 float-right flex gap-1">
                                                        <button onClick={() => downloadLogsCSV(logs, 'ups-2n-dual-logs')} className="px-1.5 py-0.5 rounded bg-cyan-950 hover:bg-cyan-800 border border-cyan-600 text-[8px] font-bold text-cyan-200">
                                                            CSV
                                                        </button>
                                                        <button onClick={() => setLogs([])} className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[8px] font-bold text-slate-300">
                                                            CLEAR
                                                        </button>
                                                    </div>
                                                )}
                                                {logs.map(l => (
                                                    <div key={l.id} className="flex gap-2 text-slate-300">
                                                        <span className="text-slate-500">{l.timestamp}</span>
                                                        <span className={l.type === 'ALARM' || l.type === 'ERROR' ? 'text-red-400 font-bold' : 'text-cyan-300'}>{l.message}</span>
                                                    </div>
                                                ))}
                                            </div>
                                        ) : rightTab === 'HEALTH' ? (
                                            <div className="flex-1 p-2.5 grid grid-cols-2 gap-3 text-[10px] font-mono overflow-auto">
                                                {[
                                                    { name: 'TRAIN A (UPS-A)', t: state.trains.trainA, color: 'text-cyan-300' },
                                                    { name: 'TRAIN B (UPS-B)', t: state.trains.trainB, color: 'text-emerald-300' },
                                                ].map(({ name, t, color }) => (
                                                    <div key={name} className="bg-slate-950/80 border border-slate-800 rounded p-2 space-y-1">
                                                        <div className={`font-black text-[10px] border-b border-slate-800 pb-0.5 ${color}`}>{name}</div>
                                                        <div className="flex justify-between"><span className="text-slate-400">RECT / INV °C</span><span className={t.inverter.temperature > 80 ? 'text-amber-300 font-bold' : 'text-emerald-300'}>{t.rectifier.temperature.toFixed(0)}° / {t.inverter.temperature.toFixed(0)}°</span></div>
                                                        <div className="flex justify-between"><span className="text-slate-400">DC BUS / LOAD</span><span className="text-white">{t.dcBusVoltage.toFixed(0)}V · {t.inverter.loadPct.toFixed(0)}%</span></div>
                                                        <div className="flex justify-between"><span className="text-slate-400">BATT SoC / SoH</span><span className="text-cyan-300">{t.battery.chargeLevel.toFixed(0)}% / {t.battery.soh.toFixed(0)}%</span></div>
                                                    </div>
                                                ))}
                                            </div>
                                        ) : (
                                            <div className="flex-1 flex flex-col min-h-0">
                                                <div className="flex items-center gap-1 px-2 py-1 border-b border-slate-800 bg-slate-950/60">
                                                    <button onClick={() => setSyncMode('BUS_AB')} className={`px-2 py-0.5 rounded text-[9px] font-bold ${syncMode === 'BUS_AB' ? 'bg-cyan-700 text-white' : 'bg-slate-800 text-slate-300'}`}>
                                                        BUS-A ↔ BUS-B
                                                    </button>
                                                    <button onClick={() => setSyncMode('A_BYP')} className={`px-2 py-0.5 rounded text-[9px] font-bold ${syncMode === 'A_BYP' ? 'bg-cyan-700 text-white' : 'bg-slate-800 text-slate-300'}`}>
                                                        UPS-A ↔ BYP
                                                    </button>
                                                    <button onClick={() => setSyncMode('B_BYP')} className={`px-2 py-0.5 rounded text-[9px] font-bold ${syncMode === 'B_BYP' ? 'bg-cyan-700 text-white' : 'bg-slate-800 text-slate-300'}`}>
                                                        UPS-B ↔ BYP
                                                    </button>
                                                </div>
                                                <div className="flex-1 min-h-0">
                                                    <VectorDiagram
                                                        inverterPhase={syncMode === 'B_BYP' ? state.voltages.busBPhase : state.voltages.busAPhase}
                                                        bypassPhase={syncMode === 'BUS_AB' ? state.voltages.busBPhase : state.voltages.bypassPhase}
                                                        syncStatus={state.dsts.syncStatus}
                                                        inverterFreq={syncMode === 'B_BYP' ? state.frequencies.busB : state.frequencies.busA}
                                                        bypassFreq={syncMode === 'BUS_AB' ? state.frequencies.busB : (state.frequencies.bypass ?? 50.0)}
                                                        inverterVolt={syncMode === 'B_BYP' ? state.voltages.busB : state.voltages.busA}
                                                        bypassVolt={syncMode === 'BUS_AB' ? state.voltages.busB : (syncMode === 'B_BYP' ? state.voltages.bypassBInput : state.voltages.bypassAInput) * (110 / 415)}
                                                        hideTabs
                                                    />
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
                )}
            </div>

            {/* RIGHT COLUMN: 2N SOP DRAWER */}
            {!isMobile && (
            <div className={`${sopCollapsed ? 'w-10' : 'w-[238px]'} flex-none bg-slate-900 border-l border-slate-800 shadow-xl z-20 overflow-hidden transition-all duration-200 flex flex-col`}>
                <button
                    onClick={() => setSopCollapsed(c => !c)}
                    className="h-8 px-2 flex items-center justify-center border-b border-slate-800 bg-slate-950/60 hover:bg-slate-800 text-[10px] font-bold text-cyan-400"
                >
                    {sopCollapsed ? '«' : '» HIDE SOPs'}
                </button>
                {sopCollapsed ? (
                    <div className="flex-1 flex items-center justify-center cursor-pointer hover:bg-slate-800/40" onClick={() => setSopCollapsed(false)}>
                        <span className="text-[10px] font-black tracking-widest text-slate-400 uppercase [writing-mode:vertical-rl] rotate-180">2N SOPs</span>
                    </div>
                ) : (
                    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                        <div className="flex-1 min-h-0 overflow-y-auto">
                            <DualProcedurePanel
                                procedure={activeProcedure}
                                currentStepIndex={stepIndex}
                                state={state}
                                onNextStep={() => {
                                    if (!activeProcedure) return;
                                    if (stepIndex < activeProcedure.steps.length - 1) setStepIndex(i => i + 1);
                                    else setProcedureCompleted(true);
                                }}
                                onSelectProcedure={selectProcedure}
                                completed={procedureCompleted}
                                procedures={PROCEDURES}
                            />
                        </div>
                        <SyncOscilloscope
                            maxPhaseDiffDeg={Math.max(
                                Math.abs(state.dsts.syncError),
                                Math.abs(state.trains.trainA.staticSwitch.syncError),
                                Math.abs(state.trains.trainB.staticSwitch.syncError)
                            )}
                            maxFreqDiffHz={Math.max(
                                Math.abs(state.frequencies.busA - state.frequencies.busB),
                                Math.abs(state.frequencies.busA - (state.frequencies.bypass ?? state.frequencies.utilityA))
                            )}
                            bypassSecVolts={state.voltages.bypassAInput * (110 / 415)}
                            traces={[
                                {
                                    id: 'BUS_A',
                                    label: 'BUS A',
                                    volts: state.voltages.busA,
                                    phaseOffsetDeg: 0,
                                    color: '#22d3ee',
                                },
                                {
                                    id: 'BUS_B',
                                    label: 'BUS B',
                                    volts: state.voltages.busB,
                                    phaseOffsetDeg: state.dsts.syncError,
                                    color: '#34d399',
                                },
                                {
                                    id: 'BYP',
                                    label: 'BYP TR',
                                    volts: state.voltages.bypassAInput * (110 / 415),
                                    phaseOffsetDeg: state.trains.trainA.staticSwitch.syncError,
                                    color: '#f59e0b',
                                },
                                {
                                    id: 'DSTS',
                                    label: 'DSTS',
                                    volts: state.dsts.outputVolts,
                                    phaseOffsetDeg: state.dsts.selectedSource === 'B' ? state.dsts.syncError : 0,
                                    color: '#a855f7',
                                },
                            ]}
                        />
                    </div>
                )}
            </div>
            )}

            {isMobile && <MobileNav activeTab={mobileTab} onTabChange={setMobileTab} />}

            {showLab && (
                <div className="absolute top-12 right-4 z-50 bg-slate-900/95 border border-purple-500/60 p-3.5 rounded-lg shadow-2xl w-72 backdrop-blur-md space-y-3">
                    <div className="flex justify-between items-center border-b border-slate-800 pb-1.5">
                        <span className="text-xs font-black uppercase tracking-wider text-purple-300">2N Plant &amp; Load Lab</span>
                        <button onClick={() => setShowLab(false)} className="text-slate-400 hover:text-white text-xs">✕</button>
                    </div>
                    <VoltageControlCard
                        mainsV={state.controls.mainsSetpointV ?? 415}
                        bypassV={state.controls.bypassSetpointV ?? 415}
                        onChangeMains={(v) => setState(s => ({ ...s, controls: { ...s.controls, mainsSetpointV: v } }))}
                        onChangeBypass={(v) => setState(s => ({ ...s, controls: { ...s.controls, bypassSetpointV: v } }))}
                    />
                    <div>
                        <div className="flex justify-between text-[10px] font-bold text-slate-200 mb-1">
                            <span>PLANT LOAD SCALE</span>
                            <span className={state.controls.loadScalePct > 105 ? 'text-red-400 font-black' : 'text-cyan-300'}>{state.controls.loadScalePct}%</span>
                        </div>
                        <input
                            type="range"
                            min={20}
                            max={130}
                            step={5}
                            value={state.controls.loadScalePct}
                            onChange={(e) => setState(s => ({ ...s, controls: { ...s.controls, loadScalePct: Number(e.target.value) } }))}
                            className="w-full accent-cyan-400"
                        />
                    </div>
                    <button
                        onClick={() => setState(s => ({ ...s, controls: { ...s.controls, nonLinearLoad: !s.controls.nonLinearLoad } }))}
                        className={`w-full text-left text-xs p-2 rounded border font-bold ${state.controls.nonLinearLoad ? 'bg-amber-900/50 border-amber-500 text-amber-200' : 'bg-slate-800 border-slate-700 text-slate-300'}`}
                    >
                        Non-Linear IT Harmonics: {state.controls.nonLinearLoad ? 'ON' : 'OFF'}
                    </button>
                    <button
                        onClick={() => setState(s => ({ ...s, controls: { ...s.controls, gensetMode: !s.controls.gensetMode } }))}
                        className={`w-full text-left text-xs p-2 rounded border font-bold ${state.controls.gensetMode ? 'bg-cyan-900/50 border-cyan-500 text-cyan-200' : 'bg-slate-800 border-slate-700 text-slate-300'}`}
                    >
                        Diesel Genset Supply: {state.controls.gensetMode ? 'ON' : 'OFF'}
                    </button>
                    <div className="pt-2 border-t border-slate-800 space-y-1.5">
                        <div className="text-[9px] font-black uppercase tracking-wider text-emerald-300">1-Click Classroom Drills</div>
                        <button
                            onClick={() => { setState({ ...INITIAL_DUAL_STATE, faults: { ...INITIAL_DUAL_STATE.faults, mainsAFailure: true, mainsBFailure: true } }); setShowLab(false); addLog('DRILL: 2N Dual Mains Blackout', 'ALARM'); }}
                            className="w-full text-left text-[11px] p-1.5 rounded bg-slate-800 hover:bg-amber-900/40 border border-slate-700 text-slate-200"
                        >
                            ⚡ 2N Mains Blackout (Battery Ride-Through)
                        </button>
                        <button
                            onClick={() => { setState({ ...INITIAL_DUAL_STATE, faults: { ...INITIAL_DUAL_STATE.faults, busAShortCircuit: true } }); setShowLab(false); addLog('DRILL: ACDB-A Bus Short Failover', 'ALARM'); }}
                            className="w-full text-left text-[11px] p-1.5 rounded bg-slate-800 hover:bg-red-900/40 border border-slate-700 text-slate-200"
                        >
                            🔥 ACDB-A Bus Short (DSTS → Bus B)
                        </button>
                        <button
                            onClick={() => { setState({ ...INITIAL_DUAL_STATE, faults: { ...INITIAL_DUAL_STATE.faults, syncDrift: true }, controls: { ...INITIAL_DUAL_STATE.controls, loadScalePct: 125, gensetMode: true } }); setShowLab(false); addLog('DRILL: Out-of-Sync + 125% Overload', 'ALARM'); }}
                            className="w-full text-left text-[11px] p-1.5 rounded bg-slate-800 hover:bg-purple-900/40 border border-slate-700 text-slate-200"
                        >
                            🏭 Out-of-Sync + 125% Overload
                        </button>
                    </div>
                </div>
            )}

            <DualFaceplate componentId={selectedComp} state={state} onClose={() => setSelectedComp(null)} onAction={handleComponentAction} />
            {showQuickRef && <QuickReferenceCard onClose={() => setShowQuickRef(false)} />}
            <AlarmCoachModal alarm={coachAlarm} allAlarms={state.alarms} onSelectAlarm={setCoachAlarm} onClose={() => setCoachAlarm(null)} />
            {showShortcuts && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={() => setShowShortcuts(false)}>
                    <div className="bg-slate-900 border border-cyan-500/50 rounded-xl p-4 w-72 text-xs font-mono space-y-2 shadow-2xl" onClick={e => e.stopPropagation()}>
                        <div className="text-cyan-300 font-black uppercase border-b border-slate-800 pb-1">Keyboard Shortcuts</div>
                        <div className="flex justify-between"><span className="text-slate-400">Space</span><span className="text-white font-bold">Pause / Resume</span></div>
                        <div className="flex justify-between"><span className="text-slate-400">R</span><span className="text-white font-bold">Reset System</span></div>
                        <div className="flex justify-between"><span className="text-slate-400">1 / 2</span><span className="text-white font-bold">Single / Parallel</span></div>
                        <div className="flex justify-between"><span className="text-slate-400">?</span><span className="text-white font-bold">Toggle Help</span></div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default DualRedundantApp;
