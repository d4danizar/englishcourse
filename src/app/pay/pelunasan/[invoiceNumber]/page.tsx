import { prisma } from "../../../../lib/prisma";
import { PelunasanForm } from "./PelunasanForm";
import { BankTransferInfo } from "../../BankTransferInfo";

export default async function PelunasanPage({
  params,
}: {
  params: Promise<{ invoiceNumber: string }>;
}) {
  const { invoiceNumber } = await params;

  const invoice = await prisma.invoice.findUnique({
    where: { invoiceNumber },
    include: { lead: true },
  });

  if (!invoice) {
    return (
      <main className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-2xl shadow-lg border border-slate-200 p-8 text-center">
          <h1 className="text-2xl font-bold text-slate-800 mb-2">
            Invoice Tidak Ditemukan
          </h1>
        </div>
      </main>
    );
  }

  // Cek apakah invoice ini bisa dilunasi (harus berstatus DP_PAID)
  // Atau jika sedang proses verifikasi pelunasan
  if (invoice.status === "WAITING_CONFIRMATION") {
    return (
      <main className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-2xl shadow-lg border border-amber-200 p-8 text-center">
          <div className="text-6xl mb-4">⏳</div>
          <h1 className="text-2xl font-bold text-amber-700 mb-2">
            Sedang Diverifikasi
          </h1>
          <p className="text-slate-600">
            Bukti pelunasan Anda sedang kami proses. Terima kasih!
          </p>
        </div>
      </main>
    );
  }

  if (invoice.status === "PAID") {
    return (
      <main className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-2xl shadow-lg border border-emerald-200 p-8 text-center">
          <div className="text-6xl mb-4">✅</div>
          <h1 className="text-2xl font-bold text-emerald-700 mb-2">
            Tagihan Lunas
          </h1>
          <p className="text-slate-600">
            Semua tagihan untuk program ini sudah dilunasi.
          </p>
        </div>
      </main>
    );
  }

  if (invoice.status !== "DP_PAID") {
    return (
      <main className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-2xl shadow-lg border border-red-200 p-8 text-center">
          <div className="text-6xl mb-4">❌</div>
          <h1 className="text-2xl font-bold text-red-700 mb-2">
            Status Tidak Valid
          </h1>
          <p className="text-slate-600">
            Halaman ini hanya untuk pelunasan tagihan DP.
          </p>
        </div>
      </main>
    );
  }

  // Hitung sisa tagihan
  const totalAmount = invoice.totalAmount || 0;
  const paidAmount = invoice.paidAmount || 0;
  const manualDiscount = invoice.manualDiscount || 0;
  const grossPrice = totalAmount + manualDiscount;
  const remainingDue = Math.max(0, totalAmount - paidAmount);

  const formatIDR = (val: number) =>
    new Intl.NumberFormat("id-ID", {
      style: "currency",
      currency: "IDR",
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(val);

  const amountFormatted = formatIDR(remainingDue);

  return (
    <main className="min-h-screen bg-gradient-to-br from-indigo-50 via-white to-slate-50 py-10 px-4">
      <div className="max-w-md mx-auto flex flex-col gap-6">
        <div className="text-center">
          <p className="text-sm font-semibold text-indigo-600 tracking-widest uppercase mb-1">
            Kampung Inggris
          </p>
          <h1 className="text-3xl font-bold text-slate-900">Pelunasan Tagihan</h1>
          <p className="text-slate-500 mt-1 text-sm">
            Silakan lunasi sisa tagihan program Anda.
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 text-center">
          <span className="text-xs font-bold text-slate-400 uppercase tracking-widest block mb-2">
            Sisa Pelunasan
          </span>
          <div className="text-4xl font-black text-indigo-700 mb-2">
            {amountFormatted}
          </div>
          <div className="text-sm text-slate-500 font-medium">
            Program: {invoice.programName}
          </div>
          <div className="text-xs font-mono text-slate-400 mt-1">
            {invoice.invoiceNumber}
          </div>

          <div className="mt-5 pt-4 border-t border-slate-100 text-left text-xs flex flex-col gap-2">
            <div className="flex justify-between text-slate-600">
              <span>Harga Program</span>
              <span className="font-semibold text-slate-800">{formatIDR(grossPrice)}</span>
            </div>
            {manualDiscount > 0 && (
              <div className="flex justify-between text-emerald-700">
                <span>Potongan Harga</span>
                <span className="font-semibold">- {formatIDR(manualDiscount)}</span>
              </div>
            )}
            <div className="flex justify-between text-slate-700 font-semibold pt-1 border-t border-slate-100">
              <span>Total Tagihan</span>
              <span>{formatIDR(totalAmount)}</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Pembayaran DP</span>
              <span className="font-semibold text-slate-800">- {formatIDR(paidAmount)}</span>
            </div>
            <div className="flex justify-between text-indigo-700 font-bold pt-1 border-t border-slate-100 text-sm">
              <span>Sisa Pelunasan</span>
              <span>{amountFormatted}</span>
            </div>
          </div>

          <div className="mt-6 text-left">
            <BankTransferInfo showRegistrationFeeNote={false} />
          </div>
        </div>

        <PelunasanForm invoiceId={invoice.id} />
      </div>
    </main>
  );
}
