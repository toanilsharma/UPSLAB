import { DualSimulationState, DualBreakerId, DualSystemMode, ComponentStatus, DualProcedure } from './dual_types';

export const INITIAL_DUAL_STATE: DualSimulationState = {
    systemMode: DualSystemMode.ONLINE_2N,
    breakers: {
        [DualBreakerId.Q1_A]: true,
        [DualBreakerId.Q2_A]: true,
        [DualBreakerId.Q3_A]: false,
        [DualBreakerId.Q4_A]: true,
        [DualBreakerId.QF1_A]: true,

        [DualBreakerId.Q1_B]: true,
        [DualBreakerId.Q2_B]: true,
        [DualBreakerId.Q3_B]: false,
        [DualBreakerId.Q4_B]: true,
        [DualBreakerId.QF1_B]: true,

        [DualBreakerId.CB_DCS_A]: true,
        [DualBreakerId.CB_DCS_B]: true,
        [DualBreakerId.CB_DSTS_A]: true,
        [DualBreakerId.CB_DSTS_B]: true,
        [DualBreakerId.CB_DSTS_MBP]: false,
        [DualBreakerId.CB_FIELD]: true,
        [DualBreakerId.CB_SINGLE]: true,
    },
    voltages: {
        utilityAInput: 415,
        utilityBInput: 415,
        bypassAInput: 415,
        bypassBInput: 415,
        busA: 110,
        busB: 110,
        busAPhase: 0,
        busBPhase: 0.3,
        bypassPhase: 0.1,
    },
    frequencies: {
        utilityA: 50.0,
        utilityB: 50.0,
        busA: 50.0,
        busB: 50.0,
    },
    trains: {
        trainA: {
            rectifier: { status: ComponentStatus.NORMAL, temperature: 36, loadPct: 45, efficiency: 0.96, voltageOut: 225, pf: 0.96, thd: 1.4 },
            inverter: { status: ComponentStatus.NORMAL, temperature: 41, loadPct: 48, efficiency: 0.95, voltageOut: 110, pf: 0.92, thd: 1.5, kva: 42 },
            staticSwitch: { mode: 'INVERTER', status: 'OK', syncError: 0.2, syncStatus: 'SYNCED', forceBypass: false },
            battery: { chargeLevel: 100, temp: 24, health: 98, voltage: 225, current: 0.2, ri: 0.018, soh: 98 },
            dcBusVoltage: 225,
        },
        trainB: {
            rectifier: { status: ComponentStatus.NORMAL, temperature: 35, loadPct: 42, efficiency: 0.96, voltageOut: 225, pf: 0.96, thd: 1.4 },
            inverter: { status: ComponentStatus.NORMAL, temperature: 39, loadPct: 40, efficiency: 0.95, voltageOut: 110, pf: 0.92, thd: 1.5, kva: 34 },
            staticSwitch: { mode: 'INVERTER', status: 'OK', syncError: 0.2, syncStatus: 'SYNCED', forceBypass: false },
            battery: { chargeLevel: 100, temp: 24, health: 99, voltage: 225, current: 0.2, ri: 0.018, soh: 99 },
            dcBusVoltage: 225,
        },
    },
    dsts: {
        selectedSource: 'A',
        preferredSource: 'A',
        autoRetransfer: true,
        syncError: 0.3,
        syncStatus: 'SYNCED',
        transferCount: 0,
        lastTransferMs: 3.2,
        retransferHoldTimer: 0,
        outputVolts: 110,
        outputAmps: 185,
        faulted: false,
    },
    loads: {
        dcsDualLive: true,
        dcsPsuA: true,
        dcsPsuB: true,
        dcs24VBus: 24.1,
        dcsKW: 40.0,
        fieldLive: true,
        fieldKW: 30.0,
        singleCordLive: true,
        singleCordKW: 15.0,
    },
    busAAmps: 320,
    busBAmps: 120,
    totalKW: 85.0,
    totalKVA: 92.4,
    pf: 0.92,
    thd: 1.5,
    redundancy2NOK: true,
    faults: {
        epo: false,
        mainsAFailure: false,
        mainsBFailure: false,
        bypassFailure: false,
        trainARectFault: false,
        trainAInvFault: false,
        trainBRectFault: false,
        trainBInvFault: false,
        dcBusAShortCircuit: false,
        dcBusBShortCircuit: false,
        busAShortCircuit: false,
        busBShortCircuit: false,
        fieldShortCircuit: false,
        dcsShortCircuit: false,
        dstsFault: false,
        batteryFault: false,
        dcLinkCapacitorFailure: false,
        groundFault: false,
        syncDrift: false,
    },
    controls: {
        loadScalePct: 100,
        nonLinearLoad: true,
        gensetMode: false,
        hvacFailure: false,
    },
    alarms: [],
    lastTick: 0,
};

export const PROC_DUAL_DSTS_TRANSFER: DualProcedure = {
    id: 'dual_dsts_transfer',
    name: 'SOP-01: DSTS-1 Transfer (Bus A → B)',
    description: 'Transfer Field Instruments via Downstream Static Switch from ACDB-A to ACDB-B with zero interruption.',
    initialState: {},
    steps: [
        {
            id: 1,
            description: 'Verify Bus A & Bus B are synced (<5°), then switch DSTS-1 Preferred Source to BUS B via DSTS faceplate.',
            expectedAction: { type: 'DSTS', target: 'dsts', value: 'B' },
            validationFn: (s) => s.dsts.selectedSource === 'B',
            hint: 'Click DSTS-1 on the schematic and press "TRANSFER TO BUS B".',
        },
        {
            id: 2,
            description: 'Open DSTS-1 Feed A isolation breaker (CB-DSTS-A) for upstream Bus-A maintenance.',
            expectedAction: { type: 'BREAKER', target: DualBreakerId.CB_DSTS_A, value: false },
            validationFn: (s) => !s.breakers[DualBreakerId.CB_DSTS_A] && s.loads.fieldLive,
            hint: 'Click CB-DSTS-A to isolate ACDB-A from DSTS-1 while Field Instruments stay live on Bus B.',
        },
    ],
};

export const PROC_DUAL_TRAIN_A_MAINT: DualProcedure = {
    id: 'dual_train_a_maint',
    name: 'SOP-02: UPS-A Maintenance Isolation',
    description: 'Transfer UPS-A to Maintenance Bypass while DCS & Field Instruments remain protected on Train B.',
    initialState: {},
    steps: [
        {
            id: 1,
            description: 'Command STS-A to BYPASS mode via UPS-A Static Switch faceplate.',
            expectedAction: { type: 'COMPONENT', target: 'trainA.staticSwitch', value: 'BYPASS' },
            validationFn: (s) => s.trains.trainA.staticSwitch.mode === 'BYPASS',
            hint: 'Click STS-A and select "FORCE BYPASS".',
        },
        {
            id: 2,
            description: 'Close Maintenance Bypass breaker Q3-A (Make-Before-Break).',
            expectedAction: { type: 'BREAKER', target: DualBreakerId.Q3_A, value: true },
            validationFn: (s) => s.breakers[DualBreakerId.Q3_A],
            hint: 'Click Q3-A to close the maintenance bypass path.',
        },
        {
            id: 3,
            description: 'Open UPS-A Output breaker Q4-A to isolate UPS-A inverter from ACDB-A.',
            expectedAction: { type: 'BREAKER', target: DualBreakerId.Q4_A, value: false },
            validationFn: (s) => !s.breakers[DualBreakerId.Q4_A] && s.loads.dcsDualLive && s.loads.fieldLive,
            hint: 'Click Q4-A to open it.',
        },
    ],
};

export const PROC_DUAL_BUS_A_FAULT: DualProcedure = {
    id: 'dual_bus_a_fault',
    name: 'SOP-03: ACDB-A Bus Fault Drill',
    description: 'Observe DCS Dual-PSU and DSTS-1 automatic failover when ACDB-A fails.',
    initialState: {
        faults: {
            ...INITIAL_DUAL_STATE.faults,
            busAShortCircuit: true,
        },
    },
    steps: [
        {
            id: 1,
            description: 'Verify DCS stays online via PSU-B and DSTS-1 transferred Field Instruments to Bus B.',
            validationFn: (s) => s.loads.dcsDualLive && s.loads.dcsPsuB && s.dsts.selectedSource === 'B' && s.loads.fieldLive,
            hint: 'Check the green energized path from Train B → ACDB-B → DCS PSU-B & DSTS-1.',
        },
        {
            id: 2,
            description: 'Clear the ACDB-A Short Circuit from the LHS FAULTS menu and restore Q4-A.',
            validationFn: (s) => !s.faults.busAShortCircuit && s.breakers[DualBreakerId.Q4_A],
            hint: 'Open FAULTS ▼ → toggle Bus A Short Circuit OFF, then close Q4-A.',
        },
    ],
};

export const PROC_DUAL_MAINS_FAIL: DualProcedure = {
    id: 'dual_mains_fail',
    name: 'SOP-04: Dual Mains Blackout Drill',
    description: 'Verify 2N battery ride-through across both Train A and Train B when Utility-A & Utility-B fail.',
    initialState: {
        faults: {
            ...INITIAL_DUAL_STATE.faults,
            mainsAFailure: true,
            mainsBFailure: true,
        },
    },
    steps: [
        {
            id: 1,
            description: 'Confirm both Train A and Train B inverters remain online on Battery-A & Battery-B.',
            validationFn: (s) => s.trains.trainA.battery.current < -1 && s.trains.trainB.battery.current < -1 && s.loads.dcsDualLive && s.loads.fieldLive,
            hint: 'Observe both battery strings discharging cleanly to support DCS and Field Instruments.',
        },
    ],
};
