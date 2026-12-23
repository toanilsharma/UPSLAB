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
        mainsSetpointV: 415,
        mainsBSetpointV: 415,
        bypassSetpointV: 415,
        freqSetpointHz: 50.0,
        mainsBFreqHz: 50.0,
        bypassFreqHz: 50.0,
    },
    alarms: [],
    lastTick: 0,
};

export const PROC_DUAL_DSTS_TRANSFER: DualProcedure = {
    id: 'dual_dsts_transfer',
    name: 'SOP-01: DSTS-1 Transfer (Bus A → B)',
    description: 'Transfer Field Inst. Bus A → Bus B (0 ms).',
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
    name: 'SOP-02: UPS-A Maint. Isolation',
    description: 'Isolate UPS-A to Bypass; Train B protects load.',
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
    description: 'Test DCS Dual-PSU & DSTS-1 failover on Bus A fault.',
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
    description: 'Verify 2N battery ride-through on total blackout.',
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

export const PROC_DUAL_TRAIN_A_RESTORE: DualProcedure = {
    id: 'dual_train_a_restore',
    name: 'SOP-05: UPS-A Restoration (Single)',
    description: 'Restore UPS-A from Maint. Bypass to 2N Online.',
    initialState: {
        breakers: {
            ...INITIAL_DUAL_STATE.breakers,
            [DualBreakerId.Q1_A]: false,
            [DualBreakerId.Q3_A]: true,
            [DualBreakerId.Q4_A]: false,
            [DualBreakerId.QF1_A]: false,
        },
        trains: {
            ...INITIAL_DUAL_STATE.trains,
            trainA: {
                ...INITIAL_DUAL_STATE.trains.trainA,
                rectifier: { ...INITIAL_DUAL_STATE.trains.trainA.rectifier, status: ComponentStatus.OFF, voltageOut: 0 },
                inverter: { ...INITIAL_DUAL_STATE.trains.trainA.inverter, status: ComponentStatus.OFF, voltageOut: 0 },
                staticSwitch: { ...INITIAL_DUAL_STATE.trains.trainA.staticSwitch, mode: 'BYPASS', forceBypass: true },
                dcBusVoltage: 0,
            },
        },
    },
    steps: [
        {
            id: 1,
            description: 'Close Q1-A and START Rectifier-A until DC Bus-A reaches >=200V.',
            expectedAction: { type: 'BREAKER', target: DualBreakerId.Q1_A, value: true },
            validationFn: (s) => s.breakers[DualBreakerId.Q1_A] && s.trains.trainA.rectifier.status === ComponentStatus.NORMAL && s.trains.trainA.dcBusVoltage >= 200,
            hint: 'Close Q1-A, then click RECT-A and press START (or wait in AUTO).',
        },
        {
            id: 2,
            description: 'Close Battery Breaker QF1-A and START Inverter-A until 110V AC NORMAL.',
            expectedAction: { type: 'BREAKER', target: DualBreakerId.QF1_A, value: true },
            validationFn: (s) => s.breakers[DualBreakerId.QF1_A] && s.trains.trainA.inverter.status === ComponentStatus.NORMAL,
            hint: 'Close QF1-A, then click INV-A and press START.',
        },
        {
            id: 3,
            description: 'Close Output Breaker Q4-A (Make-Before-Break) while synced (<5°).',
            expectedAction: { type: 'BREAKER', target: DualBreakerId.Q4_A, value: true },
            validationFn: (s) => s.breakers[DualBreakerId.Q4_A],
            hint: 'Click Q4-A to parallel UPS-A output with Maintenance Bypass.',
        },
        {
            id: 4,
            description: 'Open Q3-A and transfer STS-A to INVERTER to restore full 2N Online redundancy.',
            expectedAction: { type: 'BREAKER', target: DualBreakerId.Q3_A, value: false },
            validationFn: (s) => !s.breakers[DualBreakerId.Q3_A] && s.trains.trainA.staticSwitch.mode === 'INVERTER' && s.redundancy2NOK,
            hint: 'Open Q3-A, then click STS-A and select INVERTER.',
        },
    ],
};

export const PROC_DUAL_BOTH_ISOLATE: DualProcedure = {
    id: 'dual_both_isolate',
    name: 'SOP-06: Both Modules Isolation',
    description: 'Transfer & isolate both UPS-A & UPS-B to Bypass.',
    initialState: {},
    steps: [
        {
            id: 1,
            description: 'Command both STS-A and STS-B to FORCE BYPASS.',
            validationFn: (s) => s.trains.trainA.staticSwitch.mode === 'BYPASS' && s.trains.trainB.staticSwitch.mode === 'BYPASS',
            hint: 'Click STS-A → FORCE BYP, then STS-B → FORCE BYP.',
        },
        {
            id: 2,
            description: 'Close both Maintenance Bypass breakers Q3-A and Q3-B.',
            validationFn: (s) => s.breakers[DualBreakerId.Q3_A] && s.breakers[DualBreakerId.Q3_B],
            hint: 'Click Q3-A and Q3-B to close Make-Before-Break bypass paths.',
        },
        {
            id: 3,
            description: 'Open both Output breakers Q4-A and Q4-B (loads remain live on Bypass).',
            validationFn: (s) => !s.breakers[DualBreakerId.Q4_A] && !s.breakers[DualBreakerId.Q4_B] && s.loads.dcsDualLive && s.loads.fieldLive,
            hint: 'Click Q4-A and Q4-B to isolate both UPS outputs.',
        },
        {
            id: 4,
            description: 'Open QF1-A, QF1-B, Q1-A, and Q1-B to fully isolate both UPS modules.',
            validationFn: (s) => !s.breakers[DualBreakerId.QF1_A] && !s.breakers[DualBreakerId.QF1_B] && !s.breakers[DualBreakerId.Q1_A] && !s.breakers[DualBreakerId.Q1_B],
            hint: 'Open QF1-A, QF1-B, Q1-A, and Q1-B.',
        },
    ],
};

export const PROC_DUAL_BOTH_RESTORE: DualProcedure = {
    id: 'dual_both_restore',
    name: 'SOP-07: Both Modules Restoration',
    description: 'Restore both UPS-A & UPS-B from Bypass to 2N.',
    initialState: {
        breakers: {
            ...INITIAL_DUAL_STATE.breakers,
            [DualBreakerId.Q1_A]: false,
            [DualBreakerId.Q3_A]: true,
            [DualBreakerId.Q4_A]: false,
            [DualBreakerId.QF1_A]: false,
            [DualBreakerId.Q1_B]: false,
            [DualBreakerId.Q3_B]: true,
            [DualBreakerId.Q4_B]: false,
            [DualBreakerId.QF1_B]: false,
        },
        trains: {
            trainA: {
                ...INITIAL_DUAL_STATE.trains.trainA,
                rectifier: { ...INITIAL_DUAL_STATE.trains.trainA.rectifier, status: ComponentStatus.OFF, voltageOut: 0 },
                inverter: { ...INITIAL_DUAL_STATE.trains.trainA.inverter, status: ComponentStatus.OFF, voltageOut: 0 },
                staticSwitch: { ...INITIAL_DUAL_STATE.trains.trainA.staticSwitch, mode: 'BYPASS', forceBypass: true },
                dcBusVoltage: 0,
            },
            trainB: {
                ...INITIAL_DUAL_STATE.trains.trainB,
                rectifier: { ...INITIAL_DUAL_STATE.trains.trainB.rectifier, status: ComponentStatus.OFF, voltageOut: 0 },
                inverter: { ...INITIAL_DUAL_STATE.trains.trainB.inverter, status: ComponentStatus.OFF, voltageOut: 0 },
                staticSwitch: { ...INITIAL_DUAL_STATE.trains.trainB.staticSwitch, mode: 'BYPASS', forceBypass: true },
                dcBusVoltage: 0,
            },
        },
    },
    steps: [
        {
            id: 1,
            description: 'Close Q1-A & Q1-B and START Rectifier-A & Rectifier-B (DC >= 200V).',
            validationFn: (s) => s.breakers[DualBreakerId.Q1_A] && s.breakers[DualBreakerId.Q1_B] && s.trains.trainA.rectifier.status === ComponentStatus.NORMAL && s.trains.trainB.rectifier.status === ComponentStatus.NORMAL,
            hint: 'Close Q1-A and Q1-B, then start both Rectifiers.',
        },
        {
            id: 2,
            description: 'Close QF1-A & QF1-B and START Inverter-A & Inverter-B (NORMAL).',
            validationFn: (s) => s.breakers[DualBreakerId.QF1_A] && s.breakers[DualBreakerId.QF1_B] && s.trains.trainA.inverter.status === ComponentStatus.NORMAL && s.trains.trainB.inverter.status === ComponentStatus.NORMAL,
            hint: 'Close QF1-A and QF1-B, then start both Inverters.',
        },
        {
            id: 3,
            description: 'Close Output breakers Q4-A and Q4-B (Make-Before-Break).',
            validationFn: (s) => s.breakers[DualBreakerId.Q4_A] && s.breakers[DualBreakerId.Q4_B],
            hint: 'Click Q4-A and Q4-B to close.',
        },
        {
            id: 4,
            description: 'Open Q3-A & Q3-B and transfer STS-A & STS-B to INVERTER.',
            validationFn: (s) => !s.breakers[DualBreakerId.Q3_A] && !s.breakers[DualBreakerId.Q3_B] && s.trains.trainA.staticSwitch.mode === 'INVERTER' && s.trains.trainB.staticSwitch.mode === 'INVERTER' && s.redundancy2NOK,
            hint: 'Open Q3-A and Q3-B, then switch STS-A and STS-B to INVERTER.',
        },
    ],
};
