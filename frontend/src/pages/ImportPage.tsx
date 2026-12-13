import React, { useState } from 'react';
import { apiRequest, ApiError } from '../api/client';

export function ImportPage() {
  const [fileBase64, setFileBase64] = useState('');
  const [cutOffDate, setCutOffDate] = useState('');
  const [report, setReport] = useState<any>(null);
  const [error, setError] = useState('');
  const [running, setRunning] = useState(false);

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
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
    <div className="space-y-4">
      <h1 className="text-xl font-bold text-slate-900">Excel Import & Reconciliation</h1>
      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4 max-w-xl">
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Select LotusInventoryEid26_xlsm.xlsx
          </label>
          <input type="file" accept=".xlsx,.xlsm" onChange={handleFile} className="text-sm" />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Optional Cut-off Date
          </label>
          <input type="date" value={cutOffDate} onChange={(e) => setCutOffDate(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
        </div>
        <div className="flex gap-3">
          <button
            type="button"
            disabled={!fileBase64 || running}
            onClick={() => run(true)}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 disabled:opacity-50"
          >
            Compare Only (No Changes)
          </button>
          <button
            type="button"
            disabled={!fileBase64 || running}
            onClick={() => run(false)}
            className="rounded-lg bg-emerald-600 text-white px-4 py-2 text-sm font-medium disabled:opacity-50"
          >
            Run Import
          </button>
        </div>
      </div>

      {error && <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-2 text-sm text-red-700">{error}</div>}
      {report && (
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <h2 className="font-semibold text-slate-900 mb-2">Reconciliation Report</h2>
          <pre className="text-xs font-mono text-slate-700 whitespace-pre-wrap">
            {JSON.stringify(report, null, 2)}
          </pre>
        </div>
      )}
    </div>
  );
}
