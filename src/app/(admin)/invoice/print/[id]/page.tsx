import { prisma } from "../../../../../lib/prisma";
import { notFound } from "next/navigation";
import Image from "next/image";
import { COMPANY_INFO } from "@/lib/constants/branding";
import { SignatureImage } from "./SignatureImage";
import { StampImage } from "./StampImage";

export const metadata = {
  title: "Cetak Kuitansi",
};

export default async function PrintInvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const invoice = await prisma.invoice.findUnique({
    where: { id },
    include: {
      lead: { include: { assignee: true } },
      user: { select: { name: true, loginId: true, phoneNumber: true } },
      cashflows: { include: { recordedBy: true } }
    }
  });

  if (!invoice) return notFound();

  const studentDisplayName =
    (invoice.studentData as any)?.name ||
    invoice.user?.name ||
    invoice.lead?.name ||
    "Siswa";
  const studentDisplayPhone =
    (invoice.studentData as any)?.whatsapp ||
    invoice.user?.phoneNumber ||
    invoice.lead?.whatsapp ||
    "-";

  const isDP = invoice.status === "DP_PAID";
  const dpCashflow = invoice.cashflows?.find((c: any) => c.category === "DP");
  const dpPaidAmount = dpCashflow ? dpCashflow.amount : 0;
  const isPelunasan = invoice.status === "PAID" && dpPaidAmount > 0;
  const manualDiscount = invoice.manualDiscount || 0;
  const grossPrice = invoice.totalAmount + manualDiscount;

  const title = isDP ? "KUITANSI DOWN PAYMENT (DP)" : "KUITANSI LUNAS";
  const stampText = isDP ? "DP LUNAS" : "LUNAS";
  const stampColor = isDP
    ? "text-orange-500 border-orange-500"
    : "text-emerald-500 border-emerald-500";

  const getSignatureUrl = (csName?: string | null, branchName?: string | null) => {
    if (!csName || !branchName) return null;

    // Assuming we only use the first name for the file, strictly lowercased
    const firstName = csName.split(' ')[0];

    // Map DB Enum to the exact image codes
    const cleanBranch = (branchName || '').toUpperCase().trim();
    let branchCode = 'KTS'; // Default fallback

    // Aggressive matching for the second branch (Serengan)
    if (
      cleanBranch.includes('CABANG_2') ||
      cleanBranch.includes('CABANG2') ||
      cleanBranch === 'CABANG 2' ||
      cleanBranch === '2' ||
      cleanBranch.includes('SRE') ||
      cleanBranch.includes('SERENGAN')
    ) {
      branchCode = 'SRE';
    } else if (
      cleanBranch.includes('KARTASURA') ||
      cleanBranch.includes('KTS') ||
      cleanBranch.includes('CABANG_1') ||
      cleanBranch === '1'
    ) {
      branchCode = 'KTS';
    }

    return `/signatures/ttd-${firstName}-${branchCode}.png`;
  };

  const getStampUrl = (branchName?: string | null) => {
    if (!branchName) return null;
    const cleanBranch = (branchName || '').toUpperCase().trim();

    let branchCode = 'KTS'; // Default

    // Aggressive matching for the second branch (Serengan)
    if (
      cleanBranch.includes('CABANG_2') ||
      cleanBranch.includes('CABANG2') ||
      cleanBranch === 'CABANG 2' ||
      cleanBranch === '2' ||
      cleanBranch.includes('SRE') ||
      cleanBranch.includes('SERENGAN')
    ) {
      branchCode = 'SRE';
    } else if (
      cleanBranch.includes('KARTASURA') ||
      cleanBranch.includes('KTS') ||
      cleanBranch.includes('CABANG_1') ||
      cleanBranch === '1'
    ) {
      branchCode = 'KTS';
    }

    return `/stamps/stempel-${branchCode}.png`;
  };

  // CS is usually the one who processed the payment (recorded the cashflow)
  // Fallback to lead assignee if no cashflow exists yet
  const csName = invoice.cashflows?.[0]?.recordedBy?.name || invoice.lead?.assignee?.name || null;
  const branchName = invoice.branch || invoice.lead?.branch || "KARTASURA";

  console.log("🔴 DB BRANCH VALUE:", invoice.branch, "| LEAD BRANCH:", invoice.lead?.branch, "| FINAL BRANCH:", branchName);

  const signatureUrl = getSignatureUrl(csName, branchName);
  const stampUrl = getStampUrl(branchName);

  let paymentMethodText = "TRANSFER";
  if (invoice.paymentMethod === "CASH" || invoice.paymentMethod === "CASH_ON_SITE") {
    paymentMethodText = "CASH";
  } else if ((invoice.studentData as any)?.paymentChannel === "CASH") {
    paymentMethodText = "CASH";
  }

  return (
    <div id="printable-invoice" className="p-8 w-full max-w-none mx-auto bg-white text-slate-800 font-sans relative print:p-8 print:m-0">
      <style>{`
        @media print {
          @page { size: landscape; margin: 0; }
          body { 
            print-color-adjust: exact; 
            -webkit-print-color-adjust: exact; 
          }
          body * { visibility: hidden; }
          #printable-invoice, #printable-invoice * { visibility: visible; }
          #printable-invoice { position: absolute; left: 0; top: 0; width: 100%; border-bottom: none; }
        }
      `}</style>

      <div className="absolute top-12 right-12 z-10 pointer-events-none opacity-80 print:right-8">
        <div className={`border-4 rounded-xl border-solid px-6 py-2 text-3xl font-black tracking-widest transform -rotate-12 ${stampColor}`}>
          {stampText}
        </div>
      </div>

      <div className="flex justify-between items-start border-b-2 border-slate-900 pb-4 mb-6 w-full">
        <div className="flex items-center gap-4">
          <Image
            src={COMPANY_INFO.logoSmallUrl}
            alt="Logo"
            width={80}
            height={80}
            className="object-contain"
            unoptimized
            priority
          />
          <div>
            <h1 className="text-xl font-black text-slate-900 tracking-tight leading-none mb-1.5">{COMPANY_INFO.name}</h1>
            <p className="text-xs text-slate-500 leading-tight mb-0.5">{COMPANY_INFO.address}</p>
            <p className="text-xs text-slate-500 leading-tight">Telp: {COMPANY_INFO.phone} • {COMPANY_INFO.website}</p>
          </div>
        </div>
        <div className="text-right">
          <h2 className="text-lg font-bold tracking-tight text-slate-800 leading-none">{title}</h2>
          <p className="text-xs font-semibold text-slate-500 mt-2">
            No: <span className="font-mono text-slate-700">{invoice.invoiceNumber}</span>
          </p>
        </div>
      </div>

      <div className="flex gap-12 mb-4">
        <div className="flex-1">
          <h3 className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Diterima Dari</h3>
          <p className="font-bold text-sm text-slate-800 leading-none mb-1">{studentDisplayName}</p>
          <p className="text-xs text-slate-600 leading-none">{studentDisplayPhone}</p>
        </div>
        <div className="flex-1">
          <h3 className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Tanggal Bayar</h3>
          <p className="font-semibold text-sm text-slate-800 leading-none">
            {new Date(invoice.updatedAt).toLocaleDateString("id-ID", {
              year: 'numeric', month: 'short', day: 'numeric'
            })}
          </p>
        </div>
        <div className="flex-1">
          <h3 className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Metode Bayar</h3>
          <p className="font-semibold text-sm text-slate-800 leading-none uppercase">
            {paymentMethodText}
          </p>
        </div>
      </div>

      <table className="w-full text-left border-collapse mb-4">
        <thead>
          <tr className="border-y-2 border-slate-200 bg-slate-50/50">
            <th className="py-2 px-3 font-bold text-xs text-slate-600 uppercase tracking-wider">Keterangan</th>
            <th className="py-2 px-3 font-bold text-xs text-slate-600 uppercase tracking-wider text-right">Jumlah</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          <tr>
            <td className="py-4 px-3 text-sm font-medium text-slate-800">
              {invoice.programName}
              {(invoice.studentData as any)?.tshirtSize && (
                <div className="text-xs text-slate-500 mt-1">
                  Ukuran Kaos (Merchandise): <span className="font-bold text-slate-700 uppercase">{(invoice.studentData as any).tshirtSize}</span>
                </div>
              )}
            </td>
            <td className="py-4 px-3 text-sm font-bold text-right text-slate-800">
              Rp {grossPrice.toLocaleString("id-ID")}
            </td>
          </tr>
          {manualDiscount > 0 && (
            <tr>
              <td className="py-2.5 px-3 text-xs font-semibold text-emerald-700">
                Potongan Harga
              </td>
              <td className="py-2.5 px-3 text-xs font-bold text-right text-emerald-700">
                - Rp {manualDiscount.toLocaleString("id-ID")}
              </td>
            </tr>
          )}
        </tbody>
      </table>

      <div className="flex justify-end pt-2 border-t-2 border-slate-200">
        <div className="w-1/2">
          <div className="flex justify-between mb-1.5 text-slate-600 text-xs">
            <span className="font-semibold">Harga Program:</span>
            <span className="font-bold">Rp {grossPrice.toLocaleString("id-ID")}</span>
          </div>

          {manualDiscount > 0 && (
            <div className="flex justify-between mb-1.5 text-emerald-700 text-xs">
              <span className="font-semibold">Potongan Harga:</span>
              <span className="font-bold">- Rp {manualDiscount.toLocaleString("id-ID")}</span>
            </div>
          )}

          <div className="flex justify-between mb-2 pb-1.5 border-b border-slate-200 text-slate-700 text-xs">
            <span className="font-semibold">Total Tagihan:</span>
            <span className="font-bold">Rp {invoice.totalAmount.toLocaleString("id-ID")}</span>
          </div>

          {/* Breakdown if this is Pelunasan with prior DP */}
          {isPelunasan && (
            <>
              <div className="flex justify-between mb-2 pb-2 border-b border-slate-200 text-red-600 text-xs">
                <span className="font-semibold">Pembayaran DP:</span>
                <span className="font-bold">- Rp {dpPaidAmount.toLocaleString("id-ID")}</span>
              </div>
              <div className="flex justify-between mb-2 items-center pt-1">
                <span className="font-bold text-slate-900 text-sm">Sisa Pelunasan (Lunas):</span>
                <span className="font-black text-slate-900 text-lg">
                  Rp {(invoice.totalAmount - dpPaidAmount).toLocaleString("id-ID")}
                </span>
              </div>
            </>
          )}

          {!isPelunasan && (
            <div className="flex justify-between mb-2 items-center">
              <span className="font-bold text-slate-900 text-sm">
                {isDP ? "Pembayaran DP:" : "Total Dibayar:"}
              </span>
              <span className="font-black text-slate-900 text-lg">Rp {invoice.paidAmount.toLocaleString("id-ID")}</span>
            </div>
          )}

          {isDP && (
            <div className="flex justify-between mt-2 pt-2 border-t border-slate-200 text-orange-600 items-center bg-orange-50 p-2 rounded-lg">
              <span className="font-bold text-xs">Sisa Pelunasan:</span>
              <span className="font-black text-sm">Rp {(invoice.totalAmount - invoice.paidAmount).toLocaleString("id-ID")}</span>
            </div>
          )}
        </div>
      </div>

      <div className="mt-8 pt-4 border-t border-slate-200 flex justify-between items-end">
        <div className="text-[10px] text-slate-500 leading-tight max-w-[60%]">
          <p className="font-semibold text-slate-700 mb-1">Catatan:</p>
          <p>- Kuitansi valid oleh sistem tanpa tanda tangan basah.</p>
          <p>- Uang yang sudah masuk tidak dapat ditarik kembali dengan alasan apapun.</p>

        </div>
        <div className="relative text-center w-56">

          {stampUrl && (
            <StampImage src={stampUrl} alt="Stempel Cabang" />
          )}

          <div className="relative z-10">
            <p className="text-xs text-slate-500 mb-2">Penerima,</p>
            {signatureUrl ? (
              <SignatureImage src={signatureUrl} alt={`Ttd ${csName}`} />
            ) : (
              <div className="h-16 w-full"></div> // Empty space if no image
            )}

            <p className="font-bold text-slate-800 border-b border-slate-800 pb-1 px-4 inline-block text-xs mt-1 bg-white/50">
              {csName || "Customer Service"}
            </p>
            <p className="text-[10px] text-slate-500 mt-1 font-medium">
              CS
            </p>
          </div>
        </div>
      </div>

      {/* Garis Potong Khusus Print */}
      <div className="hidden print:block border-t-2 border-dashed border-slate-300 mt-12 pt-4 text-center text-[10px] text-slate-400 pb-4">
        ✂️ —————————————————— Potong di sini —————————————————— ✂️
      </div>

      {/* Auto print script */}
      <script dangerouslySetInnerHTML={{ __html: 'window.onload = function() { setTimeout(function() { document.title = "' + invoice.invoiceNumber + '"; window.print(); document.title = "Invoice"; }, 500); }; window.onafterprint = function() { window.history.back(); }' }} />
    </div>
  );
}
