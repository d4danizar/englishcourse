"use client";

import { useState, useEffect } from "react";
import { Lead, LeadStatus } from "@prisma/client";
import { updateLeadStatus, deleteLead, createLead, updateLeadInfo } from "./actions";
import { Plus, Trash2, Phone, MessageSquare, Filter, Pencil, Search } from "lucide-react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { format } from "date-fns";
import { id as idLocale } from "date-fns/locale";
import { LeadInvoiceActions } from "./LeadInvoiceActions";

type LeadWithInvoices = Lead & {
  existingStudents?: { id: string; name: string; loginId: string }[];
  invoices: {
    id: string;
    invoiceNumber: string;
    userId?: string | null;
    programName: string;
    programType?: string | null;
    durationOption?: string | null;
    manualDiscount?: number;
    amountDue: number;
    totalAmount?: number;
    paidAmount?: number;
    status: string;
    paymentProof: string | null;
    paymentMethod?: string | null;
    studentData?: any;
    cashflows?: { id: string }[];
    user?: {
      id: string;
      name: string;
      loginId: string;
    } | null;
  }[];
};

const STATUS_FILTERS = [
  { id: "ALL", label: "Semua Lead" },
  { id: "WAITING_CONFIRMATION", label: "🚨 Butuh Verifikasi" },
  { id: "NEW", label: "Baru" },
  { id: "FOLLOW_UP", label: "Follow Up" },
  { id: "NEGOTIATION", label: "Negosiasi" },
  { id: "CLOSED_WON", label: "Berhasil (Won)" },
  { id: "CLOSED_LOST", label: "Gagal (Lost)" },
];

export function CRMTable({ 
  initialLeads, 
  currentFilter, 
  currentPage, 
  totalPages 
}: { 
  initialLeads: LeadWithInvoices[], 
  currentFilter: string,
  currentPage: number,
  totalPages: number
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const [searchTerm, setSearchTerm] = useState(searchParams.get("q") || "");

  useEffect(() => {
    const currentQ = searchParams.get("q") || "";
    // Only push if the typed searchTerm differs from what's already in the URL
    if (searchTerm === currentQ) return;

    const delayDebounceFn = setTimeout(() => {
      const params = new URLSearchParams(searchParams.toString());
      if (searchTerm) {
        params.set("q", searchTerm);
      } else {
        params.delete("q");
      }
      params.delete("page"); // Reset to page 1 on new search
      router.push(`${pathname}?${params.toString()}`);
    }, 500);

    return () => clearTimeout(delayDebounceFn);
  }, [searchTerm, pathname, router, searchParams]);

  // Use initialLeads directly since filtering is now done on the server
  const filteredLeads = initialLeads;

  // Form State
  const [name, setName] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [notes, setNotes] = useState("");

  // Edit Modal State
  const [editModalLead, setEditModalLead] = useState<{ id: string, name: string, notes: string } | null>(null);
  const [isEditPending, setIsEditPending] = useState(false);

  const handleStatusChange = async (leadId: string, newStatus: string) => {
    const res = await updateLeadStatus(leadId, newStatus as LeadStatus);
    if (!res.success) {
      alert("Gagal memperbarui status");
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Hapus lead ini secara permanen?")) return;
    await deleteLead(id);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsPending(true);
    const res = await createLead({ name, whatsapp, notes });
    if (res.success) {
      setIsModalOpen(false);
      setName("");
      setWhatsapp("");
      setNotes("");
      router.refresh();
    } else {
      alert("Gagal menambahkan lead");
    }
    setIsPending(false);
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editModalLead) return;
    setIsEditPending(true);
    const res = await updateLeadInfo(editModalLead.id, { name: editModalLead.name, notes: editModalLead.notes });
    if (res.success) {
      setEditModalLead(null);
      router.refresh();
    } else {
      alert("Gagal memperbarui info lead");
    }
    setIsEditPending(false);
  };

  const handleFilterClick = (statusFilter: string) => {
    const params = new URLSearchParams(searchParams.toString());
    // Reset to page 1 when changing filters
    params.delete("page");
    
    if (statusFilter === "ALL") {
      params.delete("status");
    } else {
      params.set("status", statusFilter);
    }
    
    router.push(`${pathname}?${params.toString()}`);
  };

  const handlePageChange = (newPage: number) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("page", newPage.toString());
    router.push(`${pathname}?${params.toString()}`);
  };

  return (
    <div className="flex flex-col h-full bg-white rounded-2xl shadow-sm border border-slate-200">
      {/* Header */}
      <div className="p-6 border-b border-slate-200 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">Daftar Prospek (Leads)</h1>
          <p className="text-slate-500 text-sm mt-1">Kelola data calon siswa dari semua kanal.</p>
        </div>
        <button
          onClick={() => setIsModalOpen(true)}
          className="bg-indigo-600 hover:bg-indigo-700 text-white px-5 py-2.5 rounded-xl font-medium shadow-sm transition-colors flex items-center gap-2"
        >
          <Plus className="w-5 h-5" />
          Tambah Lead
        </button>
      </div>

      {/* Search Bar */}
      <div className="px-6 py-4 border-b border-slate-100 flex items-center bg-slate-50/30">
        <div className="relative w-full max-w-md">
          <Search className="w-5 h-5 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Cari Nomor HP atau Nama..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 bg-white border border-slate-200 shadow-sm rounded-xl text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-shadow text-slate-700 font-medium"
          />
        </div>
      </div>

      {/* Filter Bar */}
      <div className="p-4 border-b border-slate-100 bg-slate-50/50 flex flex-nowrap overflow-x-auto gap-2 items-center">
        <Filter className="w-4 h-4 text-slate-400 mx-2 shrink-0" />
        {STATUS_FILTERS.map((s) => (
          <button
            key={s.id}
            onClick={() => handleFilterClick(s.id)}
            className={`shrink-0 px-4 py-1.5 rounded-full text-sm font-medium transition-colors ${
              currentFilter === s.id
                ? "bg-slate-800 text-white shadow-sm"
                : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-100"
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>

      {/* Data Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm text-slate-600">
          <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
            <tr>
              <th className="py-4 px-6 whitespace-nowrap">Tanggal Masuk</th>
              <th className="py-4 px-6 whitespace-nowrap">Nama Prospek</th>
              <th className="py-4 px-6 whitespace-nowrap">WhatsApp</th>
              <th className="py-4 px-6 max-w-xs">Catatan</th>
              <th className="py-4 px-6 whitespace-nowrap">Status</th>
              <th className="py-4 px-6 whitespace-nowrap">Invoice</th>
              <th className="py-4 px-6 text-right whitespace-nowrap">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredLeads.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-12 text-center text-slate-400 font-medium">
                  Tidak ada data lead ditemukan.
                </td>
              </tr>
            ) : (
              filteredLeads.map((lead) => (
                <tr key={lead.id} className="hover:bg-slate-50/50 transition-colors">
                  <td className="py-4 px-6 whitespace-nowrap">
                    {format(new Date(lead.createdAt), "dd MMM yyyy, HH:mm", { locale: idLocale })}
                  </td>
                  <td className="py-4 px-6 font-medium text-slate-800 max-w-[200px] sm:max-w-[300px] truncate" title={lead.name}>
                    <div className="flex items-center gap-2">
                      <span className="truncate">{lead.name}</span>
                      {lead.invoices?.some(inv => inv.status === "WAITING_CONFIRMATION") && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-red-100 text-red-700 whitespace-nowrap border border-red-200">
                          Butuh Verifikasi
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-4 px-6 font-medium whitespace-nowrap">
                    <a
                      href={`https://wa.me/${lead.whatsapp.replace(/\D/g, "")}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-emerald-600 hover:text-emerald-700 hover:underline flex items-center gap-1.5 w-max"
                    >
                      <Phone className="w-3.5 h-3.5" />
                      {lead.whatsapp}
                    </a>
                  </td>
                  <td className="py-4 px-6 max-w-xs truncate" title={lead.notes || ""}>
                    <div className="flex items-center gap-1.5">
                      <MessageSquare className="w-3.5 h-3.5 min-w-[14px] text-slate-400" />
                      <span>{lead.notes || "-"}</span>
                    </div>
                  </td>
                  <td className="py-4 px-6 whitespace-nowrap">
                    <select
                      value={lead.status}
                      onChange={(e) => handleStatusChange(lead.id, e.target.value)}
                      className={`text-xs font-bold py-1.5 px-3 rounded-full outline-none cursor-pointer border-r-8 appearance-none border-transparent ${
                        lead.status === "NEW" ? "bg-blue-100 text-blue-700" :
                        lead.status === "FOLLOW_UP" ? "bg-amber-100 text-amber-700" :
                        lead.status === "NEGOTIATION" ? "bg-purple-100 text-purple-700" :
                        lead.status === "CLOSED_WON" ? "bg-emerald-100 text-emerald-700" :
                        "bg-red-100 text-red-700"
                      }`}
                    >
                      <option value="NEW">Baru</option>
                      <option value="FOLLOW_UP">Follow Up</option>
                      <option value="NEGOTIATION">Negosiasi</option>
                      <option value="CLOSED_WON">Berhasil (Won)</option>
                      <option value="CLOSED_LOST">Gagal (Lost)</option>
                    </select>
                  </td>
                  <td className="py-4 px-6">
                    <LeadInvoiceActions
                      lead={{
                        id: lead.id,
                        name: lead.name,
                        status: lead.status,
                        existingStudents: lead.existingStudents || [],
                        invoices: lead.invoices,
                      }}
                    />
                  </td>
                  <td className="py-4 px-6 text-right whitespace-nowrap">
                    <button
                      onClick={() => setEditModalLead({ id: lead.id, name: lead.name, notes: lead.notes || "" })}
                      className="p-2 text-slate-400 hover:bg-slate-100 hover:text-indigo-600 rounded-lg transition-colors inline-block"
                      title="Edit Lead"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleDelete(lead.id)}
                      className="p-2 text-slate-400 hover:bg-red-50 hover:text-red-600 rounded-lg transition-colors inline-block ml-1"
                      title="Hapus Lead"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Controls */}
      {totalPages > 1 && (
        <div className="p-4 border-t border-slate-200 flex items-center justify-between bg-slate-50/50 rounded-b-2xl">
          <p className="text-sm text-slate-500 font-medium">
            Halaman <span className="font-bold text-slate-700">{currentPage}</span> dari <span className="font-bold text-slate-700">{totalPages}</span>
          </p>
          <div className="flex gap-2">
            <button
              onClick={() => handlePageChange(currentPage - 1)}
              disabled={currentPage === 1}
              className="px-4 py-2 border border-slate-200 rounded-lg text-sm font-medium text-slate-600 bg-white hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors shadow-sm"
            >
              Sebelumnya
            </button>
            <button
              onClick={() => handlePageChange(currentPage + 1)}
              disabled={currentPage === totalPages}
              className="px-4 py-2 border border-slate-200 rounded-lg text-sm font-medium text-slate-600 bg-white hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors shadow-sm"
            >
              Selanjutnya
            </button>
          </div>
        </div>
      )}

      {/* Modal Tambah Lead */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md p-6 shadow-2xl">
            <h2 className="text-xl font-bold text-slate-800 mb-6">Tambah Prospek Baru</h2>
            <form onSubmit={handleCreateSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1">Nama Lengkap</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-4 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none transition-all"
                  placeholder="Misal: Budi Santoso"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1">Nomor WhatsApp</label>
                <input
                  type="text"
                  required
                  value={whatsapp}
                  onChange={(e) => setWhatsapp(e.target.value)}
                  className="w-full px-4 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none transition-all"
                  placeholder="Misal: 081234567890"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1">Catatan Awal (Opsional)</label>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-4 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none transition-all min-h-[100px]"
                  placeholder="Ceritakan minat awal calon siswa..."
                />
              </div>
              <div className="flex gap-3 pt-4">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="flex-1 px-4 py-2.5 bg-slate-100 text-slate-700 font-bold rounded-xl hover:bg-slate-200 transition-colors"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="flex-1 px-4 py-2.5 bg-indigo-600 text-white font-bold rounded-xl hover:bg-indigo-700 transition-colors disabled:opacity-50"
                >
                  {isPending ? "Menyimpan..." : "Simpan Lead"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Edit Lead */}
      {editModalLead && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md p-6 shadow-2xl">
            <h2 className="text-xl font-bold text-slate-800 mb-6">Edit Info Lead</h2>
            <form onSubmit={handleEditSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1">Nama Lengkap / Kontak</label>
                <input
                  type="text"
                  required
                  value={editModalLead.name}
                  onChange={(e) => setEditModalLead({...editModalLead, name: e.target.value})}
                  className="w-full px-4 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none transition-all"
                  placeholder="Misal: Budi Santoso"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1">Catatan Lead</label>
                <textarea
                  value={editModalLead.notes}
                  onChange={(e) => setEditModalLead({...editModalLead, notes: e.target.value})}
                  className="w-full px-4 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none transition-all min-h-[120px]"
                  placeholder="Tambahkan progress percakapan / minat..."
                />
              </div>
              <div className="flex gap-3 pt-4">
                <button
                  type="button"
                  onClick={() => setEditModalLead(null)}
                  className="flex-1 px-4 py-2.5 bg-slate-100 text-slate-700 font-bold rounded-xl hover:bg-slate-200 transition-colors"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isEditPending}
                  className="flex-1 px-4 py-2.5 bg-indigo-600 text-white font-bold rounded-xl hover:bg-indigo-700 transition-colors disabled:opacity-50"
                >
                  {isEditPending ? "Menyimpan..." : "Simpan Perubahan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
