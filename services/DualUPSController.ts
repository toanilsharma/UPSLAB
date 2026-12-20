import { DualSimulationState, DualBreakerId, DualSystemMode, ComponentStatus } from '../dual_types';

export class DualUPSController {
    static checkBreakerPermission(
        breakerId: DualBreakerId,
        isClosing: boolean,
        state: DualSimulationState
    ): { allowed: boolean; reason?: string } {
        // ANSI 50 / 76 Short-circuit lockouts
        if (isClosing && state.faults.dcBusAShortCircuit && (breakerId === DualBreakerId.Q1_A || breakerId === DualBreakerId.QF1_A)) {
            return { allowed: false, reason: 'LOCKOUT (ANSI 50/76): Cannot close Train A breaker onto active DC Bus-A Short Circuit.' };
        }
        if (isClosing && state.faults.dcBusBShortCircuit && (breakerId === DualBreakerId.Q1_B || breakerId === DualBreakerId.QF1_B)) {
            return { allowed: false, reason: 'LOCKOUT (ANSI 50/76): Cannot close Train B breaker onto active DC Bus-B Short Circuit.' };
        }
        if (isClosing && state.faults.busAShortCircuit && (breakerId === DualBreakerId.Q4_A || breakerId === DualBreakerId.Q3_A || breakerId === DualBreakerId.CB_DSTS_MBP)) {
            return { allowed: false, reason: 'LOCKOUT (ANSI 50): Cannot close Train A output onto active ACDB-A Short Circuit.' };
        }
        if (isClosing && state.faults.busBShortCircuit && (breakerId === DualBreakerId.Q4_B || breakerId === DualBreakerId.Q3_B)) {
            return { allowed: false, reason: 'LOCKOUT (ANSI 50): Cannot close Train B output onto active ACDB-B Short Circuit.' };
        }
        if (isClosing && state.faults.fieldShortCircuit && breakerId === DualBreakerId.CB_FIELD) {
            return { allowed: false, reason: 'LOCKOUT (ANSI 50): Cannot close CB-FIELD onto active Field Branch Short Circuit.' };
        }
        if (isClosing && state.faults.dcsShortCircuit && (breakerId === DualBreakerId.CB_DCS_A || breakerId === DualBreakerId.CB_DCS_B)) {
            return { allowed: false, reason: 'LOCKOUT (ANSI 50): Cannot close CB-DCS onto active DCS Branch Short Circuit.' };
        }

        // Mechanical Maintenance Bypass Interlock (STS must be in BYPASS before closing Q3)
        if (isClosing && breakerId === DualBreakerId.Q3_A && state.trains.trainA.staticSwitch.mode !== 'BYPASS') {
            return { allowed: false, reason: 'MECHANICAL INTERLOCK: STS-A must be in BYPASS before closing Q3-A.' };
        }
        if (isClosing && breakerId === DualBreakerId.Q3_B && state.trains.trainB.staticSwitch.mode !== 'BYPASS') {
            return { allowed: false, reason: 'MECHANICAL INTERLOCK: STS-B must be in BYPASS before closing Q3-B.' };
        }
        if (isClosing && breakerId === DualBreakerId.CB_DSTS_MBP && state.dsts.selectedSource !== 'A') {
            return { allowed: false, reason: 'INTERLOCK (ANSI 25): DSTS-1 must be on BUS A before closing DSTS Maintenance Bypass.' };
        }

        // QF1 Battery pre-charge check (Rectifier must be NORMAL and DC >= 200V)
        if (isClosing && breakerId === DualBreakerId.QF1_A) {
            if (state.trains.trainA.rectifier.status !== ComponentStatus.NORMAL || state.trains.trainA.dcBusVoltage < 200) {
                return { allowed: false, reason: 'INTERLOCK: Wait for Rectifier-A to build >=200V DC before closing QF1-A.' };
            }
        }
        if (isClosing && breakerId === DualBreakerId.QF1_B) {
            if (state.trains.trainB.rectifier.status !== ComponentStatus.NORMAL || state.trains.trainB.dcBusVoltage < 200) {
                return { allowed: false, reason: 'INTERLOCK: Wait for Rectifier-B to build >=200V DC before closing QF1-B.' };
            }
        }

        // ANSI 25 Sync Check when closing Q4-A / Q4-B onto live bus
        if (isClosing && breakerId === DualBreakerId.Q4_A && state.trains.trainA.staticSwitch.syncError > 5 && state.trains.trainA.inverter.status === ComponentStatus.NORMAL) {
            return { allowed: false, reason: 'INTERLOCK (ANSI 25): Train A sync error >5°.' };
        }
        if (isClosing && breakerId === DualBreakerId.Q4_B && state.trains.trainB.staticSwitch.syncError > 5 && state.trains.trainB.inverter.status === ComponentStatus.NORMAL) {
            return { allowed: false, reason: 'INTERLOCK (ANSI 25): Train B sync error >5°.' };
        }

        return { allowed: true };
    }

    static processTick(prevState: DualSimulationState): DualSimulationState {
        const s = JSON.parse(JSON.stringify(prevState)) as DualSimulationState;

        if (s.faults.epo) {
            s.systemMode = DualSystemMode.EMERGENCY_SHUTDOWN;
            s.breakers[DualBreakerId.Q1_A] = false;
            s.breakers[DualBreakerId.Q2_A] = false;
            s.breakers[DualBreakerId.Q4_A] = false;
            s.breakers[DualBreakerId.QF1_A] = false;
            s.breakers[DualBreakerId.Q1_B] = false;
            s.breakers[DualBreakerId.Q2_B] = false;
            s.breakers[DualBreakerId.Q4_B] = false;
            s.breakers[DualBreakerId.QF1_B] = false;
            s.trains.trainA.rectifier.status = ComponentStatus.OFF;
            s.trains.trainA.inverter.status = ComponentStatus.OFF;
            s.trains.trainB.rectifier.status = ComponentStatus.OFF;
            s.trains.trainB.inverter.status = ComponentStatus.OFF;
            return s;
        }

        // Apply component faults
        if (s.faults.trainARectFault && s.trains.trainA.rectifier.status !== ComponentStatus.OFF) {
            s.trains.trainA.rectifier.status = ComponentStatus.FAULT;
        }
        if (s.faults.trainAInvFault && s.trains.trainA.inverter.status !== ComponentStatus.OFF) {
            s.trains.trainA.inverter.status = ComponentStatus.FAULT;
        }
        if (s.faults.trainBRectFault && s.trains.trainB.rectifier.status !== ComponentStatus.OFF) {
            s.trains.trainB.rectifier.status = ComponentStatus.FAULT;
        }
        if (s.faults.trainBInvFault && s.trains.trainB.inverter.status !== ComponentStatus.OFF) {
            s.trains.trainB.inverter.status = ComponentStatus.FAULT;
        }

        // IEEE 1188 LVD
        if (s.breakers[DualBreakerId.QF1_A] && (s.trains.trainA.battery.chargeLevel <= 0 || (s.trains.trainA.battery.current < -0.5 && s.trains.trainA.battery.voltage <= 155))) {
            s.breakers[DualBreakerId.QF1_A] = false;
        }
        if (s.breakers[DualBreakerId.QF1_B] && (s.trains.trainB.battery.chargeLevel <= 0 || (s.trains.trainB.battery.current < -0.5 && s.trains.trainB.battery.voltage <= 155))) {
            s.breakers[DualBreakerId.QF1_B] = false;
        }

        // IEC 62040-3 Inverse-Time Overload Curve (Train A & Train B)
        const maxTrainLoad = Math.max(
            s.trains.trainA.staticSwitch.mode === 'INVERTER' ? s.trains.trainA.inverter.loadPct : 0,
            s.trains.trainB.staticSwitch.mode === 'INVERTER' ? s.trains.trainB.inverter.loadPct : 0
        );
        if (maxTrainLoad > 105) {
            const maxSec = maxTrainLoad > 150 ? 0 : maxTrainLoad > 125 ? 10 : 30;
            s.overloadTimer = s.overloadTimer === undefined ? maxSec : Math.max(0, Math.min(s.overloadTimer, maxSec) - 0.2);
            if (s.overloadTimer <= 0) {
                s.overloadTimer = undefined;
                if (s.trains.trainA.inverter.loadPct > 105) {
                    if (s.voltages.bypassAInput >= 373.5 && s.voltages.bypassAInput <= 456.5 && s.breakers[DualBreakerId.Q2_A]) {
                        s.trains.trainA.staticSwitch.mode = 'BYPASS';
                        s.trains.trainA.staticSwitch.forceBypass = true;
                    } else {
                        s.trains.trainA.inverter.status = ComponentStatus.FAULT;
                    }
                }
                if (s.trains.trainB.inverter.loadPct > 105) {
                    if (s.voltages.bypassBInput >= 373.5 && s.voltages.bypassBInput <= 456.5 && s.breakers[DualBreakerId.Q2_B]) {
                        s.trains.trainB.staticSwitch.mode = 'BYPASS';
                        s.trains.trainB.staticSwitch.forceBypass = true;
                    } else {
                        s.trains.trainB.inverter.status = ComponentStatus.FAULT;
                    }
                }
            }
        } else {
            s.overloadTimer = undefined;
        }

        // Determine high-level 2N System Mode
        const busALive = s.voltages.busA > 90;
        const busBLive = s.voltages.busB > 90;
        const onMaint = s.breakers[DualBreakerId.Q3_A] || s.breakers[DualBreakerId.Q3_B];
        const onBypass = s.trains.trainA.staticSwitch.mode === 'BYPASS' && s.trains.trainB.staticSwitch.mode === 'BYPASS';
        const onBattery = s.trains.trainA.battery.current < -1 || s.trains.trainB.battery.current < -1;

        if (!busALive && !busBLive) {
            s.systemMode = DualSystemMode.FAULT_LOCKOUT;
        } else if (onMaint) {
            s.systemMode = DualSystemMode.MAINT_BYPASS;
        } else if (onBypass) {
            s.systemMode = DualSystemMode.STATIC_BYPASS;
        } else if (!busALive || !busBLive || s.trains.trainA.inverter.status !== ComponentStatus.NORMAL || s.trains.trainB.inverter.status !== ComponentStatus.NORMAL) {
            s.systemMode = DualSystemMode.DEGRADED_SINGLE_TRAIN;
        } else if (onBattery) {
            s.systemMode = DualSystemMode.BATTERY_2N;
        } else {
            s.systemMode = DualSystemMode.ONLINE_2N;
        }

        s.redundancy2NOK = busALive && busBLive && s.loads.dcsDualLive && s.loads.fieldLive;
        return s;
    }
}
