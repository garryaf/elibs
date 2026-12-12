"use client";

import { usePathname } from "next/navigation";
import { Breadcrumb as BreadcrumbTrail, type BreadcrumbItem } from "@/components/breadcrumb";

// Map path segments to Indonesian labels
const SEGMENT_LABELS: Record<string, string> = {
  dashboard: "Dashboard",
  patients: "Pasien",
  orders: "Order",
  laboratory: "Laboratorium",
  doctor: "Validasi Dokter",
  reports: "Laporan",
  settings: "Pengaturan",
  "audit-trail": "Audit Trail",
  administration: "Administrasi",
  users: "Kelola User",
  system: "Sistem",
  "master-data": "Master Data",
  regions: "Wilayah",
  registration: "Registrasi",
  notifications: "Notifikasi",
  "reference-values": "Nilai Rujukan",
  new: "Baru",
  analyzer: "Impor Hasil Alat",
  appearance: "Tampilan",
  approval: "Validasi Dokter",
  approvals: "Persetujuan",
  audit: "Audit",
  "batch-invoices": "Invoice Batch",
  billing: "Billing",
  "critical-values": "Nilai Kritis",
  discount: "Diskon",
  edit: "Ubah",
  general: "Umum",
  history: "Riwayat & Cetak",
  insurance: "Asuransi",
  "lab-dashboard": "Dashboard Lab",
  "mcu-batch": "MCU Massal",
  "mcu-summary": "Rekap MCU Perusahaan",
  partner: "Portal Partner B2B",
  "price-lists": "Daftar Harga",
  qc: "QC",
  queue: "Antrian",
  reagents: "Inventori Reagen",
  reconciliation: "Rekonsiliasi Kasir",
  refunds: "Refund",
  report: "Laporan Hasil",
  results: "Hasil",
  roles: "Matriks Role & Akses",
  satusehat: "SATUSEHAT FHIR",
  smtp: "SMTP",
  specimens: "Spesimen",
  verification: "Verifikasi",
  visits: "Kunjungan",
  whatsapp: "WhatsApp",
  // Master data entity slugs (app/dashboard/master-data/[entity])
  satuan: "Satuan",
  "jenis-sampel": "Jenis Sampel",
  "kategori-pemeriksaan": "Kategori Pemeriksaan",
  "pemeriksaan-lab": "Pemeriksaan Lab",
  panel: "Panel",
  dokter: "Dokter",
  klinik: "Klinik",
  asuransi: "Asuransi",
  alat: "Alat",
  reagen: "Reagen",
  metode: "Metode Pemeriksaan",
  tarif: "Tarif",
};

function segmentLabel(segment: string): string {
  const label = SEGMENT_LABELS[segment];
  if (label) return label;
  // Long unlabeled segments with a digit are generated ids (UUIDs etc.)
  return segment.length > 16 && /\d/.test(segment) ? `${segment.slice(0, 8)}…` : segment;
}

export function Breadcrumb() {
  const pathname = usePathname();
  const segments = pathname.split("/").filter(Boolean);

  // Don't show breadcrumb on root dashboard
  if (segments.length <= 1) return null;

  const items: BreadcrumbItem[] = segments.map((segment, index) => ({
    label: segmentLabel(segment),
    href: index < segments.length - 1 ? "/" + segments.slice(0, index + 1).join("/") : undefined,
  }));

  return <BreadcrumbTrail items={items} />;
}
