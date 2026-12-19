import React, { useState, useRef, useEffect } from 'react';
import { Flame, ChevronRight, RotateCcw, Zap, ShieldAlert, Cpu, Thermometer, X } from 'lucide-react';

export interface FaultOption {
    id: string;
    label: string;
    detail: string;
    category: 'SOURCE' | 'POWER' | 'SHORT' | 'STD';
    active: boolean;
    onToggle: () => void;
}

interface FaultDropdownProps {
    options: FaultOption[];
    onClearAll: () => void;
}

const CATEGORY_META: Record<FaultOption['category'], { title: string; icon: React.ReactNode; accent: string }> = {
    SOURCE: { title: 'Source & Bypass', icon: <Zap size={11} />, accent: 'text-amber-300' },
    POWER: { title: 'Power Electronics & Batt', icon: <Cpu size={11} />, accent: 'text-cyan-300' },
    SHORT: { title: 'Short Circuits & Trips', icon: <Flame size={11} />, accent: 'text-red-400' },
    STD: { title: 'IEC / IEEE & Thermal', icon: <Thermometer size={11} />, accent: 'text-orange-300' },
};

export const FaultDropdown: React.FC<FaultDropdownProps> = ({ options, onClearAll }) => {
    const [open, setOpen] = useState(false);
    const containerRef = useRef<HTMLDivElement>(null);

    const activeCount = options.filter(o => o.active).length;

    useEffect(() => {
        if (!open) return;
        const onDocClick = (e: MouseEvent) => {
            if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
                setOpen(false);
            }
        };
        document.addEventListener('mousedown', onDocClick);
        return () => document.removeEventListener('mousedown', onDocClick);
    }, [open]);

    const categories: FaultOption['category'][] = ['SOURCE', 'SHORT', 'POWER', 'STD'];

    return (
        <div ref={containerRef} className="relative w-full flex flex-col gap-1 pt-1 border-t border-slate-800">
            <button
                onClick={() => setOpen(o => !o)}
                className={`w-full flex flex-col items-center justify-center gap-0.5 py-1.5 px-1 rounded border text-[9px] font-black uppercase tracking-wider transition-all ${
                    activeCount > 0
                        ? 'bg-red-700/90 hover:bg-red-600 border-red-400 text-white shadow-[0_0_10px_rgba(239,68,68,0.4)] animate-pulse'
                        : open
                        ? 'bg-red-900/80 border-red-400 text-white'
                        : 'bg-red-950/70 hover:bg-red-900/80 border-red-600/60 text-red-100'
                }`}
                title="Open Fault Injection Dropdown (All Possible Faults)"
            >
                <div className="flex items-center gap-1">
                    <ShieldAlert size={11} />
                    <span>FAULTS</span>
                    <ChevronRight size={10} className={`transition-transform ${open ? 'rotate-90' : ''}`} />
                </div>
                {activeCount > 0 ? (
                    <span className="px-1.5 py-0.2 rounded-full bg-white text-red-700 text-[8px] font-black leading-tight">
                        {activeCount} ACTIVE
                    </span>
                ) : (
                    <span className="text-[7.5px] text-red-200/80 font-semibold">INJECT ▼</span>
                )}
            </button>

            {activeCount > 0 && (
                <button
                    onClick={onClearAll}
                    className="w-full flex items-center justify-center gap-1 py-1 px-1 rounded border border-emerald-500/60 bg-emerald-950/70 hover:bg-emerald-800/80 text-emerald-200 text-[8px] font-bold uppercase tracking-wider transition-colors"
                    title="Clear All Active Faults"
                >
                    <RotateCcw size={9} />
                    <span>CLEAR ALL</span>
                </button>
            )}

            {open && (
                <div className="fixed left-36 top-1/2 -translate-y-1/2 z-50 w-72 max-h-[calc(100vh-4rem)] overflow-y-auto bg-slate-900/98 border border-red-500/60 rounded-lg shadow-2xl p-3 backdrop-blur-md">
                    <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-800">
                        <div className="flex items-center gap-1.5">
                            <ShieldAlert size={14} className="text-red-400" />
                            <span className="text-[11px] font-black uppercase tracking-wider text-white">
                                Fault Simulation Lab
                            </span>
                        </div>
                        <button
                            onClick={() => setOpen(false)}
                            className="p-0.5 rounded hover:bg-slate-800 text-slate-300 hover:text-white"
                            title="Close"
                        >
                            <X size={13} />
                        </button>
                    </div>

                    <div className="space-y-2.5">
                        {categories.map(cat => {
                            const items = options.filter(o => o.category === cat);
                            if (items.length === 0) return null;
                            const meta = CATEGORY_META[cat];
                            return (
                                <div key={cat}>
                                    <div className={`flex items-center gap-1 text-[9px] font-black uppercase tracking-wider mb-1 ${meta.accent}`}>
                                        {meta.icon}
                                        <span>{meta.title}</span>
                                    </div>
                                    <div className="space-y-1">
                                        {items.map(opt => (
                                            <button
                                                key={opt.id}
                                                onClick={opt.onToggle}
                                                className={`w-full text-left px-2 py-1.5 rounded border transition-all flex items-center justify-between gap-2 ${
                                                    opt.active
                                                        ? 'bg-red-700/90 border-red-400 text-white shadow-[0_0_8px_rgba(239,68,68,0.4)]'
                                                        : 'bg-slate-800/90 hover:bg-slate-700/90 border-slate-700 text-slate-100'
                                                }`}
                                            >
                                                <div className="min-w-0">
                                                    <div className="text-[10px] font-bold leading-tight truncate">{opt.label}</div>
                                                    <div className={`text-[8.5px] leading-tight truncate ${opt.active ? 'text-red-100' : 'text-slate-300'}`}>
                                                        {opt.detail}
                                                    </div>
                                                </div>
                                                <span className={`shrink-0 text-[8px] font-black px-1.5 py-0.5 rounded ${
                                                    opt.active ? 'bg-white text-red-700' : 'bg-slate-900 text-slate-300 border border-slate-600'
                                                }`}>
                                                    {opt.active ? 'ON' : 'OFF'}
                                                </span>
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            );
                        })}
                    </div>

                    <button
                        onClick={() => { onClearAll(); setOpen(false); }}
                        className="mt-3 w-full flex items-center justify-center gap-1.5 py-1.5 rounded bg-emerald-700 hover:bg-emerald-600 border border-emerald-400/60 text-white text-[10px] font-black uppercase tracking-wider transition-colors"
                    >
                        <RotateCcw size={12} />
                        <span>Clear All Faults &amp; Restore</span>
                    </button>
                </div>
            )}
        </div>
    );
};
