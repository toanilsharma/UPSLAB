import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Home, RotateCcw, Zap, BookOpen, SlidersHorizontal, Volume2, VolumeX, OctagonAlert, Pause, Play, Undo2 } from 'lucide-react';
import { SLD } from './components/SLD';
import { Waveforms } from './components/Waveforms';
import { ProcedurePanel } from './components/ProcedurePanel';
import { Faceplate } from './components/Faceplate';
import { Dashboard } from './components/Dashboard';
import { FaultDropdown, FaultOption } from './components/FaultDropdown';
import { VectorDiagram } from './components/VectorDiagram';
import { MobileNav, MobileTab } from './components/MobileNav';
import { MobileHUD } from './components/MobileHUD';
import { TutorialOverlay, useTutorial } from './components/TutorialOverlay';
import { AchievementPanel, AchievementToast } from './components/AchievementPanel';
import { QuickReferenceCard } from './components/QuickReferenceCard';
import { AlarmCoachModal } from './components/AlarmCoachModal';
import { VoltageControlCard } from './components/VoltageControlCard';
import { LHSGridControls } from './components/LHSGridControls';
import { downloadLogsCSV } from './utils/exportLogs';
import { INITIAL_STATE, PROC_MAINT_BYPASS, PROC_RETURN_FROM_BYPASS, PROC_BLACK_START, PROC_COLD_START, PROC_EMERGENCY, PROC_FAILURE_RECOVERY } from './constants';
import { calculatePowerFlow } from './services/engine';
import { UPSController } from './services/UPSController';
import { SimulationState, BreakerId, Procedure, ComponentStatus, LogEntry, UPSMode, UPSCommand } from './types';
import { audioService } from './services/audioService';
import { achievementService, Achievement } from './services/achievementService';

interface AppProps {
    onReturnToMenu?: () => void;
    onSwitchMode?: (mode: 'SINGLE' | 'PARALLEL' | 'DUAL') => void;
}

const App: React.FC<AppProps> = ({ onReturnToMenu, onSwitchMode }) => {
    const [booted, setBooted] = useState(true);
    const [state, setState] = useState<SimulationState>(INITIAL_STATE);
    const [activeProcedure, setActiveProcedure] = useState<Procedure | null>(null);
    const [stepIndex, setStepIndex] = useState(0);
    const [procedureCompleted, setProcedureCompleted] = useState(false);
    const [failReason, setFailReason] = useState<string | null>(null);
    const [notification, setNotification] = useState<{ msg: string, type: 'error' | 'info' } | null>(null);
    const [showInstructor, setShowInstructor] = useState(false);
    const [mistakes, setMistakes] = useState(0);
    const [procedureStartTime, setProcedureStartTime] = useState<number>(0);
    const [examMode, setExamMode] = useState(false);

    // NEW FEATURES
    const { showTutorial, completeTutorial, skipTutorial, showHelp } = useTutorial();
    const [showAchievements, setShowAchievements] = useState(false);
    const [newAchievement, setNewAchievement] = useState<Achievement | null>(null);
    const [showQuickRef, setShowQuickRef] = useState(false);
    const [coachAlarm, setCoachAlarm] = useState<string | null>(null);
    const [autoMode, setAutoMode] = useState(true); // UPS Auto Mode - auto-recovery
    const [simSpeed, setSimSpeed] = useState<0 | 1 | 5>(1);
    const [prevBreakers, setPrevBreakers] = useState<Record<string, boolean> | null>(null);

    // MOBILE STATE
    const [isMobile, setIsMobile] = useState(false);
    const [mobileTab, setMobileTab] = useState<MobileTab>('SLD');

    // FACEPLATE & VISUAL FEEDBACK STATE
    const [selectedComp, setSelectedComp] = useState<string | null>(null);
    const [blockedBreakerId, setBlockedBreakerId] = useState<BreakerId | null>(null);
    const [alarmsAcked, setAlarmsAcked] = useState(false);
    const [muted, setMuted] = useState(!audioService.isEnabled());
    const [epoArmed, setEpoArmed] = useState(false);

    // LOGS & BOTTOM DOCK (Default to SYNC)
    const [logs, setLogs] = useState<LogEntry[]>([]);
    const [activeTab, setActiveTab] = useState<'METRICS' | 'LOGS' | 'SYNC'>('SYNC');
    const [bottomCollapsed, setBottomCollapsed] = useState(false);
    const [sopCollapsed, setSopCollapsed] = useState(false);
    const logContainerRef = useRef<HTMLDivElement>(null);

    const addLog = (message: string, type: LogEntry['type'] = 'INFO') => {
        const now = new Date();
        const ms = String(now.getMilliseconds()).padStart(3, '0');
        const entry: LogEntry = {
            id: Math.random().toString(36).substr(2, 9),
            timestamp: `${now.toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' })}.${ms}`,
            message,
            type
        };
        setLogs(prev => [entry, ...prev].slice(0, 100)); // Keep last 100
    };

    // Resize Listener for Mobile Detection
    useEffect(() => {
        const checkMobile = () => setIsMobile(window.innerWidth < 768);
        checkMobile();
        window.addEventListener('resize', checkMobile);
        return () => window.removeEventListener('resize', checkMobile);
    }, []);

    // Global Keyboard Shortcuts
    useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
            if (e.key === 'Escape') {
                setSelectedComp(null);
                setShowInstructor(false);
                setShowQuickRef(false);
                setShowAchievements(false);
            } else if (e.key === ' ') {
                e.preventDefault();
                setAlarmsAcked(true);
            } else if (e.key.toLowerCase() === 'f') {
                setShowInstructor(s => !s);
            } else if (e.key.toLowerCase() === 'r') {
                startProcedure('');
            } else if (e.key === '1') setSelectedComp('rectifier');
            else if (e.key === '2') setSelectedComp('inverter');
            else if (e.key === '3') setSelectedComp('staticSwitch');
            else if (e.key === '4') setSelectedComp('battery');
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, []);

    // Simulation Tick
    useEffect(() => {
        if (!booted || simSpeed === 0) return;

        const interval = setInterval(() => {
            if (failReason) return; // Stop physics on fail

            setState(prev => {
                // 1. Controller Logic (FSM & Protections)
                let next = UPSController.processTick(prev);

                // 2. Physics Engine
                next = calculatePowerFlow(next);

                // 3. AUTO MODE: Automatic recovery when conditions are met (IEC 62040-3 ±15% / ±5% Hz + hysteresis)
                if (autoMode && next.upsMode !== UPSMode.EMERGENCY_SHUTDOWN) {
                    const mainsOK = next.voltages.utilityInput >= 365 && next.voltages.utilityInput <= 465
                        && next.frequencies.utility >= 47.5 && next.frequencies.utility <= 52.5
                        && !next.faults.mainsFailure && !next.faults.dcBusShortCircuit;
                    const q1Closed = next.breakers.Q1;
                    const dcOK = next.voltages.dcBus > 180;

                    // Auto-start rectifier when mains is restored within tolerance and Q1 is closed
                    if (mainsOK && q1Closed && next.components.rectifier.status === ComponentStatus.OFF) {
                        next.components.rectifier.status = ComponentStatus.STARTING;
                        addLog('AUTO: Rectifier Starting (Mains Restored)', 'INFO');
                    }

                    // Auto-start inverter when DC bus is stable and rectifier is normal (disabled during SOPs)
                    if (dcOK && next.components.rectifier.status === ComponentStatus.NORMAL &&
                        next.components.inverter.status === ComponentStatus.OFF &&
                        !activeProcedure) {
                        next.components.inverter.status = ComponentStatus.STARTING;
                        addLog('AUTO: Inverter Starting (DC Stable)', 'INFO');
                    }

                    // Auto-transfer to inverter when inverter is ready, synced (<5°), and not forced to bypass
                    if (next.components.inverter.status === ComponentStatus.NORMAL &&
                        next.components.inverter.voltageOut > 99 &&
                        next.components.staticSwitch.mode === 'BYPASS' &&
                        !next.components.staticSwitch.forceBypass &&
                        next.components.staticSwitch.syncError < 5 &&
                        !next.faults.outputShortCircuit) {
                        next.components.staticSwitch.mode = 'INVERTER';
                        next.upsMode = UPSMode.ONLINE;
                        addLog('AUTO: Transferred to Inverter', 'INFO');
                    }
                }

                // Log Alarms
                const newAlarms = next.alarms.filter(a => !prev.alarms.includes(a));
                const resolvedAlarms = prev.alarms.filter(a => !next.alarms.includes(a));
                newAlarms.forEach(a => addLog(`ALARM: ${a}`, 'ALARM'));
                resolvedAlarms.forEach(a => addLog(`CLEARED: ${a}`, 'INFO'));
                if (newAlarms.length > 0) setAlarmsAcked(false);

                // Log Mode Changes
                if (prev.upsMode !== next.upsMode) {
                    addLog(`MODE CHANGE: ${next.upsMode}`, 'ACTION');
                }

                // Log Auto-Ops
                if (prev.components.staticSwitch.mode !== next.components.staticSwitch.mode) {
                    addLog(`STS TRANSFER: ${prev.components.staticSwitch.mode} -> ${next.components.staticSwitch.mode}`, 'ACTION');
                }

                return next;
            });
        }, simSpeed === 5 ? 40 : 200); // Dynamic physics tick rate
        return () => clearInterval(interval);
    }, [failReason, booted, autoMode, activeProcedure, simSpeed]);

    // Handle Breaker Toggle
    const toggleBreaker = useCallback((id: BreakerId) => {
        if (failReason) return;

        const currentState = state.breakers[id];
        const newState = !currentState;

        const check = UPSController.checkBreakerPermission(state, id, currentState); // currentState is "isClosed", so passing true means we are about to Open it? Wait.
        // checkBreakerPermission logic: isOpenOperation is true if we are Opening.
        // If currentState is true (Closed), we are Opening. So isOpenOperation = true.
        // If currentState is false (Open), we are Closing. So isOpenOperation = false.

        if (!check.allowed) {
            audioService.play('error');
            setBlockedBreakerId(id);
            setTimeout(() => setBlockedBreakerId(null), 700);
            setNotification({ msg: check.reason || 'Blocked', type: 'error' });
            addLog(`Interlock blocked ${id}: ${check.reason}`, 'ERROR');
            setTimeout(() => setNotification(null), 3000);
            if (activeProcedure) setMistakes(m => m + 1);
            return;
        }

        // Play sound effect
        audioService.play(!currentState ? 'breaker_close' : 'breaker_open');

        addLog(`Operator ${!currentState ? 'CLOSED' : 'OPENED'} Breaker ${id}`, 'ACTION');
        setPrevBreakers({ ...state.breakers });
        setState(prev => {
            const nextState = { ...prev, breakers: { ...prev.breakers, [id]: !currentState } };
            // Immediate tick to reflect voltage changes? Or wait? 
            // Better to wait for loop, but for responsiveness in UI we usually update state immediately.
            // Let's just update the breaker map.
            return nextState;
        });
    }, [state, failReason, activeProcedure]);

    // Handle Faceplate Actions
    const handleFaceplateAction = (action: string) => {
        if (!selectedComp) return;

        // Play sound
        if (action === 'START') audioService.play('component_start');
        else if (action === 'STOP') audioService.play('component_stop');
        else if (action === 'TO_BYPASS' || action === 'TO_INVERTER') audioService.play('static_switch');
        else audioService.play('button_click');

        addLog(`Command Sent to ${selectedComp.toUpperCase()}: ${action}`, 'ACTION');

        // Track inspection for achievements
        achievementService.onComponentInspected(selectedComp);

        setState(prev => {
            let cmd: UPSCommand | null = null;

            if (selectedComp === 'rectifier') {
                if (action === 'START') cmd = UPSCommand.RECT_ON;
                if (action === 'STOP') cmd = UPSCommand.RECT_OFF;
                if (action === 'RESET') cmd = UPSCommand.FAULT_RESET;
                if (action === 'BOOST') cmd = UPSCommand.RECT_BOOST;
                if (action === 'BOOST_OFF') cmd = UPSCommand.RECT_BOOST_OFF;
            }
            else if (selectedComp === 'inverter') {
                if (action === 'START') cmd = UPSCommand.INV_ON;
                if (action === 'STOP') cmd = UPSCommand.INV_OFF;
                if (action === 'RESET') cmd = UPSCommand.FAULT_RESET;
            }
            else if (selectedComp === 'staticSwitch') {
                if (action === 'TO_BYPASS') cmd = UPSCommand.TRANSFER_MAINT;
            }

            // Using Controller for Breakers/Rect/Inv, but STS logic was unique.
            // Let's use the executeCommand for Rect/Inv.

            if (cmd) {
                const res = UPSController.executeCommand(prev, cmd);
                if (res.log) addLog(res.log, res.log.includes('ERROR') ? 'ERROR' : 'ACTION');
                return res.newState;
            }

            // Fallback for STS (Manual Transfer with Safety Interlocks)
            const next = { ...prev };
            if (selectedComp === 'staticSwitch') {
                if (action === 'TO_BYPASS') {
                    const bypHealthy = next.breakers.Q2 && next.voltages.bypassInput >= 373.5 && next.voltages.bypassInput <= 456.5;
                    const syncDiff = Math.abs(next.voltages.inverterPhase - next.voltages.bypassPhase);
                    const wrappedSync = syncDiff > 180 ? 360 - syncDiff : syncDiff;
                    if (!bypHealthy) {
                        audioService.play('error');
                        setNotification({ msg: 'Transfer Blocked: Bypass Unavailable or Out of Tolerance (±10%)', type: 'error' });
                        setTimeout(() => setNotification(null), 3000);
                        return prev;
                    }
                    if (wrappedSync > 5) {
                        audioService.play('error');
                        setNotification({ msg: `Transfer Blocked: Out of Sync (${wrappedSync.toFixed(1)}° > 5°)`, type: 'error' });
                        setTimeout(() => setNotification(null), 3000);
                        return prev;
                    }
                    next.components.staticSwitch.mode = 'BYPASS';
                    next.components.staticSwitch.forceBypass = true;
                    addLog('Operator Forced STS to BYPASS', 'ACTION');
                    setNotification({ msg: 'Transfer Successful: Now on Bypass', type: 'info' });
                    setTimeout(() => setNotification(null), 3000);
                }
                if (action === 'TO_INVERTER') {
                    // Try return
                    if (next.components.inverter.status === ComponentStatus.NORMAL) {
                        next.components.staticSwitch.mode = 'INVERTER';
                        next.components.staticSwitch.forceBypass = false;
                        addLog('Operator Requested STS to INVERTER', 'ACTION');
                        setNotification({ msg: 'Transfer Successful: Now on Inverter', type: 'info' });
                        setTimeout(() => setNotification(null), 3000);
                    } else {
                        audioService.play('error');
                        setNotification({ msg: 'Transfer Failed: Inverter Not Ready', type: 'error' });
                        setTimeout(() => setNotification(null), 3000);
                    }
                }
            }
            return next;
        });
    };

    // Instructor Faults
    const injectFault = (type: string) => {
        audioService.play('alarm_warning');
        addLog(`FAULT INJECTION: ${type}`, 'ALARM');
        setState(prev => {
            const next = JSON.parse(JSON.stringify(prev)); // Deep clone
            if (type === 'UTILITY_LOSS') next.faults.mainsFailure = !next.faults.mainsFailure;
            if (type === 'RECTIFIER_FAULT') next.components.rectifier.status = ComponentStatus.FAULT;
            if (type === 'INVERTER_FAULT') next.components.inverter.status = ComponentStatus.FAULT;
            if (type === 'BATTERY_DRAIN') next.battery.chargeLevel = 10;
            // IEC 62040-3 / IEEE 142 Compliant Faults
            if (type === 'DC_CAPACITOR_FAIL') next.faults.dcLinkCapacitorFailure = !next.faults.dcLinkCapacitorFailure;
            if (type === 'GROUND_FAULT') next.faults.groundFault = !next.faults.groundFault;
            if (type === 'SYNC_DRIFT') next.faults.syncDrift = !next.faults.syncDrift;
            return calculatePowerFlow(next);
        });
    };

    // Procedure Logic (simplified for brevity, logic remains same)
    const startProcedure = (procId: string) => {
        if (procId === '') {
            setActiveProcedure(null);
            setStepIndex(0);
            setProcedureCompleted(false);
            setFailReason(null);
            setMistakes(0);
            setLogs([]);
            setState(INITIAL_STATE);
            setNewAchievement(null);
            return;
        }
        let proc;
        if (procId === 'maint_bypass') proc = PROC_MAINT_BYPASS;
        else if (procId === 'return_bypass') proc = PROC_RETURN_FROM_BYPASS;
        else if (procId === 'black_start') proc = PROC_BLACK_START;
        else if (procId === 'cold_start') proc = PROC_COLD_START;
        else if (procId === 'emergency') proc = PROC_EMERGENCY;
        else proc = PROC_FAILURE_RECOVERY;
        setActiveProcedure(proc);
        setStepIndex(0);
        setProcedureCompleted(false);
        setFailReason(null);
        setMistakes(0);
        setProcedureStartTime(Date.now()); // Track start time for achievements
        const startState = { ...INITIAL_STATE, ...proc.initialState };
        // Ensure Mode is set correctly for start state
        // (Simplification: assuming INITIAL_STATE has UPSMode.OFF or similar, and procedure overrides it if needed)

        setState(startState as SimulationState);
    };

    const nextStep = () => {
        if (!activeProcedure) return;

        if (stepIndex < activeProcedure.steps.length - 1) {
            audioService.play('success');
            setStepIndex(stepIndex + 1);
        } else {
            // Procedure complete!
            const timeElapsed = (Date.now() - procedureStartTime) / 1000;
            audioService.play('success');
            setProcedureCompleted(true);

            // Track achievement
            const newAchievements = achievementService.onProcedureComplete(
                activeProcedure.id,
                mistakes,
                timeElapsed
            );

            // Show achievement toast if any unlocked
            if (newAchievements.length > 0) {
                setNewAchievement(newAchievements[0]);
            }
        }
    };

    // Boot Screen Removed
    // if (!booted) return (...);

    // MAIN LAYOUT
    return (
        <div className={`flex h-screen w-screen overflow-hidden bg-slate-950 text-slate-200 font-sans selection:bg-cyan-500/30 ${isMobile ? 'pt-12 pb-16' : ''}`}>

            {/* MOBILE HUD */}
            {isMobile && <MobileHUD state={state} />}

            {/* MOBILE NAV */}
            {isMobile && <MobileNav activeTab={mobileTab} onTabChange={setMobileTab} />}

            {/* FACEPLATE MODAL */}
            {selectedComp && (
                <Faceplate
                    type={selectedComp}
                    data={selectedComp === 'battery' ? state.battery : state.components[selectedComp as keyof typeof state.components]}
                    onClose={() => setSelectedComp(null)}
                    onAction={handleFaceplateAction}
                />
            )}

            {/* NOTIFICATIONS */}
            {notification && (
                <div className="absolute top-32 left-1/2 -translate-x-1/2 z-50 bg-slate-800 text-white px-6 py-3 rounded shadow-2xl border-l-4 border-red-500 animate-slide-down">
                    {notification.msg}
                </div>
            )}

            {/* TUTORIAL OVERLAY */}
            <TutorialOverlay
                show={showTutorial}
                onComplete={completeTutorial}
                onSkip={skipTutorial}
            />

            {/* ACHIEVEMENT PANEL */}
            <AchievementPanel
                visible={showAchievements}
                onClose={() => setShowAchievements(false)}
            />

            {/* ACHIEVEMENT TOAST */}
            <AchievementToast
                achievement={newAchievement}
                onDismiss={() => setNewAchievement(null)}
            />

            {/* QUICK REFERENCE CARD (IEC 62040-3 / IEEE 142) */}
            <QuickReferenceCard
                visible={showQuickRef}
                onClose={() => setShowQuickRef(false)}
                state={state}
            />

            {/* LEFT COLUMN: SIMULATION */}
            <div className="flex-1 flex flex-col p-0 h-full min-h-0 min-w-0 relative">

                {/* TOP SLIM SCADA HEADER - HIDDEN ON MOBILE (Replaced by HUD) */}
                {!isMobile && (
                    <div className="flex-none flex flex-col bg-gradient-to-r from-slate-800 via-[#15233b] to-slate-800 border-b-2 border-cyan-400/50 shadow-[0_4px_16px_rgba(0,0,0,0.45)] z-10">
                        {/* Identity, Mode Pill, Inline Alarm Pill, & Lucide Command Bar */}
                        <div className="h-11 px-3 flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5 shrink-0">
                                <div className="flex items-center gap-1.5 cursor-pointer group" onClick={onReturnToMenu} title="Return to Mode Selector">
                                    <h1 className="text-base font-black italic text-white tracking-tighter leading-none group-hover:text-cyan-300 transition-colors">
                                        SafeOps <span className="text-cyan-400">UPS</span>
                                    </h1>
                                </div>
                                {onSwitchMode && (
                                    <div className="flex items-center gap-0.5 bg-slate-950 border-2 border-cyan-400/70 rounded-md p-0.5 text-[10px] font-black shadow-[0_0_12px_rgba(34,211,238,0.25)]">
                                        <span className="px-2 py-0.5 rounded bg-cyan-400 text-slate-950 shadow-sm tracking-wide">SINGLE</span>
                                        <button onClick={() => onSwitchMode('PARALLEL')} className="px-2 py-0.5 rounded text-slate-100 hover:text-white hover:bg-purple-600/60 transition-colors">PARALLEL</button>
                                        <button onClick={() => onSwitchMode('DUAL')} className="px-2 py-0.5 rounded text-slate-100 hover:text-white hover:bg-emerald-600/60 transition-colors">2N DUAL</button>
                                    </div>
                                )}
                                <span className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border flex items-center gap-1.5 ${
                                    state.upsMode === UPSMode.ONLINE ? 'bg-emerald-950/80 border-emerald-400/60 text-emerald-200' :
                                    state.upsMode === UPSMode.BATTERY_MODE ? 'bg-orange-950/80 border-orange-400/70 text-orange-200 animate-pulse' :
                                    state.upsMode === UPSMode.STATIC_BYPASS || state.upsMode === UPSMode.MAINT_BYPASS ? 'bg-amber-950/80 border-amber-400/60 text-amber-200' :
                                    state.upsMode === UPSMode.EMERGENCY_SHUTDOWN || state.upsMode === UPSMode.FAULT_LOCKOUT ? 'bg-red-950/90 border-red-400 text-red-200 animate-pulse' :
                                    'bg-slate-800 border-slate-600 text-slate-100'
                                }`}>
                                    <span className="w-1.5 h-1.5 rounded-full bg-current" />
                                    {state.upsMode.replace(/_/g, ' ')}
                                </span>
                                <span className="hidden lg:inline-flex items-center gap-1 text-[10px] font-mono font-semibold text-slate-100">
                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                                    110V · {state.frequencies.load.toFixed(1)}Hz
                                </span>
                            </div>

                            {/* Center: Inline ISA-18.2 Alarm Pill or Standard Badge */}
                            <div className="flex-1 flex justify-center min-w-0 px-2">
                                {state.alarms.length > 0 ? (
                                    <div className={`flex items-center gap-2 px-2.5 py-0.5 rounded border text-[10px] font-mono max-w-full ${alarmsAcked ? 'bg-amber-950/70 border-amber-500/60 text-amber-100' : 'bg-red-950/90 border-red-400 text-red-100 animate-pulse'}`}>
                                        <span className="font-black shrink-0">{alarmsAcked ? 'ACK' : `ALARM (${state.alarms.length})`}</span>
                                        <button onClick={() => setCoachAlarm(state.alarms[0])} className="truncate font-bold underline decoration-dotted hover:text-white text-left" title="Click for Why Did This Trigger?">
                                            {state.alarms[0]}
                                        </button>
                                        {!alarmsAcked && (
                                            <button
                                                onClick={() => { audioService.play('button_click'); setAlarmsAcked(true); addLog('Operator Acknowledged Active Alarms', 'ACTION'); }}
                                                className="px-1.5 py-0.2 bg-slate-900 hover:bg-slate-800 border border-white/30 rounded text-[9px] font-bold text-white shrink-0"
                                            >
                                                ACK
                                            </button>
                                        )}
                                    </div>
                                ) : (
                                    <span className="hidden xl:inline text-[10px] font-mono font-medium text-slate-200 tracking-wider uppercase">
                                        IEC 62040-3 VFI-SS-111 · IEEE 142 · IEEE 1188
                                    </span>
                                )}
                            </div>

                            {/* Right: Uniform Lucide Action Buttons */}
                            {(() => {
                                const activeFaultCount = [
                                    state.faults.mainsFailure,
                                    state.faults.bypassFailure,
                                    state.faults.dcBusShortCircuit,
                                    state.faults.outputShortCircuit,
                                    state.faults.batteryFault,
                                    state.faults.dcLinkCapacitorFailure,
                                    state.faults.groundFault,
                                    state.faults.syncDrift,
                                    state.components.rectifier.status === ComponentStatus.FAULT,
                                    state.components.inverter.status === ComponentStatus.FAULT,
                                    state.controls?.gensetMode,
                                    state.controls?.ecoMode,
                                    state.controls?.hvacFailure,
                                ].filter(Boolean).length;
                                return (
                                    <div className="flex items-center gap-1.5 shrink-0">
                                        <button onClick={() => setSimSpeed(s => s === 1 ? 5 : s === 5 ? 0 : 1)} className={`flex items-center gap-1 px-2 py-1 rounded border text-[11px] font-bold transition-colors ${simSpeed === 0 ? 'bg-amber-700/90 border-amber-400 text-white' : simSpeed === 5 ? 'bg-purple-700/90 border-purple-400 text-white' : 'bg-slate-800 border-slate-600 text-slate-100 hover:border-cyan-400'}`} title="Simulation Speed (1x / 5x / Pause)">
                                            {simSpeed === 0 ? <Pause size={12} /> : <Play size={12} />}
                                            <span>{simSpeed === 0 ? 'PAUSE' : `${simSpeed}×`}</span>
                                        </button>
                                        {prevBreakers && (
                                            <button
                                                onClick={() => {
                                                    setState(prev => ({ ...prev, breakers: prevBreakers as any }));
                                                    setPrevBreakers(null);
                                                    addLog('Operator UNDO last breaker action', 'ACTION');
                                                }}
                                                className="flex items-center gap-1 px-2 py-1 bg-slate-800 hover:bg-slate-700 border border-slate-600 hover:border-amber-400 rounded text-[11px] font-bold text-amber-300 transition-colors"
                                                title="Undo Last Breaker Action"
                                            >
                                                <Undo2 size={12} /> <span className="hidden xl:inline">UNDO</span>
                                            </button>
                                        )}
                                        <button onClick={onReturnToMenu} className="flex items-center gap-1 px-2.5 py-1 bg-slate-800 hover:bg-slate-700 border border-slate-600 hover:border-cyan-400 rounded text-[11px] font-bold text-white transition-colors" title="Home / Mode Selector">
                                            <Home size={13} /> <span className="hidden xl:inline">HOME</span>
                                        </button>
                                        <button onClick={() => startProcedure('')} className="flex items-center gap-1 px-2.5 py-1 bg-emerald-700/90 hover:bg-emerald-600 border border-emerald-400/60 rounded text-[11px] font-bold text-white transition-colors" title="Reset Simulator (R)">
                                            <RotateCcw size={13} /> <span className="hidden xl:inline">RESET</span>
                                        </button>
                                        <button onClick={() => setAutoMode(!autoMode)} className={`flex items-center gap-1 px-2.5 py-1 rounded border text-[11px] font-bold transition-colors ${autoMode ? 'bg-cyan-700/90 border-cyan-400/70 text-white' : 'bg-slate-800 border-slate-600 text-slate-200'}`} title={autoMode ? 'Auto-Recovery ON' : 'Manual Mode'}>
                                            <Zap size={13} /> <span>{autoMode ? 'AUTO' : 'MANUAL'}</span>
                                        </button>
                                        <button onClick={() => setShowQuickRef(!showQuickRef)} className={`flex items-center gap-1 px-2.5 py-1 rounded border text-[11px] font-bold transition-colors ${showQuickRef ? 'bg-cyan-600 border-cyan-300 text-white' : 'bg-slate-800 border-slate-600 text-slate-100 hover:text-white'}`} title="IEC/IEEE Quick Reference">
                                            <BookOpen size={13} /> <span className="hidden lg:inline">REF</span>
                                        </button>
                                        <button onClick={() => setShowInstructor(!showInstructor)} className={`flex items-center gap-1 px-2.5 py-1 rounded border text-[11px] font-bold transition-colors ${showInstructor ? 'bg-red-700 border-red-400 text-white' : 'bg-slate-800 border-slate-600 text-slate-100 hover:text-white'}`} title="Faults & Plant Lab (F)">
                                            <SlidersHorizontal size={13} /> <span>FAULTS</span>
                                            {activeFaultCount > 0 && (
                                                <span className="px-1 rounded-full bg-red-500 text-white text-[9px] font-black">{activeFaultCount}</span>
                                            )}
                                        </button>
                                        <button
                                            onClick={() => {
                                                const nextMuted = !muted;
                                                setMuted(nextMuted);
                                                audioService.setEnabled(!nextMuted);
                                            }}
                                            className={`p-1.5 rounded border transition-colors ${muted ? 'bg-slate-800 border-slate-600 text-slate-300' : 'bg-slate-800 border-slate-600 text-cyan-300 hover:text-white'}`}
                                            title={muted ? 'Unmute Audio' : 'Mute Audio'}
                                        >
                                            {muted ? <VolumeX size={13} /> : <Volume2 size={13} />}
                                        </button>
                                        <button
                                            onClick={() => {
                                                if (!epoArmed) {
                                                    setEpoArmed(true);
                                                    setTimeout(() => setEpoArmed(false), 3000);
                                                } else {
                                                    setEpoArmed(false);
                                                    audioService.play('alarm_critical');
                                                    setState(prev => UPSController.executeCommand(prev, UPSCommand.EPO).newState);
                                                    addLog('CRITICAL: EMERGENCY POWER OFF ACTIVATED', 'ALARM');
                                                }
                                            }}
                                            className={`flex items-center gap-1 px-2.5 py-1 rounded border text-[11px] font-black transition-all ${epoArmed ? 'bg-red-600 border-white text-white animate-pulse shadow-[0_0_12px_#ef4444]' : 'bg-red-950/80 hover:bg-red-900 border-red-500/70 text-red-200'}`}
                                            title="Two-Step Guarded Emergency Power Off"
                                        >
                                            <OctagonAlert size={13} /> <span>{epoArmed ? 'CONFIRM EPO' : 'EPO'}</span>
                                        </button>
                                    </div>
                                );
                            })()}
                        </div>
                    </div>
                )}

                {/* Instructor Panel */}
                {showInstructor && (
                    <div className="absolute top-12 right-4 z-40 bg-slate-900 border border-red-600/50 p-4 rounded shadow-2xl w-72 backdrop-blur-md">
                        <h3 className="text-red-400 font-bold mb-2 text-xs uppercase tracking-wider">Failure Injection</h3>
                        <div className="space-y-2">
                            <button onClick={() => injectFault('UTILITY_LOSS')} className="w-full text-left text-xs p-2 bg-slate-800 hover:bg-red-900/50 rounded border border-slate-700">Trip Mains Input</button>
                            <button onClick={() => injectFault('RECTIFIER_FAULT')} className="w-full text-left text-xs p-2 bg-slate-800 hover:bg-red-900/50 rounded border border-slate-700">Fail Rectifier IGBTs</button>
                            <button onClick={() => injectFault('INVERTER_FAULT')} className="w-full text-left text-xs p-2 bg-slate-800 hover:bg-red-900/50 rounded border border-slate-700">Fail Inverter Module</button>
                            <button onClick={() => injectFault('BATTERY_DRAIN')} className="w-full text-left text-xs p-2 bg-slate-800 hover:bg-red-900/50 rounded border border-slate-700">Simulate Battery Failure</button>
                        </div>
                        <h3 className="text-orange-400 font-bold mt-4 mb-2 text-xs uppercase tracking-wider">IEC/IEEE Faults</h3>
                        <div className="space-y-2">
                            <button onClick={() => injectFault('DC_CAPACITOR_FAIL')} className={`w-full text-left text-xs p-2 rounded border ${state.faults.dcLinkCapacitorFailure ? 'bg-orange-900 border-orange-500 text-orange-200' : 'bg-slate-800 hover:bg-orange-900/50 border-slate-700'}`}>
                                DC Link Capacitor Fail {state.faults.dcLinkCapacitorFailure && '✓'}
                                <div className="text-[9px] text-slate-400 mt-0.5">IEC 62040-3 §6.4</div>
                            </button>
                            <button onClick={() => injectFault('GROUND_FAULT')} className={`w-full text-left text-xs p-2 rounded border ${state.faults.groundFault ? 'bg-orange-900 border-orange-500 text-orange-200' : 'bg-slate-800 hover:bg-orange-900/50 border-slate-700'}`}>
                                Ground Fault {state.faults.groundFault && '✓'}
                                <div className="text-[9px] text-slate-400 mt-0.5">IEEE 142 (HRG)</div>
                            </button>
                            <button onClick={() => injectFault('SYNC_DRIFT')} className={`w-full text-left text-xs p-2 rounded border ${state.faults.syncDrift ? 'bg-orange-900 border-orange-500 text-orange-200' : 'bg-slate-800 hover:bg-orange-900/50 border-slate-700'}`}>
                                Sync Drift {state.faults.syncDrift && '✓'}
                                <div className="text-[9px] text-slate-400 mt-0.5">IEC 62040-3 §5.3.4</div>
                            </button>
                        </div>

                        <h3 className="text-cyan-400 font-bold mt-4 mb-2 text-xs uppercase tracking-wider border-t border-slate-700 pt-3">Plant &amp; Load Lab</h3>
                        <div className="space-y-2.5">
                            <VoltageControlCard
                                mainsV={state.controls?.mainsSetpointV ?? 415}
                                bypassV={state.controls?.bypassSetpointV ?? 415}
                                onChangeMains={(v) => setState(prev => ({ ...prev, controls: { ...(prev.controls || { loadScalePct: 100, nonLinearLoad: true, gensetMode: false, ecoMode: false }), mainsSetpointV: v } }))}
                                onChangeBypass={(v) => setState(prev => ({ ...prev, controls: { ...(prev.controls || { loadScalePct: 100, nonLinearLoad: true, gensetMode: false, ecoMode: false }), bypassSetpointV: v } }))}
                            />
                            <div>
                                <div className="flex justify-between text-[11px] mb-1">
                                    <span className="text-slate-400">Load Demand</span>
                                    <span className={`font-mono font-bold ${(state.controls?.loadScalePct ?? 100) > 100 ? 'text-red-400' : 'text-cyan-400'}`}>
                                        {state.controls?.loadScalePct ?? 100}%
                                    </span>
                                </div>
                                <input
                                    type="range"
                                    min={20}
                                    max={130}
                                    step={5}
                                    value={state.controls?.loadScalePct ?? 100}
                                    onChange={(e) => {
                                        const val = Number(e.target.value);
                                        setState(prev => ({
                                            ...prev,
                                            controls: { ...(prev.controls || { loadScalePct: 100, nonLinearLoad: true, gensetMode: false, ecoMode: false }), loadScalePct: val }
                                        }));
                                    }}
                                    className="w-full accent-cyan-500 cursor-pointer"
                                />
                            </div>
                            <div className="grid grid-cols-2 gap-1.5">
                                <button
                                    onClick={() => setState(prev => ({
                                        ...prev,
                                        controls: { ...(prev.controls || { loadScalePct: 100, nonLinearLoad: true, gensetMode: false, ecoMode: false }), nonLinearLoad: !(prev.controls?.nonLinearLoad ?? true) }
                                    }))}
                                    className={`text-[10px] p-1.5 rounded border font-bold ${state.controls?.nonLinearLoad ?? true ? 'bg-cyan-900/60 border-cyan-500 text-cyan-200' : 'bg-slate-800 border-slate-700 text-slate-300'}`}
                                >
                                    {(state.controls?.nonLinearLoad ?? true) ? 'Non-Linear IT' : 'Linear Load'}
                                </button>
                                <button
                                    onClick={() => setState(prev => ({
                                        ...prev,
                                        controls: { ...(prev.controls || { loadScalePct: 100, nonLinearLoad: true, gensetMode: false, ecoMode: false }), gensetMode: !prev.controls?.gensetMode }
                                    }))}
                                    className={`text-[10px] p-1.5 rounded border font-bold ${state.controls?.gensetMode ? 'bg-amber-900/60 border-amber-500 text-amber-200' : 'bg-slate-800 border-slate-700 text-slate-300'}`}
                                >
                                    {state.controls?.gensetMode ? '⛽ Genset' : '🏭 Utility'}
                                </button>
                            </div>
                            <button
                                onClick={() => setState(prev => ({
                                    ...prev,
                                    controls: { ...(prev.controls || { loadScalePct: 100, nonLinearLoad: true, gensetMode: false, ecoMode: false }), ecoMode: !prev.controls?.ecoMode }
                                }))}
                                className={`w-full text-left text-xs p-2 rounded border ${state.controls?.ecoMode ? 'bg-emerald-900/60 border-emerald-500 text-emerald-200' : 'bg-slate-800 border-slate-700 text-slate-300'}`}
                            >
                                ECO High-Efficiency Mode {state.controls?.ecoMode && '✓'}
                                <div className="text-[9px] text-slate-400 mt-0.5">IEC 62040-3 VFD/ECO (&lt;2ms transfer)</div>
                            </button>
                            <button
                                onClick={() => setState(prev => ({
                                    ...prev,
                                    controls: { ...(prev.controls || { loadScalePct: 100, nonLinearLoad: true, gensetMode: false, ecoMode: false }), hvacFailure: !prev.controls?.hvacFailure }
                                }))}
                                className={`w-full text-left text-xs p-2 rounded border ${state.controls?.hvacFailure ? 'bg-red-900/60 border-red-500 text-red-200' : 'bg-slate-800 border-slate-700 text-slate-300'}`}
                            >
                                ❄️ HVAC Room Fail (42°C) {state.controls?.hvacFailure && '✓'}
                                <div className="text-[9px] text-slate-400 mt-0.5">Battery &amp; Power Electronics Overtemp</div>
                            </button>
                        </div>

                        <h3 className="text-emerald-400 font-bold mt-4 mb-2 text-xs uppercase tracking-wider border-t border-slate-700 pt-3">Scenario Presets</h3>
                        <div className="space-y-1.5">
                            <button
                                onClick={() => {
                                    setState(prev => ({
                                        ...INITIAL_STATE,
                                        controls: {
                                            loadScalePct: 45,
                                            nonLinearLoad: true,
                                            gensetMode: false,
                                            ecoMode: true,
                                            mainsSetpointV: prev.controls?.mainsSetpointV ?? 415,
                                            bypassSetpointV: prev.controls?.bypassSetpointV ?? 415,
                                        }
                                    }));
                                    setCoachAlarm(null);
                                    addLog('PRESET: Data Center ECO Mode (45% Load)', 'INFO');
                                    setShowInstructor(false);
                                }}
                                className="w-full text-left text-[11px] p-1.5 rounded bg-slate-800 hover:bg-emerald-900/40 border border-slate-700 text-slate-200"
                            >
                                🏢 Data Center Tier IV (ECO 45%)
                            </button>
                            <button
                                onClick={() => {
                                    setState(prev => ({
                                        ...INITIAL_STATE,
                                        faults: { ...INITIAL_STATE.faults, mainsFailure: true },
                                        controls: {
                                            loadScalePct: 85,
                                            nonLinearLoad: true,
                                            gensetMode: true,
                                            ecoMode: false,
                                            mainsSetpointV: prev.controls?.mainsSetpointV ?? 415,
                                            bypassSetpointV: prev.controls?.bypassSetpointV ?? 415,
                                        }
                                    }));
                                    setCoachAlarm(null);
                                    addLog('PRESET: Hospital Genset Blackout (85% Load)', 'ALARM');
                                    setShowInstructor(false);
                                }}
                                className="w-full text-left text-[11px] p-1.5 rounded bg-slate-800 hover:bg-amber-900/40 border border-slate-700 text-slate-200"
                            >
                                🏥 Hospital Blackout (Battery 85%)
                            </button>
                            <button
                                onClick={() => {
                                    setState({
                                        ...INITIAL_STATE,
                                        faults: { ...INITIAL_STATE.faults, dcLinkCapacitorFailure: true },
                                        controls: { loadScalePct: 120, nonLinearLoad: true, gensetMode: false, ecoMode: false }
                                    });
                                    addLog('PRESET: Factory Harmonic Overload (120%)', 'ALARM');
                                    setShowInstructor(false);
                                }}
                                className="w-full text-left text-[11px] p-1.5 rounded bg-slate-800 hover:bg-red-900/40 border border-slate-700 text-slate-200"
                            >
                                🏭 Factory Overload (120% + Ripple)
                            </button>
                        </div>
                    </div>
                )}

                {/* MAIN CONTENT AREA: Render based on Tab (Mobile) or Grid (Desktop) */}
                {isMobile ? (
                    <div className="flex-1 overflow-auto">
                        {mobileTab === 'SLD' && (
                            <div className="h-full relative bg-slate-900 overflow-hidden">
                                <SLD state={state} onBreakerToggle={toggleBreaker} onComponentClick={setSelectedComp} />
                                <div className="absolute bottom-4 left-4 right-4 flex gap-2 overflow-x-auto pb-2 scrollbar-none z-10">
                                    <button onClick={() => startProcedure('')} className="shrink-0 px-4 py-2 bg-green-600 rounded text-xs font-bold">RESET</button>
                                    <button onClick={() => setAutoMode(!autoMode)} className={`shrink-0 px-4 py-2 rounded text-xs font-bold ${autoMode ? 'bg-emerald-700' : 'bg-slate-700'}`}>{autoMode ? 'AUTO' : 'MANUAL'}</button>
                                    <button onClick={() => setShowQuickRef(true)} className="shrink-0 px-4 py-2 bg-cyan-700 rounded text-xs font-bold">IEC REF</button>
                                    <button onClick={() => setShowInstructor(true)} className="shrink-0 px-4 py-2 bg-red-700 rounded text-xs font-bold">FAULTS</button>
                                </div>
                            </div>
                        )}
                        {mobileTab === 'METRICS' && (
                            <div className="p-4 space-y-6">
                                <Dashboard state={state} />
                                <div className="bg-slate-900 rounded-xl p-4 border border-slate-800">
                                    <h3 className="text-cyan-400 text-xs font-black uppercase tracking-widest mb-4">Module Health</h3>
                                    <div className="grid grid-cols-2 gap-4 text-sm font-mono">
                                        <div className="flex flex-col">
                                            <span className="text-[10px] text-slate-500">RECT TEMP</span>
                                            <span className={state.components.rectifier.temperature > 60 ? 'text-orange-400' : 'text-green-400'}>{state.components.rectifier.temperature.toFixed(1)}°C</span>
                                        </div>
                                        <div className="flex flex-col">
                                            <span className="text-[10px] text-slate-500">INV TEMP</span>
                                            <span className={state.components.inverter.temperature > 60 ? 'text-orange-400' : 'text-green-400'}>{state.components.inverter.temperature.toFixed(1)}°C</span>
                                        </div>
                                        <div className="flex flex-col">
                                            <span className="text-[10px] text-slate-500">SYNC PHASE</span>
                                            <span className="text-white">{state.components.staticSwitch.syncError.toFixed(2)}°</span>
                                        </div>
                                        <div className="flex flex-col">
                                            <span className="text-[10px] text-slate-500">EFFICIENCY</span>
                                            <span className="text-cyan-400">{(state.components.inverter.efficiency * 100).toFixed(1)}%</span>
                                        </div>
                                    </div>
                                </div>
                                <div className="bg-slate-900 rounded-xl p-4 border border-slate-800">
                                    <h3 className="text-cyan-400 text-xs font-black uppercase tracking-widest mb-4">Waveforms</h3>
                                    <div className="h-48">
                                        <Waveforms state={state} />
                                    </div>
                                </div>
                            </div>
                        )}
                        {mobileTab === 'LOGS' && (
                            <div className="p-4 flex flex-col h-full gap-4">
                                <div className="bg-slate-900 rounded-xl p-4 border border-slate-800 flex-1 flex flex-col min-h-0">
                                    <h3 className="text-cyan-400 text-xs font-black uppercase tracking-widest mb-4">Event Log</h3>
                                    <div className="flex-1 overflow-auto font-mono text-[11px] space-y-2">
                                        {logs.map(l => (
                                            <div key={l.id} className="flex gap-2 text-slate-300 border-b border-slate-800/50 pb-1">
                                                <span className="text-slate-500 w-16 shrink-0">{l.timestamp}</span>
                                                <span className={l.type === 'ALARM' ? 'text-red-400 font-bold' : l.type === 'ACTION' ? 'text-cyan-400' : ''}>{l.message}</span>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                                <div className="bg-slate-900 rounded-xl p-4 border border-slate-800 h-64">
                                    <h3 className="text-cyan-400 text-xs font-black uppercase tracking-widest mb-4">Vector Sync</h3>
                                    <div className="h-full flex items-center justify-center">
                                        <VectorDiagram inverterPhase={state.voltages.inverterPhase} bypassPhase={state.voltages.bypassPhase} syncStatus={state.components.staticSwitch.syncStatus} />
                                    </div>
                                </div>
                            </div>
                        )}
                        {mobileTab === 'PROCEDURES' && (
                            <div className="p-4">
                                <ProcedurePanel procedure={activeProcedure} currentStepIndex={stepIndex} state={state} onNextStep={nextStep} onSelectProcedure={startProcedure} completed={procedureCompleted} failedReason={failReason} mistakeCount={mistakes} />
                            </div>
                        )}
                    </div>
                ) : (
                    <div className="flex-1 flex min-h-0">
                        {/* LHS VERTICAL TELEMETRY SIDEBAR (w-36 = 144px + Faults Lab) */}
                        <div className="w-36 flex-none bg-slate-900/95 border-r border-slate-800">
                            <Dashboard
                                state={state}
                                vertical
                                faultSlot={
                                    <>
                                    <FaultDropdown
                                        options={[
                                            {
                                                id: 'mainsFailure',
                                                label: 'Mains Input Fail',
                                                detail: 'Utility-A 0V → Battery mode',
                                                category: 'SOURCE',
                                                active: Boolean(state.faults.mainsFailure),
                                                onToggle: () => {
                                                    setState(s => ({ ...s, faults: { ...s.faults, mainsFailure: !s.faults.mainsFailure } }));
                                                    addLog(state.faults.mainsFailure ? 'Mains Input Restored' : 'FAULT: Mains Input Failure (Utility-A 0V)', 'ALARM');
                                                },
                                            },
                                            {
                                                id: 'bypassFailure',
                                                label: 'Bypass Supply Fail',
                                                detail: 'Utility-B 0V → Bypass blocked',
                                                category: 'SOURCE',
                                                active: Boolean(state.faults.bypassFailure),
                                                onToggle: () => {
                                                    setState(s => ({ ...s, faults: { ...s.faults, bypassFailure: !s.faults.bypassFailure } }));
                                                    addLog(state.faults.bypassFailure ? 'Bypass Supply Restored' : 'FAULT: Bypass Supply Failure (Utility-B 0V)', 'ALARM');
                                                },
                                            },
                                            {
                                                id: 'gensetMode',
                                                label: 'Genset Supply',
                                                detail: '±0.35Hz governor hunt',
                                                category: 'SOURCE',
                                                active: Boolean(state.controls?.gensetMode),
                                                onToggle: () => setState(s => ({ ...s, controls: { ...(s.controls || { loadScalePct: 100, nonLinearLoad: true, gensetMode: false, ecoMode: false }), gensetMode: !s.controls?.gensetMode } })),
                                            },
                                            {
                                                id: 'dcBusShortCircuit',
                                                label: 'DC Bus Short Circuit',
                                                detail: 'Trips Q1 & QF1 → Static Bypass',
                                                category: 'SHORT',
                                                active: Boolean(state.faults.dcBusShortCircuit),
                                                onToggle: () => {
                                                    setState(s => ({ ...s, faults: { ...s.faults, dcBusShortCircuit: !s.faults.dcBusShortCircuit } }));
                                                    addLog(state.faults.dcBusShortCircuit ? 'DC Bus Short Cleared' : 'CRITICAL FAULT: DC Bus Short Circuit', 'ALARM');
                                                },
                                            },
                                            {
                                                id: 'outputShortCircuit',
                                                label: 'Output Short Circuit',
                                                detail: 'Trips Q4 & Loads → Overcurrent',
                                                category: 'SHORT',
                                                active: Boolean(state.faults.outputShortCircuit),
                                                onToggle: () => {
                                                    setState(s => ({ ...s, faults: { ...s.faults, outputShortCircuit: !s.faults.outputShortCircuit } }));
                                                    addLog(state.faults.outputShortCircuit ? 'Output Short Cleared' : 'CRITICAL FAULT: Output Bus Short Circuit', 'ALARM');
                                                },
                                            },
                                            {
                                                id: 'rectifierFault',
                                                label: 'Rectifier IGBT Fault',
                                                detail: 'Rectifier trips → Battery DC',
                                                category: 'POWER',
                                                active: state.components.rectifier.status === ComponentStatus.FAULT,
                                                onToggle: () => {
                                                    const isFault = state.components.rectifier.status === ComponentStatus.FAULT;
                                                    setState(s => ({ ...s, components: { ...s.components, rectifier: { ...s.components.rectifier, status: isFault ? ComponentStatus.NORMAL : ComponentStatus.FAULT } } }));
                                                    addLog(isFault ? 'Rectifier Fault Cleared' : 'FAULT: Rectifier IGBT Trip', 'ALARM');
                                                },
                                            },
                                            {
                                                id: 'inverterFault',
                                                label: 'Inverter Module Fault',
                                                detail: 'Inverter trips → STS Bypass',
                                                category: 'POWER',
                                                active: state.components.inverter.status === ComponentStatus.FAULT,
                                                onToggle: () => {
                                                    const isFault = state.components.inverter.status === ComponentStatus.FAULT;
                                                    setState(s => ({ ...s, components: { ...s.components, inverter: { ...s.components.inverter, status: isFault ? ComponentStatus.NORMAL : ComponentStatus.FAULT } } }));
                                                    addLog(isFault ? 'Inverter Fault Cleared' : 'FAULT: Inverter Module Trip', 'ALARM');
                                                },
                                            },
                                            {
                                                id: 'batteryFault',
                                                label: 'Battery String Fault',
                                                detail: 'Open string / 0V backup',
                                                category: 'POWER',
                                                active: Boolean(state.faults.batteryFault),
                                                onToggle: () => {
                                                    setState(s => ({ ...s, faults: { ...s.faults, batteryFault: !s.faults.batteryFault } }));
                                                    addLog(state.faults.batteryFault ? 'Battery String Restored' : 'FAULT: Battery String Open/Fault', 'ALARM');
                                                },
                                            },
                                            {
                                                id: 'dcLinkCapacitorFailure',
                                                label: 'DC Capacitor Fail',
                                                detail: 'IEC 62040-3 100Hz ±50V ripple',
                                                category: 'STD',
                                                active: state.faults.dcLinkCapacitorFailure,
                                                onToggle: () => injectFault('DC_CAPACITOR_FAIL'),
                                            },
                                            {
                                                id: 'groundFault',
                                                label: 'Ground Fault (HRG)',
                                                detail: 'IEEE 142 High-Res Ground',
                                                category: 'STD',
                                                active: state.faults.groundFault,
                                                onToggle: () => injectFault('GROUND_FAULT'),
                                            },
                                            {
                                                id: 'syncDrift',
                                                label: 'Sync Drift (PLL)',
                                                detail: '±2.5Hz drift → Blocks transfer',
                                                category: 'STD',
                                                active: state.faults.syncDrift,
                                                onToggle: () => injectFault('SYNC_DRIFT'),
                                            },
                                            {
                                                id: 'hvacFailure',
                                                label: 'HVAC / Overtemp',
                                                detail: '42°C room → Thermal derate',
                                                category: 'STD',
                                                active: Boolean(state.controls?.hvacFailure),
                                                onToggle: () => setState(s => ({ ...s, controls: { ...(s.controls || { loadScalePct: 100, nonLinearLoad: true, gensetMode: false, ecoMode: false }), hvacFailure: !s.controls?.hvacFailure } })),
                                            },
                                        ] as FaultOption[]}
                                        onClearAll={() => {
                                            setState(INITIAL_STATE);
                                            addLog('All Faults Cleared - System Restored to Nominal', 'INFO');
                                        }}
                                    />
                                    <LHSGridControls
                                        mainsV={state.controls?.mainsSetpointV ?? 415}
                                        bypassV={state.controls?.bypassSetpointV ?? 415}
                                        freqHz={state.controls?.freqSetpointHz ?? 50.0}
                                        bypassFreqHz={state.controls?.bypassFreqHz ?? 50.0}
                                        onChangeMains={(v) => setState(prev => ({ ...prev, controls: { ...(prev.controls || { loadScalePct: 100, nonLinearLoad: true, gensetMode: false, ecoMode: false }), mainsSetpointV: v } }))}
                                        onChangeBypass={(v) => setState(prev => ({ ...prev, controls: { ...(prev.controls || { loadScalePct: 100, nonLinearLoad: true, gensetMode: false, ecoMode: false }), bypassSetpointV: v } }))}
                                        onChangeFreq={(f) => setState(prev => ({ ...prev, controls: { ...(prev.controls || { loadScalePct: 100, nonLinearLoad: true, gensetMode: false, ecoMode: false }), freqSetpointHz: f } }))}
                                        onChangeBypassFreq={(f) => setState(prev => ({ ...prev, controls: { ...(prev.controls || { loadScalePct: 100, nonLinearLoad: true, gensetMode: false, ecoMode: false }), bypassFreqHz: f } }))}
                                    />
                                    </>
                                }
                            />
                        </div>

                        {/* CENTER SLD + BOTTOM DOCK */}
                        <div className="flex-1 flex flex-col min-w-0">
                            <div className="flex-1 min-h-0 relative bg-slate-900 overflow-hidden">
                            {/* Interactive SLD Hint Banner - Bottom left corner to avoid covering components */}
                            <div className="absolute bottom-2 left-2 z-30 bg-slate-800/90 px-3 py-1 rounded border border-cyan-500/40 shadow-lg">
                                <span className="text-cyan-400 text-[10px] font-bold">💡 Click switches to toggle • Click components for faceplate</span>
                            </div>
                            <SLD
                                state={state}
                                onBreakerToggle={toggleBreaker}
                                onComponentClick={setSelectedComp}
                                blockedBreakerId={blockedBreakerId}
                                highlightTarget={!examMode && activeProcedure && !procedureCompleted ? activeProcedure.steps[stepIndex]?.expectedAction?.target : null}
                            />
                        </div>

                        {/* BOTTOM PANEL: METRICS & WAVES (Compact h-32 dock) */}
                        <div className={`flex-none flex flex-col border-t border-slate-800 bg-slate-900 transition-all duration-200 ${bottomCollapsed ? 'h-8' : 'h-32'}`}>
                            {bottomCollapsed ? (
                                <div className="h-8 px-4 flex items-center justify-between bg-slate-900/95">
                                    <div className="flex items-center gap-4 text-[10px] font-mono text-slate-400">
                                        <span className="font-bold text-cyan-400 tracking-wider uppercase">Telemetry Dock</span>
                                        <span>THD: {(state.components.inverter.thd || 0).toFixed(1)}%</span>
                                        <span>SYNC: {state.components.staticSwitch.syncError.toFixed(1)}°</span>
                                        <span>ALARMS: {state.alarms.length}</span>
                                    </div>
                                    <button onClick={() => setBottomCollapsed(false)} className="text-[10px] font-bold text-cyan-400 hover:text-white px-2 py-0.5 rounded bg-slate-800 border border-slate-700">
                                        EXPAND ▲
                                    </button>
                                </div>
                            ) : (
                                <div className="flex-1 flex gap-0 min-h-0">
                                    <div className="w-1/2 h-full border-r border-slate-800 flex flex-col justify-center">
                                        <Waveforms state={state} />
                                    </div>
                                    <div className="w-1/2 h-full bg-slate-900 flex flex-col min-h-0">
                                        <div className="flex bg-slate-800/50 border-b border-slate-800">
                                            <button onClick={() => setActiveTab('LOGS')} className={`flex-1 py-1 text-[10px] font-bold tracking-widest ${activeTab === 'LOGS' ? 'text-white bg-slate-700' : 'text-slate-500'}`}>EVENT LOG</button>
                                            <button onClick={() => setActiveTab('METRICS')} className={`flex-1 py-1 text-[10px] font-bold tracking-widest ${activeTab === 'METRICS' ? 'text-white bg-slate-700' : 'text-slate-500'}`}>MODULE HEALTH</button>
                                            <button onClick={() => setActiveTab('SYNC')} className={`flex-1 py-1 text-[10px] font-bold tracking-widest ${activeTab === 'SYNC' ? 'text-white bg-slate-700' : 'text-slate-500'}`}>PHASE SYNC</button>
                                            <button onClick={() => setBottomCollapsed(true)} className="px-3 py-1 text-[10px] font-bold text-slate-400 hover:text-white border-l border-slate-700" title="Minimize Telemetry Dock">▼</button>
                                        </div>
                                        {activeTab === 'LOGS' ? (
                                            <div className="flex-1 overflow-auto p-2 font-mono text-[10px] space-y-1 relative" ref={logContainerRef}>
                                                {logs.length > 0 && (
                                                    <div className="sticky top-0 float-right flex gap-1">
                                                        <button onClick={() => downloadLogsCSV(logs, 'ups-single-logs')} className="px-1.5 py-0.5 rounded bg-cyan-950 hover:bg-cyan-800 border border-cyan-600 text-[8px] font-bold text-cyan-200">
                                                            CSV
                                                        </button>
                                                        <button onClick={() => setLogs([])} className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[8px] font-bold text-slate-300">
                                                            CLEAR
                                                        </button>
                                                    </div>
                                                )}
                                                {logs.map(l => (
                                                    <div key={l.id} className="flex gap-2 text-slate-300 border-b border-slate-800/50 pb-0.5">
                                                        <span className="text-slate-500 w-14 shrink-0">{l.timestamp}</span>
                                                        <span className={l.type === 'ALARM' ? 'text-red-400 font-bold' : l.type === 'ACTION' ? 'text-cyan-400' : ''}>{l.message}</span>
                                                    </div>
                                                ))}
                                            </div>
                                        ) : activeTab === 'METRICS' ? (
                                            <div className="flex-1 p-3 grid grid-cols-2 gap-4 text-xs font-mono">
                                                <div className="flex justify-between border-b border-slate-800/50 pb-1">
                                                    <div className="text-slate-500">RECT TEMP</div>
                                                    <div className={state.components.rectifier.temperature > 60 ? 'text-orange-400' : 'text-green-400'}>{state.components.rectifier.temperature.toFixed(1)}°C</div>
                                                </div>
                                                <div className="flex justify-between border-b border-slate-800/50 pb-1">
                                                    <div className="text-slate-500">INV TEMP</div>
                                                    <div className={state.components.inverter.temperature > 60 ? 'text-orange-400' : 'text-green-400'}>{state.components.inverter.temperature.toFixed(1)}°C</div>
                                                </div>
                                                <div className="flex justify-between border-b border-slate-800/50 pb-1">
                                                    <div className="text-slate-500">SYNC PHASE</div>
                                                    <div className="text-white">{state.components.staticSwitch.syncError.toFixed(2)}°</div>
                                                </div>
                                                <div className="flex justify-between border-b border-slate-800/50 pb-1">
                                                    <div className="text-slate-500">BATT VOLT</div>
                                                    <div className="text-white">{state.battery.voltage.toFixed(1)}V</div>
                                                </div>
                                                <div className="flex justify-between">
                                                    <div className="text-slate-500">EFFICIENCY</div>
                                                    <div className="text-cyan-400">{(state.components.inverter.efficiency * 100).toFixed(1)}%</div>
                                                </div>
                                            </div>
                                        ) : (
                                            <div className="flex-1 flex items-center justify-center overflow-hidden">
                                                <VectorDiagram 
                                                    inverterPhase={state.voltages.inverterPhase} 
                                                    bypassPhase={state.voltages.bypassPhase} 
                                                    syncStatus={state.components.staticSwitch.syncStatus}
                                                    inverterFreq={state.frequencies.inverter}
                                                    bypassFreq={state.frequencies.bypass ?? state.frequencies.utility}
                                                    inverterVolt={state.components.inverter.voltageOut}
                                                    bypassVolt={state.voltages.bypassInput * (110 / 415)}
                                                    utilityVolt={state.voltages.utilityInput}
                                                />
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

            {/* RIGHT COLUMN: PROCEDURES (Collapsible for Full-Width SLD) */}
            {!isMobile && (
                <div className={`${sopCollapsed ? 'w-10' : 'w-[272px]'} flex-none bg-slate-900 border-l border-slate-800 shadow-xl z-20 overflow-hidden transition-all duration-200 flex flex-col`}>
                    <button
                        onClick={() => setSopCollapsed(c => !c)}
                        className="w-full py-1.5 px-2 bg-slate-800/80 hover:bg-slate-800 border-b border-slate-700 text-[10px] font-mono font-bold text-cyan-400 flex items-center justify-center gap-1"
                        title={sopCollapsed ? 'Expand SOP Panel' : 'Collapse SOP Panel for Full-Width SLD'}
                    >
                        {sopCollapsed ? '«' : '» HIDE SOPs'}
                    </button>
                    {sopCollapsed ? (
                        <div className="flex-1 flex items-center justify-center cursor-pointer" onClick={() => setSopCollapsed(false)}>
                            <span className="text-[10px] font-mono font-bold tracking-widest text-slate-400 uppercase" style={{ writingMode: 'vertical-rl' }}>
                                Standard Operating Procedures
                            </span>
                        </div>
                    ) : (
                        <div className="flex-1 min-h-0 overflow-hidden">
                            <ProcedurePanel
                                procedure={activeProcedure}
                                currentStepIndex={stepIndex}
                                state={state}
                                onNextStep={nextStep}
                                onSelectProcedure={startProcedure}
                                completed={procedureCompleted}
                                failedReason={failReason}
                                mistakeCount={mistakes}
                                examMode={examMode}
                                onToggleExamMode={() => setExamMode(m => !m)}
                            />
                        </div>
                    )}
                </div>
            )}
            {/* FLOATING DEVELOPER CREDIT AT BOTTOM RIGHT */}
            <div className="fixed bottom-2 right-2 z-50 text-[10px] text-slate-500 font-bold bg-slate-950/80 backdrop-blur-sm px-2 py-1 rounded border border-white/5 pointer-events-none select-none">
                Engineered by <span className="text-cyan-400 font-extrabold tracking-wider">Anil Sharma</span>
            </div>
            <AlarmCoachModal alarm={coachAlarm} allAlarms={state.alarms} onSelectAlarm={setCoachAlarm} onClose={() => setCoachAlarm(null)} />
        </div>
    );
};

export default App;
