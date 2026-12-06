"use client";

import { useEffect, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { ShieldCheck, ShieldAlert, Loader2, FileCheck2 } from "lucide-react";

interface VerifyResponse {
  valid: boolean;
  reason?: string;
  orderNumber: string;
  patientInitials?: string;
  clinicName?: string;
  approvedBy?: string | null;
  approvedAt?: string | null;
  reportVersion?: number;
  testCount?: number;
  signatureCode?: string;
}

export default function PublicVerifyPage() {
  const params = useParams<{ orderNumber: string }>();
  const searchParams = useSearchParams();
  const orderNumber = params?.orderNumber ?? "";
  const sig = searchParams.get("sig") ?? "";

  const [data, setData] = useState<VerifyResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!orderNumber) return;
    const baseUrl =
      process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") ||
      "/api/v1";
    const qs = sig ? `?sig=${encodeURIComponent(sig)}` : "";
    fetch(`${baseUrl}/portal/verify/${encodeURIComponent(orderNumber)}${qs}`)
      .then((res) => res.json())
      .then((json) => setData(json))
      .catch(() =>
        setData({
          valid: false,
          reason: "Gagal menghubungi server verifikasi.",
          orderNumber,
        })
      )
      .finally(() => setLoading(false));
  }, [orderNumber, sig]);

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border bg-white p-6 shadow-lg space-y-5">
        <div className="flex items-center gap-2 border-b pb-4">
          <FileCheck2 className="h-6 w-6 text-primary" />
          <div>
            <h1 className="text-base font-bold text-slate-900">
              Verifikasi Keaslian Hasil Lab
            </h1>
            <p className="text-xs text-slate-500">eLIS Digital Verification</p>
          </div>
        </div>

        {loading ? (
          <div className="flex flex-col items-center justify-center py-10 text-slate-500 gap-2">
            <Loader2 className="h-8 w-8 animate-spin" />
            <span className="text-sm">Memeriksa tanda tangan digital...</span>
          </div>
        ) : data?.valid ? (
          <div className="space-y-4">
            <div className="flex items-center gap-3 rounded-xl border border-green-200 bg-green-50 p-4 text-green-800">
              <ShieldCheck className="h-8 w-8 shrink-0 text-green-600" />
              <div>
                <div className="font-bold text-sm">HASIL LAB ASLI & TERVERIFIKASI</div>
                <div className="text-xs">
                  Dokumen tercatat resmi dan telah divalidasi oleh penanggung jawab lab.
                </div>
              </div>
            </div>

            <dl className="divide-y text-sm">
              <div className="flex justify-between py-2">
                <dt className="text-slate-500">No. Order</dt>
                <dd className="font-semibold text-slate-900">{data.orderNumber}</dd>
              </div>
              <div className="flex justify-between py-2">
                <dt className="text-slate-500">Inisial Pasien</dt>
                <dd className="font-semibold text-slate-900">{data.patientInitials}</dd>
              </div>
              <div className="flex justify-between py-2">
                <dt className="text-slate-500">Faskes / Lab</dt>
                <dd className="font-medium text-slate-900">{data.clinicName}</dd>
              </div>
              <div className="flex justify-between py-2">
                <dt className="text-slate-500">Validator</dt>
                <dd className="font-medium text-slate-900">{data.approvedBy || "-"}</dd>
              </div>
              <div className="flex justify-between py-2">
                <dt className="text-slate-500">Waktu Validasi</dt>
                <dd className="font-medium text-slate-900">
                  {data.approvedAt
                    ? new Date(data.approvedAt).toLocaleString("id-ID")
                    : "-"}
                </dd>
              </div>
              <div className="flex justify-between py-2">
                <dt className="text-slate-500">Jumlah Parameter / Versi</dt>
                <dd className="font-medium text-slate-900">
                  {data.testCount ?? 0} item (v{data.reportVersion ?? 1})
                </dd>
              </div>
              <div className="flex justify-between py-2">
                <dt className="text-slate-500">Kode Signature</dt>
                <dd className="font-mono text-xs text-slate-700">{data.signatureCode}</dd>
              </div>
            </dl>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">
              <ShieldAlert className="h-8 w-8 shrink-0 text-red-600" />
              <div>
                <div className="font-bold text-sm">TIDAK TERVERIFIKASI</div>
                <div className="text-xs">
                  {data?.reason || "Dokumen tidak ditemukan atau tanda tangan tidak valid."}
                </div>
              </div>
            </div>
            <div className="text-xs text-slate-500">
              No. Order diperiksa: <span className="font-mono">{orderNumber}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
