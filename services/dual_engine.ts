import { DualSimulationState, DualBreakerId, ComponentStatus, UPSModuleState } from '../dual_types';
import { DualUPSController } from './DualUPSController';

const AMBIENT_TEMP = 22;
const THERMAL_MASS = 0.08;
const COOLING_FACTOR = 0.015;
const BYPASS_XFMR_RATIO = 110 / 415;

function calcRi(chargePct: number, temp: number): number {
    const baseRi = 0.018;
    const chargeFactor = 1 + Math.pow((100 - chargePct) / 100, 2) * 4;
    const tempFactor = 1 + Math.abs(temp - 25) * 0.015;
    return baseRi * chargeFactor * tempFactor;
}

function calcPeukertCapacity(nominalAh: number, peukertExp: number, dischargeAmps: number): number {
    if (dischargeAmps <= 0) return nominalAh;
    const nominalRate = nominalAh / 10; // C/10
    return nominalAh * Math.pow(nominalRate / dischargeAmps, peukertExp - 1);
}

function processTrain(
    trainIn: UPSModuleState,
    utilityV: number,
    bypassV: number,
    rectFreqOK: boolean,
    bypassFreqOK: boolean,
    breakers: { q1: boolean; q2: boolean; q3: boolean; q4: boolean; qf1: boolean },
    dcShort: boolean,
    batteryFault: boolean,
    dcCapFault: boolean,
    syncDrift: boolean,
    isNonLinear: boolean,
    roomAmbient: number,
    now: number
): UPSModuleState {
    const t = JSON.parse(JSON.stringify(trainIn)) as UPSModuleState;
    const rectWasOn = t.rectifier.status === ComponentStatus.NORMAL;
    const rectVoltOK = rectWasOn
        ? (utilityV >= 352.75 && utilityV <= 477.25)
        : (utilityV >= 365 && utilityV <= 465);
    const utilityLive = rectVoltOK && rectFreqOK;
    const bypassLive = bypassV >= 373.5 && bypassV <= 456.5 && bypassFreqOK;

    // Automatic Boost (235V) vs Float (225V) Charging (IEEE 1188) + >55C Thermal Runaway Guard
    if (t.rectifier.status === ComponentStatus.NORMAL) {
        if (t.battery.temp > 55) t.rectifier.boostCharge = false;
        else if (t.battery.chargeLevel < 80) t.rectifier.boostCharge = true;
        else if (t.battery.chargeLevel >= 98) t.rectifier.boostCharge = false;
    }

    // 1. Rectifier
    if (dcShort) {
        t.rectifier.status = ComponentStatus.FAULT;
        t.rectifier.voltageOut = 0;
    } else if (t.rectifier.status === ComponentStatus.FAULT) {
        t.rectifier.voltageOut = 0;
        t.rectifier.startTimer = undefined;
    } else if (breakers.q1 && utilityLive) {
        if (t.rectifier.status === ComponentStatus.STARTING) {
            if (t.rectifier.startTimer === undefined || t.rectifier.startTimer === 0) t.rectifier.startTimer = 10.0;
            t.rectifier.startTimer = Math.max(0, t.rectifier.startTimer - 0.2);
            const targetV = t.rectifier.boostCharge ? 235 : 225;
            const prog = (10.0 - t.rectifier.startTimer) / 10.0;
            t.rectifier.voltageOut = targetV * prog;
            t.rectifier.prechargePct = Math.min(100, prog * 200);
            t.rectifier.walkInPct = Math.max(0, (prog - 0.5) * 200);
            if (t.rectifier.startTimer <= 0) {
                t.rectifier.status = ComponentStatus.NORMAL;
                t.rectifier.voltageOut = targetV;
                t.rectifier.startTimer = 0;
            }
        } else if (t.rectifier.status === ComponentStatus.NORMAL) {
            const tempCompFloat = Math.min(232, Math.max(218, 225 - (t.battery.temp - 25) * 0.32));
            const targetV = t.rectifier.boostCharge ? 235 : tempCompFloat;
            t.rectifier.voltageOut = targetV + Math.sin(now / 2000) * 0.2;
            t.rectifier.prechargePct = 100;
            t.rectifier.walkInPct = 100;
        } else {
            t.rectifier.voltageOut = Math.max(0, t.rectifier.voltageOut * 0.94);
        }
    } else {
        t.rectifier.status = ComponentStatus.OFF;
        t.rectifier.voltageOut = Math.max(0, t.rectifier.voltageOut * 0.90);
        t.rectifier.startTimer = undefined;
    }

    // 2. DC Bus & Battery
    let busV = 0;
    let dcSource: 'RECT' | 'BATT' | 'NONE' = 'NONE';
    t.battery.current = 0;

    if (t.rectifier.status === ComponentStatus.NORMAL && t.rectifier.voltageOut > 180) {
        busV = t.rectifier.voltageOut;
        dcSource = 'RECT';
    }

    const battConn = breakers.qf1 && !batteryFault && !dcShort;
    if (battConn) {
        let curve = 1.0;
        if (t.battery.chargeLevel > 90) curve = 1.05;
        else if (t.battery.chargeLevel < 20) curve = 0.90;
        const ocv = 180 + (t.battery.chargeLevel / 100) * 32 * curve;
        t.battery.ri = calcRi(t.battery.chargeLevel, t.battery.temp) * (batteryFault ? 10 : 1);
        t.battery.voltage = ocv;
        if (dcSource === 'RECT') {
            if (t.battery.chargeLevel < 100) {
                t.battery.current = Math.min(20, Math.max(0, busV - ocv) * 0.5);
                t.battery.chargeLevel = Math.min(100, t.battery.chargeLevel + t.battery.current / 1000);
            } else {
                t.battery.current = 0.2;
            }
        } else if (t.battery.chargeLevel > 0) {
            busV = ocv;
            dcSource = 'BATT';
        }
    } else if (dcSource === 'NONE') {
        busV = dcShort ? 0 : Math.max(0, t.dcBusVoltage * 0.92);
    }

    if (batteryFault || dcShort) {
        t.battery.voltage = 0;
        t.battery.current = 0;
    }

    if (dcCapFault && busV > 0) {
        const rippleAmp = breakers.qf1 && !batteryFault ? 8 : 50;
        const ripple = Math.sin((now / 1000) * 2 * Math.PI * 100) * rippleAmp;
        busV = Math.max(0, busV + ripple);
    }
    t.dcBusVoltage = dcShort ? 0 : busV;

    // ANSI 59 DC Overvoltage Protection (>255V DC)
    if (t.dcBusVoltage > 255) {
        t.rectifier.status = ComponentStatus.FAULT;
        t.rectifier.voltageOut = 0;
    }

    // 3. Inverter
    if (dcShort || t.inverter.status === ComponentStatus.FAULT) {
        t.inverter.status = ComponentStatus.FAULT;
        t.inverter.voltageOut = 0;
        t.inverter.startTimer = undefined;
    } else if (t.dcBusVoltage > 185 && t.inverter.status !== ComponentStatus.OFF) {
        if (t.inverter.status === ComponentStatus.STARTING) {
            if (t.inverter.startTimer === undefined || t.inverter.startTimer === 0) t.inverter.startTimer = 10.0;
            t.inverter.startTimer = Math.max(0, t.inverter.startTimer - 0.2);
            const prog = (10.0 - t.inverter.startTimer) / 10.0;
            t.inverter.voltageOut = 110 * prog;
            if (t.inverter.startTimer <= 0) {
                t.inverter.status = ComponentStatus.NORMAL;
                t.inverter.voltageOut = 110;
                t.inverter.startTimer = 0;
            }
        } else {
            t.inverter.voltageOut = 110 + Math.sin(now / 1000) * 0.2;
            t.inverter.startTimer = 0;
        }
    } else {
        t.inverter.status = ComponentStatus.OFF;
        t.inverter.voltageOut = 0;
        t.inverter.startTimer = undefined;
    }

    // 4. STS Auto-Transfer
    const invReady = t.inverter.status === ComponentStatus.NORMAL && t.inverter.voltageOut > 99;
    const bypAvail = bypassLive && breakers.q2;
    if (t.staticSwitch.mode === 'INVERTER') {
        if (!invReady && bypAvail) t.staticSwitch.mode = 'BYPASS';
    } else if (invReady && t.staticSwitch.syncError < 5 && !t.staticSwitch.forceBypass && !syncDrift) {
        t.staticSwitch.mode = 'INVERTER';
    }

    t.inverter.thd = t.inverter.status === ComponentStatus.NORMAL && t.inverter.loadPct > 0 ? (isNonLinear ? 1.8 : 1.1) : 0;
    t.inverter.pf = 0.88 + (t.inverter.loadPct / 100) * 0.09;
    t.rectifier.pf = 0.94 + (t.rectifier.loadPct / 100) * 0.05;
    t.rectifier.thd = t.rectifier.status === ComponentStatus.NORMAL ? 1.4 : 0;

    // Thermal model
    const updateT = (cur: number, load: number, on: boolean) => {
        const tgt = on ? roomAmbient + load * 0.55 : roomAmbient;
        const diff = tgt - cur;
        return cur + diff * (diff > 0 ? THERMAL_MASS : COOLING_FACTOR);
    };
    t.rectifier.temperature = updateT(t.rectifier.temperature, t.rectifier.loadPct, t.rectifier.status === ComponentStatus.NORMAL);
    t.inverter.temperature = updateT(t.inverter.temperature, t.inverter.loadPct, t.inverter.status === ComponentStatus.NORMAL);
    t.battery.temp = Math.max(roomAmbient, t.battery.temp + Math.abs(t.battery.current) * 0.08 - (t.battery.temp - roomAmbient) * 0.05);

    return t;
}

export const calculateDualPowerFlow = (prevState: DualSimulationState): DualSimulationState => {
    const now = Date.now();
    let s = DualUPSController.processTick(prevState);

    s = {
        ...s,
        breakers: { ...s.breakers },
        voltages: { ...s.voltages },
        frequencies: { ...s.frequencies },
        trains: {
            trainA: JSON.parse(JSON.stringify(s.trains.trainA)),
            trainB: JSON.parse(JSON.stringify(s.trains.trainB)),
        },
        dsts: { ...s.dsts },
        loads: { ...s.loads },
        faults: { ...s.faults },
        alarms: [],
        lastTick: now,
    };

    const dt = 0.2;
    const VISUAL_ROT_DEG = 18;
    const normDeg = (d: number) => ((d % 360) + 360) % 360;

    // 0. Utility & Bypass Sources (Independent Mains-A, Mains-B, Bypass Voltages & Frequencies)
    const genset = Boolean(s.controls?.gensetMode);
    const mainsABase = s.controls?.mainsSetpointV ?? 415;
    const mainsBBase = s.controls?.mainsBSetpointV ?? mainsABase;
    const bypassBase = s.controls?.bypassSetpointV ?? 415;
    const mainsAFreqBase = s.controls?.freqSetpointHz ?? 50.0;
    const mainsBFreqBase = s.controls?.mainsBFreqHz ?? mainsAFreqBase;
    const bypassFreqBase = s.controls?.bypassFreqHz ?? 50.0;

    if (s.faults.mainsAFailure || mainsABase <= 10) {
        s.voltages.utilityAInput = 0;
        s.frequencies.utilityA = 0;
    } else {
        s.voltages.utilityAInput = Math.max(0, genset ? mainsABase + Math.sin(now / 1400) * 4 : mainsABase + Math.sin(now / 3100) * 0.8);
        s.frequencies.utilityA = genset ? mainsAFreqBase + Math.sin(now / 1800) * 0.35 : mainsAFreqBase + Math.sin(now / 4200) * 0.02;
    }

    if (s.faults.mainsBFailure || mainsBBase <= 10) {
        s.voltages.utilityBInput = 0;
        s.frequencies.utilityB = 0;
    } else {
        s.voltages.utilityBInput = Math.max(0, genset ? mainsBBase + Math.sin(now / 1500) * 4 : mainsBBase + Math.cos(now / 3100) * 0.8);
        s.frequencies.utilityB = genset ? mainsBFreqBase + Math.cos(now / 1800) * 0.35 : mainsBFreqBase + Math.cos(now / 4200) * 0.02;
    }

    if (s.faults.bypassFailure || bypassBase <= 10) {
        s.voltages.bypassAInput = 0;
        s.voltages.bypassBInput = 0;
        s.frequencies.bypass = 0;
    } else {
        s.voltages.bypassAInput = Math.max(0, bypassBase + Math.sin(now / 3100) * 0.8);
        s.voltages.bypassBInput = Math.max(0, bypassBase + Math.cos(now / 3100) * 0.8);
        s.frequencies.bypass = genset ? bypassFreqBase + Math.sin(now / 1800) * 0.35 : bypassFreqBase + Math.sin(now / 4200) * 0.02;
    }

    // Enforce DC short breaker trips
    if (s.faults.dcBusAShortCircuit) {
        s.breakers[DualBreakerId.Q1_A] = false;
        s.breakers[DualBreakerId.QF1_A] = false;
    }
    if (s.faults.dcBusBShortCircuit) {
        s.breakers[DualBreakerId.Q1_B] = false;
        s.breakers[DualBreakerId.QF1_B] = false;
    }

    // Phase & Proportional PLL Sync Tracking (with Internal 50.00Hz Crystal Oscillator Fallback)
    const bypFreqRef = (s.frequencies.bypass ?? 50.0) > 1 ? (s.frequencies.bypass ?? 50.0) : 50.0;
    const bypassFreqOK = bypFreqRef >= 49.5 && bypFreqRef <= 50.5;
    const rectAFreqOK = s.frequencies.utilityA >= 47.5 && s.frequencies.utilityA <= 52.5;
    const rectBFreqOK = s.frequencies.utilityB >= 47.5 && s.frequencies.utilityB <= 52.5;
    const bypassVoltOK = s.voltages.bypassAInput >= 373.5 && s.voltages.bypassAInput <= 456.5;

    s.voltages.bypassPhase = normDeg(s.voltages.bypassPhase + VISUAL_ROT_DEG + (bypFreqRef - 50) * 360 * dt);
    if (s.faults.syncDrift) {
        s.frequencies.busA = 50.0 + Math.sin(now / 3000) * 2.5;
        s.voltages.busAPhase = normDeg(s.voltages.busAPhase + VISUAL_ROT_DEG + (s.frequencies.busA - 50) * 360 * dt);
    } else if (bypassFreqOK && bypassVoltOK) {
        s.frequencies.busA += (bypFreqRef - s.frequencies.busA) * 0.35 + (Math.random() - 0.5) * 0.01;
        s.voltages.busAPhase = normDeg(s.voltages.bypassPhase + Math.sin(now / 1100) * 0.35);
    } else {
        // Internal Crystal Oscillator 50.00Hz ± 0.01Hz
        s.frequencies.busA += (50.0 - s.frequencies.busA) * 0.6 + (Math.random() - 0.5) * 0.004;
        s.voltages.busAPhase = normDeg(s.voltages.busAPhase + VISUAL_ROT_DEG + (s.frequencies.busA - 50) * 360 * dt);
    }

    if (bypassFreqOK && bypassVoltOK) {
        s.frequencies.busB += (bypFreqRef - s.frequencies.busB) * 0.35 + (Math.random() - 0.5) * 0.01;
        s.voltages.busBPhase = normDeg(s.voltages.bypassPhase + Math.cos(now / 1200) * 0.35);
    } else {
        // Internal Crystal Oscillator 50.00Hz ± 0.01Hz (tracks Bus A phase via sync link)
        s.frequencies.busB += (50.0 - s.frequencies.busB) * 0.6 + (Math.random() - 0.5) * 0.004;
        s.voltages.busBPhase = normDeg(s.voltages.busAPhase + Math.cos(now / 1200) * 0.35);
    }

    const calcSyncErr = (p1: number, p2: number) => {
        let e = Math.abs(p1 - p2);
        return e > 180 ? 360 - e : e;
    };
    s.trains.trainA.staticSwitch.syncError = calcSyncErr(s.voltages.busAPhase, s.voltages.bypassPhase);
    s.trains.trainA.staticSwitch.syncStatus = s.trains.trainA.staticSwitch.syncError < 2 ? 'SYNCED' : s.trains.trainA.staticSwitch.syncError < 10 ? 'DRIFTING' : 'OUT_OF_SYNC';
    s.trains.trainB.staticSwitch.syncError = calcSyncErr(s.voltages.busBPhase, s.voltages.bypassPhase);
    s.trains.trainB.staticSwitch.syncStatus = s.trains.trainB.staticSwitch.syncError < 2 ? 'SYNCED' : s.trains.trainB.staticSwitch.syncError < 10 ? 'DRIFTING' : 'OUT_OF_SYNC';

    // Process Train A & Train B
    const roomAmbient = s.controls?.hvacFailure ? 42 : AMBIENT_TEMP;
    const isNonLin = Boolean(s.controls?.nonLinearLoad);
    s.trains.trainA = processTrain(
        s.trains.trainA,
        s.voltages.utilityAInput,
        s.voltages.bypassAInput,
        rectAFreqOK,
        bypassFreqOK,
        {
            q1: s.breakers[DualBreakerId.Q1_A],
            q2: s.breakers[DualBreakerId.Q2_A],
            q3: s.breakers[DualBreakerId.Q3_A],
            q4: s.breakers[DualBreakerId.Q4_A],
            qf1: s.breakers[DualBreakerId.QF1_A],
        },
        s.faults.dcBusAShortCircuit,
        s.faults.batteryFault,
        s.faults.dcLinkCapacitorFailure,
        s.faults.syncDrift,
        isNonLin,
        roomAmbient + (s.faults.trainAFanFailure ? 30 : 0),
        now
    );
    s.trains.trainB = processTrain(
        s.trains.trainB,
        s.voltages.utilityBInput,
        s.voltages.bypassBInput,
        rectBFreqOK,
        bypassFreqOK,
        {
            q1: s.breakers[DualBreakerId.Q1_B],
            q2: s.breakers[DualBreakerId.Q2_B],
            q3: s.breakers[DualBreakerId.Q3_B],
            q4: s.breakers[DualBreakerId.Q4_B],
            qf1: s.breakers[DualBreakerId.QF1_B],
        },
        s.faults.dcBusBShortCircuit,
        s.faults.batteryFault,
        s.faults.dcLinkCapacitorFailure,
        false,
        isNonLin,
        roomAmbient + (s.faults.trainAFanFailure ? 30 : 0),
        now
    );

    // 5. ACDB-A & ACDB-B Bus Voltages (with ~1.8% bypass xfmr drop & 1-tick branch fault sag)
    const loadScale = (s.controls?.loadScalePct ?? 100) / 100;
    const bypDrop = 1 - 0.018 * Math.min(1.3, loadScale);
    const calcBusV = (train: UPSModuleState, bypV: number, q2: boolean, q3: boolean, q4: boolean, shortFault: boolean) => {
        if (shortFault) return 0;
        if (q3 && bypV > 50) return bypV * BYPASS_XFMR_RATIO * bypDrop;
        if (!q4) return 0;
        if (train.staticSwitch.mode === 'INVERTER') return train.inverter.voltageOut;
        return q2 && bypV >= 373.5 && bypV <= 456.5 ? bypV * BYPASS_XFMR_RATIO * bypDrop : 0;
    };

    if (s.faults.busAShortCircuit) {
        s.breakers[DualBreakerId.Q4_A] = false;
        s.breakers[DualBreakerId.Q3_A] = false;
        s.breakers[DualBreakerId.CB_DCS_A] = false;
        s.breakers[DualBreakerId.CB_DSTS_A] = false;
        s.breakers[DualBreakerId.CB_SINGLE] = false;
    }
    if (s.faults.busBShortCircuit) {
        s.breakers[DualBreakerId.Q4_B] = false;
        s.breakers[DualBreakerId.Q3_B] = false;
        s.breakers[DualBreakerId.CB_DCS_B] = false;
        s.breakers[DualBreakerId.CB_DSTS_B] = false;
    }

    s.voltages.busA = calcBusV(s.trains.trainA, s.voltages.bypassAInput, s.breakers[DualBreakerId.Q2_A], s.breakers[DualBreakerId.Q3_A], s.breakers[DualBreakerId.Q4_A], s.faults.busAShortCircuit);
    s.voltages.busB = calcBusV(s.trains.trainB, s.voltages.bypassBInput, s.breakers[DualBreakerId.Q2_B], s.breakers[DualBreakerId.Q3_B], s.breakers[DualBreakerId.Q4_B], s.faults.busBShortCircuit);

    // 1-tick transient voltage sag on ACDB-A/B while selective branch fault clears
    if ((s.faults.fieldShortCircuit && s.breakers[DualBreakerId.CB_FIELD]) || (s.faults.dcsShortCircuit && s.breakers[DualBreakerId.CB_DCS_A])) {
        s.voltages.busA *= 0.82;
    }
    if (s.faults.dcsShortCircuit && s.breakers[DualBreakerId.CB_DCS_B]) {
        s.voltages.busB *= 0.82;
    }

    // 6. Downstream Static Transfer Switch (DSTS-1) — ±10% Voltage Window (99V-121V on 110V nominal)
    const dstsFeedAInTol = s.voltages.busA >= 99 && s.voltages.busA <= 121 && s.breakers[DualBreakerId.CB_DSTS_A];
    const dstsFeedBInTol = s.voltages.busB >= 99 && s.voltages.busB <= 121 && s.breakers[DualBreakerId.CB_DSTS_B];
    const dstsFeedAPresent = s.voltages.busA > 50 && s.breakers[DualBreakerId.CB_DSTS_A];
    const dstsFeedBPresent = s.voltages.busB > 50 && s.breakers[DualBreakerId.CB_DSTS_B];
    const dstsFeedALive = dstsFeedAInTol;
    const dstsFeedBLive = dstsFeedBInTol;
    s.dsts.syncError = calcSyncErr(s.voltages.busAPhase, s.voltages.busBPhase);
    s.dsts.syncStatus = s.dsts.syncError < 2 ? 'SYNCED' : s.dsts.syncError < 10 ? 'DRIFTING' : 'OUT_OF_SYNC';
    s.dsts.faulted = s.faults.dstsFault;

    if (!dstsFeedAInTol && !dstsFeedBInTol && !s.breakers[DualBreakerId.CB_DSTS_MBP]) {
        if (!dstsFeedAPresent && !dstsFeedBPresent) {
            s.alarms.push('CRITICAL: DSTS-1 LOSS OF BOTH INPUT SOURCES (BUS A & B DEAD)');
        } else {
            s.alarms.push(`CRITICAL: DSTS-1 BOTH INPUTS OUT OF TOLERANCE (A:${s.voltages.busA.toFixed(0)}V, B:${s.voltages.busB.toFixed(0)}V)`);
        }
    }

    if (s.breakers[DualBreakerId.CB_DSTS_MBP] && s.voltages.busA > 50 && !s.faults.busAShortCircuit) {
        s.dsts.outputVolts = s.voltages.busA;
    } else if (s.faults.dstsFault) {
        s.dsts.outputVolts = 0;
    } else {
        const prevSrc = s.dsts.selectedSource;
        const busAOnInv = s.trains.trainA.staticSwitch.mode === 'INVERTER' && !s.breakers[DualBreakerId.Q3_A];
        const busBOnInv = s.trains.trainB.staticSwitch.mode === 'INVERTER' && !s.breakers[DualBreakerId.Q3_B];

        if (s.dsts.selectedSource === 'A') {
            if (!dstsFeedALive && dstsFeedBLive) {
                s.dsts.selectedSource = 'B';
                s.dsts.transferCount += 1;
                s.dsts.retransferHoldTimer = 5.0;
                s.dsts.lastTransferMs = s.dsts.syncError > 10 ? 18.5 : 3.1;
            } else if (!busAOnInv && busBOnInv && dstsFeedBLive && s.dsts.autoRetransfer && s.dsts.syncError < 5) {
                // Inverter-First Priority: prefer clean Inverter-fed Bus B over Bypass-fed Bus A
                s.dsts.selectedSource = 'B';
                s.dsts.transferCount += 1;
                s.dsts.retransferHoldTimer = 5.0;
                s.dsts.lastTransferMs = 3.1;
            } else if (s.dsts.preferredSource === 'B' && dstsFeedBLive && s.voltages.busB >= 103 && (busBOnInv || !busAOnInv) && s.dsts.autoRetransfer && s.dsts.syncError < 5) {
                if ((s.dsts.retransferHoldTimer ?? 0) > 0) {
                    s.dsts.retransferHoldTimer = Math.max(0, (s.dsts.retransferHoldTimer ?? 0) - 0.2);
                } else {
                    s.dsts.selectedSource = 'B';
                    s.dsts.transferCount += 1;
                }
            }
        } else {
            if (!dstsFeedBLive && dstsFeedALive) {
                s.dsts.selectedSource = 'A';
                s.dsts.transferCount += 1;
                s.dsts.retransferHoldTimer = 5.0;
                s.dsts.lastTransferMs = s.dsts.syncError > 10 ? 18.5 : 3.1;
            } else if (!busBOnInv && busAOnInv && dstsFeedALive && s.dsts.autoRetransfer && s.dsts.syncError < 5) {
                // Inverter-First Priority: prefer clean Inverter-fed Bus A over Bypass-fed Bus B
                s.dsts.selectedSource = 'A';
                s.dsts.transferCount += 1;
                s.dsts.retransferHoldTimer = 5.0;
                s.dsts.lastTransferMs = 3.1;
            } else if (s.dsts.preferredSource === 'A' && dstsFeedALive && s.voltages.busA >= 103 && (busAOnInv || !busBOnInv) && s.dsts.autoRetransfer && s.dsts.syncError < 5) {
                if ((s.dsts.retransferHoldTimer ?? 0) > 0) {
                    s.dsts.retransferHoldTimer = Math.max(0, (s.dsts.retransferHoldTimer ?? 0) - 0.2);
                } else {
                    s.dsts.selectedSource = 'A';
                    s.dsts.transferCount += 1;
                }
            } else {
                s.dsts.retransferHoldTimer = 5.0;
            }
        }
        if (prevSrc !== s.dsts.selectedSource) {
            s.alarms.push(`DSTS-1 AUTO-TRANSFERRED TO BUS ${s.dsts.selectedSource} (${s.dsts.lastTransferMs}ms)`);
        }
        // Output stays isolated (0V) if selected source is outside hard ±15% protection limit (<93.5V or >126.5V) or dead
        const activeV = s.dsts.selectedSource === 'A'
            ? (dstsFeedAPresent ? s.voltages.busA : 0)
            : (dstsFeedBPresent ? s.voltages.busB : 0);
        s.dsts.outputVolts = (activeV >= 93.5 && activeV <= 126.5) ? activeV : 0;
    }

    // Selective Branch Short-Circuit Coordination (ANSI 50): trips only branch MCBs, keeps ACDB-A/B live
    if (s.faults.fieldShortCircuit) {
        s.breakers[DualBreakerId.CB_FIELD] = false;
    }
    if (s.faults.dcsShortCircuit) {
        s.breakers[DualBreakerId.CB_DCS_A] = false;
        s.breakers[DualBreakerId.CB_DCS_B] = false;
    }

    // 7. Load-End Consumers (DCS Dual-PSU with OR-ing diode drop & 52%/48% sharing, Field via DSTS, Single-Cord)
    s.loads.dcsPsuA = !s.faults.dcsShortCircuit && s.voltages.busA > 90 && s.breakers[DualBreakerId.CB_DCS_A];
    s.loads.dcsPsuB = !s.faults.dcsShortCircuit && s.voltages.busB > 90 && s.breakers[DualBreakerId.CB_DCS_B];
    s.loads.dcsDualLive = s.loads.dcsPsuA || s.loads.dcsPsuB;
    const bothDcsPsu = s.loads.dcsPsuA && s.loads.dcsPsuB;
    s.loads.dcs24VBus = s.loads.dcsDualLive ? (bothDcsPsu ? 24.1 : 23.7) : 0;
    s.loads.dcsKW = s.loads.dcsDualLive ? 40 * loadScale : 0;
    const totalDcsAmps24V = s.loads.dcsDualLive ? (s.loads.dcsKW * 1000) / s.loads.dcs24VBus : 0;
    s.loads.dcsPsuAAmps = s.loads.dcsPsuA ? (bothDcsPsu ? totalDcsAmps24V * 0.52 : totalDcsAmps24V) : 0;
    s.loads.dcsPsuBAmps = s.loads.dcsPsuB ? (bothDcsPsu ? totalDcsAmps24V * 0.48 : totalDcsAmps24V) : 0;

    s.loads.fieldLive = !s.faults.fieldShortCircuit && s.dsts.outputVolts > 90 && s.breakers[DualBreakerId.CB_FIELD];
    s.loads.fieldKW = s.loads.fieldLive ? 30 * loadScale : 0;

    s.loads.singleCordLive = s.voltages.busA > 90 && s.breakers[DualBreakerId.CB_SINGLE];
    s.loads.singleCordKW = s.loads.singleCordLive ? 15 * loadScale : 0;

    // Distribute kW back onto ACDB-A & ACDB-B (including 92% AC/DC PSU efficiency for DCS 24V)
    const dcsAcKW = s.loads.dcsKW / 0.92;
    const dcsKW_A = s.loads.dcsPsuA ? (bothDcsPsu ? dcsAcKW * 0.52 : dcsAcKW) : 0;
    const dcsKW_B = s.loads.dcsPsuB ? (bothDcsPsu ? dcsAcKW * 0.48 : dcsAcKW) : 0;
    const fieldKW_A = s.loads.fieldLive && s.dsts.selectedSource === 'A' ? s.loads.fieldKW : 0;
    const fieldKW_B = s.loads.fieldLive && s.dsts.selectedSource === 'B' ? s.loads.fieldKW : 0;

    const busAKW = dcsKW_A + fieldKW_A + s.loads.singleCordKW;
    const busBKW = dcsKW_B + fieldKW_B;

    s.busAAmps = s.voltages.busA > 50 ? (busAKW * 1000) / (1.732 * s.voltages.busA * 0.92) : 0;
    s.busBAmps = s.voltages.busB > 50 ? (busBKW * 1000) / (1.732 * s.voltages.busB * 0.92) : 0;
    s.dsts.outputAmps = s.dsts.outputVolts > 50 && s.breakers[DualBreakerId.CB_FIELD]
        ? (s.loads.fieldKW * 1000) / (1.732 * s.dsts.outputVolts * 0.92)
        : 0;

    // Train loadPct, kVA & Peukert battery discharge
    const RATED_KW = 80;
    s.trains.trainA.inverter.loadPct = s.trains.trainA.staticSwitch.mode === 'INVERTER' && s.breakers[DualBreakerId.Q4_A] && !s.breakers[DualBreakerId.Q3_A] ? (busAKW / RATED_KW) * 100 : 0;
    s.trains.trainB.inverter.loadPct = s.trains.trainB.staticSwitch.mode === 'INVERTER' && s.breakers[DualBreakerId.Q4_B] && !s.breakers[DualBreakerId.Q3_B] ? (busBKW / RATED_KW) * 100 : 0;
    s.trains.trainA.inverter.kva = busAKW / (s.trains.trainA.inverter.pf || 0.92);
    s.trains.trainB.inverter.kva = busBKW / (s.trains.trainB.inverter.pf || 0.92);
    s.trains.trainA.rectifier.loadPct = s.trains.trainA.inverter.loadPct;
    s.trains.trainB.rectifier.loadPct = s.trains.trainB.inverter.loadPct;
    s.trains.trainA.rectifier.kva = s.trains.trainA.rectifier.status === ComponentStatus.NORMAL ? s.trains.trainA.inverter.kva / 0.95 : 0;
    s.trains.trainB.rectifier.kva = s.trains.trainB.rectifier.status === ComponentStatus.NORMAL ? s.trains.trainB.inverter.kva / 0.95 : 0;

    const TICK_HOURS = 0.2 / 3600;
    const SPEED_FACTOR = 4;
    if (s.trains.trainA.rectifier.status !== ComponentStatus.NORMAL && s.trains.trainA.inverter.status === ComponentStatus.NORMAL && s.breakers[DualBreakerId.QF1_A] && !s.faults.batteryFault && s.trains.trainA.dcBusVoltage > 155) {
        const dcAmps = ((busAKW * 1000) / 0.95) / s.trains.trainA.dcBusVoltage;
        const effCap = calcPeukertCapacity(100, 1.15, dcAmps) * (1 + 0.006 * (s.trains.trainA.battery.temp - 25)) * (s.trains.trainA.battery.soh / 100);
        s.trains.trainA.battery.current = -dcAmps;
        s.trains.trainA.battery.voltage = Math.max(0, s.trains.trainA.battery.voltage - dcAmps * s.trains.trainA.battery.ri);
        s.trains.trainA.battery.chargeLevel = Math.max(0, s.trains.trainA.battery.chargeLevel - ((dcAmps * TICK_HOURS * SPEED_FACTOR) / Math.max(10, effCap)) * 100);
    }
    if (s.trains.trainB.rectifier.status !== ComponentStatus.NORMAL && s.trains.trainB.inverter.status === ComponentStatus.NORMAL && s.breakers[DualBreakerId.QF1_B] && !s.faults.batteryFault && s.trains.trainB.dcBusVoltage > 155) {
        const dcAmps = ((busBKW * 1000) / 0.95) / s.trains.trainB.dcBusVoltage;
        const effCap = calcPeukertCapacity(100, 1.15, dcAmps) * (1 + 0.006 * (s.trains.trainB.battery.temp - 25)) * (s.trains.trainB.battery.soh / 100);
        s.trains.trainB.battery.current = -dcAmps;
        s.trains.trainB.battery.voltage = Math.max(0, s.trains.trainB.battery.voltage - dcAmps * s.trains.trainB.battery.ri);
        s.trains.trainB.battery.chargeLevel = Math.max(0, s.trains.trainB.battery.chargeLevel - ((dcAmps * TICK_HOURS * SPEED_FACTOR) / Math.max(10, effCap)) * 100);
    }

    s.totalKW = busAKW + busBKW;
    s.pf = 0.92;
    s.totalKVA = s.totalKW / s.pf;
    s.thd = s.totalKW > 0
        ? +((isNonLin ? 1.8 : 1.1) + (100 / (Math.max(10, s.trains.trainA.inverter.loadPct + s.trains.trainB.inverter.loadPct) + 20)) * 0.6).toFixed(2)
        : 0;

    // 8. Alarms
    if (s.faults.epo) s.alarms.push('CRITICAL: EPO ACTIVATED');
    if (s.faults.mainsAFailure) s.alarms.push('TRAIN-A UTILITY FAILURE');
    else if (s.voltages.utilityAInput > 50 && !rectAFreqOK) s.alarms.push(`TRAIN-A INPUT FREQ OOT (${s.frequencies.utilityA.toFixed(1)}Hz, 47.5-52.5Hz)`);
    else if (s.voltages.utilityAInput > 50 && s.voltages.utilityAInput < 353) s.alarms.push(`TRAIN-A AC UNDERVOLTAGE (${s.voltages.utilityAInput.toFixed(0)}V < 353V)`);
    else if (s.voltages.utilityAInput > 477) s.alarms.push(`TRAIN-A AC OVERVOLTAGE (${s.voltages.utilityAInput.toFixed(0)}V > 477V)`);
    if (s.faults.mainsBFailure) s.alarms.push('TRAIN-B UTILITY FAILURE');
    else if (s.voltages.utilityBInput > 50 && !rectBFreqOK) s.alarms.push(`TRAIN-B INPUT FREQ OOT (${s.frequencies.utilityB.toFixed(1)}Hz, 47.5-52.5Hz)`);
    else if (s.voltages.utilityBInput > 50 && s.voltages.utilityBInput < 353) s.alarms.push(`TRAIN-B AC UNDERVOLTAGE (${s.voltages.utilityBInput.toFixed(0)}V < 353V)`);
    else if (s.voltages.utilityBInput > 477) s.alarms.push(`TRAIN-B AC OVERVOLTAGE (${s.voltages.utilityBInput.toFixed(0)}V > 477V)`);
    if (!bypassFreqOK && s.voltages.bypassAInput > 50 && !s.faults.bypassFailure) {
        s.alarms.push(`PLL UNLOCKED: CRYSTAL 50.0Hz (BYP ${bypFreqRef.toFixed(1)}Hz OOT)`);
    }
    if (s.breakers[DualBreakerId.CB_DSTS_MBP] && s.dsts.selectedSource === 'B' && s.dsts.syncError > 5) {
        s.alarms.push(`CRITICAL: DSTS-MBP OUT-OF-SYNC TIE (ΔΦ ${s.dsts.syncError.toFixed(1)}° > 5°)`);
    }
    if (s.faults.bypassFailure) s.alarms.push('BYPASS SUPPLY FAILURE');
    else if (s.voltages.bypassAInput > 50 && (s.voltages.bypassAInput < 373.5 || s.voltages.bypassAInput > 456.5)) {
        s.alarms.push(`BYPASS OUT OF TOLERANCE (${s.voltages.bypassAInput.toFixed(0)}V, ±10% LIMIT)`);
    }
    if (s.faults.dcBusAShortCircuit) s.alarms.push('CRITICAL: DC BUS-A SHORT - Q1A/QF1A TRIPPED');
    if (s.faults.dcBusBShortCircuit) s.alarms.push('CRITICAL: DC BUS-B SHORT - Q1B/QF1B TRIPPED');
    if (s.faults.busAShortCircuit) s.alarms.push('CRITICAL: ACDB-A SHORT - Q4A/FEEDERS TRIPPED');
    if (s.faults.busBShortCircuit) s.alarms.push('CRITICAL: ACDB-B SHORT - Q4B/FEEDERS TRIPPED');
    if (s.faults.fieldShortCircuit) s.alarms.push('SELECTIVE TRIP (ANSI 50): CB-FIELD TRIPPED ON BRANCH SHORT');
    if (s.faults.dcsShortCircuit) s.alarms.push('SELECTIVE TRIP (ANSI 50): CB-DCS-A/B TRIPPED ON BRANCH SHORT');
    if (s.trains.trainA.rectifier.temperature > 85 || s.trains.trainA.inverter.temperature > 85) s.alarms.push('TRAIN-A OVERTEMP (>85°C)');
    if (s.trains.trainB.rectifier.temperature > 85 || s.trains.trainB.inverter.temperature > 85) s.alarms.push('TRAIN-B OVERTEMP (>85°C)');
    if (s.trains.trainA.inverter.temperature > 105 && s.trains.trainA.inverter.status === ComponentStatus.NORMAL) {
        s.trains.trainA.inverter.status = ComponentStatus.FAULT;
        s.alarms.push('CRITICAL: TRAIN-A INVERTER OVERTEMP TRIP (>105°C)');
    }
    if (s.trains.trainB.inverter.temperature > 105 && s.trains.trainB.inverter.status === ComponentStatus.NORMAL) {
        s.trains.trainB.inverter.status = ComponentStatus.FAULT;
        s.alarms.push('CRITICAL: TRAIN-B INVERTER OVERTEMP TRIP (>105°C)');
    }
    if (s.trains.trainA.inverter.temperature > 90 || s.trains.trainB.inverter.temperature > 90) s.alarms.push('THERMAL DERATING ACTIVE (>90°C)');
    if (s.faults.dstsFault && !s.breakers[DualBreakerId.CB_DSTS_MBP]) s.alarms.push('CRITICAL: DSTS-1 FAILED - CLOSE DSTS-MBP FOR BYPASS');
    if (s.trains.trainA.battery.temp > 55 || s.trains.trainB.battery.temp > 55) s.alarms.push('CRITICAL: BATTERY THERMAL RUNAWAY RISK (>55°C)');
    if (s.faults.batteryFault) s.alarms.push('BATTERY STRING FAULT');
    if (s.faults.dcLinkCapacitorFailure) s.alarms.push('DC LINK CAPACITOR RIPPLE ALARM');
    if (s.faults.groundFault) s.alarms.push('GROUND FAULT DETECTED (IEEE 142)');
    if (s.faults.syncDrift) s.alarms.push('BUS-A SYNC DRIFT - DSTS TRANSFER BLOCKED');
    if (s.faults.trainAFanFailure) s.alarms.push('TRAIN-A COOLING FAN FAILURE');
    if (!s.loads.dcsDualLive) s.alarms.push('CRITICAL: DCS 24V POWER LOSS');
    if (!s.loads.fieldLive) s.alarms.push('CRITICAL: FIELD INSTRUMENTS POWER LOSS');
    if (!s.loads.singleCordLive) s.alarms.push('ALARM: SINGLE-CORD ESSENTIAL LOAD LOST');

    return s;
};
