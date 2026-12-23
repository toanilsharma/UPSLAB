

import { SimulationState, BreakerId, ComponentStatus } from '../types';

const AMBIENT_TEMP = 22; // Server room temp
const THERMAL_MASS = 0.08; // Increased thermal mass for more realistic slow heating
const COOLING_FACTOR = 0.015;

// ADVANCED BATTERY PHYSICS CONSTANTS
const NOMINAL_DISCHARGE_RATE_C = 10; // C/10 rate (10A for 100Ah battery)
const TEMP_COEFFICIENT = 0.006; // 0.6% per °C capacity change
const NOMINAL_TEMP = 25; // °C
const MAX_CYCLES = 1500; // Typical VRLA lifespan

/**
 * Calculate effective capacity using Peukert's Law
 * Formula: Effective_Capacity = Nominal_Capacity × (C/I)^(n-1)
 * Where:
 * - C = nominal discharge rate (C/10 = 10A for 100Ah)
 * - I = actual discharge current
 * - n = Peukert exponent (1.15 for VRLA)
 */
function calculatePeukertCapacity(
    nominalCapacityAh: number,
    peukertExponent: number,
    dischargeCurrent: number
): number {
    if (dischargeCurrent <= 0) return nominalCapacityAh;

    const nominalRate = nominalCapacityAh / NOMINAL_DISCHARGE_RATE_C; // C/10
    const rateRatio = nominalRate / dischargeCurrent;
    const effectiveCapacity = nominalCapacityAh * Math.pow(rateRatio, peukertExponent - 1);

    return effectiveCapacity;
}

/**
 * Calculate temperature effect on battery capacity
 * Capacity decreases ~0.6% per °C below 25°C
 * Capacity increases ~0.6% per °C above 25°C (but reduces lifespan)
 */
function calculateTemperatureEffect(tempCelsius: number): number {
    const tempDelta = tempCelsius - NOMINAL_TEMP;
    return 1 + (TEMP_COEFFICIENT * tempDelta);
}

/**
 * Calculate State of Health based on cycle count
 * Typical VRLA degrades to 80% capacity at 1500 cycles
 */
function calculateStateOfHealth(cycleCount: number): number {
    const healthPct = 100 - ((cycleCount / MAX_CYCLES) * 20);
    return Math.max(80, Math.min(100, healthPct));
}

/**
 * Calculate Battery Internal Resistance (Ri)
 * Ri increases as charge drops and as temperature deviates from 25°C
 */
function calculateInternalResistance(chargePct: number, temp: number): number {
    const baseRi = 0.02; // 20mOhms nominal
    const chargeFactor = 1 + Math.pow((100 - chargePct) / 100, 2) * 5; // Ri rises sharply at low charge
    const tempFactor = 1 + Math.abs(temp - 25) * 0.02; // 2% increase per degree away from 25
    return baseRi * chargeFactor * tempFactor;
}

/**
 * Calculate Total Harmonic Distortion (THD)
 * THD typically increases at light loads for most power electronics
 */
function calculateTHD(loadPct: number, isNonLinear: boolean): number {
    if (loadPct <= 0) return 0;
    const baseTHD = isNonLinear ? 5.0 : 1.5;
    const loadFactor = 1 + (100 / (loadPct + 5)) * 0.5; // THD rises at low load (%)
    return baseTHD * loadFactor;
}

export const calculatePowerFlow = (prevState: SimulationState): SimulationState => {
    const now = Date.now();

    const s: SimulationState = {
        ...prevState,
        breakers: { ...prevState.breakers },
        voltages: { ...prevState.voltages },
        currents: { ...prevState.currents },
        frequencies: { ...prevState.frequencies },
        battery: { ...prevState.battery },
        components: {
            rectifier: { ...prevState.components.rectifier },
            inverter: { ...prevState.components.inverter },
            staticSwitch: { ...prevState.components.staticSwitch }
        },
        alarms: [],
        faults: { ...prevState.faults },
        lastTick: now
    };

    const b = s.breakers;

    // --- 0. GENSET / UTILITY / BYPASS SOURCE DYNAMICS ---
    const mainsBase = s.controls?.mainsSetpointV ?? 415;
    const bypassBase = s.controls?.bypassSetpointV ?? 415;
    const mainsFreqBase = s.controls?.freqSetpointHz ?? 50.0;
    const bypassFreqBase = s.controls?.bypassFreqHz ?? 50.0;

    if (s.faults.mainsFailure || mainsBase <= 10) {
        s.voltages.utilityInput = 0;
        s.frequencies.utility = 0;
    } else if (s.controls?.gensetMode) {
        s.frequencies.utility = mainsFreqBase + Math.sin(now / 1800) * 0.35 + (Math.random() - 0.5) * 0.04; // ±0.35Hz genset governor hunt
        s.voltages.utilityInput = Math.max(0, mainsBase + Math.sin(now / 1400) * 4);
    } else {
        // Real utility grid micro-wander (±0.02Hz, ±0.8V)
        s.frequencies.utility = mainsFreqBase + Math.sin(now / 4200) * 0.02 + Math.cos(now / 1700) * 0.01;
        s.voltages.utilityInput = Math.max(0, mainsBase + Math.sin(now / 3100) * 0.8);
    }

    // Dual-feed Bypass Supply (Utility-B): independent of Mains (Utility-A) in both V and Hz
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

    // --- 1. INPUT STAGE (IEC 62040-3 VFI ±15% V & ±5% Freq Rectifier Window: 353-477V, 47.5-52.5Hz) ---
    const rectWasOn = s.components.rectifier.status === ComponentStatus.NORMAL;
    const rectVoltOK = rectWasOn
        ? (s.voltages.utilityInput >= 352.75 && s.voltages.utilityInput <= 477.25)
        : (s.voltages.utilityInput >= 365 && s.voltages.utilityInput <= 465);
    const rectFreqOK = s.frequencies.utility >= 47.5 && s.frequencies.utility <= 52.5;
    const utilityLive = rectVoltOK && rectFreqOK;

    // Automatic Boost (235V) vs Float (225V) Charging (IEEE 1188) + >55C Thermal Runaway Guard
    if (s.components.rectifier.status === ComponentStatus.NORMAL) {
        if (s.battery.temp > 45 || s.controls?.hvacFailure) {
            s.components.rectifier.boostCharge = false;
        } else if (s.battery.chargeLevel < 80) {
            s.components.rectifier.boostCharge = true;
        } else if (s.battery.chargeLevel >= 98) {
            s.components.rectifier.boostCharge = false;
        }
    }

    // Rectifier Physics: "Walk-in" (Soft Start) Logic
    // First check for terminal states (FAULT or OFF)
    if (s.components.rectifier.status === ComponentStatus.FAULT) {
        s.components.rectifier.voltageOut = 0;
        s.components.rectifier.startTimer = undefined;
    } else if (s.components.rectifier.status === ComponentStatus.OFF) {
        // OFF but Input may be Live: Capacitors hold charge briefly then decay
        s.components.rectifier.voltageOut = Math.max(0, s.components.rectifier.voltageOut * 0.95);
        s.components.rectifier.startTimer = undefined;
    } else if (b[BreakerId.Q1] && utilityLive) {
        if (s.components.rectifier.status === ComponentStatus.STARTING) {
            // PHASE 2: DC PRE-CHARGE & WALK-IN
            // Strict 10-second reverse timer initialization
            if (s.components.rectifier.startTimer === undefined || s.components.rectifier.startTimer === 0) {
                s.components.rectifier.startTimer = 10.0;
                s.components.rectifier.voltageOut = 0;
            }

            s.components.rectifier.startTimer = Math.max(0, s.components.rectifier.startTimer - 0.2);

            // Voltage builds linearly to target over the 10 seconds
            const targetVoltage = s.components.rectifier.boostCharge ? 235 : 225;
            const progress = (10.0 - s.components.rectifier.startTimer) / 10.0;
            s.components.rectifier.voltageOut = targetVoltage * progress;
            s.components.rectifier.prechargePct = Math.min(100, progress * 200); // First 5s: DC Link Pre-charge
            s.components.rectifier.walkInPct = Math.max(0, (progress - 0.5) * 200); // Next 5s: Soft Walk-in

            if (s.components.rectifier.startTimer <= 0) {
                s.components.rectifier.status = ComponentStatus.NORMAL;
                s.components.rectifier.voltageOut = targetVoltage;
                s.components.rectifier.startTimer = 0;
            }
        } else if (s.components.rectifier.status === ComponentStatus.NORMAL) {
            // IEEE 1188 Temperature-Compensated Float (-3mV/cell/°C ≈ -0.32V/°C around 25°C)
            const tempCompFloat = Math.min(232, Math.max(218, 225 - (s.battery.temp - 25) * 0.32));
            const targetVoltage = s.components.rectifier.boostCharge ? 235 : tempCompFloat;
            s.components.rectifier.voltageOut = targetVoltage + (Math.sin(now / 2000) * 0.2);
            s.components.rectifier.startTimer = 0;
            s.components.rectifier.prechargePct = 100;
            s.components.rectifier.walkInPct = 100;
        }
    } else {
        // Input Lost: Set to OFF and Fast Decay
        s.components.rectifier.status = ComponentStatus.OFF;
        s.components.rectifier.voltageOut = Math.max(0, s.components.rectifier.voltageOut * 0.90);
        s.components.rectifier.startTimer = undefined;
        s.components.rectifier.prechargePct = 0;
        s.components.rectifier.walkInPct = 0;
    }

    // Rectifier harmonics, PF, and rated kVA (300A @ 225V DC = 67.5 kW max)
    s.components.rectifier.thd = s.components.rectifier.status === ComponentStatus.NORMAL ? calculateTHD(s.components.rectifier.loadPct, false) : 0;
    s.components.rectifier.pf = 0.92 + (s.components.rectifier.loadPct / 100) * 0.06; // PF improves with load
    s.components.rectifier.kva = s.components.rectifier.status === ComponentStatus.NORMAL
        ? (((s.components.rectifier.loadPct / 100) * 300 * 225) / 1000) / s.components.rectifier.pf
        : 0;

    // --- 2. DC BUS & BATTERY PHYSICS ---
    const batteryConnected = b[BreakerId.QF1] && !s.faults.batteryFault;
    let dcSource = 'NONE';
    let busV = 0;

    // Determine Dominant DC Source
    // Rectifier is "Stiffer" source usually set higher than float voltage
    // CRITICAL: Rectifier must be OPERATING (not just have residual voltage) to be the DC source
    const rectifierOperating = s.components.rectifier.status === ComponentStatus.NORMAL &&
        b[BreakerId.Q1] &&
        s.voltages.utilityInput > 400;

    if (rectifierOperating && s.components.rectifier.voltageOut > 180) {
        busV = s.components.rectifier.voltageOut;
        dcSource = 'RECTIFIER';
    }

    // Battery Interaction & Physics Curve
    s.currents.battery = 0;
    if (batteryConnected) {
        // Peukert-ish approximation for Open Circuit Voltage based on Charge %
        // OEM VRLA (100-cell): 100% = 212V, 0% = 180V
        // Float = 225V, Boost = 235V
        // Non-linear curve: V drops fast at 100->90, plateaus, then drops fast 20->0
        let battCurveFactor = 1.0;
        if (s.battery.chargeLevel > 90) battCurveFactor = 1.05; // Surface charge
        else if (s.battery.chargeLevel < 20) battCurveFactor = 0.90; // Knee of curve

        const battOpenCircuitV = 180 + ((s.battery.chargeLevel / 100) * (212 - 180) * battCurveFactor);
        
        // Update Internal Resistance (10x impedance spike on battery string fault)
        s.battery.ri = calculateInternalResistance(s.battery.chargeLevel, s.battery.temp) * (s.faults.batteryFault ? 10 : 1);
        
        // Terminal Voltage = OCV - (I * Ri)
        // currents.battery is positive for charge, negative for discharge
        s.battery.voltage = battOpenCircuitV + (s.currents.battery * s.battery.ri);

        if (dcSource === 'RECTIFIER') {
            // CHARGING LOGIC
            if (s.battery.chargeLevel < 100) {
                // Bulk Charge vs Float Charge with Battery Charge Current Limiter (BCL: 0.2C10 = 20A max)
                const voltageDiff = Math.max(0, busV - battOpenCircuitV);
                s.currents.battery = Math.min(20, voltageDiff * 0.5);

                // Load the DC bus slightly
                busV -= s.currents.battery * 0.05;

                // Charge Accumulation
                s.battery.chargeLevel += (s.currents.battery / 1000);
            } else {
                s.currents.battery = 0.2; // Float maintenance
            }
        } else {
            // DISCHARGING LOGIC (Battery is the Source)
            if (s.battery.chargeLevel > 0) {
                busV = battOpenCircuitV;
                dcSource = 'BATTERY';
                // Discharge current calculated in Output Stage based on Load
            } else {
                busV = 0; // Dead Battery
            }
        }
    } else if (dcSource === 'NONE') {
        // DC Link Capacitor Discharge (No battery, no rectifier)
        // Decays based on previous tick voltage
        busV = Math.max(0, s.voltages.dcBus * 0.92);
    }

    if (s.faults.batteryFault) {
        s.battery.voltage = 0;
        s.currents.battery = 0;
    }

    s.voltages.dcBus = busV;

    // ANSI 59 DC Overvoltage Protection (>255V DC trips Rectifier to protect DC link & IGBTs)
    if (s.voltages.dcBus > 255) {
        s.components.rectifier.status = ComponentStatus.FAULT;
        s.components.rectifier.voltageOut = 0;
        s.alarms.push(`CRITICAL: ANSI 59 DC OVERVOLTAGE (${s.voltages.dcBus.toFixed(0)}V > 255V)`);
    }

    // --- FAULT: DC BUS SHORT CIRCUIT ---
    // Bolted DC link short collapses bus voltage, trips Q1 & QF1 on instantaneous DC overcurrent
    if (s.faults.dcBusShortCircuit) {
        s.voltages.dcBus = 0;
        s.currents.battery = 0;
        s.breakers[BreakerId.Q1] = false;
        s.breakers[BreakerId.QF1] = false;
        s.components.rectifier.status = ComponentStatus.FAULT;
        s.components.rectifier.voltageOut = 0;
        s.components.inverter.status = ComponentStatus.FAULT;
        s.components.inverter.voltageOut = 0;
    }

    // --- FAULT: DC LINK CAPACITOR FAILURE (IEC 62040-3 §6.4) ---
    // Simulates capacitor ESR increase/failure causing 100Hz ripple (2× line frequency)
    // Ripple amplitude increases, may cause inverter undervoltage during troughs
    if (s.faults.dcLinkCapacitorFailure && s.voltages.dcBus > 0) {
        // Healthy battery bank (QF1 closed) damps DC ripple; open QF1 exposes full ±50V 100Hz ripple
        const rippleAmp = b[BreakerId.QF1] && !s.faults.batteryFault ? 8 : 50;
        const ripple100Hz = Math.sin((now / 1000) * 2 * Math.PI * 100) * rippleAmp;
        s.voltages.dcBus = Math.max(0, s.voltages.dcBus + ripple100Hz);
    }

    // --- 3. INVERTER PHYSICS ---
    // First check if inverter is in a terminal state (FAULT or OFF)
    if (s.components.inverter.status === ComponentStatus.FAULT || s.components.inverter.status === ComponentStatus.OFF) {
        s.components.inverter.voltageOut = 0;
        s.components.inverter.startTimer = undefined;
        // Don't change status - let controller manage it
    } else if (s.voltages.dcBus > 185) {
        // Inverter needs >185V DC (~1.75V/cell LVD) to modulate AC (220V system)
        if (s.components.inverter.status === ComponentStatus.STARTING) {
            // Strict 10-second reverse timer initialization
            if (s.components.inverter.startTimer === undefined || s.components.inverter.startTimer === 0) {
                s.components.inverter.startTimer = 10.0;
                s.components.inverter.voltageOut = 0;
            }

            s.components.inverter.startTimer = Math.max(0, s.components.inverter.startTimer - 0.2);

            // Voltage builds linearly from 0 to 110 over the 10 seconds
            const progress = (10.0 - s.components.inverter.startTimer) / 10.0;
            s.components.inverter.voltageOut = 110 * progress;
            s.frequencies.inverter = 45 + (5 * progress); // Freq climbs to 50

            if (s.components.inverter.startTimer <= 0) {
                s.components.inverter.status = ComponentStatus.NORMAL;
                s.components.inverter.voltageOut = 110;
                s.components.inverter.startTimer = 0;
                s.frequencies.inverter = 50.0;
            }
        } else {
            s.components.inverter.voltageOut = 110 + (Math.sin(now / 1000) * 0.2);
            s.components.inverter.startTimer = 0;
            // Frequency drifts slightly if on Battery, locked if on Mains (PLL simulation)
            if (dcSource === 'BATTERY') {
                s.frequencies.inverter = 50.0 + (Math.sin(now / 5000) * 0.1);
            } else {
                s.frequencies.inverter = 50.0;
            }

            // --- FAULT: SYNCHRONIZATION DRIFT (IEC 62040-3 §5.3.4) ---
            // VFI tolerance is ±0.5% (49.75-50.25Hz). This fault causes PLL to lose lock.
            // Inverter frequency drifts outside tolerance, blocking safe transfer.
            if (s.faults.syncDrift) {
                // Frequency oscillates between 48Hz and 52Hz (well outside ±0.5%)
                const driftAmount = Math.sin(now / 3000) * 2.5; // ±2.5Hz drift
                s.frequencies.inverter = 50.0 + driftAmount;
            }
        }
    } else {
        // DC Bus too low - inverter cannot run, but don't override FAULT from controller
        s.components.inverter.voltageOut = 0;
        s.components.inverter.startTimer = undefined;
        // Only set to OFF if it was trying to run (STARTING or NORMAL)
        if (s.components.inverter.status === ComponentStatus.STARTING ||
            s.components.inverter.status === ComponentStatus.NORMAL) {
            s.components.inverter.status = ComponentStatus.OFF;
        }
    }

    // Inverter output voltage THD (IEC 62040-3 VFI clean sine <2.5%) & PF
    const isLoadNonLinear = s.controls?.nonLinearLoad ?? s.breakers[BreakerId.Load1];
    s.components.inverter.thd = s.components.inverter.status === ComponentStatus.NORMAL && s.components.inverter.loadPct > 0
        ? (isLoadNonLinear ? 1.8 : 1.1) + (s.components.inverter.loadPct < 20 ? 0.4 : 0)
        : 0;
    s.components.inverter.pf = 0.85 + (s.components.inverter.loadPct / 100) * 0.1;

    // --- THERMAL FOLD-BACK (DERATING) ---
    // If Inverter temp > 90°C, start limiting max output power to protect electronics
    if (s.components.inverter.temperature > 90) {
        const overheatDelta = s.components.inverter.temperature - 90;
        const deratingFactor = Math.max(0.5, 1 - (overheatDelta * 0.05)); // Lose 5% capacity per degree
        if (s.components.inverter.loadPct > (100 * deratingFactor)) {
            s.alarms.push('THERMAL DERATING ACTIVE');
            // Logic would go here to shed load or limit current
        }
    }

    // Inverter >105°C Overtemp Shutdown Trip
    if (s.components.inverter.temperature > 105 && s.components.inverter.status === ComponentStatus.NORMAL) {
        s.components.inverter.status = ComponentStatus.FAULT;
        s.components.inverter.voltageOut = 0;
        s.alarms.push('CRITICAL: INVERTER OVERTEMP TRIP (>105°C)');
    }

    // --- 4. STATIC SWITCH (STS) ---
    // --- 4. STATIC SWITCH (STS) & PLL SYNC (Bypass ±10% V & ±1% Freq 49.5-50.5Hz; Crystal 50.0Hz Fallback) ---
    const bypFreqActual = s.frequencies.bypass ?? 50.0;
    const bypassFreqInWindow = (bypFreqActual >= 49.5 && bypFreqActual <= 50.5) || s.voltages.bypassInput <= 50;
    const bypassVoltInWindow = s.voltages.bypassInput >= 373.5 && s.voltages.bypassInput <= 456.5;
    const bypassAvailable = bypassVoltInWindow && bypassFreqInWindow;
    const q2Closed = b[BreakerId.Q2];
    
    // Update Phase Angles (0-360 degrees) with visual synchroscope rotation + frequency slip
    const dt = 0.2; // 200ms tick
    const VISUAL_ROTATION_DEG = 18; // Smooth 90 deg/sec reference rotation
    const normalizeDeg = (deg: number) => ((deg % 360) + 360) % 360;
    const bypFreqRef = bypFreqActual > 1 ? bypFreqActual : 50.0;
    s.voltages.bypassPhase = normalizeDeg(s.voltages.bypassPhase + VISUAL_ROTATION_DEG + ((bypFreqRef - 50.0) * 360 * dt));
    
    // Inverter PLL / Internal Quartz Crystal Oscillator (50.00 Hz ±0.01Hz when Bypass is OOT or absent)
    let targetFreq = 50.0;
    if (bypassAvailable && !s.faults.syncDrift) {
        targetFreq = bypFreqRef;
    }

    // Adjust Inverter Frequency towards target (Proportional PLL or Crystal Oscillator)
    const freqDiff = targetFreq - s.frequencies.inverter;
    s.frequencies.inverter += freqDiff * (bypassAvailable ? 0.35 : 0.6) + (Math.random() - 0.5) * (bypassAvailable ? 0.012 : 0.004);

    const pllPhaseJitter = s.controls?.gensetMode
        ? Math.sin(now / 900) * 1.1 + (Math.random() - 0.5) * 0.4
        : Math.sin(now / 1100) * 0.35 + (Math.random() - 0.5) * 0.25;

    const baseInvPhase = normalizeDeg(s.voltages.bypassPhase + pllPhaseJitter);
    s.voltages.inverterPhase = bypassAvailable && !s.faults.syncDrift && s.components.inverter.status === ComponentStatus.NORMAL
        ? baseInvPhase
        : normalizeDeg(s.voltages.inverterPhase + VISUAL_ROTATION_DEG + ((s.frequencies.inverter - 50.0) * 360 * dt));

    // Calculate Sync Error (Phase Displacement)
    let syncError = Math.abs(s.voltages.inverterPhase - s.voltages.bypassPhase);
    if (syncError > 180) syncError = 360 - syncError;

    // Pulse syncStatus based on error
    if (syncError < 2) s.components.staticSwitch.syncStatus = 'SYNCED';
    else if (syncError < 10) s.components.staticSwitch.syncStatus = 'DRIFTING';
    else s.components.staticSwitch.syncStatus = 'OUT_OF_SYNC';

    s.components.staticSwitch.syncError = syncError;

    const inverterReady = s.components.inverter.status === ComponentStatus.NORMAL && s.components.inverter.voltageOut > 99;

    // AUTO-TRANSFER LOGIC (including ECO Mode)
    const ecoActive = Boolean(s.controls?.ecoMode);
    if (!bypassFreqInWindow && s.voltages.bypassInput > 50) {
        s.alarms.push(`PLL UNLOCKED: CRYSTAL 50.0Hz (BYP ${bypFreqRef.toFixed(1)}Hz OOT)`);
    }
    if (s.components.staticSwitch.mode === 'INVERTER') {
        // Failover Conditions
        if (!inverterReady && bypassAvailable) {
            s.components.staticSwitch.mode = 'BYPASS';
            s.alarms.push(syncError > 10 ? 'ASYNC BREAK-BEFORE-MAKE TRANSFER (>10°)' : 'AUTO-TRANSFER: INV FAIL');
        } else if (ecoActive && bypassAvailable && q2Closed && syncError < 5 && !s.faults.syncDrift && bypassFreqInWindow) {
            // ECO Mode: run on high-efficiency bypass while inverter stays hot-standby
            s.components.staticSwitch.mode = 'BYPASS';
        }
    } else {
        // AUTO-RETRANSFER Logic
        // Only if: Inverter Good AND Sync Good AND Not Forced AND Sync Error Low
        // Block if sync drift fault is active (IEC 62040-3 VFI tolerance violation)
        const freqInTolerance = Math.abs(s.frequencies.inverter - 50.0) <= 0.25; // ±0.5%
        const ecoMustExit = ecoActive && (!bypassAvailable || !q2Closed || s.faults.syncDrift);
        if (inverterReady && syncError < 5 && !s.components.staticSwitch.forceBypass && freqInTolerance && (!ecoActive || ecoMustExit)) {
            s.components.staticSwitch.mode = 'INVERTER';
        }
    }

    // Calculate STS Output (with 415V -> 110V Bypass Isolation Transformer ratio & ~1.8% impedance drop under load)
    const BYPASS_XFMR_RATIO = 110 / 415;
    const bypLoadDrop = 1 - 0.018 * Math.min(1.3, (s.controls?.loadScalePct ?? 100) / 100);
    let outputV = 0;
    let sourceUsed = 'NONE';

    if (s.components.staticSwitch.mode === 'INVERTER') {
        outputV = s.components.inverter.voltageOut;
        sourceUsed = 'INVERTER';
    } else {
        outputV = (bypassAvailable && q2Closed) ? s.voltages.bypassInput * BYPASS_XFMR_RATIO * bypLoadDrop : 0;
        sourceUsed = 'BYPASS';
    }

    // --- 5. OUTPUT & LOAD ---
    const q3Closed = b[BreakerId.Q3];
    const q4Closed = b[BreakerId.Q4];

    // Maintenance Bypass Override (fed through Q3 bypass isolation transformer 415V -> 110V)
    if (q3Closed && s.voltages.bypassInput > 50) {
        outputV = Math.max(outputV, s.voltages.bypassInput * BYPASS_XFMR_RATIO * bypLoadDrop);
    }

    // Load Bus Logic (with Industrial Bypass-Assist Short-Circuit Forward Transfer)
    if (s.faults.outputShortCircuit) {
        if (bypassAvailable && q2Closed && syncError < 5) {
            // STS forward-transfers to Bypass to provide grid fault MVA for downstream breaker clearing, protecting Inverter
            s.components.staticSwitch.mode = 'BYPASS';
            s.breakers[BreakerId.Load1] = false;
            s.breakers[BreakerId.Load2] = false;
            s.voltages.loadBus = 0;
            s.alarms.push('STS BYPASS-ASSIST: CLEARED OUTPUT SHORT (INVERTER PROTECTED)');
        } else {
            // No healthy/synced Bypass: trip Q4, Q3, load feeders & Inverter on instantaneous overcurrent
            s.breakers[BreakerId.Q4] = false;
            s.breakers[BreakerId.Q3] = false;
            s.breakers[BreakerId.Load1] = false;
            s.breakers[BreakerId.Load2] = false;
            s.voltages.loadBus = 0;
            s.components.inverter.status = ComponentStatus.FAULT;
            s.components.inverter.voltageOut = 0;
        }
    } else if (!q4Closed && !q3Closed) {
        s.voltages.loadBus = 0;
    } else {
        s.voltages.loadBus = outputV;
    }

    // Load Calculation (scaled by Plant & Load Lab slider)
    const loadScale = (s.controls?.loadScalePct ?? 100) / 100;
    const load1 = b[BreakerId.Load1] ? 60 * loadScale : 0; // Load A is bigger
    const load2 = b[BreakerId.Load2] ? 40 * loadScale : 0;
    const totalLoadAmps = (s.voltages.loadBus > 90) ? (load1 + load2) : 0;

    s.currents.output = totalLoadAmps;
    
    // Calculate 3-phase Apparent Power (kVA), Active Power (kW), and Reactive Power (kVAr)
    const sysPF = s.components.inverter.pf || 0.9;
    const totalKVA = (totalLoadAmps * s.voltages.loadBus * Math.sqrt(3)) / 1000;
    const totalKW = totalKVA * sysPF;
    s.currents.kvar = Math.sqrt(Math.max(0, Math.pow(totalKVA, 2) - Math.pow(totalKW, 2)));
    s.components.inverter.kva = totalKVA;

    // --- 6. THERMAL & EFFICIENCY PHYSICS ---
    let invLoad = 0;
    let rectLoad = 0;

    if (sourceUsed === 'INVERTER' && q4Closed) {
        invLoad = totalLoadAmps;
        // Inverter Efficiency Curve (Lower efficiency at low load)
        const invLoadFactor = invLoad / 120; // 0.0 to 1.0
        const invEff = 0.96 - (0.1 * Math.pow(1 - invLoadFactor, 2)); // Quadratic curve
        s.components.inverter.efficiency = Math.min(0.96, Math.max(0.85, invEff));

        const powerRequired = (invLoad * s.voltages.loadBus * Math.sqrt(3) * sysPF) / s.components.inverter.efficiency;
        rectLoad = s.voltages.dcBus > 10 ? powerRequired / s.voltages.dcBus : 0; // DC Amps

        if (dcSource === 'BATTERY') {
            s.currents.battery = -rectLoad;

            // ADVANCED BATTERY DISCHARGE with Peukert's Law
            const dischargeCurrent = Math.abs(rectLoad);

            // Calculate effective capacity based on discharge rate
            s.battery.effectiveCapacityAh = calculatePeukertCapacity(
                s.battery.nominalCapacityAh,
                s.battery.peukertExponent,
                dischargeCurrent
            );

            // Apply temperature compensation
            const tempEffect = calculateTemperatureEffect(s.battery.temp);
            const adjustedCapacity = s.battery.effectiveCapacityAh * tempEffect;

            // Calculate SOH based on cycle count
            s.battery.health = calculateStateOfHealth(s.battery.cycleCount);
            const sohEffect = s.battery.health / 100;

            // Final effective capacity with all factors
            const finalCapacity = adjustedCapacity * sohEffect;

            // REALISTIC DISCHARGE CALCULATION
            // Tick interval: 200ms = 0.2 seconds
            // For 30 minutes backup: 30 min × 60 sec = 1800 seconds total
            // 100Ah battery at typical 50A load: 100Ah/50A = 2 hours = 7200 seconds
            // 
            // Formula: ΔCharge(%) = (Current × Time) / Capacity × 100
            // Time per tick in hours: 0.2s / 3600s = 0.0000556 hours
            // 
            // For SIMULATION SPEEDUP: Multiply by a time acceleration factor
            // Real-time: factor = 1 (actual 2 hours backup at 50A)
            // 4x speedup: factor = 4 (simulated 30 min = real 2 hour backup)
            // 60x speedup: factor = 60 (simulated 2 min = real 2 hour backup)
            const SIMULATION_TIME_FACTOR = 4; // 4x speedup for ~30 min training backup
            const TICK_HOURS = 0.2 / 3600; // 200ms in hours

            const dischargeAh = dischargeCurrent * TICK_HOURS * SIMULATION_TIME_FACTOR;
            const dischargePercent = (dischargeAh / finalCapacity) * 100;

            s.battery.chargeLevel -= dischargePercent;
            s.battery.chargeLevel = Math.max(0, s.battery.chargeLevel);

            // Track cycle count (increment by small amount each discharge tick)
            if (s.battery.chargeLevel > 0) {
                s.battery.cycleCount += 0.0001; // Gradual cycle accumulation
            }
        } else {
            rectLoad += s.currents.battery;
        }
    } else {
        s.components.inverter.efficiency = 0;
    }

    s.components.inverter.loadPct = (invLoad / 120) * 100;
    s.components.rectifier.loadPct = (rectLoad / 300) * 100; // 300A rating for 220V DC system
    // Include pre-charge resistor current during STARTING and update battery terminal voltage with I*Ri sag
    if (s.components.rectifier.status === ComponentStatus.STARTING && b[BreakerId.Q1] && utilityLive) {
        s.currents.input = 8.5;
    } else if (rectifierOperating && s.voltages.utilityInput > 400) {
        const i1 = (rectLoad * s.voltages.dcBus) / (1.732 * s.voltages.utilityInput * (s.components.rectifier.pf || 0.95));
        const thdRatio = (s.components.rectifier.thd || 0) / 100;
        s.currents.input = i1 * Math.sqrt(1 + thdRatio * thdRatio);
    } else {
        s.currents.input = 0;
    }
    if (batteryConnected) {
        s.battery.voltage = Math.max(0, s.battery.voltage + (s.currents.battery * s.battery.ri));
    }

    // Thermal Models (22C normal server room, 42C on HVAC Failure)
    const roomAmbient = s.controls?.hvacFailure ? 42 : AMBIENT_TEMP;
    const updateTemp = (currentTemp: number, loadPct: number, isRunning: boolean): number => {
        const targetTemp = isRunning ? (roomAmbient + (loadPct * 0.6)) : roomAmbient;
        const diff = targetTemp - currentTemp;
        return currentTemp + (diff * (diff > 0 ? THERMAL_MASS : COOLING_FACTOR));
    };

    s.components.rectifier.temperature = updateTemp(s.components.rectifier.temperature, s.components.rectifier.loadPct, s.components.rectifier.status === ComponentStatus.NORMAL);
    s.components.inverter.temperature = updateTemp(s.components.inverter.temperature, s.components.inverter.loadPct, s.components.inverter.status === ComponentStatus.NORMAL);

    const battHeat = Math.abs(s.currents.battery) * 0.1;
    s.battery.temp = Math.max(roomAmbient, s.battery.temp + battHeat - ((s.battery.temp - roomAmbient) * 0.05));

    // --- 7. ALARMS ---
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
    if (!bypassAvailable && !s.faults.bypassFailure && s.voltages.bypassInput > 50) {
        s.alarms.push(`BYPASS OUT OF TOLERANCE (${s.voltages.bypassInput.toFixed(0)}V, ±10% LIMIT)`);
    }
    if (s.battery.chargeLevel < 20) s.alarms.push('BATTERY LOW');
    if (s.components.rectifier.temperature > 85) s.alarms.push('RECTIFIER OVERTEMP');
    if (s.components.inverter.temperature > 85) s.alarms.push('INVERTER OVERTEMP');
    if (s.components.rectifier.status === ComponentStatus.FAULT) s.alarms.push('RECTIFIER FAULT');
    if (s.components.inverter.status === ComponentStatus.FAULT) s.alarms.push('INVERTER FAULT');
    if (s.voltages.loadBus < 100 && (b[BreakerId.Load1] || b[BreakerId.Load2])) s.alarms.push('CRITICAL LOAD LOSS');
    if (s.battery.temp > 55) s.alarms.push('CRITICAL: BATTERY THERMAL RUNAWAY RISK (>55°C) - BOOST INHIBITED');
    else if (s.battery.temp > 45) s.alarms.push('BATTERY OVERTEMP');
    if (b[BreakerId.Q3] && b[BreakerId.Q4]) {
        if (s.components.staticSwitch.syncError > 5) {
            s.alarms.push(`CRITICAL: ASYNC MBB PARALLEL LOOP (Q3+Q4 CLOSED, ΔΦ ${s.components.staticSwitch.syncError.toFixed(1)}° > 5°)`);
        } else {
            s.alarms.push('MAINTENANCE BYPASS PARALLEL (OPEN Q4 TO ISOLATE)');
        }
    }

    // --- FAULT ALARMS (IEC 62040-3 / IEEE 142) ---
    if (s.faults.bypassFailure) s.alarms.push('BYPASS SUPPLY FAILURE');
    if (s.faults.batteryFault) s.alarms.push('BATTERY STRING FAULT');
    if (s.faults.dcBusShortCircuit) s.alarms.push('CRITICAL: DC BUS SHORT CIRCUIT - Q1/QF1 TRIPPED');
    if (s.faults.outputShortCircuit) s.alarms.push('CRITICAL: OUTPUT SHORT CIRCUIT - Q4 TRIPPED');
    if (s.faults.dcLinkCapacitorFailure) {
        s.alarms.push('DC LINK CAPACITOR ALARM');
        // Check if ripple is causing undervoltage trips
        if (s.voltages.dcBus < 155) {
            s.alarms.push('DC BUS UNDERVOLTAGE');
        }
    }
    if (s.faults.groundFault) {
        // IEEE 142 High-Resistance Grounding: Alarm only, allows continued operation
        s.alarms.push('GROUND FAULT DETECTED (IEEE 142)');
    }
    if (s.faults.syncDrift) {
        const freqDeviation = Math.abs(s.frequencies.inverter - 50.0);
        if (freqDeviation > 0.25) { // Outside VFI ±0.5% tolerance
            s.alarms.push('SYNC ERROR - TRANSFER BLOCKED');
        }
    }

    return s;
};
