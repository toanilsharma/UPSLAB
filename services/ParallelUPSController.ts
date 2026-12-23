/**
 * ParallelUPSController.ts
 * FSM Controller for 2-Module Parallel Redundant UPS System
 * Implements Operating Philosophy Sections 4-17
 */

import {
    ParallelSimulationState,
    ParallelBreakerId,
    ParallelSystemMode,
    ComponentStatus,
    UPSModuleState
} from '../parallel_types';

// Module Rating in kW
const MODULE_RATING_KW = 100;

export class ParallelUPSController {

    /**
     * Calculate available modules count
     * AVAILABLE_MODULES = count where INVx=ON, Q4_x=CLOSED, STSx=INVERTER
     */
    static calculateAvailableModules(state: ParallelSimulationState): number {
        let count = 0;

        // Module 1
        if (state.modules.module1.inverter.status === ComponentStatus.NORMAL &&
            state.breakers[ParallelBreakerId.Q4_1] &&
            state.modules.module1.staticSwitch.mode === 'INVERTER' &&
            !state.modules.module1.staticSwitch.isIsolated) {
            count++;
        }

        // Module 2
        if (state.modules.module2.inverter.status === ComponentStatus.NORMAL &&
            state.breakers[ParallelBreakerId.Q4_2] &&
            state.modules.module2.staticSwitch.mode === 'INVERTER' &&
            !state.modules.module2.staticSwitch.isIsolated) {
            count++;
        }

        return count;
    }

    /**
     * Global Interlocks Check (Section 4)
     */
    static checkBreakerPermission(
        breakerId: ParallelBreakerId,
        isClosing: boolean,
        state: ParallelSimulationState
    ): { allowed: boolean; reason?: string } {

        // Short-Circuit Protection Lockout (ANSI 50 / 76)
        if (isClosing && state.faults.dcBusShortCircuit && (breakerId === ParallelBreakerId.Q1_1 || breakerId === ParallelBreakerId.Q1_2 || breakerId === ParallelBreakerId.QF1_1 || breakerId === ParallelBreakerId.QF1_2)) {
            return { allowed: false, reason: 'LOCKOUT (ANSI 50/76): Cannot close breaker onto active DC Bus Short Circuit.' };
        }
        if (isClosing && state.faults.outputShortCircuit && (breakerId === ParallelBreakerId.Q4_1 || breakerId === ParallelBreakerId.Q4_2 || breakerId === ParallelBreakerId.Q3_1 || breakerId === ParallelBreakerId.Q3_2 || breakerId === ParallelBreakerId.Load1 || breakerId === ParallelBreakerId.Load2)) {
            return { allowed: false, reason: 'LOCKOUT (ANSI 50): Cannot close breaker onto active Output Short Circuit.' };
        }

        // INTERLOCK 1: Stricter Mechanical Interlock (Phase 2)
        // Block Q3_x closing unless STSx is PHYSICALLY in BYPASS position
        if (isClosing && (breakerId === ParallelBreakerId.Q3_1 || breakerId === ParallelBreakerId.Q3_2)) {
            const module = breakerId === ParallelBreakerId.Q3_1 ? state.modules.module1 : state.modules.module2;
            if (module.staticSwitch.mode !== 'BYPASS') {
                return { allowed: false, reason: `MECHANICAL INTERLOCK: STS-${breakerId === ParallelBreakerId.Q3_1 ? '1' : '2'} must be in BYPASS position before operating Maintenance Bypass.` };
            }
        }

        // INTERLOCK 7: Removed Q1/Q3 interlock to allow Return from Maintenance Bypass
        // Q1 must be able to close while Q3 is closed to power up the UPS before transfer.

        // INTERLOCK 2: Block Q4_x opening if it drops available modules below required
        if (!isClosing && (breakerId === ParallelBreakerId.Q4_1 || breakerId === ParallelBreakerId.Q4_2)) {
            const currentAvailable = this.calculateAvailableModules(state);
            const afterOpen = currentAvailable - 1;
            // If only one module and load is present, warn but allow
            if (afterOpen === 0 && state.loadKW > 0) {
                // Allow but this will cause bypass transfer
            }
        }

        // INTERLOCK 4: Prevent Q4_x close unless SYNC_OK_x = TRUE
        if (isClosing && breakerId === ParallelBreakerId.Q4_1) {
            if (state.modules.module1.staticSwitch.syncError > 5) {
                return { allowed: false, reason: 'INTERLOCK: Module 1 sync error too high (>5°)' };
            }
            if (state.modules.module1.inverter.status !== ComponentStatus.NORMAL) {
                return { allowed: false, reason: 'INTERLOCK: Module 1 inverter not running' };
            }
        }
        if (isClosing && breakerId === ParallelBreakerId.Q4_2) {
            if (state.modules.module2.staticSwitch.syncError > 5) {
                return { allowed: false, reason: 'INTERLOCK: Module 2 sync error too high (>5°)' };
            }
            if (state.modules.module2.inverter.status !== ComponentStatus.NORMAL) {
                return { allowed: false, reason: 'INTERLOCK: Module 2 inverter not running' };
            }
        }

        return { allowed: true };
    }

    /**
     * Main FSM Tick - Determines system state and reactions
     */
    static processTick(prevState: ParallelSimulationState): ParallelSimulationState {
        const state = JSON.parse(JSON.stringify(prevState)) as ParallelSimulationState;

        // Apply fault injections (Dual-feed: Mains Fail affects Utility-A; Bypass Fail affects Utility-B)
        if (state.faults.mainsFailure) {
            state.voltages.utilityInput = 0;
        }
        if (state.faults.bypassFailure) {
            state.voltages.bypassInput = 0;
        }
        if (state.faults.module1RectFault && state.modules.module1.rectifier.status !== ComponentStatus.OFF) {
            state.modules.module1.rectifier.status = ComponentStatus.FAULT;
        }
        if (state.faults.module1InvFault && state.modules.module1.inverter.status !== ComponentStatus.OFF) {
            state.modules.module1.inverter.status = ComponentStatus.FAULT;
        }
        if (state.faults.module2RectFault && state.modules.module2.rectifier.status !== ComponentStatus.OFF) {
            state.modules.module2.rectifier.status = ComponentStatus.FAULT;
        }
        if (state.faults.module2InvFault && state.modules.module2.inverter.status !== ComponentStatus.OFF) {
            state.modules.module2.inverter.status = ComponentStatus.FAULT;
        }

        // Calculate conditions (IEC 62040-3 ±15% V / ±5% Freq Rectifier, ±10% V / ±1% Freq Bypass)
        const mainsOK = state.voltages.utilityInput >= 352.75 && state.voltages.utilityInput <= 477.25 && state.frequencies.utility >= 47.5 && state.frequencies.utility <= 52.5;
        const bypHz = state.frequencies.bypass ?? state.frequencies.utility;
        const bypassOK = state.voltages.bypassInput >= 373.5 && state.voltages.bypassInput <= 456.5 && bypHz >= 49.5 && bypHz <= 50.5;

        // Calculate available modules & N+1 Battery Readiness
        state.availableModules = this.calculateAvailableModules(state);
        state.totalCapacityKW = state.availableModules * MODULE_RATING_KW;
        const battReady =
            state.breakers[ParallelBreakerId.QF1_1] && state.modules.module1.battery.chargeLevel > 15 &&
            state.breakers[ParallelBreakerId.QF1_2] && state.modules.module2.battery.chargeLevel > 15;
        state.redundancyOK = state.totalCapacityKW > state.loadKW && battReady;

        // Check module conditions
        const m1RectON = state.modules.module1.rectifier.status === ComponentStatus.NORMAL;
        const m2RectON = state.modules.module2.rectifier.status === ComponentStatus.NORMAL;
        const m1InvON = state.modules.module1.inverter.status === ComponentStatus.NORMAL;
        const m2InvON = state.modules.module2.inverter.status === ComponentStatus.NORMAL;
        const m1OnBattery = !m1RectON && state.breakers[ParallelBreakerId.QF1_1] && state.modules.module1.battery.chargeLevel > 0;
        const m2OnBattery = !m2RectON && state.breakers[ParallelBreakerId.QF1_2] && state.modules.module2.battery.chargeLevel > 0;
        const m1OnBypass = state.modules.module1.staticSwitch.mode === 'BYPASS';
        const m2OnBypass = state.modules.module2.staticSwitch.mode === 'BYPASS';
        const m1MaintBypass = state.breakers[ParallelBreakerId.Q3_1];
        const m2MaintBypass = state.breakers[ParallelBreakerId.Q3_2];

        // --- STS AUTO-ISOLATION (PRIORITY LOAD SHARING) LOGIC ---
        // If a module is healthy on Mains, the peer should "isolate" (block STS)
        // if the peer is on Battery or Faulty. 
        // This ensures the Mains-powered module takes 100% load.

        const m1HealthyOnMains = m1InvON && m1RectON && !m1MaintBypass;
        const m2HealthyOnMains = m2InvON && m2RectON && !m2MaintBypass;
        const m1OnBattOrFault = m1OnBattery || state.modules.module1.inverter.status === ComponentStatus.FAULT;
        const m2OnBattOrFault = m2OnBattery || state.modules.module2.inverter.status === ComponentStatus.FAULT;

        // Auto-Isolate M1 if M2 is healthy on mains and M1 is not
        if (m2HealthyOnMains && m1OnBattOrFault) {
            state.modules.module1.staticSwitch.isIsolated = true;
        } else if (m1HealthyOnMains && m1InvON) {
            // M1 is healthy, keep it active (unless M2 is also healthy, see below)
            state.modules.module1.staticSwitch.isIsolated = false;
        }

        // Auto-Isolate M2 if M1 is healthy on mains and M2 is not
        if (m1HealthyOnMains && m2OnBattOrFault) {
            state.modules.module2.staticSwitch.isIsolated = true;
        } else if (m2HealthyOnMains && m2InvON) {
            // M2 is healthy, keep it active
            state.modules.module2.staticSwitch.isIsolated = false;
        }

        // If both are on battery or both on mains, disable isolation for sharing
        if ((m1OnBattery && m2OnBattery) || (m1HealthyOnMains && m2HealthyOnMains)) {
            state.modules.module1.staticSwitch.isIsolated = false;
            state.modules.module2.staticSwitch.isIsolated = false;
        }

        // Emergency override: If only one module is available at all, it MUST not be isolated
        if (m1OnBattOrFault && !m2InvON) {
            state.modules.module1.staticSwitch.isIsolated = false;
        }
        if (m2OnBattOrFault && !m1InvON) {
            state.modules.module2.staticSwitch.isIsolated = false;
        }

        // --- EPO CHECK (Section 15) ---
        if (state.faults.epo) {
            state.systemMode = ParallelSystemMode.EMERGENCY_SHUTDOWN;
            // Open all breakers
            state.breakers[ParallelBreakerId.Q1_1] = false;
            state.breakers[ParallelBreakerId.Q1_2] = false;
            state.breakers[ParallelBreakerId.Q4_1] = false;
            state.breakers[ParallelBreakerId.Q4_2] = false;
            state.breakers[ParallelBreakerId.QF1_1] = false;
            state.breakers[ParallelBreakerId.QF1_2] = false;
            state.breakers[ParallelBreakerId.Q2_1] = false;
            state.breakers[ParallelBreakerId.Q2_2] = false;
            state.modules.module1.rectifier.status = ComponentStatus.OFF;
            state.modules.module2.rectifier.status = ComponentStatus.OFF;
            state.modules.module1.inverter.status = ComponentStatus.OFF;
            state.modules.module2.inverter.status = ComponentStatus.OFF;
            return state;
        }

        // --- IEEE 1188 BATTERY LOW-VOLTAGE DISCONNECT (LVD @ 155V / 0% SoC) ---
        if (state.breakers[ParallelBreakerId.QF1_1] && (state.modules.module1.battery.chargeLevel <= 0 || (state.modules.module1.battery.current < -0.5 && state.modules.module1.battery.voltage <= 155))) {
            state.breakers[ParallelBreakerId.QF1_1] = false;
            if (!state.alarms.includes('M1 BATTERY LVD TRIPPED (155V)')) state.alarms.push('M1 BATTERY LVD TRIPPED (155V)');
        }
        if (state.breakers[ParallelBreakerId.QF1_2] && (state.modules.module2.battery.chargeLevel <= 0 || (state.modules.module2.battery.current < -0.5 && state.modules.module2.battery.voltage <= 155))) {
            state.breakers[ParallelBreakerId.QF1_2] = false;
            if (!state.alarms.includes('M2 BATTERY LVD TRIPPED (155V)')) state.alarms.push('M2 BATTERY LVD TRIPPED (155V)');
        }

        // --- IEC 62040-3 INVERSE-TIME OVERLOAD CURVE ---
        const maxActiveLoadPct = Math.max(
            m1InvON && state.breakers[ParallelBreakerId.Q4_1] && !m1OnBypass ? state.modules.module1.inverter.loadPct : 0,
            m2InvON && state.breakers[ParallelBreakerId.Q4_2] && !m2OnBypass ? state.modules.module2.inverter.loadPct : 0
        );
        if (state.availableModules > 0 && maxActiveLoadPct > 105) {
            const maxSec = maxActiveLoadPct > 150 ? 0 : maxActiveLoadPct > 125 ? 10 : 30;
            state.overloadTimer = state.overloadTimer === undefined
                ? maxSec
                : Math.max(0, Math.min(state.overloadTimer, maxSec) - 0.2);

            if (state.overloadTimer <= 0) {
                state.overloadTimer = undefined;
                if (bypassOK && (state.breakers[ParallelBreakerId.Q2_1] || state.breakers[ParallelBreakerId.Q2_2])) {
                    state.modules.module1.staticSwitch.mode = 'BYPASS';
                    state.modules.module2.staticSwitch.mode = 'BYPASS';
                    state.modules.module1.staticSwitch.forceBypass = true;
                    state.modules.module2.staticSwitch.forceBypass = true;
                    state.systemMode = ParallelSystemMode.STATIC_BYPASS;
                    const syncWarn = state.modules.module1.staticSwitch.syncError > 5;
                    if (!state.alarms.includes(syncWarn ? 'ASYNC OVERLOAD BYPASS TRANSFER (>5°)' : 'OVERLOAD TRIP -> TRANSFER TO BYPASS')) {
                        state.alarms.push(syncWarn ? 'ASYNC OVERLOAD BYPASS TRANSFER (>5°)' : 'OVERLOAD TRIP -> TRANSFER TO BYPASS');
                    }
                } else {
                    state.modules.module1.inverter.status = ComponentStatus.FAULT;
                    state.modules.module2.inverter.status = ComponentStatus.FAULT;
                    state.systemMode = ParallelSystemMode.FAULT_LOCKOUT;
                    if (!state.alarms.includes('OVERLOAD TRIP - NO BYPASS AVAILABLE')) state.alarms.push('OVERLOAD TRIP - NO BYPASS AVAILABLE');
                }
            } else {
                state.alarms.push(`OVERLOAD (${maxActiveLoadPct.toFixed(0)}% · TRIP IN ${state.overloadTimer.toFixed(0)}s)`);
            }
        } else {
            state.overloadTimer = undefined;
        }

        // --- STATE MACHINE ---

        // MAINTENANCE BYPASS (Section 11)
        if (m1MaintBypass || m2MaintBypass) {
            state.systemMode = ParallelSystemMode.MAINT_BYPASS;
            return state;
        }

        // STATIC BYPASS (Both modules on bypass)
        if (m1OnBypass && m2OnBypass && !m1MaintBypass && !m2MaintBypass) {
            state.systemMode = ParallelSystemMode.STATIC_BYPASS;
            return state;
        }

        // BATTERY PARALLEL (Section 8)
        if (!mainsOK && (m1OnBattery || m2OnBattery) && (m1InvON || m2InvON)) {
            state.systemMode = ParallelSystemMode.BATTERY_PARALLEL;
            return state;
        }

        // DEGRADED REDUNDANCY (Section 6 & 7)
        if (state.availableModules === 1 && state.loadKW > 0) {
            state.systemMode = ParallelSystemMode.DEGRADED_REDUNDANCY;
            return state;
        }

        // RECHARGE PARALLEL (Mains restored, batteries charging)
        if (mainsOK && (m1RectON || m2RectON) &&
            (state.modules.module1.battery.chargeLevel < 100 || state.modules.module2.battery.chargeLevel < 100) &&
            state.availableModules >= 1) {
            state.systemMode = ParallelSystemMode.RECHARGE_PARALLEL;
            return state;
        }

        // ONLINE PARALLEL (Section 5 - Normal)
        if (mainsOK && state.availableModules >= 1) {
            state.systemMode = ParallelSystemMode.ONLINE_PARALLEL;
            return state;
        }

        // OFF (No modules available, no power)
        if (state.availableModules === 0 && !mainsOK) {
            state.systemMode = ParallelSystemMode.OFF;
        }

        return state;
    }

    /**
     * Check if inverter can start (Section 4 - INTERLOCK 3)
     */
    static canStartInverter(module: UPSModuleState): boolean {
        return module.dcBusVoltage > 180; // DC_OK threshold for 220V system
    }

    /**
     * Execute Manual Command with Safety Interlocks
     */
    static executeCommand(prevState: ParallelSimulationState, command: { type: string; target: string; action: string }): { newState: ParallelSimulationState; log: string } {
        const state = JSON.parse(JSON.stringify(prevState)) as ParallelSimulationState;
        let log = '';

        const [modName, comp] = command.target.split('.') as ['module1' | 'module2', string];
        const module = state.modules[modName];
        const otherModule = modName === 'module1' ? state.modules.module2 : state.modules.module1;

        // Parallel Breaker mappings
        const myBreakerQ4 = modName === 'module1' ? state.breakers[ParallelBreakerId.Q4_1] : state.breakers[ParallelBreakerId.Q4_2];
        const otherBreakerQ4 = modName === 'module1' ? state.breakers[ParallelBreakerId.Q4_2] : state.breakers[ParallelBreakerId.Q4_1];

        if (comp === 'staticSwitch') {
            if (command.action === 'TO_INVERTER') {
                if (state.breakers[ParallelBreakerId.Q3_1] || state.breakers[ParallelBreakerId.Q3_2]) {
                    return { newState: prevState, log: `ERROR: Open Maintenance Bypass (Q3) before returning STS to INVERTER` };
                }
                if (module.inverter.status !== ComponentStatus.NORMAL || module.inverter.voltageOut <= 99) {
                    return { newState: prevState, log: `ERROR: ${modName} Inverter not ready` };
                }

                if (myBreakerQ4 && otherBreakerQ4) {
                    // Symmetrical parallel transfer requires peer to be ready
                    if (otherModule.inverter.status !== ComponentStatus.NORMAL || otherModule.inverter.voltageOut <= 99) {
                        return { newState: prevState, log: `ERROR: Cannot return System to INVERTER. Peer module Inverter not ready.` };
                    }
                    module.staticSwitch.mode = 'INVERTER';
                    module.staticSwitch.forceBypass = false;
                    otherModule.staticSwitch.mode = 'INVERTER';
                    otherModule.staticSwitch.forceBypass = false;
                    log = `SYSTEM: Both modules transferred to INVERTER symmetrically`;
                } else {
                    // Isolated mode transfer
                    module.staticSwitch.mode = 'INVERTER';
                    module.staticSwitch.forceBypass = false;
                    log = `Operator transferred ${modName} STS to INVERTER (Isolated)`;
                }
            }
            if (command.action === 'TO_BYPASS') {
                const bypHzCmd = state.frequencies.bypass ?? state.frequencies.utility;
                const bypInTol = state.voltages.bypassInput >= 373.5 && state.voltages.bypassInput <= 456.5 && bypHzCmd >= 49.5 && bypHzCmd <= 50.5;
                const q2Id = modName === 'module1' ? ParallelBreakerId.Q2_1 : ParallelBreakerId.Q2_2;
                const otherQ2Id = modName === 'module1' ? ParallelBreakerId.Q2_2 : ParallelBreakerId.Q2_1;
                if (!bypInTol || !state.breakers[q2Id]) {
                    return { newState: prevState, log: `ERROR: Bypass unavailable or out of ±10% tolerance` };
                }
                if (module.staticSwitch.syncError > 5) {
                    return { newState: prevState, log: `ERROR: Transfer blocked — Out of Sync (${module.staticSwitch.syncError.toFixed(1)}° > 5°)` };
                }
                if (myBreakerQ4 && otherBreakerQ4) {
                    if (!state.breakers[otherQ2Id]) {
                        return { newState: prevState, log: `ERROR: Both Q2-1 and Q2-2 must be closed for symmetrical Bypass transfer` };
                    }
                    // Symmetrical parallel transfer
                    module.staticSwitch.mode = 'BYPASS';
                    module.staticSwitch.forceBypass = true;
                    otherModule.staticSwitch.mode = 'BYPASS';
                    otherModule.staticSwitch.forceBypass = true;
                    log = `SYSTEM: Both modules transferred to BYPASS symmetrically`;
                } else {
                    // Isolated mode transfer
                    module.staticSwitch.mode = 'BYPASS';
                    module.staticSwitch.forceBypass = true;
                    log = `Operator transferred ${modName} STS to BYPASS (Isolated)`;
                }
            }
        }

        // Add other component handlers (Rectifier, Inverter) if needed here...
        // For now, simpler direct mutations in ParallelApp are preserved for those.

        return { newState: state, log };
    }
}
