import { ComponentStatus, UPSModuleState } from './parallel_types';

export { ComponentStatus };
export type { UPSModuleState };

export enum DualBreakerId {
    // Train A (UPS-A)
    Q1_A = 'Q1_A',
    Q2_A = 'Q2_A',
    Q3_A = 'Q3_A',
    Q4_A = 'Q4_A',
    QF1_A = 'QF1_A',

    // Train B (UPS-B)
    Q1_B = 'Q1_B',
    Q2_B = 'Q2_B',
    Q3_B = 'Q3_B',
    Q4_B = 'Q4_B',
    QF1_B = 'QF1_B',

    // Downstream ACDB-A / ACDB-B Feeders & Load End
    CB_DCS_A = 'CB_DCS_A',       // ACDB-A -> DCS PSU-A
    CB_DCS_B = 'CB_DCS_B',       // ACDB-B -> DCS PSU-B
    CB_DSTS_A = 'CB_DSTS_A',     // ACDB-A -> Downstream STS Feed A
    CB_DSTS_B = 'CB_DSTS_B',     // ACDB-B -> Downstream STS Feed B
    CB_DSTS_MBP = 'CB_DSTS_MBP', // DSTS-1 Wrap-Around Maintenance Bypass (Bus A)
    CB_FIELD = 'CB_FIELD',       // DSTS-1 -> Field Instruments / Transmitters
    CB_SINGLE = 'CB_SINGLE',     // ACDB-A -> Single-Cord Essential Load
}

export enum DualSystemMode {
    ONLINE_2N = 'ONLINE_2N',
    BATTERY_2N = 'BATTERY_2N',
    DEGRADED_SINGLE_TRAIN = 'DEGRADED_SINGLE_TRAIN',
    STATIC_BYPASS = 'STATIC_BYPASS',
    MAINT_BYPASS = 'MAINT_BYPASS',
    FAULT_LOCKOUT = 'FAULT_LOCKOUT',
    EMERGENCY_SHUTDOWN = 'EMERGENCY_SHUTDOWN',
}

export interface DownstreamSTSDetail {
    selectedSource: 'A' | 'B';
    preferredSource: 'A' | 'B';
    autoRetransfer: boolean;
    syncError: number;
    syncStatus: 'SYNCED' | 'DRIFTING' | 'OUT_OF_SYNC';
    transferCount: number;
    lastTransferMs: number;
    retransferHoldTimer?: number;
    localMode?: boolean;
    outputVolts: number;
    outputAmps: number;
    faulted: boolean;
}

export interface DualSimulationState {
    systemMode: DualSystemMode;
    breakers: Record<DualBreakerId, boolean>;
    voltages: {
        utilityAInput: number;
        utilityBInput: number;
        bypassAInput: number;
        bypassBInput: number;
        busA: number;
        busB: number;
        busAPhase: number;
        busBPhase: number;
        bypassPhase: number;
    };
    frequencies: {
        utilityA: number;
        utilityB: number;
        bypass?: number;
        busA: number;
        busB: number;
    };
    trains: {
        trainA: UPSModuleState;
        trainB: UPSModuleState;
    };
    dsts: DownstreamSTSDetail;
    loads: {
        dcsDualLive: boolean;
        dcsPsuA: boolean;
        dcsPsuB: boolean;
        dcsPsuAAmps?: number;
        dcsPsuBAmps?: number;
        dcs24VBus: number;
        dcsKW: number;
        fieldLive: boolean;
        fieldKW: number;
        singleCordLive: boolean;
        singleCordKW: number;
    };
    busAAmps: number;
    busBAmps: number;
    totalKW: number;
    totalKVA: number;
    pf: number;
    thd: number;
    redundancy2NOK: boolean;
    faults: {
        epo: boolean;
        mainsAFailure: boolean;
        mainsBFailure: boolean;
        bypassFailure: boolean;
        trainARectFault: boolean;
        trainAInvFault: boolean;
        trainBRectFault: boolean;
        trainBInvFault: boolean;
        dcBusAShortCircuit: boolean;
        dcBusBShortCircuit: boolean;
        busAShortCircuit: boolean;
        busBShortCircuit: boolean;
        fieldShortCircuit?: boolean;
        dcsShortCircuit?: boolean;
        dstsFault: boolean;
        batteryFault: boolean;
        dcLinkCapacitorFailure: boolean;
        groundFault: boolean;
        syncDrift: boolean;
        trainAFanFailure?: boolean;
    };
    controls: {
        loadScalePct: number;
        nonLinearLoad: boolean;
        gensetMode: boolean;
        hvacFailure: boolean;
        mainsSetpointV?: number;
        mainsBSetpointV?: number;
        bypassSetpointV?: number;
        freqSetpointHz?: number;
        mainsBFreqHz?: number;
        bypassFreqHz?: number;
    };
    alarms: string[];
    lastTick: number;
    overloadTimer?: number;
}

export interface DualProcedureStep {
    id: number;
    description: string;
    expectedAction?: {
        type: 'BREAKER' | 'DSTS' | 'COMPONENT' | 'WAIT';
        target: string;
        value?: any;
    };
    validationFn: (state: DualSimulationState) => boolean;
    hint?: string;
}

export interface DualProcedure {
    id: string;
    name: string;
    description: string;
    steps: DualProcedureStep[];
    initialState: Partial<DualSimulationState>;
}

export interface DualLogEntry {
    id: string;
    timestamp: string;
    message: string;
    type: 'INFO' | 'ACTION' | 'ALARM' | 'ERROR';
}
