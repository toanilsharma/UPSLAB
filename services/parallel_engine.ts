
import { ParallelSimulationState, ParallelBreakerId, ComponentStatus, UPSModuleState, ParallelSystemMode } from '../parallel_types';
import { ParallelUPSController } from './ParallelUPSController';

const AMBIENT_TEMP = 22; // Server room temperature
const THERMAL_MASS = 0.08; // Realistic slow heating
const COOLING_FACTOR = 0.015;

/**
 * Calculate Battery Internal Resistance (Ri)
 * Ri increases as charge drops and as temperature deviates from 25°C
 */
function calculateInternalResistance(chargePct: number, temp: number): number {
    const baseRi = 0.015; // 15mOhms nominal for larger parallel string
    const chargeFactor = 1 + Math.pow((100 - chargePct) / 100, 2) * 4;
    const tempFactor = 1 + Math.abs(temp - 25) * 0.015;
    return baseRi * chargeFactor * tempFactor;
}

/**
 * Calculate Total Harmonic Distortion (THD)
 */
function calculateTHD(loadPct: number, isNonLinear: boolean): number {
    if (loadPct <= 0) return 0;
    const baseTHD = isNonLinear ? 4.5 : 1.2;
    const loadFactor = 1 + (100 / (loadPct + 5)) * 0.4;
    return baseTHD * loadFactor;
}

function calcPeukertCapacity(nominalAh: number, peukertExp: number, dischargeAmps: number): number {
    if (dischargeAmps <= 0) return nominalAh;
    const nominalRate = nominalAh / 10;
    return nominalAh * Math.pow(nominalRate / dischargeAmps, peukertExp - 1);
}

// Process a single module with realistic physics (ported from single module)
function processModule(
    moduleState: UPSModuleState,
    utilityInput: number,
    breakers: { mainInput: boolean; bypassInput: boolean; batteryBreaker: boolean; output: boolean },
    loadAmps: number,
    isLoadNonLinear: boolean,
    now: number,
    dcSource: 'RECT' | 'BATTERY' | 'NONE',
    batteryFault: boolean = false
): UPSModuleState {
    const module = JSON.parse(JSON.stringify(moduleState)) as UPSModuleState;

    // Automatic Boost (235V) vs Float (225V) Charging (IEEE 1188) + >55C Thermal Runaway Guard
    if (module.rectifier.status === ComponentStatus.NORMAL) {
        if (module.battery.temp > 55) module.rectifier.boostCharge = false;
        else if (module.battery.chargeLevel < 80) module.rectifier.boostCharge = true;
        else if (module.battery.chargeLevel >= 98) module.rectifier.boostCharge = false;
    }

    // --- 1. RECTIFIER PHYSICS: "Walk-in" (Soft Start) Logic ---
    if (module.rectifier.status === ComponentStatus.FAULT) {
        module.rectifier.voltageOut = 0;
        module.rectifier.startTimer = undefined;
    } else if (breakers.mainInput && utilityInput >= 352.75 && utilityInput <= 477.25) {
        if (module.rectifier.status === ComponentStatus.STARTING) {
            // Strict 10-second reverse timer
            if (module.rectifier.startTimer === undefined || module.rectifier.startTimer === 0) {
                module.rectifier.startTimer = 10.0;
                module.rectifier.voltageOut = 0;
            }
            module.rectifier.startTimer = Math.max(0, module.rectifier.startTimer - 0.2);
            
            const targetVoltage = module.rectifier.boostCharge ? 235 : 225;
            const progress = (10.0 - module.rectifier.startTimer) / 10.0;
            module.rectifier.voltageOut = targetVoltage * progress;

            if (module.rectifier.startTimer <= 0) {
                module.rectifier.status = ComponentStatus.NORMAL;
                module.rectifier.voltageOut = targetVoltage;
                module.rectifier.startTimer = 0;
            }
        } else if (module.rectifier.status === ComponentStatus.NORMAL) {
            const tempCompFloat = Math.min(232, Math.max(218, 225 - (module.battery.temp - 25) * 0.32));
            const targetVoltage = module.rectifier.boostCharge ? 235 : tempCompFloat;
            module.rectifier.voltageOut = targetVoltage + (Math.sin(now / 2000) * 0.2);
            module.rectifier.startTimer = 0;
            module.rectifier.prechargePct = 100;
            module.rectifier.walkInPct = 100;
        } else {
            // OFF but Input Live: Capacitors hold charge briefly then decay
            module.rectifier.voltageOut = Math.max(0, module.rectifier.voltageOut * 0.95);
            module.rectifier.startTimer = undefined;
        }
    } else {
        // Input Lost: Fast Decay
        module.rectifier.status = ComponentStatus.OFF;
        module.rectifier.voltageOut = Math.max(0, module.rectifier.voltageOut * 0.90);
        module.rectifier.startTimer = undefined;
    }

    // Rectifier harmonics and PF
    module.rectifier.thd = calculateTHD(module.rectifier.loadPct, false);
    module.rectifier.pf = 0.94 + (module.rectifier.loadPct / 100) * 0.05;
    module.rectifier.kva = (module.rectifier.loadPct * 300 * utilityInput / 1000) / module.rectifier.pf;

    // --- 2. DC BUS & BATTERY PHYSICS ---
    let busV = 0;
    module.battery.current = 0;

    // Determine Dominant DC Source
    if (module.rectifier.voltageOut > 180) {
        busV = module.rectifier.voltageOut;
        dcSource = 'RECT';
    }

    // Battery Interaction & Physics
    if (breakers.batteryBreaker) {
        // Peukert-ish approximation for Open Circuit Voltage based on Charge %
        let battCurveFactor = 1.0;
        if (module.battery.chargeLevel > 90) battCurveFactor = 1.05; // Surface charge
        else if (module.battery.chargeLevel < 20) battCurveFactor = 0.90; // Knee of curve

        const battOpenCircuitV = 180 + ((module.battery.chargeLevel / 100) * (212 - 180) * battCurveFactor);

        // Update Internal Resistance (10x impedance spike on battery string fault)
        module.battery.ri = calculateInternalResistance(module.battery.chargeLevel, module.battery.temp) * (batteryFault ? 10 : 1);

        // Terminal Voltage = OCV - (I * Ri)
        // currents.battery is positive for charge, negative for discharge
        const battCurrent = module.rectifier.status === ComponentStatus.NORMAL ? 5 : -loadAmps; // Simplified for processModule
        module.battery.voltage = battOpenCircuitV + (battCurrent * module.battery.ri);

        if (dcSource === 'RECT') {
            // CHARGING LOGIC
            if (module.battery.chargeLevel < 100) {
                // Bulk Charge vs Float Charge with Battery Charge Current Limiter (BCL: 20A max)
                const voltageDiff = Math.max(0, busV - battOpenCircuitV);
                module.battery.current = Math.min(20, voltageDiff * 0.5);

                // Load the DC bus slightly
                busV -= module.battery.current * 0.05;

                // Charge Accumulation
                module.battery.chargeLevel += (module.battery.current / 1000);
                module.battery.chargeLevel = Math.min(100, module.battery.chargeLevel);
            } else {
                module.battery.current = 0.2; // Float maintenance
            }
        } else {
            // DISCHARGING LOGIC (Battery is the Source)
            if (module.battery.chargeLevel > 0) {
                busV = battOpenCircuitV;
                dcSource = 'BATTERY';
                // Discharge current calculated later based on load
            } else {
                busV = 0; // Dead Battery
            }
        }
    } else if (dcSource !== 'RECT') {
        // DC Link Capacitor Discharge (No battery, no rectifier)
        busV = Math.max(0, module.dcBusVoltage * 0.92);
    }

    module.dcBusVoltage = busV;

    // ANSI 59 DC Overvoltage Protection (>255V DC)
    if (module.dcBusVoltage > 255) {
        module.rectifier.status = ComponentStatus.FAULT;
        module.rectifier.voltageOut = 0;
    }

    // --- 3. INVERTER PHYSICS ---
    if (module.inverter.status === ComponentStatus.FAULT) {
        module.inverter.voltageOut = 0;
        module.inverter.startTimer = undefined;
    } else if (module.dcBusVoltage > 185 && module.inverter.status !== ComponentStatus.OFF) {
        // Inverter needs >185V DC (~1.75V/cell LVD) to modulate AC (220V system)
        if (module.inverter.status === ComponentStatus.STARTING) {
            // Strict 10-second reverse timer
            if (module.inverter.startTimer === undefined || module.inverter.startTimer === 0) {
                module.inverter.startTimer = 10.0;
                module.inverter.voltageOut = 0;
            }
            module.inverter.startTimer = Math.max(0, module.inverter.startTimer - 0.2);
            
            const progress = (10.0 - module.inverter.startTimer) / 10.0;
            module.inverter.voltageOut = 110 * progress;

            if (module.inverter.startTimer <= 0) {
                module.inverter.status = ComponentStatus.NORMAL;
                module.inverter.voltageOut = 110;
                module.inverter.startTimer = 0;
            }
        } else {
            module.inverter.voltageOut = 110 + (Math.sin(now / 1000) * 0.25) + (Math.random() - 0.5) * 0.15;
            module.inverter.startTimer = 0;
        }
    } else {
        module.inverter.status = ComponentStatus.OFF;
        module.inverter.voltageOut = 0;
        module.inverter.startTimer = undefined;
    }

    // Inverter harmonics and PF (100kW rated module)
    module.inverter.thd = module.inverter.status === ComponentStatus.NORMAL && module.inverter.loadPct > 0
        ? (isLoadNonLinear ? 1.8 : 1.1)
        : 0;
    module.inverter.pf = 0.88 + (module.inverter.loadPct / 100) * 0.1;
    module.inverter.kva = module.inverter.loadPct > 0 ? ((module.inverter.loadPct / 100) * 100) / module.inverter.pf : 0;

    return module;
}

export const calculateParallelPowerFlow = (prevState: ParallelSimulationState): ParallelSimulationState => {
    const now = Date.now();

    // First run controller FSM
    let s = ParallelUPSController.processTick(prevState);

    // Deep copy for physics
    s = {
        ...s,
        breakers: { ...s.breakers },
        voltages: { ...s.voltages },
        frequencies: { ...s.frequencies },
        modules: {
            module1: JSON.parse(JSON.stringify(s.modules.module1)),
            module2: JSON.parse(JSON.stringify(s.modules.module2))
        },
        faults: { ...s.faults },
        lastTick: now
    };

    // Clear alarms for fresh calculation
    s.alarms = [];

    const utilityInput = s.voltages.utilityInput;
    const rectFreqOK = s.frequencies.utility >= 47.5 && s.frequencies.utility <= 52.5;
    const utilityLive = utilityInput >= 352.75 && utilityInput <= 477.25 && rectFreqOK; // IEC 62040-3 ±15% V & ±5% Freq

    // --- CONTINUOUS SAFETY PROTECTION (Section 5.4) ---
    // Rule: Never allow mixed INVERTER and BYPASS sources on the common load bus.
    const m1InvConnected = s.modules.module1.inverter.status === ComponentStatus.NORMAL &&
        s.modules.module1.staticSwitch.mode === 'INVERTER' &&
        s.breakers[ParallelBreakerId.Q4_1];

    const m2InvConnected = s.modules.module2.inverter.status === ComponentStatus.NORMAL &&
        s.modules.module2.staticSwitch.mode === 'INVERTER' &&
        s.breakers[ParallelBreakerId.Q4_2];

    const m1BypassConnected = s.modules.module1.staticSwitch.mode === 'BYPASS' && s.breakers[ParallelBreakerId.Q4_1];
    const m2BypassConnected = s.modules.module2.staticSwitch.mode === 'BYPASS' && s.breakers[ParallelBreakerId.Q4_2];

    // Scenario 1: M1 is Inverter, M2 stuck on Bypass
    if (m1InvConnected && m2BypassConnected) {
        if (s.modules.module2.staticSwitch.forceBypass) {
            // M2 intentionally forced to bypass, M1 must follow
            s.modules.module1.staticSwitch.mode = 'BYPASS';
            s.modules.module1.staticSwitch.forceBypass = true;
            if (!s.alarms.includes('SYNC: M1 FOLLOWED M2 TO BYPASS')) s.alarms.push('SYNC: M1 FOLLOWED M2 TO BYPASS');
        } else {
            // Attempt to transfer M2 to Inverter
            if (s.modules.module2.inverter.status === ComponentStatus.NORMAL && s.modules.module2.inverter.voltageOut > 99) {
                s.modules.module2.staticSwitch.mode = 'INVERTER';
                if (!s.alarms.includes('AUTO-SYNC: M2 TRANSFERRED TO INVERTER')) s.alarms.push('AUTO-SYNC: M2 TRANSFERRED TO INVERTER');
            } else {
                // If M2 cannot go to Inverter, MUST ISOLATE IT
                s.breakers[ParallelBreakerId.Q4_2] = false;
                if (!s.alarms.includes('SAFETY ISOLATION: M2 Q4 OPENED')) s.alarms.push('SAFETY ISOLATION: M2 Q4 OPENED to prevent short circuit');
            }
        }
    }

    // Scenario 2: M2 is Inverter, M1 stuck on Bypass
    if (m2InvConnected && m1BypassConnected) {
        if (s.modules.module1.staticSwitch.forceBypass) {
            // M1 intentionally forced to bypass, M2 must follow
            s.modules.module2.staticSwitch.mode = 'BYPASS';
            s.modules.module2.staticSwitch.forceBypass = true;
            if (!s.alarms.includes('SYNC: M2 FOLLOWED M1 TO BYPASS')) s.alarms.push('SYNC: M2 FOLLOWED M1 TO BYPASS');
        } else {
            // Attempt to transfer M1 to Inverter
            if (s.modules.module1.inverter.status === ComponentStatus.NORMAL && s.modules.module1.inverter.voltageOut > 99) {
                s.modules.module1.staticSwitch.mode = 'INVERTER';
                if (!s.alarms.includes('AUTO-SYNC: M1 TRANSFERRED TO INVERTER')) s.alarms.push('AUTO-SYNC: M1 TRANSFERRED TO INVERTER');
            } else {
                // If M1 cannot go to Inverter, MUST ISOLATE IT
                s.breakers[ParallelBreakerId.Q4_1] = false;
                if (!s.alarms.includes('SAFETY ISOLATION: M1 Q4 OPENED')) s.alarms.push('SAFETY ISOLATION: M1 Q4 OPENED to prevent short circuit');
            }
        }
    }
    // ------------------------------------------------

    // --- LOAD CALCULATION & SHARING ---
    const loadScale = (s.controls?.loadScalePct ?? 100) / 100;
    const load1kW = s.breakers[ParallelBreakerId.Load1] ? 60 * loadScale : 0;
    const load2kW = s.breakers[ParallelBreakerId.Load2] ? 40 * loadScale : 0;
    const totalLoadkW = load1kW + load2kW;
    s.loadKW = totalLoadkW; // Update system load KW

    // Genset / Utility / Bypass grid micro-wander
    const mainsBase = s.controls?.mainsSetpointV ?? 415;
    const bypassBase = s.controls?.bypassSetpointV ?? 415;
    const mainsFreqBase = s.controls?.freqSetpointHz ?? 50.0;
    const bypassFreqBase = s.controls?.bypassFreqHz ?? 50.0;

    if (s.faults.mainsFailure || mainsBase <= 10) {
        s.voltages.utilityInput = 0;
        s.frequencies.utility = 0;
    } else if (s.controls?.gensetMode) {
        s.frequencies.utility = mainsFreqBase + Math.sin(now / 1800) * 0.35 + (Math.random() - 0.5) * 0.04;
        s.voltages.utilityInput = Math.max(0, mainsBase + Math.sin(now / 1400) * 4);
    } else {
        s.frequencies.utility = mainsFreqBase + Math.sin(now / 4200) * 0.02 + Math.cos(now / 1700) * 0.01;
        s.voltages.utilityInput = Math.max(0, mainsBase + Math.sin(now / 3100) * 0.8);
    }

    if (s.faults.bypassFailure || bypassBase <= 10) {
        s.voltages.bypassInput = 0;
        s.frequencies.bypass = 0;
    } else {
        s.voltages.bypassInput = s.controls?.gensetMode
            ? Math.max(0, bypassBase + Math.sin(now / 1400) * 4)
            : Math.max(0, bypassBase + Math.sin(now / 3100) * 0.8);
        s.frequencies.bypass = s.controls?.gensetMode
            ? bypassFreqBase + Math.sin(now / 1800) * 0.35
            : bypassFreqBase + Math.sin(now / 4200) * 0.02;
    }

    // Correct 3-phase current formula: I = P / (sqrt(3) * V * PF)
    const sysPF = s.pf || 0.92;
    const totalLoadAmps = s.voltages.loadBus > 50 ? (totalLoadkW * 1000) / (1.732 * s.voltages.loadBus * sysPF) : 0;
    s.currents.totalOutput = totalLoadAmps;
    s.currents.load1 = s.breakers[ParallelBreakerId.Load1] && s.voltages.loadBus > 50 ? (load1kW * 1000) / (1.732 * s.voltages.loadBus * sysPF) : 0;
    s.currents.load2 = s.breakers[ParallelBreakerId.Load2] && s.voltages.loadBus > 50 ? (load2kW * 1000) / (1.732 * s.voltages.loadBus * sysPF) : 0;

    // --- PHASE & SYNC PHYSICS (Phase 3 + Crystal Oscillator Fallback) ---
    const dt = 0.2; // 200ms
    const VISUAL_ROTATION_DEG = 18;
    const normalizeDeg = (deg: number) => ((deg % 360) + 360) % 360;
    const bypFreqRef = (s.frequencies.bypass ?? 50.0) > 1 ? (s.frequencies.bypass ?? 50.0) : 50.0;
    const bypassFreqInWindow = bypFreqRef >= 49.5 && bypFreqRef <= 50.5;
    s.voltages.bypassPhase = normalizeDeg(s.voltages.bypassPhase + VISUAL_ROTATION_DEG + ((bypFreqRef - 50.0) * 360 * dt));

    // Update system load phase (tracks bypass if in ±1% freq & ±10% V window; else internal 50.00Hz crystal)
    if (s.faults.syncDrift) {
        s.frequencies.load = 50.0 + Math.sin(now / 3000) * 2.5;
        s.voltages.loadPhase = normalizeDeg(s.voltages.loadPhase + VISUAL_ROTATION_DEG + ((s.frequencies.load - 50.0) * 360 * dt));
    } else if (s.voltages.bypassInput >= 373.5 && s.voltages.bypassInput <= 456.5 && bypassFreqInWindow) {
        s.frequencies.load += (bypFreqRef - s.frequencies.load) * 0.35 + (Math.random() - 0.5) * 0.012;
        const pllJitter = s.controls?.gensetMode
            ? Math.sin(now / 900) * 1.1 + (Math.random() - 0.5) * 0.4
            : Math.sin(now / 1100) * 0.35 + (Math.random() - 0.5) * 0.25;
        s.voltages.loadPhase = normalizeDeg(s.voltages.bypassPhase + pllJitter);
    } else {
        // Internal Quartz Crystal Oscillator (50.00 Hz ± 0.01 Hz)
        s.frequencies.load += (50.0 - s.frequencies.load) * 0.6 + (Math.random() - 0.5) * 0.004;
        s.voltages.loadPhase = normalizeDeg(s.voltages.loadPhase + VISUAL_ROTATION_DEG + ((s.frequencies.load - 50.0) * 360 * dt));
    }

    const processSync = (module: UPSModuleState) => {
        module.staticSwitch.syncError = Math.abs(s.voltages.loadPhase - s.voltages.bypassPhase);
        if (module.staticSwitch.syncError > 180) module.staticSwitch.syncError = 360 - module.staticSwitch.syncError;
        
        if (module.staticSwitch.syncError < 2) module.staticSwitch.syncStatus = 'SYNCED';
        else if (module.staticSwitch.syncError < 10) module.staticSwitch.syncStatus = 'DRIFTING';
        else module.staticSwitch.syncStatus = 'OUT_OF_SYNC';
    };

    processSync(s.modules.module1);
    processSync(s.modules.module2);

    // Determine active modules and bypass status
    const m1Active = s.modules.module1.inverter.status === ComponentStatus.NORMAL && s.breakers[ParallelBreakerId.Q4_1] && !s.modules.module1.staticSwitch.isIsolated;
    const m2Active = s.modules.module2.inverter.status === ComponentStatus.NORMAL && s.breakers[ParallelBreakerId.Q4_2] && !s.modules.module2.staticSwitch.isIsolated;
    const m1OnBypass = s.modules.module1.staticSwitch.mode === 'BYPASS' && !s.modules.module1.staticSwitch.isIsolated;
    const m2OnBypass = s.modules.module2.staticSwitch.mode === 'BYPASS' && !s.modules.module2.staticSwitch.isIsolated;

    // Load linear vs non-linear
    const isLoadNonLinear = s.controls?.nonLinearLoad ?? s.breakers[ParallelBreakerId.Load1];

    // --- 2. MODULE 1 PROCESSING ---
    s.modules.module1 = processModule(
        s.modules.module1,
        s.voltages.utilityInput,
        {
            mainInput: s.breakers[ParallelBreakerId.Q1_1],
            bypassInput: s.breakers[ParallelBreakerId.Q2_1],
            batteryBreaker: s.breakers[ParallelBreakerId.QF1_1] && !s.faults.batteryFault,
            output: s.breakers[ParallelBreakerId.Q4_1]
        },
        m1Active ? (totalLoadAmps / (m1Active && m2Active ? 2 : 1)) : 0,
        isLoadNonLinear,
        now,
        'NONE',
        Boolean(s.faults.batteryFault)
    );

    // --- 3. MODULE 2 PROCESSING ---
    s.modules.module2 = processModule(
        s.modules.module2,
        s.voltages.utilityInput,
        {
            mainInput: s.breakers[ParallelBreakerId.Q1_2],
            bypassInput: s.breakers[ParallelBreakerId.Q2_2],
            batteryBreaker: s.breakers[ParallelBreakerId.QF1_2] && !s.faults.batteryFault,
            output: s.breakers[ParallelBreakerId.Q4_2]
        },
        m2Active ? (totalLoadAmps / (m1Active && m2Active ? 2 : 1)) : 0,
        isLoadNonLinear,
        now,
        'NONE',
        Boolean(s.faults.batteryFault)
    );

    // Apply Battery Fault, DC Capacitor Ripple, and DC Bus Short Circuit
    if (s.faults.batteryFault) {
        s.modules.module1.battery.voltage = 0;
        s.modules.module1.battery.current = 0;
        s.modules.module2.battery.voltage = 0;
        s.modules.module2.battery.current = 0;
    }
    if (s.faults.dcLinkCapacitorFailure) {
        const m1Amp = s.breakers[ParallelBreakerId.QF1_1] && !s.faults.batteryFault ? 8 : 50;
        const m2Amp = s.breakers[ParallelBreakerId.QF1_2] && !s.faults.batteryFault ? 8 : 50;
        const wave = Math.sin((now / 1000) * 2 * Math.PI * 100);
        if (s.modules.module1.dcBusVoltage > 0) s.modules.module1.dcBusVoltage = Math.max(0, s.modules.module1.dcBusVoltage + wave * m1Amp);
        if (s.modules.module2.dcBusVoltage > 0) s.modules.module2.dcBusVoltage = Math.max(0, s.modules.module2.dcBusVoltage + wave * m2Amp);
    }
    if (s.faults.dcBusShortCircuit) {
        s.breakers[ParallelBreakerId.Q1_1] = false;
        s.breakers[ParallelBreakerId.Q1_2] = false;
        s.breakers[ParallelBreakerId.QF1_1] = false;
        s.breakers[ParallelBreakerId.QF1_2] = false;
        s.modules.module1.dcBusVoltage = 0;
        s.modules.module2.dcBusVoltage = 0;
        s.modules.module1.battery.current = 0;
        s.modules.module2.battery.current = 0;
        s.modules.module1.rectifier.status = ComponentStatus.FAULT;
        s.modules.module1.rectifier.voltageOut = 0;
        s.modules.module1.inverter.status = ComponentStatus.FAULT;
        s.modules.module1.inverter.voltageOut = 0;
        s.modules.module2.rectifier.status = ComponentStatus.FAULT;
        s.modules.module2.rectifier.voltageOut = 0;
        s.modules.module2.inverter.status = ComponentStatus.FAULT;
        s.modules.module2.inverter.voltageOut = 0;
    }

    // --- STATIC SWITCH LOGIC FOR EACH MODULE ---
    const processStaticSwitch = (module: UPSModuleState, bypassAvailable: boolean) => {
        const inverterReady = module.inverter.status === ComponentStatus.NORMAL && module.inverter.voltageOut > 99;

        // Sync error already computed from real loadPhase vs bypassPhase in processSync

        // AUTO-TRANSFER LOGIC
        if (module.staticSwitch.mode === 'INVERTER') {
            // Failover Conditions
            // PARALLEL LOGIC FIX: Do NOT switch to bypass if the other module is holding the load
            const loadBusEnergized = s.voltages.loadBus > 90;

            if (!inverterReady && bypassAvailable) {
                // Only go to bypass if the SYSTEM is losing power.
                // If bus is energized (by parallel peer), stay in Inverter mode (Standby/Isolating)
                if (!loadBusEnergized) {
                    module.staticSwitch.mode = 'BYPASS';
                }
            }
            // Battery depletion auto-transfer (when utility is failed/out-of-tolerance or Q1 open)
            if (module.battery.chargeLevel < 15 && bypassAvailable && !utilityLive) {
                if (!loadBusEnergized) {
                    module.staticSwitch.mode = 'BYPASS';
                }
            }
        } else {
            // AUTO-RETRANSFER Logic
            if (inverterReady && module.staticSwitch.syncError < 5 && !module.staticSwitch.forceBypass) {
                module.staticSwitch.mode = 'INVERTER';
            }
        }
    };

    const bypass1Available = s.voltages.bypassInput >= 373.5 && s.voltages.bypassInput <= 456.5 && bypassFreqInWindow && s.breakers[ParallelBreakerId.Q2_1];
    const bypass2Available = s.voltages.bypassInput >= 373.5 && s.voltages.bypassInput <= 456.5 && bypassFreqInWindow && s.breakers[ParallelBreakerId.Q2_2];

    processStaticSwitch(s.modules.module1, bypass1Available);
    processStaticSwitch(s.modules.module2, bypass2Available);

    // Check maintenance bypass
    const m1Maintenance = s.breakers[ParallelBreakerId.Q3_1];
    const m2Maintenance = s.breakers[ParallelBreakerId.Q3_2];

    if (s.faults.outputShortCircuit) {
        s.breakers[ParallelBreakerId.Q4_1] = false;
        s.breakers[ParallelBreakerId.Q4_2] = false;
        s.breakers[ParallelBreakerId.Q3_1] = false;
        s.breakers[ParallelBreakerId.Q3_2] = false;
        s.breakers[ParallelBreakerId.Load1] = false;
        s.breakers[ParallelBreakerId.Load2] = false;
        s.voltages.loadBus = 0;
        s.modules.module1.inverter.status = ComponentStatus.FAULT;
        s.modules.module1.inverter.voltageOut = 0;
        s.modules.module2.inverter.status = ComponentStatus.FAULT;
        s.modules.module2.inverter.voltageOut = 0;
        s.modules.module1.inverter.loadPct = 0;
        s.modules.module2.inverter.loadPct = 0;
    } else if (m1Maintenance || m2Maintenance) {
        // SYSTEM ON MAINTENANCE BYPASS (415V -> 110V bypass transformer with ~1.8% impedance drop)
        const bypLoadDrop = 1 - 0.018 * Math.min(1.3, loadScale);
        s.voltages.loadBus = s.voltages.bypassInput * (110 / 415) * bypLoadDrop;
        s.modules.module1.inverter.loadPct = 0;
        s.modules.module2.inverter.loadPct = 0;
        s.modules.module1.rectifier.loadPct = 5;
        s.modules.module2.rectifier.loadPct = 5;
    } else {
        // NORMAL/AUTOMATIC REDUNDANCY OPERATION
        let sources = [];
        if (m1Active && !m1OnBypass) sources.push('M1');
        if (m2Active && !m2OnBypass) sources.push('M2');

        const activeCount = sources.length;

        if (activeCount > 0) {
            s.voltages.loadBus = 110;

            // AUTOMATIC LOAD BALANCING WITH P/Q DROOP (±1.5% realistic active sharing tolerance)
            const droopSkew = activeCount === 2 ? 0.015 : 0;
            const m1ShareAmps = activeCount === 2 ? (totalLoadAmps / 2) * (1 + droopSkew) : totalLoadAmps;
            const m2ShareAmps = activeCount === 2 ? (totalLoadAmps / 2) * (1 - droopSkew) : totalLoadAmps;

            // Module 1 Load Assignment with Efficiency Curve (100kW @ 110V 3-phase PF 0.9 = 583.2A rated)
            const MODULE_RATED_AMPS = 583.2;
            if (sources.includes('M1')) {
                s.modules.module1.inverter.loadPct = (m1ShareAmps / MODULE_RATED_AMPS) * 100;
                s.modules.module1.rectifier.loadPct = (m1ShareAmps / MODULE_RATED_AMPS) * 100;

                // Inverter Efficiency Curve
                const loadFactor = s.modules.module1.inverter.loadPct / 100;
                s.modules.module1.inverter.efficiency = Math.min(0.96, Math.max(0.85, 0.96 - (0.1 * Math.pow(1 - loadFactor, 2))));

                // Battery discharge if on battery (Peukert's Law + Ri sag)
                if (s.modules.module1.rectifier.status !== ComponentStatus.NORMAL && s.modules.module1.battery.chargeLevel > 0) {
                    const powerRequired = (m1ShareAmps * 110 * Math.sqrt(3) * (s.modules.module1.inverter.pf || 0.92)) / s.modules.module1.inverter.efficiency;
                    const dcAmps = s.modules.module1.dcBusVoltage > 10 ? powerRequired / s.modules.module1.dcBusVoltage : 0;
                    const effCap = calcPeukertCapacity(100, 1.15, dcAmps) * (1 + 0.006 * (s.modules.module1.battery.temp - 25)) * (s.modules.module1.battery.soh / 100);
                    s.modules.module1.battery.current = -dcAmps;
                    s.modules.module1.battery.voltage = Math.max(0, s.modules.module1.battery.voltage - dcAmps * s.modules.module1.battery.ri);
                    s.modules.module1.battery.chargeLevel = Math.max(0, s.modules.module1.battery.chargeLevel - ((dcAmps * (0.2 / 3600) * 4) / Math.max(10, effCap)) * 100);
                }

                if (activeCount === 1 && s.modules.module1.inverter.loadPct > 120) {
                    if (!s.alarms.includes('M1 OVERLOAD')) s.alarms.push('M1 OVERLOAD');
                }
            } else {
                s.modules.module1.inverter.loadPct = 0;
                s.modules.module1.rectifier.loadPct = 5; // Idle charging
                s.modules.module1.inverter.efficiency = 0;
                // If isolated or inactive, ensure battery is not discharging
                if (s.modules.module1.battery.current < 0) s.modules.module1.battery.current = 0;
            }

            // Module 2 Load Assignment with Efficiency Curve
            if (sources.includes('M2')) {
                s.modules.module2.inverter.loadPct = (m2ShareAmps / MODULE_RATED_AMPS) * 100;
                s.modules.module2.rectifier.loadPct = (m2ShareAmps / MODULE_RATED_AMPS) * 100;

                // Inverter Efficiency Curve
                const loadFactor = s.modules.module2.inverter.loadPct / 100;
                s.modules.module2.inverter.efficiency = Math.min(0.96, Math.max(0.85, 0.96 - (0.1 * Math.pow(1 - loadFactor, 2))));

                // Battery discharge if on battery (Peukert's Law + Ri sag)
                if (s.modules.module2.rectifier.status !== ComponentStatus.NORMAL && s.modules.module2.battery.chargeLevel > 0) {
                    const powerRequired = (m2ShareAmps * 110 * Math.sqrt(3) * (s.modules.module2.inverter.pf || 0.92)) / s.modules.module2.inverter.efficiency;
                    const dcAmps = s.modules.module2.dcBusVoltage > 10 ? powerRequired / s.modules.module2.dcBusVoltage : 0;
                    const effCap = calcPeukertCapacity(100, 1.15, dcAmps) * (1 + 0.006 * (s.modules.module2.battery.temp - 25)) * (s.modules.module2.battery.soh / 100);
                    s.modules.module2.battery.current = -dcAmps;
                    s.modules.module2.battery.voltage = Math.max(0, s.modules.module2.battery.voltage - dcAmps * s.modules.module2.battery.ri);
                    s.modules.module2.battery.chargeLevel = Math.max(0, s.modules.module2.battery.chargeLevel - ((dcAmps * (0.2 / 3600) * 4) / Math.max(10, effCap)) * 100);
                }

                if (activeCount === 1 && s.modules.module2.inverter.loadPct > 120) {
                    if (!s.alarms.includes('M2 OVERLOAD')) s.alarms.push('M2 OVERLOAD');
                }
            } else {
                s.modules.module2.inverter.loadPct = 0;
                s.modules.module2.rectifier.loadPct = 5;
                s.modules.module2.inverter.efficiency = 0;
                // If isolated or inactive, ensure battery is not discharging
                if (s.modules.module2.battery.current < 0) s.modules.module2.battery.current = 0;
            }
        } else {
            // Check if Bypass can energize the bus
            // Condition: Utility is live AND (STS is in BYPASS AND Output Breaker Q4 is CLOSED) for at least one module
            const m1BypassActive = bypass1Available && s.modules.module1.staticSwitch.mode === 'BYPASS' && s.breakers[ParallelBreakerId.Q4_1];
            const m2BypassActive = bypass2Available && s.modules.module2.staticSwitch.mode === 'BYPASS' && s.breakers[ParallelBreakerId.Q4_2];

            if (m1BypassActive || m2BypassActive) {
                // On bypass mode (415V -> 110V bypass transformer with ~1.8% impedance drop)
                const bypLoadDrop = 1 - 0.018 * Math.min(1.3, loadScale);
                s.voltages.loadBus = s.voltages.bypassInput * (110 / 415) * bypLoadDrop;
                s.modules.module1.inverter.loadPct = 0;
                s.modules.module2.inverter.loadPct = 0;
            } else {
                // No power source available
                s.voltages.loadBus = 0;
                s.modules.module1.inverter.loadPct = 0;
                s.modules.module2.inverter.loadPct = 0;
            }
        }
    }

    // Update System-Wide Parallel Metrics
    const activeCount = (m1Active ? 1 : 0) + (m2Active ? 1 : 0);
    if (activeCount > 0) {
        s.kva = (m1Active ? (s.modules.module1.inverter.kva || 0) : 0) +
                (m2Active ? (s.modules.module2.inverter.kva || 0) : 0);
        s.pf = (m1Active ? (s.modules.module1.inverter.pf || 0) : 0) / activeCount +
               (m2Active ? (s.modules.module2.inverter.pf || 0) : 0) / activeCount;
        s.thd = (m1Active ? (s.modules.module1.inverter.thd || 0) : 0) / activeCount +
                (m2Active ? (s.modules.module2.inverter.thd || 0) : 0) / activeCount;

        // System Reactive Power (kVAr)
        const totalKW = s.loadKW;
        const totalKVA = s.kva;
        s.currents.kvar = Math.sqrt(Math.max(0, Math.pow(totalKVA, 2) - Math.pow(totalKW, 2)));
    } else {
        s.kva = 0;
        s.pf = 1.0;
        s.thd = 0;
        s.currents.kvar = 0;
    }

    // --- THERMAL MODELS ---
    const roomAmbient = s.controls?.hvacFailure ? 42 : AMBIENT_TEMP;
    const updateTemp = (currentTemp: number, loadPct: number, isRunning: boolean): number => {
        const targetTemp = isRunning ? (roomAmbient + (loadPct * 0.6)) : roomAmbient;
        const diff = targetTemp - currentTemp;
        return currentTemp + (diff * (diff > 0 ? THERMAL_MASS : COOLING_FACTOR));
    };

    s.modules.module1.rectifier.temperature = updateTemp(s.modules.module1.rectifier.temperature, s.modules.module1.rectifier.loadPct, s.modules.module1.rectifier.status === ComponentStatus.NORMAL);
    s.modules.module1.inverter.temperature = updateTemp(s.modules.module1.inverter.temperature, s.modules.module1.inverter.loadPct, s.modules.module1.inverter.status === ComponentStatus.NORMAL);

    s.modules.module2.rectifier.temperature = updateTemp(s.modules.module2.rectifier.temperature, s.modules.module2.rectifier.loadPct, s.modules.module2.rectifier.status === ComponentStatus.NORMAL);
    s.modules.module2.inverter.temperature = updateTemp(s.modules.module2.inverter.temperature, s.modules.module2.inverter.loadPct, s.modules.module2.inverter.status === ComponentStatus.NORMAL);

    const batt1Heat = Math.abs(s.modules.module1.battery.current) * 0.1;
    s.modules.module1.battery.temp = Math.max(AMBIENT_TEMP, s.modules.module1.battery.temp + batt1Heat - ((s.modules.module1.battery.temp - AMBIENT_TEMP) * 0.05));

    const batt2Heat = Math.abs(s.modules.module2.battery.current) * 0.1;
    s.modules.module2.battery.temp = Math.max(AMBIENT_TEMP, s.modules.module2.battery.temp + batt2Heat - ((s.modules.module2.battery.temp - AMBIENT_TEMP) * 0.05));

    // --- ALARMS ---
    // Clear alarms array first and rebuild based on current state
    s.alarms = [];

    // Utility power alarms
    if (!utilityLive) {
        if (!s.faults.mainsFailure && s.voltages.utilityInput > 50 && !rectFreqOK) {
            s.alarms.push(`AC INPUT FREQ OUT OF RANGE (${s.frequencies.utility.toFixed(1)}Hz, 47.5-52.5Hz)`);
        } else if (!s.faults.mainsFailure && s.voltages.utilityInput > 50 && s.voltages.utilityInput < 353) {
            s.alarms.push(`AC INPUT UNDERVOLTAGE (${s.voltages.utilityInput.toFixed(0)}V < 353V)`);
        } else if (!s.faults.mainsFailure && s.voltages.utilityInput > 477) {
            s.alarms.push(`AC INPUT OVERVOLTAGE (${s.voltages.utilityInput.toFixed(0)}V > 477V)`);
        } else {
            s.alarms.push('UTILITY FAILURE');
        }
    }
    if (!bypassFreqInWindow && s.voltages.bypassInput > 50 && !s.faults.bypassFailure) {
        s.alarms.push(`PLL UNLOCKED: CRYSTAL 50.0Hz (BYP ${bypFreqRef.toFixed(1)}Hz OOT)`);
    }
    if ((s.voltages.bypassInput < 373.5 || s.voltages.bypassInput > 456.5) && !s.faults.bypassFailure && s.voltages.bypassInput > 50) {
        s.alarms.push(`BYPASS OUT OF TOLERANCE (${s.voltages.bypassInput.toFixed(0)}V, ±10% LIMIT)`);
    }
    // Mixed-mode hazard: Maintenance bypass Q3 closed while an inverter feeds the bus out of sync
    const busBypPhaseDelta = Math.abs(((s.voltages.loadPhase - s.voltages.bypassPhase + 540) % 360) - 180);
    if ((m1Maintenance || m2Maintenance) && ((m1Active && !m1OnBypass) || (m2Active && !m2OnBypass)) && busBypPhaseDelta > 5) {
        s.alarms.push(`CRITICAL: MIXED BYP/INV PARALLEL LOOP (ΔΦ ${busBypPhaseDelta.toFixed(1)}° > 5°)`);
    }

    // Battery alarms
    if (s.modules.module1.battery.chargeLevel < 20) s.alarms.push('M1 BATTERY LOW');
    if (s.modules.module2.battery.chargeLevel < 20) s.alarms.push('M2 BATTERY LOW');
    if (s.modules.module1.battery.current < -10) s.alarms.push('M1 ON BATTERY');
    if (s.modules.module2.battery.current < -10) s.alarms.push('M2 ON BATTERY');

    // Temperature alarms & >105°C Overtemp Trip
    if (s.modules.module1.rectifier.temperature > 85) s.alarms.push('M1 RECTIFIER OVERTEMP');
    if (s.modules.module2.rectifier.temperature > 85) s.alarms.push('M2 RECTIFIER OVERTEMP');
    if (s.modules.module1.inverter.temperature > 85) s.alarms.push('M1 INVERTER OVERTEMP');
    if (s.modules.module2.inverter.temperature > 85) s.alarms.push('M2 INVERTER OVERTEMP');
    if (s.modules.module1.inverter.temperature > 105 && s.modules.module1.inverter.status === ComponentStatus.NORMAL) {
        s.modules.module1.inverter.status = ComponentStatus.FAULT;
        s.alarms.push('CRITICAL: M1 INVERTER OVERTEMP TRIP (>105°C)');
    }
    if (s.modules.module2.inverter.temperature > 105 && s.modules.module2.inverter.status === ComponentStatus.NORMAL) {
        s.modules.module2.inverter.status = ComponentStatus.FAULT;
        s.alarms.push('CRITICAL: M2 INVERTER OVERTEMP TRIP (>105°C)');
    }

    // Circulating Current & Frequency Window Checks
    if (m1Active && m2Active) {
        const dV = Math.abs(s.modules.module1.inverter.voltageOut - s.modules.module2.inverter.voltageOut);
        const circAmps = dV * 18 + s.modules.module1.staticSwitch.syncError * 4;
        if (circAmps > 58) s.alarms.push(`CIRCULATING CURRENT HIGH (${circAmps.toFixed(0)}A)`);
    }
    if ((m1OnBypass && m2Active && !m2OnBypass) || (m2OnBypass && m1Active && !m1OnBypass)) {
        const bypSecV = s.voltages.bypassInput * (110 / 415);
        const mixedDeltaV = Math.abs(110 - bypSecV);
        const mixedCircAmps = mixedDeltaV * 24 + busBypPhaseDelta * 6;
        if (mixedCircAmps > 45) {
            s.alarms.push(`MIXED BYP/INV CIRCULATING CURRENT (${mixedCircAmps.toFixed(0)}A)`);
        }
    }
    if (utilityLive && (s.frequencies.utility < 49.5 || s.frequencies.utility > 50.5)) {
        s.alarms.push('BYPASS FREQ OUT OF WINDOW (49.5-50.5Hz)');
    }

    if (s.modules.module1.battery.temp > 55) s.alarms.push('M1 BATTERY THERMAL RUNAWAY RISK (>55°C)');
    if (s.modules.module2.battery.temp > 55) s.alarms.push('M2 BATTERY THERMAL RUNAWAY RISK (>55°C)');
    // Component fault alarms
    if (s.modules.module1.rectifier.status === ComponentStatus.FAULT) s.alarms.push('M1 RECTIFIER FAULT');
    if (s.modules.module2.rectifier.status === ComponentStatus.FAULT) s.alarms.push('M2 RECTIFIER FAULT');
    if (s.modules.module1.inverter.status === ComponentStatus.FAULT) s.alarms.push('M1 INVERTER FAULT');
    if (s.modules.module2.inverter.status === ComponentStatus.FAULT) s.alarms.push('M2 INVERTER FAULT');

    // Load bus alarm
    if (s.voltages.loadBus < 100 && (s.breakers[ParallelBreakerId.Load1] || s.breakers[ParallelBreakerId.Load2])) {
        s.alarms.push('CRITICAL LOAD LOSS');
    }

    // --- STANDBY MODE DETECTION ---
    // Module 1 standby conditions
    const m1InputOff = !s.breakers[ParallelBreakerId.Q1_1];
    const m1RectOff = s.modules.module1.rectifier.status === ComponentStatus.OFF;
    const m1InvOff = s.modules.module1.inverter.status === ComponentStatus.OFF;

    if (m1InputOff || m1RectOff) {
        if (m1InputOff) s.alarms.push('M1 INPUT BREAKER OPEN');
        if (m1RectOff && !m1InputOff) s.alarms.push('M1 RECTIFIER OFF');
        if (m1InvOff) s.alarms.push('M1 STANDBY');
    }

    // Module 2 standby conditions
    const m2InputOff = !s.breakers[ParallelBreakerId.Q1_2];
    const m2RectOff = s.modules.module2.rectifier.status === ComponentStatus.OFF;
    const m2InvOff = s.modules.module2.inverter.status === ComponentStatus.OFF;

    if (m2InputOff || m2RectOff) {
        if (m2InputOff) s.alarms.push('M2 INPUT BREAKER OPEN');
        if (m2RectOff && !m2InputOff) s.alarms.push('M2 RECTIFIER OFF');
        if (m2InvOff) s.alarms.push('M2 STANDBY');
    }

    // Bypass mode alarms
    if (s.modules.module1.staticSwitch.mode === 'BYPASS') s.alarms.push('M1 ON BYPASS');
    if (s.modules.module2.staticSwitch.mode === 'BYPASS') s.alarms.push('M2 ON BYPASS');

    // Redundancy check
    const m1Operating = s.modules.module1.inverter.status === ComponentStatus.NORMAL && s.breakers[ParallelBreakerId.Q4_1];
    const m2Operating = s.modules.module2.inverter.status === ComponentStatus.NORMAL && s.breakers[ParallelBreakerId.Q4_2];

    if ((m1Operating && !m2Operating) || (!m1Operating && m2Operating)) {
        s.alarms.push('REDUNDANCY LOST - SINGLE MODULE');
    }
    if (!m1Operating && !m2Operating && s.voltages.loadBus > 50) {
        s.alarms.push('SYSTEM ON BYPASS - NO INVERTER');
    }

    // System Mode Alarms
    if (s.systemMode === ParallelSystemMode.EMERGENCY_SHUTDOWN) {
        s.alarms.push('CRITICAL: EMERGENCY SHUTDOWN ACTIVE');
    }
    if (s.systemMode === ParallelSystemMode.BATTERY_PARALLEL) {
        s.alarms.push('SYSTEM: PARALLEL BATTERY OPERATION');
    }
    if (s.systemMode === ParallelSystemMode.DEGRADED_REDUNDANCY) {
        s.alarms.push('SYSTEM: REDUNDANCY DEGRADED');
    }
    if (s.systemMode === ParallelSystemMode.STATIC_BYPASS) {
        s.alarms.push('SYSTEM: ON STATIC BYPASS');
    }
    if (s.systemMode === ParallelSystemMode.MAINT_BYPASS) {
        s.alarms.push('SYSTEM: MAINTENANCE BYPASS ACTIVE');
    }

    // Fault Alarms
    if (s.faults.epo) s.alarms.push('CRITICAL: EPO ACTIVATED');
    if (s.faults.mainsFailure) s.alarms.push('ALARM: UTILITY POWER FAILURE');
    if (s.faults.bypassFailure) s.alarms.push('ALARM: BYPASS SUPPLY FAILURE');
    if (s.faults.batteryFault) s.alarms.push('ALARM: BATTERY STRING FAULT');
    if (s.faults.dcBusShortCircuit) s.alarms.push('CRITICAL: DC BUS SHORT CIRCUIT - Q1/QF1 TRIPPED');
    if (s.faults.outputShortCircuit) s.alarms.push('CRITICAL: OUTPUT SHORT CIRCUIT - Q4 TRIPPED');
    if (s.faults.dcLinkCapacitorFailure) s.alarms.push('DC LINK CAPACITOR ALARM');
    if (s.faults.groundFault) s.alarms.push('GROUND FAULT DETECTED (IEEE 142)');
    if (s.faults.syncDrift) s.alarms.push('SYNC ERROR - TRANSFER BLOCKED');

    return s;
};

// Interlock checking logic - uses ParallelUPSController
export const checkParallelInterlock = (actionType: string, target: string, value: any, state: ParallelSimulationState): { allowed: boolean; reason?: string } => {

    // For breaker actions, use the controller's comprehensive interlock check
    if (actionType === 'BREAKER') {
        const isClosing = value === true;
        return ParallelUPSController.checkBreakerPermission(target as ParallelBreakerId, isClosing, state);
    }

    return { allowed: true };
};