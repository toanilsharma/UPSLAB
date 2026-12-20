import React from 'react';
import { X, ShieldAlert, Wrench, BookOpen } from 'lucide-react';

interface AlarmCoachModalProps {
    alarm: string | null;
    allAlarms?: string[];
    onSelectAlarm?: (alarm: string) => void;
    onClose: () => void;
}

interface CoachEntry {
    cause: string;
    standard: string;
    remedy: string[];
}

function getCoachInfo(alarm: string): CoachEntry {
    const a = alarm.toUpperCase();
    if (a.includes('DC BUS SHORT') || a.includes('DC SHORT')) {
        return {
            cause: 'Bolted low-impedance fault on the 225V DC link collapsed bus voltage and drew >2,000A fault current.',
            standard: 'ANSI 50 / 76 (Instantaneous DC Overcurrent) · IEC 62040-3 VFI',
            remedy: [
                'Verify Q1 and QF1 tripped open to isolate fault energy.',
                'Confirm STS transferred critical load to Static Bypass (if healthy).',
                'Clear the DC Bus Short fault before attempting to re-close Q1 or QF1.',
            ],
        };
    }
    if (a.includes('OUTPUT SHORT') || a.includes('ACDB') && a.includes('SHORT')) {
        return {
            cause: 'Downstream phase-to-phase or phase-to-neutral short circuit on the 110V AC output bus.',
            standard: 'ANSI 50 (Instantaneous Magnetic Trip) · IEC 60947-2',
            remedy: [
                'Confirm output breaker (Q4 / Q4-1 / Q4-2) tripped open to protect the inverter.',
                'In 2N Dual mode, verify DCS stays live on PSU-B and DSTS-1 transferred Field Instruments.',
                'Clear the bus short circuit before re-closing output breakers.',
            ],
        };
    }
    if (a.includes('SELECTIVE TRIP')) {
        return {
            cause: 'Branch feeder short circuit cleared locally by downstream MCB without tripping upstream ACDB bus.',
            standard: 'ANSI 50 / 51 Selective Coordination',
            remedy: [
                'Verify upstream ACDB-A/B and healthy feeders remain energized.',
                'Clear the branch short circuit, then re-close the tripped branch MCB.',
            ],
        };
    }
    if (a.includes('UTILITY') || a.includes('MAINS')) {
        return {
            cause: 'Incoming 415V Utility-A mains voltage dropped below 400V or frequency went out of tolerance.',
            standard: 'IEC 62040-3 §5.3.4 (VFI Ride-Through)',
            remedy: [
                'Verify rectifier stopped cleanly and battery bank is discharging smoothly to hold 225V DC.',
                'Monitor Battery ETR and prepare diesel genset or restore utility mains.',
            ],
        };
    }
    if (a.includes('BYPASS')) {
        return {
            cause: 'Dedicated 415V Bypass supply (Utility-B) is lost or Q2 is open; static bypass transfer is unavailable.',
            standard: 'IEC 62040-3 Dual-Feed Bypass Supervision',
            remedy: [
                'Keep Inverter online to protect critical load.',
                'Do not force STS to Bypass or close Q3 until Bypass supply is restored.',
            ],
        };
    }
    if (a.includes('SYNC') || a.includes('ASYNC')) {
        return {
            cause: 'Inverter/Bus phase or frequency drifted >5° / ±0.5% from Bypass or peer bus, blocking make-before-break transfer.',
            standard: 'ANSI 25 (Synchrocheck) · IEC 62040-3 §5.3.4',
            remedy: [
                'Check Phase Sync synchroscope for ΔΦ and Δf slip.',
                'Clear Sync Drift fault to allow PLL to re-lock within ±2° before manual transfer.',
            ],
        };
    }
    if (a.includes('GROUND FAULT')) {
        return {
            cause: 'Insulation breakdown to earth detected on the ungrounded/HRG DC or AC system.',
            standard: 'IEEE 142 (Green Book) High-Resistance Grounding',
            remedy: [
                'HRG limits fault current (<10A) so the UPS stays online without tripping.',
                'Schedule feeder-by-feeder ground fault tracing during maintenance.',
            ],
        };
    }
    if (a.includes('CAPACITOR')) {
        return {
            cause: 'DC link capacitor ESR degradation increased 100Hz voltage ripple (±50V) on the 225V DC bus.',
            standard: 'IEC 62040-3 §6.4 (DC Link Stability)',
            remedy: [
                'Monitor DC bus troughs (>155V minimum required for 110V inverter modulation).',
                'Transfer to Maintenance Bypass and replace degraded DC capacitor bank.',
            ],
        };
    }
    if (a.includes('OVERTEMP') || a.includes('THERMAL') || a.includes('OVERLOAD')) {
        return {
            cause: 'Component temperature (>85°C) or load (>105%) exceeded continuous thermal rating.',
            standard: 'IEC 62040-3 Inverse-Time Overload & Thermal Derating',
            remedy: [
                'Restore HVAC cooling or reduce non-essential load feeders.',
                'If overload exceeds timer, STS transfers to Bypass to prevent IGBT damage.',
            ],
        };
    }
    return {
        cause: `Active supervisory alarm: ${alarm}.`,
        standard: 'IEC 62040-3 / IEEE 1188 Supervisory Protection',
        remedy: [
            'Inspect the highlighted component on the Single Line Diagram.',
            'Follow the corresponding Standard Operating Procedure (SOP) on the right panel.',
        ],
    };
}

export const AlarmCoachModal: React.FC<AlarmCoachModalProps> = ({ alarm, allAlarms = [], onSelectAlarm, onClose }) => {
    if (!alarm) return null;
    const info = getCoachInfo(alarm);

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4" onClick={onClose}>
            <div className="bg-slate-900 border border-red-500/60 rounded-xl shadow-2xl max-w-md w-full p-4 text-slate-100" onClick={e => e.stopPropagation()}>
                <div className="flex items-start justify-between gap-2 pb-2.5 mb-3 border-b border-slate-800">
                    <div className="flex items-center gap-2">
                        <ShieldAlert size={16} className="text-red-400 shrink-0" />
                        <div>
                            <div className="text-[9px] font-black uppercase tracking-widest text-red-300">Why Did This Trigger?</div>
                            <div className="text-xs font-black text-white leading-snug">{alarm}</div>
                        </div>
                    </div>
                    <button onClick={onClose} className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white">
                        <X size={15} />
                    </button>
                </div>

                <div className="space-y-3 text-xs">
                    {allAlarms.length > 1 && onSelectAlarm && (
                        <div className="flex flex-wrap gap-1 pb-1">
                            {allAlarms.map((a, idx) => (
                                <button
                                    key={idx}
                                    onClick={() => onSelectAlarm(a)}
                                    className={`px-2 py-0.5 rounded text-[9px] font-mono font-bold border truncate max-w-[180px] ${a === alarm ? 'bg-red-700 border-red-400 text-white' : 'bg-slate-800 border-slate-700 text-slate-300 hover:text-white'}`}
                                >
                                    {a}
                                </button>
                            ))}
                        </div>
                    )}
                    <div className="bg-slate-950/80 border border-slate-800 rounded p-2.5">
                        <div className="text-[9px] font-black uppercase tracking-wider text-amber-300 mb-1">Root Cause</div>
                        <p className="text-slate-200 leading-relaxed text-[11px]">{info.cause}</p>
                    </div>

                    <div className="bg-slate-950/80 border border-slate-800 rounded p-2.5 flex items-center gap-2">
                        <BookOpen size={13} className="text-cyan-400 shrink-0" />
                        <div>
                            <div className="text-[9px] font-black uppercase tracking-wider text-cyan-300">Protection &amp; Standard</div>
                            <div className="text-[11px] font-mono text-slate-200">{info.standard}</div>
                        </div>
                    </div>

                    <div className="bg-slate-950/80 border border-slate-800 rounded p-2.5">
                        <div className="flex items-center gap-1 text-[9px] font-black uppercase tracking-wider text-emerald-300 mb-1.5">
                            <Wrench size={11} />
                            <span>Safe Recovery Steps</span>
                        </div>
                        <ul className="space-y-1 text-[11px] text-slate-200 list-disc list-inside">
                            {info.remedy.map((step, i) => (
                                <li key={i}>{step}</li>
                            ))}
                        </ul>
                    </div>
                </div>
            </div>
        </div>
    );
};
