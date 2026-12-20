export interface ExportableLog {
    timestamp: string;
    type: string;
    message: string;
}

export function downloadLogsCSV(logs: ExportableLog[], filenamePrefix: string) {
    if (!logs || logs.length === 0) return;
    const header = 'Timestamp,Type,Message\n';
    const rows = logs
        .map(l => `"${String(l.timestamp).replace(/"/g, '""')}","${String(l.type).replace(/"/g, '""')}","${String(l.message).replace(/"/g, '""')}"`)
        .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${filenamePrefix}-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}
