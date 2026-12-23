
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Home, RotateCcw, Zap, BookOpen, SlidersHorizontal, Volume2, VolumeX, OctagonAlert, Pause, Play, Undo2 } from 'lucide-react';
import { ParallelSLD } from './components/ParallelSLD';
import { ParallelWaveforms } from './components/ParallelWaveforms';
import { ParallelProcedurePanel } from './components/ParallelProcedurePanel';
import { ParallelFaceplate } from './components/ParallelFaceplate';
import { ParallelDashboard } from './components/ParallelDashboard';
import { FaultDropdown, FaultOption } from './components/FaultDropdown';
import { VectorDiagram } from './components/VectorDiagram';
import { INITIAL_PARALLEL_STATE, PROC_SYSTEM_MAINT_BYPASS, PROC_RETURN_FROM_BYPASS_PARALLEL, PROC_MODULE_ISOLATION, PROC_MODULE_1_PM, PROC_MODULE_1_RESTORE, PROC_UTILITY_FAILURE_TEST } from './parallel_constants';
import { calculateParallelPowerFlow, checkParallelInterlock } from './services/parallel_engine';
import { ParallelUPSController } from './services/ParallelUPSController';
import { ParallelSimulationState, ParallelBreakerId, ParallelProcedure, ComponentStatus, LogEntry, ParallelSystemMode } from './parallel_types';
import { MobileNav, MobileTab } from './components/MobileNav';
import { MobileHUD } from './components/MobileHUD';
import { Dashboard } from './components/Dashboard'; // Using base dashboard for mobile metrics
import { QuickReferenceCard } from './components/QuickReferenceCard';
import { AlarmCoachModal } from './components/AlarmCoachModal';
import { VoltageControlCard } from './components/VoltageControlCard';
import { SyncOscilloscope } from './components/SyncOscilloscope';
import { LHSGridControls } from './components/LHSGridControls';
import { downloadLogsCSV } from './utils/exportLogs';
import { AchievementPanel, AchievementToast } from './components/AchievementPanel';
import { audioService } from './services/audioService';
import { achievementService, Achievement } from './services/achievementService';

interface ParallelAppProps {
    onReturnToMenu?: () => void;
    onSwitchMode?: (mode: 'SINGLE' | 'PARALLEL' | 'DUAL') => void;
}

const ParallelApp: React.FC<ParallelAppProps> = ({ onReturnToMenu, onSwitchMode }) => {
    const [booted, setBooted] = useState(true);
    const [state, setState] = useState<ParallelSimulationState>(INITIAL_PARALLEL_STATE);
    const [activeProcedure, setActiveProcedure] = useState<ParallelProcedure | null>(null);
    const [stepIndex, setStepIndex] = useState(0);
    const [procedureCompleted, setProcedureCompleted] = useState(false);
    const [failReason, setFailReason] = useState<string | null>(null);
    const [notification, setNotification] = useState<{ msg: string, type: 'error' | 'info' } | null>(null);
    const [mistakes, setMistakes] = useState(0);
    const [selectedComp, setSelectedComp] = useState<string | null>(null);
    const [logs, setLogs] = useState<LogEntry[]>([]);
    const [autoMode, setAutoMode] = useState(true); // UPS Auto Mode - auto-recovery
    const [simSpeed, setSimSpeed] = useState<0 | 1 | 5>(1);
    const [prevBreakers, setPrevBreakers] = useState<Record<string, boolean> | null>(null);
    const [showFaultPanel, setShowFaultPanel] = useState(false);
    const [showQuickRef, setShowQuickRef] = useState(false);
    const [coachAlarm, setCoachAlarm] = useState<string | null>(null);
    const [showAchievements, setShowAchievements] = useState(false);
    const [newAchievement, setNewAchievement] = useState<Achievement | null>(null);
    const [procedureStartTime, setProcedureStartTime] = useState<number>(0);
    const [activeTab, setActiveTab] = useState<'LOGS' | 'SYNC'>('SYNC');
    const [bottomCollapsed, setBottomCollapsed] = useState(false);
    const [sopCollapsed, setSopCollapsed] = useState(false);
    const [alarmsAcked, setAlarmsAcked] = useState(false);
    const [muted, setMuted] = useState(!audioService.isEnabled());
    const [epoArmed, setEpoArmed] = useState(false);
    const [blockedBreakerId, setBlockedBreakerId] = useState<string | null>(null);
    const [examMode, setExamMode] = useState(false);
    const [isMobile, setIsMobile] = useState(false);
    const [mobileTab, setMobileTab] = useState<MobileTab>('SLD');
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
        setLogs(prev => [entry, ...prev].slice(0, 100));
    };

    // Track previous state for event detection
    const prevStateRef = useRef<ParallelSimulationState | null>(null);

    // Comprehensive event monitoring system
    const monitorEvents = useCallback((prevState: ParallelSimulationState | null, newState: ParallelSimulationState) => {
        if (!prevState) return;

        const { modules: prevMod, breakers: prevBrk, voltages: prevVolt } = prevState;
        const { modules: newMod, breakers: newBrk, voltages: newVolt } = newState;

        // --- MODULE 1 EVENTS ---
        // Battery discharge detection
        if (newMod.module1.battery.current < -5 && prevMod.module1.battery.current >= -5) {
            addLog('MODULE 1: Load transferred to BATTERY backup', 'ALARM');
        }
        if (newMod.module1.battery.current >= 0 && prevMod.module1.battery.current < -5) {
            addLog('MODULE 1: Battery backup ended, AC power restored', 'INFO');
        }

        // STS mode changes
        if (newMod.module1.staticSwitch.mode === 'BYPASS' && prevMod.module1.staticSwitch.mode === 'INVERTER') {
            addLog('MODULE 1: STS transferred to BYPASS mode', 'ALARM');
        }
        if (newMod.module1.staticSwitch.mode === 'INVERTER' && prevMod.module1.staticSwitch.mode === 'BYPASS') {
            addLog('MODULE 1: STS transferred to INVERTER mode', 'INFO');
        }

        // Rectifier status
        if (newMod.module1.rectifier.status === ComponentStatus.OFF && prevMod.module1.rectifier.status === ComponentStatus.NORMAL) {
            addLog('MODULE 1: Rectifier OFFLINE - Running on battery/standby', 'ALARM');
        }
        if (newMod.module1.rectifier.status === ComponentStatus.NORMAL && prevMod.module1.rectifier.status !== ComponentStatus.NORMAL) {
            addLog('MODULE 1: Rectifier ONLINE and charging', 'INFO');
        }

        // Inverter status
        if (newMod.module1.inverter.status === ComponentStatus.OFF && prevMod.module1.inverter.status === ComponentStatus.NORMAL) {
            addLog('MODULE 1: Inverter STOPPED - Module in standby', 'ALARM');
        }
        if (newMod.module1.inverter.status === ComponentStatus.NORMAL && prevMod.module1.inverter.status === ComponentStatus.STARTING) {
            addLog('MODULE 1: Inverter synchronized and ON-LINE', 'INFO');
        }

        // --- MODULE 2 EVENTS ---
        if (newMod.module2.battery.current < -5 && prevMod.module2.battery.current >= -5) {
            addLog('MODULE 2: Load transferred to BATTERY backup', 'ALARM');
        }
        if (newMod.module2.battery.current >= 0 && prevMod.module2.battery.current < -5) {
            addLog('MODULE 2: Battery backup ended, AC power restored', 'INFO');
        }

        if (newMod.module2.staticSwitch.mode === 'BYPASS' && prevMod.module2.staticSwitch.mode === 'INVERTER') {
            addLog('MODULE 2: STS transferred to BYPASS mode', 'ALARM');
        }
        if (newMod.module2.staticSwitch.mode === 'INVERTER' && prevMod.module2.staticSwitch.mode === 'BYPASS') {
            addLog('MODULE 2: STS transferred to INVERTER mode', 'INFO');
        }

        if (newMod.module2.rectifier.status === ComponentStatus.OFF && prevMod.module2.rectifier.status === ComponentStatus.NORMAL) {
            addLog('MODULE 2: Rectifier OFFLINE - Running on battery/standby', 'ALARM');
        }
        if (newMod.module2.rectifier.status === ComponentStatus.NORMAL && prevMod.module2.rectifier.status !== ComponentStatus.NORMAL) {
            addLog('MODULE 2: Rectifier ONLINE and charging', 'INFO');
        }

        if (newMod.module2.inverter.status === ComponentStatus.OFF && prevMod.module2.inverter.status === ComponentStatus.NORMAL) {
            addLog('MODULE 2: Inverter STOPPED - Module in standby', 'ALARM');
        }
        if (newMod.module2.inverter.status === ComponentStatus.NORMAL && prevMod.module2.inverter.status === ComponentStatus.STARTING) {
            addLog('MODULE 2: Inverter synchronized and ON-LINE', 'INFO');
        }

        // --- SYSTEM-WIDE EVENTS ---
        // Utility power
        if (newVolt.utilityInput < 400 && prevVolt.utilityInput >= 410) {
            addLog('SYSTEM: UTILITY POWER FAILURE - Transferring to battery', 'ALARM');
        }
        if (newVolt.utilityInput >= 410 && prevVolt.utilityInput < 400) {
            addLog('SYSTEM: Utility power RESTORED', 'INFO');
        }

        // Load bus
        if (newVolt.loadBus < 100 && prevVolt.loadBus >= 99) {
            addLog('CRITICAL: Load bus voltage LOST - Critical load offline!', 'ALARM');
        }
        if (newVolt.loadBus >= 350 && prevVolt.loadBus < 100) {
            addLog('SYSTEM: Load bus energized - Critical load protected', 'INFO');
        }

        // Load sharing mode detection
        const m1Active = newMod.module1.inverter.status === ComponentStatus.NORMAL && newBrk[ParallelBreakerId.Q4_1];
        const m2Active = newMod.module2.inverter.status === ComponentStatus.NORMAL && newBrk[ParallelBreakerId.Q4_2];
        const pm1Active = prevMod.module1.inverter.status === ComponentStatus.NORMAL && prevBrk[ParallelBreakerId.Q4_1];
        const pm2Active = prevMod.module2.inverter.status === ComponentStatus.NORMAL && prevBrk[ParallelBreakerId.Q4_2];

        if (m1Active && m2Active && (!pm1Active || !pm2Active)) {
            addLog('SYSTEM: Both modules ON-LINE - Load sharing 50%/50%', 'INFO');
        }
        if (m1Active && !m2Active && pm1Active && pm2Active) {
            addLog('SYSTEM: Module 2 OFFLINE - Module 1 carrying 100% load', 'ALARM');
        }
        if (!m1Active && m2Active && pm1Active && pm2Active) {
            addLog('SYSTEM: Module 1 OFFLINE - Module 2 carrying 100% load', 'ALARM');
        }

        // Maintenance bypass
        if (newBrk[ParallelBreakerId.Q3_1] && !prevBrk[ParallelBreakerId.Q3_1]) {
            addLog('MODULE 1: Maintenance bypass ENGAGED - UPS bypassed', 'ALARM');
        }
        if (!newBrk[ParallelBreakerId.Q3_1] && prevBrk[ParallelBreakerId.Q3_1]) {
            addLog('MODULE 1: Maintenance bypass DISENGAGED', 'INFO');
        }
        if (newBrk[ParallelBreakerId.Q3_2] && !prevBrk[ParallelBreakerId.Q3_2]) {
            addLog('MODULE 2: Maintenance bypass ENGAGED - UPS bypassed', 'ALARM');
        }
        if (!newBrk[ParallelBreakerId.Q3_2] && prevBrk[ParallelBreakerId.Q3_2]) {
            addLog('MODULE 2: Maintenance bypass DISENGAGED', 'INFO');
        }

        // Battery low warnings
        if (newMod.module1.battery.chargeLevel < 20 && prevMod.module1.battery.chargeLevel >= 20) {
            addLog('MODULE 1: BATTERY LOW WARNING (<20%)', 'ALARM');
        }
        if (newMod.module2.battery.chargeLevel < 20 && prevMod.module2.battery.chargeLevel >= 20) {
            addLog('MODULE 2: BATTERY LOW WARNING (<20%)', 'ALARM');
        }
    }, []);

    // Resize Listener
    useEffect(() => {
        const checkMobile = () => setIsMobile(window.innerWidth < 768);
        checkMobile();
        window.addEventListener('resize', checkMobile);
        return () => window.removeEventListener('resize', checkMobile);
    }, []);

    useEffect(() => {
        if (!booted || simSpeed === 0) return;
        const interval = setInterval(() => {
            if (failReason) return;
            setState(prev => {
                let newState = calculateParallelPowerFlow(prev);

                // AUTO MODE: Automatic recovery for both modules (IEC 62040-3 ±15% / ±5% Hz + hysteresis)
                if (autoMode) {
                    const mainsOK = newState.voltages.utilityInput >= 365 && newState.voltages.utilityInput <= 465
                        && newState.frequencies.utility >= 47.5 && newState.frequencies.utility <= 52.5
                        && !newState.faults.mainsFailure && !newState.faults.dcBusShortCircuit && !newState.faults.epo;

                    // Module 1 Auto-Recovery
                    const q1_1Closed = newState.breakers[ParallelBreakerId.Q1_1];
                    const dc1OK = newState.modules.module1.dcBusVoltage > 180;

                    if (mainsOK && q1_1Closed && !newState.faults.module1RectFault && newState.modules.module1.rectifier.status === ComponentStatus.OFF) {
                        newState.modules.module1.rectifier.status = ComponentStatus.STARTING;
                        addLog('AUTO M1: Rectifier Starting', 'INFO');
                    }
                    if (dc1OK && newState.modules.module1.rectifier.status === ComponentStatus.NORMAL &&
                        newState.modules.module1.inverter.status === ComponentStatus.OFF &&
                        !newState.faults.module1InvFault && !newState.faults.epo && !activeProcedure) {
                        newState.modules.module1.inverter.status = ComponentStatus.STARTING;
                        addLog('AUTO M1: Inverter Starting', 'INFO');
                    }
                    if (newState.modules.module1.inverter.status === ComponentStatus.NORMAL &&
                        newState.modules.module1.inverter.voltageOut > 99 &&
                        newState.modules.module1.staticSwitch.mode === 'BYPASS' &&
                        !newState.modules.module1.staticSwitch.forceBypass &&
                        newState.modules.module1.staticSwitch.syncError < 5 &&
                        !newState.faults.outputShortCircuit && !newState.faults.epo) {

                        // PARALLEL AUTO-SAFETY: Check M2 Status
                        const m2OnBypass = newState.modules.module2.staticSwitch.mode === 'BYPASS' && newState.breakers[ParallelBreakerId.Q4_2];
                        const m2Healthy = newState.modules.module2.inverter.status === ComponentStatus.NORMAL;

                        if (!m2OnBypass) {
                            // Safe to transfer
                            newState.modules.module1.staticSwitch.mode = 'INVERTER';
                            addLog('AUTO M1: Transferred to Inverter', 'INFO');
                        } else if (!m2Healthy) {
                            // M2 is on Bypass but NOT ready. AUTO-ISOLATE M2 to allow M1 to take load.
                            newState.breakers[ParallelBreakerId.Q4_2] = false;
                            addLog('AUTO SYSTEM: Isolating Failed M2 (Opening Q4-2)', 'ACTION');
                            newState.modules.module1.staticSwitch.mode = 'INVERTER';
                            addLog('AUTO M1: Transferred to Inverter (Single Mode)', 'INFO');
                        } else if (!newState.modules.module2.staticSwitch.forceBypass && newState.modules.module2.inverter.voltageOut > 99) {
                            // Both M1 & M2 are healthy and ready -> synchronous dual transfer back to Inverter
                            newState.modules.module1.staticSwitch.mode = 'INVERTER';
                            newState.modules.module2.staticSwitch.mode = 'INVERTER';
                            addLog('AUTO PARALLEL: M1 & M2 Synchronously Transferred to Inverter', 'INFO');
                        }
                    }

                    // Module 2 Auto-Recovery
                    const q1_2Closed = newState.breakers[ParallelBreakerId.Q1_2];
                    const dc2OK = newState.modules.module2.dcBusVoltage > 180;

                    if (mainsOK && q1_2Closed && !newState.faults.module2RectFault && newState.modules.module2.rectifier.status === ComponentStatus.OFF) {
                        newState.modules.module2.rectifier.status = ComponentStatus.STARTING;
                        addLog('AUTO M2: Rectifier Starting', 'INFO');
                    }
                    if (dc2OK && newState.modules.module2.rectifier.status === ComponentStatus.NORMAL &&
                        newState.modules.module2.inverter.status === ComponentStatus.OFF &&
                        !newState.faults.module2InvFault && !newState.faults.epo && !activeProcedure) {
                        newState.modules.module2.inverter.status = ComponentStatus.STARTING;
                        addLog('AUTO M2: Inverter Starting', 'INFO');
                    }
                    if (newState.modules.module2.inverter.status === ComponentStatus.NORMAL &&
                        newState.modules.module2.inverter.voltageOut > 99 &&
                        newState.modules.module2.staticSwitch.mode === 'BYPASS' &&
                        !newState.modules.module2.staticSwitch.forceBypass &&
                        newState.modules.module2.staticSwitch.syncError < 5 &&
                        !newState.faults.outputShortCircuit && !newState.faults.epo) {

                        // PARALLEL AUTO-SAFETY: Check M1 Status
                        const m1OnBypass = newState.modules.module1.staticSwitch.mode === 'BYPASS' && newState.breakers[ParallelBreakerId.Q4_1];
                        const m1Healthy = newState.modules.module1.inverter.status === ComponentStatus.NORMAL;

                        if (!m1OnBypass) {
                            newState.modules.module2.staticSwitch.mode = 'INVERTER';
                            addLog('AUTO M2: Transferred to Inverter', 'INFO');
                        } else if (!m1Healthy) {
                            // M1 failed on bypass. Auto-isolate M1.
                            newState.breakers[ParallelBreakerId.Q4_1] = false;
                            addLog('AUTO SYSTEM: Isolating Failed M1 (Opening Q4-1)', 'ACTION');
                            newState.modules.module2.staticSwitch.mode = 'INVERTER';
                            addLog('AUTO M2: Transferred to Inverter (Single Mode)', 'INFO');
                        }
                    }
                }

                monitorEvents(prevStateRef.current, newState);
                prevStateRef.current = JSON.parse(JSON.stringify(newState));
                return newState;
            });
        }, simSpeed === 5 ? 40 : 200);
        return () => clearInterval(interval);
    }, [failReason, booted, monitorEvents, autoMode, activeProcedure, simSpeed]);

    // Global Keyboard Shortcuts
    useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
            if (e.key === 'Escape') {
                setSelectedComp(null);
                setShowFaultPanel(false);
                setShowQuickRef(false);
                setShowAchievements(false);
            } else if (e.key === ' ') {
                e.preventDefault();
                setAlarmsAcked(true);
            } else if (e.key.toLowerCase() === 'f') {
                setShowFaultPanel(s => !s);
            } else if (e.key.toLowerCase() === 'r') {
                startProcedure('');
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, []);

    const toggleBreaker = useCallback((id: string) => {
        if (failReason) return;
        const bid = id as ParallelBreakerId;
        const currentState = state.breakers[bid];
        const newState = !currentState;
        const check = checkParallelInterlock('BREAKER', id, newState, state);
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
        audioService.play(newState ? 'breaker_close' : 'breaker_open');
        addLog(`Operator ${newState ? 'CLOSED' : 'OPENED'} Breaker ${id}`, 'ACTION');
        setPrevBreakers({ ...state.breakers });
        setState(prev => {
            const nextState = { ...prev, breakers: { ...prev.breakers, [bid]: newState } };
            return calculateParallelPowerFlow(nextState);
        });
    }, [state, failReason, activeProcedure]);

    const handleFaceplateAction = (action: string) => {
        if (!selectedComp) return;
        const [mod, comp] = selectedComp.split('.');
        if (!mod || !comp) return;

        if (action === 'START') audioService.play('component_start');
        else if (action === 'STOP') audioService.play('component_stop');
        else if (action === 'TO_BYPASS' || action === 'TO_INVERTER') audioService.play('static_switch');
        else audioService.play('button_click');

        achievementService.onComponentInspected(comp);
        addLog(`Command Sent to ${selectedComp.toUpperCase()}: ${action}`, 'ACTION');

        setState(prev => {
            const next = JSON.parse(JSON.stringify(prev)) as ParallelSimulationState;
            const targetModule = next.modules[mod as 'module1' | 'module2'];
            if (!targetModule) return prev;

            if (comp === 'rectifier') {
                if (action === 'START') {
                    const q1Id = mod === 'module1' ? ParallelBreakerId.Q1_1 : ParallelBreakerId.Q1_2;
                    const mainsHealthy = next.voltages.utilityInput >= 352.75 && next.voltages.utilityInput <= 477.25;
                    if (next.faults.dcBusShortCircuit || !next.breakers[q1Id] || !mainsHealthy) {
                        audioService.play('error');
                        setNotification({ msg: 'Rectifier Start Blocked: Check Q1, Mains (±15%), or DC Short', type: 'error' });
                        setTimeout(() => setNotification(null), 3000);
                        return prev;
                    }
                    targetModule.rectifier.status = ComponentStatus.STARTING;
                }
                if (action === 'STOP') targetModule.rectifier.status = ComponentStatus.OFF;
                if (action === 'BOOST') targetModule.rectifier.boostCharge = true;
                if (action === 'BOOST_OFF') targetModule.rectifier.boostCharge = false;
                if (action === 'RESET' && targetModule.rectifier.status === ComponentStatus.FAULT) {
                    targetModule.rectifier.status = ComponentStatus.OFF;
                }
            } else if (comp === 'inverter') {
                if (action === 'START') {
                    if (next.faults.dcBusShortCircuit || targetModule.dcBusVoltage < 155) {
                        audioService.play('error');
                        setNotification({ msg: 'Inverter Start Blocked: Low DC Bus (<155V) or DC Short Active', type: 'error' });
                        setTimeout(() => setNotification(null), 3000);
                        return prev;
                    }
                    targetModule.inverter.status = ComponentStatus.STARTING;
                }
                if (action === 'STOP') targetModule.inverter.status = ComponentStatus.OFF;
                if (action === 'RESET' && targetModule.inverter.status === ComponentStatus.FAULT) {
                    targetModule.inverter.status = ComponentStatus.OFF;
                }
            } else if (comp === 'staticSwitch') {
                // Use Controller for Safety Interlocks
                const result = ParallelUPSController.executeCommand(prev, {
                    type: 'COMPONENT',
                    target: selectedComp,
                    action: action
                });

                if (result.log.includes('ERROR')) {
                    setNotification({ msg: result.log.replace('ERROR: ', ''), type: 'error' });
                    setTimeout(() => setNotification(null), 3000);
                    addLog(result.log, 'ERROR');
                    return prev;
                }

                addLog(result.log, 'ACTION');
                setNotification({ msg: `Transfer Successful: ${result.log.split('->').pop() || 'Completed'}`, type: 'info' });
                setTimeout(() => setNotification(null), 3000);
                return calculateParallelPowerFlow(result.newState);
            }
            return calculateParallelPowerFlow(next);
        });
    };

    const startProcedure = (procId: string) => {
        if (procId === '') {
            setActiveProcedure(null);
            setStepIndex(0);
            setProcedureCompleted(false);
            setFailReason(null);
            setMistakes(0);
            setLogs([]);
            setState(INITIAL_PARALLEL_STATE);
            return;
        }
        let proc;
        if (procId === 'sys_maint_bypass') proc = PROC_SYSTEM_MAINT_BYPASS;
        else if (procId === 'system_return_bypass') proc = PROC_RETURN_FROM_BYPASS_PARALLEL;
        else if (procId === 'module_iso') proc = PROC_MODULE_ISOLATION;
        else if (procId === 'module1_pm') proc = PROC_MODULE_1_PM;
        else if (procId === 'module1_restore') proc = PROC_MODULE_1_RESTORE;
        else if (procId === 'utility_fail_test') proc = PROC_UTILITY_FAILURE_TEST;
        if (proc) {
            setActiveProcedure(proc);
            setStepIndex(0);
            setProcedureCompleted(false);
            setFailReason(null);
            setMistakes(0);
            setProcedureStartTime(Date.now());
            setState(proc.initialState as ParallelSimulationState);
        }
    };

    const nextStep = () => {
        if (!activeProcedure) return;
        if (stepIndex < activeProcedure.steps.length - 1) {
            audioService.play('success');
            setStepIndex(stepIndex + 1);
        } else {
            const timeElapsed = (Date.now() - procedureStartTime) / 1000;
            audioService.play('success');
            setProcedureCompleted(true);
            const newAchievements = achievementService.onProcedureComplete(
                activeProcedure.id,
                mistakes,
                timeElapsed
            );
            if (newAchievements.length > 0) {
                setNewAchievement(newAchievements[0]);
            }
        }
    };

    const getSelectedData = () => {
        if (!selectedComp) return null;
        const [mod, comp] = selectedComp.split('.');
        if (!state.modules[mod as 'module1' | 'module2']) return null;
        return state.modules[mod as 'module1' | 'module2'][comp as 'rectifier'];
    };

    // Boot Screen Removed
    // if (!booted) return (...);

    return (
        <div className={`flex h-screen w-screen overflow-hidden bg-slate-950 text-slate-200 font-sans selection:bg-cyan-500/30 ${isMobile ? 'pt-12 pb-16' : ''}`}>
            
            {/* MOBILE HUD */}
            {isMobile && (
                <MobileHUD state={{
                    ...state,
                    // Map parallel state to simplified HUD interface if needed, 
                    // or pass a partial state if MobileHUD is flexible.
                    // For now, let's assume it takes SimulationState.
                    // We'll use M1 as the primary HUD reference for simplicity on mobile
                    voltages: { ...state.voltages, loadBus: state.voltages.loadBus },
                    battery: state.modules.module1.battery,
                    upsMode: state.systemMode as any // Cast for HUD
                } as any} />
            )}

            {/* MOBILE NAV */}
            {isMobile && <MobileNav activeTab={mobileTab} onTabChange={setMobileTab} />}

            {selectedComp && (
                <ParallelFaceplate
                    type={selectedComp}
                    data={getSelectedData()}
                    onClose={() => setSelectedComp(null)}
                    onAction={handleFaceplateAction}
                />
            )}
            {notification && (
                <div className="absolute top-32 left-1/2 -translate-x-1/2 z-50 bg-slate-800 text-white px-6 py-3 rounded shadow-2xl border-l-4 border-red-500 animate-slide-down">
                    {notification.msg}
                </div>
            )}

            <AchievementPanel
                visible={showAchievements}
                onClose={() => setShowAchievements(false)}
            />
            <AchievementToast
                achievement={newAchievement}
                onDismiss={() => setNewAchievement(null)}
            />
            <QuickReferenceCard
                visible={showQuickRef}
                onClose={() => setShowQuickRef(false)}
                state={state}
            />
            <div className="flex-1 flex flex-col p-0 h-full min-h-0 min-w-0 relative">
                {/* TOP 2-ROW SCADA HEADER - HIDDEN ON MOBILE */}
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
                                    <div className="flex items-center gap-0.5 bg-slate-950 border-2 border-purple-400/70 rounded-md p-0.5 text-[10px] font-black shadow-[0_0_12px_rgba(192,132,252,0.25)]">
                                        <button onClick={() => onSwitchMode('SINGLE')} className="px-2 py-0.5 rounded text-slate-100 hover:text-white hover:bg-cyan-600/60 transition-colors">SINGLE</button>
                                        <span className="px-2 py-0.5 rounded bg-purple-500 text-white shadow-sm tracking-wide">PARALLEL</span>
                                        <button onClick={() => onSwitchMode('DUAL')} className="px-2 py-0.5 rounded text-slate-100 hover:text-white hover:bg-emerald-600/60 transition-colors">2N DUAL</button>
                                    </div>
                                )}
                                <span className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border flex items-center gap-1.5 ${
                                    state.systemMode === ParallelSystemMode.ONLINE_PARALLEL ? 'bg-emerald-950/80 border-emerald-400/60 text-emerald-200' :
                                    state.systemMode === ParallelSystemMode.BATTERY_PARALLEL ? 'bg-orange-950/80 border-orange-400/70 text-orange-200 animate-pulse' :
                                    state.systemMode === ParallelSystemMode.DEGRADED_REDUNDANCY || state.systemMode === ParallelSystemMode.STATIC_BYPASS || state.systemMode === ParallelSystemMode.MAINT_BYPASS ? 'bg-amber-950/80 border-amber-400/60 text-amber-200' :
                                    state.systemMode === ParallelSystemMode.EMERGENCY_SHUTDOWN ? 'bg-red-950/90 border-red-400 text-red-200 animate-pulse' :
                                    'bg-slate-800 border-slate-600 text-slate-100'
                                }`}>
                                    <span className="w-1.5 h-1.5 rounded-full bg-current" />
                                    {state.systemMode.replace(/_/g, ' ')} {state.redundancyOK ? '✓' : '⚠'}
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
                                        IEC 62040-3 VFI-SS-111 · N+1 REDUNDANT · IEEE 142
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
                                    state.faults.module1RectFault,
                                    state.faults.module1InvFault,
                                    state.faults.module2RectFault,
                                    state.faults.module2InvFault,
                                    state.faults.dcLinkCapacitorFailure,
                                    state.faults.groundFault,
                                    state.faults.syncDrift,
                                    state.controls?.gensetMode,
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
                                                    setState(prev => calculateParallelPowerFlow({ ...prev, breakers: prevBreakers as any }));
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
                                        <button onClick={() => startProcedure('')} className="flex items-center gap-1 px-2.5 py-1 bg-emerald-700/90 hover:bg-emerald-600 border border-emerald-400/60 rounded text-[11px] font-bold text-white transition-colors" title="Reset System (R)">
                                            <RotateCcw size={13} /> <span className="hidden xl:inline">RESET</span>
                                        </button>
                                        <button onClick={() => setAutoMode(!autoMode)} className={`flex items-center gap-1 px-2.5 py-1 rounded border text-[11px] font-bold transition-colors ${autoMode ? 'bg-cyan-700/90 border-cyan-400/70 text-white' : 'bg-slate-800 border-slate-600 text-slate-200'}`} title={autoMode ? 'Auto-Recovery ON' : 'Manual Mode'}>
                                            <Zap size={13} /> <span>{autoMode ? 'AUTO' : 'MANUAL'}</span>
                                        </button>
                                        <button onClick={() => setShowQuickRef(!showQuickRef)} className={`flex items-center gap-1 px-2.5 py-1 rounded border text-[11px] font-bold transition-colors ${showQuickRef ? 'bg-cyan-600 border-cyan-300 text-white' : 'bg-slate-800 border-slate-600 text-slate-100 hover:text-white'}`} title="IEC/IEEE Quick Reference">
                                            <BookOpen size={13} /> <span className="hidden lg:inline">REF</span>
                                        </button>
                                        <button onClick={() => setShowFaultPanel(!showFaultPanel)} className={`flex items-center gap-1 px-2.5 py-1 rounded border text-[11px] font-bold transition-colors ${showFaultPanel ? 'bg-red-700 border-red-400 text-white' : 'bg-slate-800 border-slate-600 text-slate-100 hover:text-white'}`} title="Faults & Plant Lab (F)">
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
                                                if (state.faults.epo) {
                                                    setState(prev => ({ ...prev, faults: { ...prev.faults, epo: false } }));
                                                    addLog('EPO Reset', 'INFO');
                                                    return;
                                                }
                                                if (!epoArmed) {
                                                    setEpoArmed(true);
                                                    setTimeout(() => setEpoArmed(false), 3000);
                                                } else {
                                                    setEpoArmed(false);
                                                    audioService.play('alarm_critical');
                                                    setState(prev => ({ ...prev, faults: { ...prev.faults, epo: true } }));
                                                    addLog('EPO!', 'ALARM');
                                                }
                                            }}
                                            className={`flex items-center gap-1 px-2.5 py-1 rounded border text-[11px] font-black transition-all ${state.faults.epo ? 'bg-red-600 border-white text-white animate-pulse' : epoArmed ? 'bg-red-600 border-white text-white animate-pulse shadow-[0_0_12px_#ef4444]' : 'bg-red-950/80 hover:bg-red-900 border-red-500/70 text-red-200'}`}
                                            title="Two-Step Guarded Emergency Power Off"
                                        >
                                            <OctagonAlert size={13} /> <span>{state.faults.epo ? 'RESET EPO' : epoArmed ? 'CONFIRM EPO' : 'EPO'}</span>
                                        </button>
                                    </div>
                                );
                            })()}
                        </div>
                    </div>
                )}

                {/* Fault Injection Panel */}
                {showFaultPanel && (
                    <div className="absolute top-12 right-4 z-50 bg-slate-900/95 border border-red-600/50 p-4 rounded-lg shadow-2xl w-72 backdrop-blur-md">
                        <div className="flex justify-between items-center mb-4">
                            <h3 className="text-red-400 font-bold text-xs uppercase tracking-wider">🎓 Failure Injection</h3>
                            <button onClick={() => setShowFaultPanel(false)} className="text-slate-400 hover:text-white">✕</button>
                        </div>

                        <div className="space-y-3">
                            <button
                                onClick={() => { setState(prev => ({ ...prev, faults: { ...prev.faults, mainsFailure: !prev.faults.mainsFailure } })); addLog(state.faults.mainsFailure ? 'Utility power restored' : 'FAULT INJECTED: Mains Failure', 'ALARM'); }}
                                className={`w-full text-left p-2 rounded border text-xs font-bold transition-all ${state.faults.mainsFailure ? 'bg-red-700 border-red-400 text-white shadow-[0_0_15px_rgba(220,38,38,0.5)]' : 'bg-slate-800 border-slate-600 text-slate-300 hover:bg-red-900/30'}`}
                            >
                                <div className="flex justify-between items-center">
                                    <span>⚡ Trip Mains Input</span>
                                    {state.faults.mainsFailure && <span className="animate-pulse">ACTIVE</span>}
                                </div>
                            </button>

                            <div className="grid grid-cols-2 gap-2">
                                <div className="space-y-1">
                                    <div className="text-[10px] text-slate-500 font-mono text-center">MODULE 1</div>
                                    <button
                                        onClick={() => { setState(prev => ({ ...prev, faults: { ...prev.faults, module1RectFault: !prev.faults.module1RectFault } })); addLog(state.faults.module1RectFault ? 'M1 Rectifier fault cleared' : 'FAULT: M1 Rectifier Trip', 'ALARM'); }}
                                        className={`w-full px-2 py-1.5 rounded border text-[10px] font-bold ${state.faults.module1RectFault ? 'bg-red-700 border-red-400 text-white' : 'bg-slate-800 border-slate-600 text-slate-300 hover:bg-red-900/30'}`}
                                    >RECT FAIL</button>
                                    <button
                                        onClick={() => { setState(prev => ({ ...prev, faults: { ...prev.faults, module1InvFault: !prev.faults.module1InvFault } })); addLog(state.faults.module1InvFault ? 'M1 Inverter fault cleared' : 'FAULT: M1 Inverter Trip', 'ALARM'); }}
                                        className={`w-full px-2 py-1.5 rounded border text-[10px] font-bold ${state.faults.module1InvFault ? 'bg-red-700 border-red-400 text-white' : 'bg-slate-800 border-slate-600 text-slate-300 hover:bg-red-900/30'}`}
                                    >INV FAIL</button>
                                </div>
                                <div className="space-y-1">
                                    <div className="text-[10px] text-slate-500 font-mono text-center">MODULE 2</div>
                                    <button
                                        onClick={() => { setState(prev => ({ ...prev, faults: { ...prev.faults, module2RectFault: !prev.faults.module2RectFault } })); addLog(state.faults.module2RectFault ? 'M2 Rectifier fault cleared' : 'FAULT: M2 Rectifier Trip', 'ALARM'); }}
                                        className={`w-full px-2 py-1.5 rounded border text-[10px] font-bold ${state.faults.module2RectFault ? 'bg-red-700 border-red-400 text-white' : 'bg-slate-800 border-slate-600 text-slate-300 hover:bg-red-900/30'}`}
                                    >RECT FAIL</button>
                                    <button
                                        onClick={() => { setState(prev => ({ ...prev, faults: { ...prev.faults, module2InvFault: !prev.faults.module2InvFault } })); addLog(state.faults.module2InvFault ? 'M2 Inverter fault cleared' : 'FAULT: M2 Inverter Trip', 'ALARM'); }}
                                        className={`w-full px-2 py-1.5 rounded border text-[10px] font-bold ${state.faults.module2InvFault ? 'bg-red-700 border-red-400 text-white' : 'bg-slate-800 border-slate-600 text-slate-300 hover:bg-red-900/30'}`}
                                    >INV FAIL</button>
                                </div>
                            </div>

                            <h3 className="text-orange-400 font-bold mt-4 mb-2 text-xs uppercase tracking-wider border-t border-white/10 pt-2">IEC 62040-3 Standard Faults</h3>

                            <button onClick={() => { setState(prev => ({ ...prev, faults: { ...prev.faults, dcLinkCapacitorFailure: !prev.faults.dcLinkCapacitorFailure } })); addLog(state.faults.dcLinkCapacitorFailure ? 'DC Link Capacitor Recovered' : 'FAULT: DC Link Capacitor Failure', 'ALARM'); }}
                                className={`w-full text-left text-xs p-2 rounded border transition-all ${state.faults.dcLinkCapacitorFailure ? 'bg-orange-900 border-orange-500 text-orange-200' : 'bg-slate-800 hover:bg-orange-900/50 border-slate-700 text-slate-300'}`}>
                                <div className="flex justify-between">
                                    <span>DC Link Capacitor Fail</span>
                                    {state.faults.dcLinkCapacitorFailure && <span>✓</span>}
                                </div>
                                <div className="text-[9px] text-slate-500 mt-0.5 font-mono">IEC 62040-3 §6.4</div>
                            </button>

                            <button onClick={() => { setState(prev => ({ ...prev, faults: { ...prev.faults, groundFault: !prev.faults.groundFault } })); addLog(state.faults.groundFault ? 'Ground Fault Cleared' : 'FAULT: Ground Fault Detected', 'ALARM'); }}
                                className={`w-full text-left text-xs p-2 rounded border transition-all ${state.faults.groundFault ? 'bg-orange-900 border-orange-500 text-orange-200' : 'bg-slate-800 hover:bg-orange-900/50 border-slate-700 text-slate-300'}`}>
                                <div className="flex justify-between">
                                    <span>Ground Fault (HRG)</span>
                                    {state.faults.groundFault && <span>✓</span>}
                                </div>
                                <div className="text-[9px] text-slate-500 mt-0.5 font-mono">IEEE 142</div>
                            </button>

                            <button onClick={() => { setState(prev => ({ ...prev, faults: { ...prev.faults, syncDrift: !prev.faults.syncDrift } })); addLog(state.faults.syncDrift ? 'Sync Drift Corrected' : 'FAULT: Oscillator Sync Drift', 'ALARM'); }}
                                className={`w-full text-left text-xs p-2 rounded border transition-all ${state.faults.syncDrift ? 'bg-orange-900 border-orange-500 text-orange-200' : 'bg-slate-800 hover:bg-orange-900/50 border-slate-700 text-slate-300'}`}>
                                <div className="flex justify-between">
                                    <span>Sync Drift Simulation</span>
                                    {state.faults.syncDrift && <span>✓</span>}
                                </div>
                                <div className="text-[9px] text-slate-500 mt-0.5 font-mono">IEC 62040-3 §5.3.4</div>
                            </button>

                            <h3 className="text-cyan-400 font-bold mt-4 mb-2 text-xs uppercase tracking-wider border-t border-white/10 pt-2">Plant &amp; Load Lab</h3>
                            <div className="space-y-2">
                                <VoltageControlCard
                                    mainsV={state.controls?.mainsSetpointV ?? 415}
                                    bypassV={state.controls?.bypassSetpointV ?? 415}
                                    onChangeMains={(v) => setState(prev => ({ ...prev, controls: { ...(prev.controls || { loadScalePct: 100, nonLinearLoad: true, gensetMode: false }), mainsSetpointV: v } }))}
                                    onChangeBypass={(v) => setState(prev => ({ ...prev, controls: { ...(prev.controls || { loadScalePct: 100, nonLinearLoad: true, gensetMode: false }), bypassSetpointV: v } }))}
                                />
                                <div>
                                    <div className="flex justify-between text-[11px] mb-1">
                                        <span className="text-slate-400">System Load Demand</span>
                                        <span className={`font-mono font-bold ${(state.controls?.loadScalePct ?? 100) > 100 ? 'text-amber-400' : 'text-cyan-400'}`}>
                                            {state.controls?.loadScalePct ?? 100}% ({state.loadKW.toFixed(0)} kW)
                                        </span>
                                    </div>
                                    <input
                                        type="range"
                                        min={20}
                                        max={150}
                                        step={5}
                                        value={state.controls?.loadScalePct ?? 100}
                                        onChange={(e) => {
                                            const val = Number(e.target.value);
                                            setState(prev => ({
                                                ...prev,
                                                controls: { ...(prev.controls || { loadScalePct: 100, nonLinearLoad: true, gensetMode: false }), loadScalePct: val }
                                            }));
                                        }}
                                        className="w-full accent-cyan-500 cursor-pointer"
                                    />
                                </div>
                                <div className="grid grid-cols-2 gap-1.5">
                                    <button
                                        onClick={() => setState(prev => ({
                                            ...prev,
                                            controls: { ...(prev.controls || { loadScalePct: 100, nonLinearLoad: true, gensetMode: false }), nonLinearLoad: !(prev.controls?.nonLinearLoad ?? true) }
                                        }))}
                                        className={`text-[10px] p-1.5 rounded border font-bold ${state.controls?.nonLinearLoad ?? true ? 'bg-cyan-900/60 border-cyan-500 text-cyan-200' : 'bg-slate-800 border-slate-700 text-slate-300'}`}
                                    >
                                        {(state.controls?.nonLinearLoad ?? true) ? 'Non-Linear IT' : 'Linear Load'}
                                    </button>
                                    <button
                                        onClick={() => setState(prev => ({
                                            ...prev,
                                            controls: { ...(prev.controls || { loadScalePct: 100, nonLinearLoad: true, gensetMode: false }), gensetMode: !prev.controls?.gensetMode }
                                        }))}
                                        className={`text-[10px] p-1.5 rounded border font-bold ${state.controls?.gensetMode ? 'bg-amber-900/60 border-amber-500 text-amber-200' : 'bg-slate-800 border-slate-700 text-slate-300'}`}
                                    >
                                        {state.controls?.gensetMode ? '⛽ Genset' : '🏭 Utility'}
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {/* MAIN CONTENT AREA: Render based on Tab (Mobile) or Grid (Desktop) */}
                {isMobile ? (
                    <div className="flex-1 overflow-auto">
                        {mobileTab === 'SLD' && (
                            <div className="h-full relative bg-slate-900 overflow-hidden">
                                <ParallelSLD state={state} onBreakerToggle={toggleBreaker} onComponentClick={setSelectedComp} />
                                <div className="absolute bottom-4 left-4 right-4 flex gap-2 overflow-x-auto pb-2 scrollbar-none z-10">
                                    <button onClick={() => startProcedure('')} className="shrink-0 px-4 py-2 bg-green-600 rounded text-xs font-bold">RESET</button>
                                    <button onClick={() => setAutoMode(!autoMode)} className={`shrink-0 px-4 py-2 rounded text-xs font-bold ${autoMode ? 'bg-emerald-700' : 'bg-slate-700'}`}>{autoMode ? 'AUTO' : 'MANUAL'}</button>
                                    <button onClick={() => setShowQuickRef(true)} className="shrink-0 px-4 py-2 bg-cyan-700 rounded text-xs font-bold">IEC REF</button>
                                    <button onClick={() => setShowFaultPanel(true)} className="shrink-0 px-4 py-2 bg-red-700 rounded text-xs font-bold">FAULTS</button>
                                </div>
                            </div>
                        )}
                        {mobileTab === 'METRICS' && (
                            <div className="p-4 space-y-6">
                                <ParallelDashboard state={state} />
                                <div className="bg-slate-900 rounded-xl p-4 border border-slate-800">
                                    <h3 className="text-cyan-400 text-xs font-black uppercase tracking-widest mb-4">Waveforms</h3>
                                    <div className="h-48">
                                        <ParallelWaveforms state={state} />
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
                                        <VectorDiagram 
                                            inverterPhase={state.voltages.loadPhase} 
                                            bypassPhase={state.voltages.bypassPhase} 
                                            syncStatus={state.modules.module1.staticSwitch.syncStatus}
                                            isParallel={true}
                                        />
                                    </div>
                                </div>
                            </div>
                        )}
                        {mobileTab === 'PROCEDURES' && (
                            <div className="p-4">
                                <ParallelProcedurePanel procedure={activeProcedure} currentStepIndex={stepIndex} state={state} onNextStep={nextStep} onSelectProcedure={startProcedure} completed={procedureCompleted} failedReason={failReason} mistakeCount={mistakes} />
                            </div>
                        )}
                    </div>
                ) : (
                    <div className="flex-1 flex min-h-0">
                        {/* LHS VERTICAL TELEMETRY SIDEBAR (w-36 = 144px + Faults Lab) */}
                        <div className="w-36 flex-none bg-slate-900/95 border-r border-slate-800">
                            <ParallelDashboard
                                state={state}
                                vertical
                                faultSlot={
                                    <>
                                    <FaultDropdown
                                        options={[
                                            {
                                                id: 'mainsFailure',
                                                label: 'Mains Input Fail',
                                                detail: 'Utility-A 0V → Parallel Battery',
                                                category: 'SOURCE',
                                                active: state.faults.mainsFailure,
                                                onToggle: () => {
                                                    setState(s => ({ ...s, faults: { ...s.faults, mainsFailure: !s.faults.mainsFailure } }));
                                                    addLog(state.faults.mainsFailure ? 'Mains Restored' : 'FAULT: Mains Input Failure', 'ALARM');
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
                                                    addLog(state.faults.bypassFailure ? 'Bypass Supply Restored' : 'FAULT: Bypass Supply Failure', 'ALARM');
                                                },
                                            },
                                            {
                                                id: 'gensetMode',
                                                label: 'Genset Supply',
                                                detail: '±0.35Hz governor hunt',
                                                category: 'SOURCE',
                                                active: Boolean(state.controls?.gensetMode),
                                                onToggle: () => setState(s => ({ ...s, controls: { ...(s.controls || { loadScalePct: 100, nonLinearLoad: true, gensetMode: false }), gensetMode: !s.controls?.gensetMode } })),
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
                                                detail: 'Trips Q4-1/Q4-2 & Loads',
                                                category: 'SHORT',
                                                active: Boolean(state.faults.outputShortCircuit),
                                                onToggle: () => {
                                                    setState(s => ({ ...s, faults: { ...s.faults, outputShortCircuit: !s.faults.outputShortCircuit } }));
                                                    addLog(state.faults.outputShortCircuit ? 'Output Short Cleared' : 'CRITICAL FAULT: Output Bus Short Circuit', 'ALARM');
                                                },
                                            },
                                            {
                                                id: 'm1RectFault',
                                                label: 'M1 Rectifier Fault',
                                                detail: 'M1 DC transfers to Batt 1',
                                                category: 'POWER',
                                                active: state.faults.module1RectFault,
                                                onToggle: () => setState(s => ({ ...s, faults: { ...s.faults, module1RectFault: !s.faults.module1RectFault } })),
                                            },
                                            {
                                                id: 'm1InvFault',
                                                label: 'M1 Inverter Fault',
                                                detail: 'M1 isolates → M2 takes 100%',
                                                category: 'POWER',
                                                active: state.faults.module1InvFault,
                                                onToggle: () => setState(s => ({ ...s, faults: { ...s.faults, module1InvFault: !s.faults.module1InvFault } })),
                                            },
                                            {
                                                id: 'm2RectFault',
                                                label: 'M2 Rectifier Fault',
                                                detail: 'M2 DC transfers to Batt 2',
                                                category: 'POWER',
                                                active: state.faults.module2RectFault,
                                                onToggle: () => setState(s => ({ ...s, faults: { ...s.faults, module2RectFault: !s.faults.module2RectFault } })),
                                            },
                                            {
                                                id: 'm2InvFault',
                                                label: 'M2 Inverter Fault',
                                                detail: 'M2 isolates → M1 takes 100%',
                                                category: 'POWER',
                                                active: state.faults.module2InvFault,
                                                onToggle: () => setState(s => ({ ...s, faults: { ...s.faults, module2InvFault: !s.faults.module2InvFault } })),
                                            },
                                            {
                                                id: 'batteryFault',
                                                label: 'Battery String Fault',
                                                detail: 'Open string / 0V backup',
                                                category: 'POWER',
                                                active: Boolean(state.faults.batteryFault),
                                                onToggle: () => setState(s => ({ ...s, faults: { ...s.faults, batteryFault: !s.faults.batteryFault } })),
                                            },
                                            {
                                                id: 'dcLinkCapacitorFailure',
                                                label: 'DC Capacitor Fail',
                                                detail: 'IEC 62040-3 100Hz ±50V ripple',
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
                                                label: 'Sync Drift (PLL)',
                                                detail: '±2.5Hz drift → Blocks transfer',
                                                category: 'STD',
                                                active: state.faults.syncDrift,
                                                onToggle: () => setState(s => ({ ...s, faults: { ...s.faults, syncDrift: !s.faults.syncDrift } })),
                                            },
                                            {
                                                id: 'hvacFailure',
                                                label: 'HVAC / Overtemp',
                                                detail: '42°C room → Thermal derate',
                                                category: 'STD',
                                                active: Boolean(state.controls?.hvacFailure),
                                                onToggle: () => setState(s => ({ ...s, controls: { ...(s.controls || { loadScalePct: 100, nonLinearLoad: true, gensetMode: false }), hvacFailure: !s.controls?.hvacFailure } })),
                                            },
                                        ] as FaultOption[]}
                                        onClearAll={() => {
                                            setState(INITIAL_PARALLEL_STATE);
                                            addLog('All Parallel Faults Cleared - System Restored', 'INFO');
                                        }}
                                    />
                                    <LHSGridControls
                                        mainsV={state.controls?.mainsSetpointV ?? 415}
                                        bypassV={state.controls?.bypassSetpointV ?? 415}
                                        freqHz={state.controls?.freqSetpointHz ?? 50.0}
                                        bypassFreqHz={state.controls?.bypassFreqHz ?? 50.0}
                                        onChangeMains={(v) => setState(prev => ({ ...prev, controls: { ...(prev.controls || { loadScalePct: 100, nonLinearLoad: true, gensetMode: false }), mainsSetpointV: v } }))}
                                        onChangeBypass={(v) => setState(prev => ({ ...prev, controls: { ...(prev.controls || { loadScalePct: 100, nonLinearLoad: true, gensetMode: false }), bypassSetpointV: v } }))}
                                        onChangeFreq={(f) => setState(prev => ({ ...prev, controls: { ...(prev.controls || { loadScalePct: 100, nonLinearLoad: true, gensetMode: false }), freqSetpointHz: f } }))}
                                        onChangeBypassFreq={(f) => setState(prev => ({ ...prev, controls: { ...(prev.controls || { loadScalePct: 100, nonLinearLoad: true, gensetMode: false }), bypassFreqHz: f } }))}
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
                            <ParallelSLD
                                state={state}
                                onBreakerToggle={toggleBreaker}
                                onComponentClick={setSelectedComp}
                                blockedBreakerId={blockedBreakerId}
                                highlightTarget={!examMode && activeProcedure && !procedureCompleted ? activeProcedure.steps[stepIndex]?.expectedAction?.target : null}
                            />
                        </div>
                        <div className={`flex-none flex flex-col border-t-2 border-cyan-500/20 bg-gradient-to-b from-slate-900 to-slate-950 shadow-[0_-4px_20px_rgba(0,0,0,0.3)] transition-all duration-200 ${bottomCollapsed ? 'h-8' : 'h-32'}`}>
                            {bottomCollapsed ? (
                                <div className="h-8 px-4 flex items-center justify-between bg-slate-900/95">
                                    <div className="flex items-center gap-4 text-[10px] font-mono text-slate-400">
                                        <span className="font-bold text-cyan-400 tracking-wider uppercase">Parallel Telemetry Dock</span>
                                        <span>LOAD: {state.loadKW.toFixed(0)} kW</span>
                                        <span>SYNC: {state.modules.module1.staticSwitch.syncError.toFixed(1)}°</span>
                                        <span>ALARMS: {state.alarms.length}</span>
                                    </div>
                                    <button onClick={() => setBottomCollapsed(false)} className="text-[10px] font-bold text-cyan-400 hover:text-white px-2 py-0.5 rounded bg-slate-800 border border-slate-700">
                                        EXPAND ▲
                                    </button>
                                </div>
                            ) : (
                                <div className="flex-1 flex gap-0 min-h-0">
                                    <div className="w-1/2 h-full border-r border-slate-800 flex flex-col justify-center">
                                        <ParallelWaveforms state={state} />
                                    </div>
                                    <div className="w-1/2 h-full bg-slate-900 flex flex-col min-h-0">
                                        <div className="flex bg-slate-800/50 border-b border-slate-800">
                                            <button onClick={() => setActiveTab('LOGS')} className={`flex-1 py-1 text-[10px] font-bold tracking-widest ${activeTab === 'LOGS' ? 'text-white bg-slate-700' : 'text-slate-500'}`}>EVENT LOG</button>
                                            <button onClick={() => setActiveTab('SYNC')} className={`flex-1 py-1 text-[10px] font-bold tracking-widest ${activeTab === 'SYNC' ? 'text-white bg-slate-700' : 'text-slate-500'}`}>PHASE SYNC</button>
                                            <button onClick={() => setBottomCollapsed(true)} className="px-3 py-1 text-[10px] font-bold text-slate-400 hover:text-white border-l border-slate-700" title="Minimize Telemetry Dock">▼</button>
                                        </div>
                                        {activeTab === 'LOGS' ? (
                                            <div className="flex-1 overflow-auto p-2 font-mono text-[10px] space-y-1 relative" ref={logContainerRef}>
                                                {logs.length > 0 && (
                                                    <div className="sticky top-0 float-right flex gap-1">
                                                        <button onClick={() => downloadLogsCSV(logs, 'ups-parallel-logs')} className="px-1.5 py-0.5 rounded bg-cyan-950 hover:bg-cyan-800 border border-cyan-600 text-[8px] font-bold text-cyan-200">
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
                                        ) : (
                                            <div className="flex-1 flex items-center justify-center overflow-hidden">
                                                <VectorDiagram 
                                                    inverterPhase={state.voltages.loadPhase} 
                                                    bypassPhase={state.voltages.bypassPhase} 
                                                    syncStatus={state.modules.module1.staticSwitch.syncStatus}
                                                    isParallel={true}
                                                    inverterFreq={state.frequencies.load}
                                                    bypassFreq={state.frequencies.bypass ?? state.frequencies.utility}
                                                    inverterVolt={state.voltages.loadBus}
                                                    bypassVolt={state.voltages.bypassInput * (110 / 415)}
                                                    utilityVolt={state.voltages.utilityInput}
                                                    m1Volt={state.modules.module1.inverter.voltageOut}
                                                    m2Volt={state.modules.module2.inverter.voltageOut}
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
                                Parallel SOPs
                            </span>
                        </div>
                    ) : (
                        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                            <div className="flex-1 min-h-0 overflow-y-auto">
                                <ParallelProcedurePanel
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
                            <SyncOscilloscope
                                maxPhaseDiffDeg={Math.max(
                                    Math.abs(state.modules.module1.staticSwitch.syncError),
                                    Math.abs(((state.voltages.loadPhase - state.voltages.bypassPhase + 540) % 360) - 180)
                                )}
                                maxFreqDiffHz={Math.max(
                                    Math.abs(state.modules.module1.inverter.freq - state.modules.module2.inverter.freq),
                                    Math.abs(state.frequencies.load - (state.frequencies.bypass ?? state.frequencies.utility))
                                )}
                                bypassSecVolts={state.voltages.bypassInput * (110 / 415)}
                                traces={[
                                    {
                                        id: 'MOD1',
                                        label: 'MOD 1',
                                        volts: state.modules.module1.inverter.voltageOut,
                                        phaseOffsetDeg: 0,
                                        color: '#22d3ee',
                                    },
                                    {
                                        id: 'MOD2',
                                        label: 'MOD 2',
                                        volts: state.modules.module2.inverter.voltageOut,
                                        phaseOffsetDeg: state.modules.module1.staticSwitch.syncError,
                                        color: '#34d399',
                                    },
                                    {
                                        id: 'BYP',
                                        label: 'BYP TR',
                                        volts: state.voltages.bypassInput * (110 / 415),
                                        phaseOffsetDeg: ((state.voltages.loadPhase - state.voltages.bypassPhase + 540) % 360) - 180,
                                        color: '#f59e0b',
                                    },
                                    {
                                        id: 'BUS',
                                        label: 'LOAD',
                                        volts: state.voltages.loadBus,
                                        phaseOffsetDeg: 0,
                                        color: '#a855f7',
                                    },
                                ]}
                            />
                        </div>
                    )}
                </div>
            )}
            {/* DEVELOPER CREDIT (Positioned clear of RHS 4-CH Sync Scope) */}
            <div className="fixed bottom-2 left-[152px] z-20 text-[10px] text-slate-500 font-bold bg-slate-950/80 backdrop-blur-sm px-2 py-1 rounded border border-white/5 pointer-events-none select-none">
                Engineered by <span className="text-cyan-400 font-extrabold tracking-wider">Anil Sharma</span>
            </div>
            <AlarmCoachModal alarm={coachAlarm} allAlarms={state.alarms} onSelectAlarm={setCoachAlarm} onClose={() => setCoachAlarm(null)} />
        </div>
    );
};

export default ParallelApp;
