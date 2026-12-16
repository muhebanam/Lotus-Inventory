import React from 'react';
import { Printer, X } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { formatDate, formatDateTime, formatTaka } from '../utils/format';
import { amountInWords } from '../utils/amountInWords';

interface A4InvoiceModalProps {
  invoice: any;
  onClose: () => void;
}

export function A4InvoiceModal({ invoice, onClose }: A4InvoiceModalProps) {
  const { lang } = useLanguage();
  const isBn = lang === 'bn';

  const lines = invoice.lines ?? [];
  const payments = invoice.payments ?? [];
  const subtotal = lines.reduce(
    (s: number, l: any) => s + (Number(l.quantity) || 0) * (Number(l.unitPrice) || 0),
    0
  );
  const totalDiscount = lines.reduce((s: number, l: any) => s + (Number(l.discountAmount) || 0), 0);
  const grandTotal = Number(invoice.totalAmount) || 0;
  const paidAmount = Number(invoice.paidAmount) || 0;
  const dueBalance = Math.max(0, grandTotal - paidAmount);

  const statusKey = dueBalance <= 0 ? 'PAID' : paidAmount > 0 ? 'PARTIAL' : 'DUE';
  const statusLabel =
    statusKey === 'PAID'
      ? isBn
        ? 'পরিশোধিত'
        : 'PAID'
      : statusKey === 'PARTIAL'
        ? isBn
          ? 'আংশিক পরিশোধিত'
          : 'PARTIAL'
        : isBn
          ? 'বকেয়া'
          : 'DUE';

  const statusColor =
    statusKey === 'PAID'
      ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
      : statusKey === 'PARTIAL'
        ? 'bg-amber-50 text-amber-800 border-amber-300'
        : 'bg-rose-50 text-rose-800 border-rose-300';

  const uniqueWarehouses = [...new Set(lines.map((l: any) => l.warehouseName).filter(Boolean))].join(', ');
  const paymentSummary =
    payments.length > 0
      ? payments.map((p: any) => `${p.modeName}${p.reference ? ` (${p.reference})` : ''}`).join(', ')
      : isBn
        ? 'নগদ / উল্লেখ নেই'
        : 'Not recorded';

  const companyName =
    isBn && invoice.settings?.nameBn
      ? invoice.settings.nameBn
      : invoice.settings?.name || 'Lotus Powder Coat';
  const companyAddress =
    isBn && invoice.settings?.addressBn
      ? invoice.settings.addressBn
      : invoice.settings?.address || '';

  return (
    <div className="a4-print-overlay fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs overflow-y-auto p-4 sm:p-8 flex flex-col items-center">
      {/* Floating Print / Close Toolbar */}
      <div className="no-print sticky top-0 z-10 w-full max-w-[210mm] mb-4 flex items-center justify-between rounded-2xl bg-slate-950/90 text-white px-5 py-3 shadow-xl backdrop-blur-md">
        <div className="text-sm font-semibold">
          {isBn ? 'A4 ইনভয়েস প্রিভিউ' : 'A4 Invoice Preview'} —{' '}
          <span className="font-mono text-emerald-400">{invoice.invoiceNo}</span>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold px-4 py-2 text-xs shadow-sm transition-colors cursor-pointer"
          >
            <Printer className="h-4 w-4" />
            <span>{isBn ? 'প্রিন্ট / PDF সেভ করুন' : 'Print / Save PDF'}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 rounded-xl bg-white/10 hover:bg-white/20 text-white font-semibold px-3.5 py-2 text-xs transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
            <span>{isBn ? 'বন্ধ করুন' : 'Close'}</span>
          </button>
        </div>
      </div>

      {/* Realistic A4 Paper Sheet (210mm x 297mm) */}
      <article className="a4-invoice-root w-full max-w-[210mm] min-h-[297mm] bg-white text-slate-900 shadow-2xl rounded-sm border border-slate-200 p-[12mm] sm:p-[14mm] flex flex-col justify-between">
        <div className="space-y-6">
          {/* ZONE 1: Header Zone (2-Column) */}
          <header className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-slate-800 pb-4">
            <div className="flex items-start gap-3 max-w-[60%]">
              {invoice.settings?.logoDataUrl ? (
                <img
                  src={invoice.settings.logoDataUrl}
                  alt={companyName}
                  className="max-h-12 w-auto object-contain"
                />
              ) : (
                <div className="h-12 w-12 rounded-lg border-2 border-emerald-700 bg-emerald-50 text-emerald-800 font-extrabold text-xl flex items-center justify-center shrink-0">
                  L
                </div>
              )}
              <div>
                <h1 className="text-[19pt] font-extrabold tracking-tight leading-tight text-slate-900">
                  {companyName}
                </h1>
                {companyAddress && (
                  <p className="text-[9.5pt] text-slate-600 leading-snug mt-0.5">{companyAddress}</p>
                )}
                {invoice.settings?.phones && (
                  <p className="text-[9pt] text-slate-600 font-mono mt-0.5">
                    {isBn ? 'ফোন:' : 'Phone:'} {invoice.settings.phones}
                  </p>
                )}
              </div>
            </div>

            <div className="text-right space-y-1.5">
              <div className="text-[15pt] font-extrabold uppercase tracking-wider text-slate-900 leading-none">
                {isBn ? 'বিক্রয় চালান' : 'SALES INVOICE'}
              </div>
              <div className="text-[10pt] font-mono font-bold text-emerald-800">
                {isBn ? 'নং:' : 'No:'} {invoice.invoiceNo}
              </div>
              <div className="text-[9.5pt] font-mono text-slate-600">
                {isBn ? 'তারিখ:' : 'Date:'} {formatDate(invoice.entryDate)}
              </div>
              <div>
                <span
                  className={`inline-block rounded-full border px-2.5 py-0.5 text-[8.5pt] font-bold uppercase tracking-wide ${statusColor}`}
                >
                  {statusLabel}
                </span>
              </div>
            </div>
          </header>

          {/* ZONE 2: Party Details Zone (2-Column Box) */}
          <section className="grid grid-cols-2 gap-4 rounded-lg border border-slate-200 bg-slate-50/60 p-3.5 text-[9.5pt] leading-snug">
            <div className="space-y-1">
              <div className="text-[8.5pt] font-bold uppercase tracking-wider text-slate-500">
                {isBn ? 'ক্রেতার তথ্য (Bill To)' : 'Bill To'}
              </div>
              <div className="font-bold text-[10.5pt] text-slate-900">
                {invoice.customer?.name ?? '—'}
              </div>
              {invoice.customer?.code && (
                <div className="text-[9pt] text-slate-600 font-mono">
                  {isBn ? 'কাস্টমার কোড:' : 'Customer ID:'} #{invoice.customer.code}
                </div>
              )}
              {invoice.customer?.mobile1 && (
                <div className="text-[9pt] text-slate-600 font-mono">
                  {isBn ? 'মোবাইল:' : 'Phone:'} {invoice.customer.mobile1}
                </div>
              )}
              {invoice.customer?.address && (
                <div className="text-[9pt] text-slate-600">{invoice.customer.address}</div>
              )}
            </div>

            <div className="space-y-1 border-l border-slate-200 pl-4">
              <div className="text-[8.5pt] font-bold uppercase tracking-wider text-slate-500">
                {isBn ? 'চালান ও পেমেন্ট তথ্য' : 'Delivery & Payment Details'}
              </div>
              <div className="flex justify-between gap-2 text-[9pt]">
                <span className="text-slate-500">{isBn ? 'গুদাম:' : 'Warehouse:'}</span>
                <span className="font-semibold text-slate-800 text-right">{uniqueWarehouses || '—'}</span>
              </div>
              <div className="flex justify-between gap-2 text-[9pt]">
                <span className="text-slate-500">{isBn ? 'সেলসম্যান:' : 'Salesman:'}</span>
                <span className="font-semibold text-slate-800 text-right">{invoice.salesmanName || '—'}</span>
              </div>
              <div className="flex justify-between gap-2 text-[9pt]">
                <span className="text-slate-500">{isBn ? 'পেমেন্ট মাধ্যম:' : 'Payment Mode:'}</span>
                <span className="font-semibold text-slate-800 text-right">{paymentSummary}</span>
              </div>
            </div>
          </section>

          {/* ZONE 3: Line Items Table (Fixed Columns, Ink-Efficient) */}
          <section>
            <table
              className="w-full border-collapse text-[9.5pt]"
              style={{ tableLayout: 'fixed' }}
            >
              <colgroup>
                <col style={{ width: '6%' }} />
                <col style={{ width: '44%' }} />
                <col style={{ width: '14%' }} />
                <col style={{ width: '16%' }} />
                <col style={{ width: '20%' }} />
              </colgroup>
              <thead>
                <tr className="bg-slate-100 border-y border-slate-300 text-[8.5pt] font-bold uppercase text-slate-700">
                  <th className="py-2 px-2 text-center">#</th>
                  <th className="py-2 px-2 text-left">
                    {isBn ? 'পণ্যের বিবরণ' : 'Item Description'}
                  </th>
                  <th className="py-2 px-2 text-right">{isBn ? 'পরিমাণ' : 'Qty'}</th>
                  <th className="py-2 px-2 text-right">{isBn ? 'একক দর' : 'Unit Price'}</th>
                  <th className="py-2 px-2 text-right">{isBn ? 'মোট টাকা' : 'Total'}</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((l: any, index: number) => (
                  <tr key={l.id ?? index} className="border-b border-slate-200">
                    <td className="py-2 px-2 text-center font-mono text-slate-500">{index + 1}</td>
                    <td className="py-2 px-2 break-words">
                      <div className="font-semibold text-slate-900">{l.itemName}</div>
                      {l.warehouseName && (
                        <div className="text-[8pt] text-slate-500">{l.warehouseName}</div>
                      )}
                    </td>
                    <td className="py-2 px-2 text-right font-mono">
                      {l.quantity} {l.unit}
                    </td>
                    <td className="py-2 px-2 text-right font-mono">{formatTaka(l.unitPrice)}</td>
                    <td className="py-2 px-2 text-right font-mono font-semibold text-slate-900">
                      {formatTaka(l.lineTotal)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          {/* ZONE 4: Summary & Amount-in-Words (55% / 40% Split) */}
          <section className="summary-section flex flex-wrap justify-between gap-6 pt-2">
            <div className="w-full sm:w-[55%] space-y-3 text-[9pt]">
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                <div className="text-[8pt] font-bold uppercase tracking-wider text-slate-500">
                  {isBn ? 'কথায় (Amount in Words)' : 'Amount in Words'}
                </div>
                <div className="mt-0.5 font-semibold text-slate-900">
                  {amountInWords(grandTotal, lang)}
                </div>
              </div>

              {(invoice.settings?.bankDetails || invoice.settings?.bkashDetails) && (
                <div className="text-[8.5pt] text-slate-600 space-y-0.5">
                  <div className="font-bold text-slate-700">
                    {isBn ? 'ব্যাংক / বিকাশ তথ্য:' : 'Bank / bKash Payment Details:'}
                  </div>
                  {invoice.settings?.bankDetails && <div>{invoice.settings.bankDetails}</div>}
                  {invoice.settings?.bkashDetails && <div>{invoice.settings.bkashDetails}</div>}
                </div>
              )}

              {invoice.note && (
                <div className="text-[8.5pt] text-slate-600">
                  <span className="font-bold text-slate-700">{isBn ? 'নোট:' : 'Note:'}</span>{' '}
                  {invoice.note}
                </div>
              )}
            </div>

            <div className="w-full sm:w-[40%] space-y-1.5 text-[9.5pt]">
              <div className="flex justify-between">
                <span className="text-slate-600">{isBn ? 'মোট (Subtotal)' : 'Subtotal'}</span>
                <span className="font-mono font-medium">{formatTaka(subtotal)}</span>
              </div>
              {totalDiscount > 0 && (
                <div className="flex justify-between">
                  <span className="text-slate-600">{isBn ? 'ছাড় (Discount)' : 'Discount'}</span>
                  <span className="font-mono text-rose-700">-{formatTaka(totalDiscount)}</span>
                </div>
              )}
              <div className="flex justify-between border-y-2 border-slate-800 py-1.5 text-[12pt] font-extrabold text-slate-900">
                <span>{isBn ? 'সর্বমোট' : 'Grand Total'}</span>
                <span className="font-mono">{formatTaka(grandTotal)}</span>
              </div>
              <div className="flex justify-between pt-1">
                <span className="text-slate-600">{isBn ? 'জমা (Paid)' : 'Paid Amount'}</span>
                <span className="font-mono font-semibold text-emerald-800">
                  {formatTaka(paidAmount)}
                </span>
              </div>
              <div
                className={`flex justify-between pt-1 text-[10.5pt] font-bold ${
                  dueBalance > 0 ? 'text-rose-700' : 'text-emerald-800'
                }`}
              >
                <span>{isBn ? 'বকেয়া (Due Balance)' : 'Due Balance'}</span>
                <span className="font-mono">{formatTaka(dueBalance)}</span>
              </div>
            </div>
          </section>
        </div>

        {/* ZONE 5 & 6: Signature & Seal Zone + Footer Zone */}
        <div className="mt-12 space-y-6">
          <section className="signature-section grid grid-cols-3 gap-6 pt-10 text-center text-[8.5pt] text-slate-700">
            <div className="border-t border-slate-400 pt-1.5 font-semibold">
              {isBn ? 'ক্রেতার স্বাক্ষর' : 'Customer Signature'}
            </div>
            <div className="border-t border-slate-400 pt-1.5 font-semibold">
              {isBn ? 'প্রস্তুতকারক' : 'Prepared By'}
            </div>
            <div className="border-t border-slate-400 pt-1.5 font-semibold">
              {isBn ? 'অনুমোদিত স্বাক্ষর ও সিল' : 'Authorized Signatory'}
            </div>
          </section>

          <footer className="border-t border-slate-200 pt-2.5 flex flex-wrap items-center justify-between gap-2 text-[8pt] text-slate-500">
            <span>
              {isBn
                ? 'লোটাস পাউডার কোট-এর সাথে ব্যবসার জন্য ধন্যবাদ।'
                : 'Thank you for your business with Lotus Powder Coat.'}
            </span>
            <span className="font-mono">
              {isBn ? 'প্রিন্ট সময়:' : 'Printed:'} {formatDateTime(new Date())}
            </span>
          </footer>
        </div>
      </article>
    </div>
  );
}
