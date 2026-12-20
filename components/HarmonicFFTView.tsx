import React from 'react';

interface HarmonicFFTViewProps {
    inputTHD: number;
    outputTHD: number;
    nonLinear?: boolean;
}

export const HarmonicFFTView: React.FC<HarmonicFFTViewProps> = ({ inputTHD, outputTHD, nonLinear = true }) => {
    const orders = ['H1', 'H3', 'H5', 'H7', 'H9'];
    const inBars = [100, nonLinear ? 3.2 : 1.1, nonLinear ? 4.4 : 1.5, nonLinear ? 2.6 : 0.8, nonLinear ? 1.5 : 0.4];
    const outBars = [100, outputTHD * 0.35, outputTHD * 0.45, outputTHD * 0.25, outputTHD * 0.15];

    return (
        <div className="flex-1 grid grid-cols-2 gap-2 h-full min-h-0 px-1 pb-1">
            {[
                { title: `INPUT FFT (THDi ${inputTHD.toFixed(1)}%)`, bars: inBars, color: 'bg-amber-400', text: 'text-amber-300' },
                { title: `VFI OUTPUT FFT (THDv ${outputTHD.toFixed(1)}%)`, bars: outBars, color: 'bg-emerald-400', text: 'text-emerald-300' },
            ].map(ch => (
                <div key={ch.title} className="bg-[#040914] border border-slate-700/60 rounded p-1.5 flex flex-col justify-between">
                    <div className={`text-[8px] font-mono font-bold ${ch.text}`}>{ch.title}</div>
                    <div className="flex items-end justify-around gap-1.5 flex-1 pt-1">
                        {orders.map((ord, idx) => (
                            <div key={ord} className="flex flex-col items-center flex-1 h-full justify-end">
                                <div
                                    className={`w-full max-w-[16px] rounded-t ${ch.color} transition-all duration-300`}
                                    style={{ height: `${Math.max(4, Math.min(100, idx === 0 ? 90 : ch.bars[idx] * 12))}%` }}
                                />
                                <span className="text-[7px] font-mono text-slate-400 mt-0.5">{ord}</span>
                            </div>
                        ))}
                    </div>
                </div>
            ))}
        </div>
    );
};
