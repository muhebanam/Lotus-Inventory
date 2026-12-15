import React, { useState } from 'react';
import { Upload, FileSpreadsheet } from 'lucide-react';
import { apiRequest, ApiError } from '../api/client';

export function ImportPage() {
  const [fileBase64, setFileBase64] = useState('');
  const [fileName, setFileName] = useState('');
  const [cutOffDate, setCutOffDate] = useState('');
  const [report, setReport] = useState<any>(null);
  const [error, setError] = useState('');
  const [running, setRunning] = useState(false);

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? '');
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      setFileBase64(base64);
    };
    reader.readAsDataURL(file);
  };

  const run = async (compareOnly: boolean) => {
    setError('');
    setRunning(true);
    try {
      const res = await apiRequest<{ report: any }>('/import/excel', {
        method: 'POST',
        body: JSON.stringify({
          fileBase64,
          compareOnly,
          cutOffDate: cutOffDate || undefined,
        }),
      });
      setReport(res.report);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Import failed');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <div className="h-10 w-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-sm">
          <Upload className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 tracking-tight">Excel Import & Reconciliation</h1>
          <p className="text-xs text-slate-500">Import LotusInventoryEid26_xlsm.xlsx or run Compare Mode without modifying data</p>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-6 space-y-4 max-w-xl">
        <label className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-6 cursor-pointer hover:border-emerald-400 hover:bg-emerald-50/30 transition-colors">
          <FileSpreadsheet className="h-8 w-8 text-emerald-600 mb-2" />
          <span className="text-sm font-semibold text-slate-700">
            {fileName || 'Choose LotusInventoryEid26_xlsm.xlsx'}
          </span>
          <span className="text-xs text-slate-500 mt-0.5">.xlsx or .xlsm workbook</span>
          <input type="file" accept=".xlsx,.xlsm" onChange={handleFile} className="hidden" />
        </label>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Optional Cut-off Date</label>
          <input
            type="date"
            value={cutOffDate}
            onChange={(e) => setCutOffDate(e.target.value)}
            className="rounded-xl border border-slate-300 bg-slate-50/50 px-3 py-2 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
          />
        </div>

        <div className="flex flex-wrap gap-3 pt-1">
          <button
            type="button"
            disabled={!fileBase64 || running}
            onClick={() => run(true)}
            className="rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-4 py-2.5 text-sm font-semibold text-slate-700 disabled:opacity-50 cursor-pointer"
          >
            Compare Only (Safe)
          </button>
          <button
            type="button"
            disabled={!fileBase64 || running}
            onClick={() => run(false)}
            className="rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white px-5 py-2.5 text-sm font-semibold shadow-sm disabled:opacity-50 cursor-pointer"
          >
            {running ? 'Processing...' : 'Run Import'}
          </button>
        </div>
      </div>

      {error && <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-700 font-medium">{error}</div>}
      {report && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 space-y-3">
          <h2 className="font-bold text-slate-900">Reconciliation Report</h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="rounded-xl bg-slate-50 p-3"><div className="text-slate-500">Entries Imported</div><div className="font-mono text-lg font-bold">{report.importedCounts?.entries ?? 0}</div></div>
            <div className="rounded-xl bg-slate-50 p-3"><div className="text-slate-500">Unreadable Rows</div><div className="font-mono text-lg font-bold text-amber-600">{report.unreadableRows?.length ?? 0}</div></div>
            <div className="rounded-xl bg-slate-50 p-3"><div className="text-slate-500">Stock Diffs</div><div className="font-mono text-lg font-bold text-rose-600">{report.stockDifferences?.length ?? 0}</div></div>
            <div className="rounded-xl bg-slate-50 p-3"><div className="text-slate-500">Due Diffs</div><div className="font-mono text-lg font-bold text-rose-600">{report.dueDifferences?.length ?? 0}</div></div>
          </div>
          <pre className="text-xs font-mono text-slate-600 bg-slate-50 rounded-xl p-3 overflow-x-auto">
            {JSON.stringify(report, null, 2)}
          </pre>
        </div>
      )}
    </div>
  );
}
