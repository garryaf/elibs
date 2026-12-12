"use client";

import { useState, useCallback, useEffect } from "react";
import { Loader2, ArrowLeft, AlertTriangle } from "lucide-react";
import { apiClient, parseApiErrors } from "@/lib/api";
import { SearchableDropdown, type DropdownOption } from "@/components/visits/SearchableDropdown";
import { PatientAvatar } from "@/components/patients/PatientAvatar";
import { DiscardChangesDialog } from "@/components/ui/DiscardChangesDialog";
import type { PatientOption } from "@/types/visit";

type PaymentMethod = "CASH" | "BPJS" | "INSURANCE" | "TRANSFER" | "EDC" | "INSURANCE_CASH_FALLBACK" | "CORPORATE_DEFERRED";

interface InsuranceEnrollment {
  id: string;
  insuranceId: string;
  insuranceName: string;
  memberNumber?: string;
}

interface FormErrors {
  paymentMethod?: string;
  bpjsNumber?: string;
  insurance?: string;
  general?: string;
}

interface VisitCreationStepProps {
  patient: PatientOption;
  onVisitCreated: (visit: { id: string; visitNumber: string }) => void;
  onBack: () => void;
}

export function VisitCreationStep({
  patient,
  onVisitCreated,
  onBack,
}: VisitCreationStepProps) {
  // Form state
  const [selectedDoctor, setSelectedDoctor] = useState<DropdownOption | null>(null);
  const [selectedClinic, setSelectedClinic] = useState<DropdownOption | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | "">("");
  const [bpjsNumber, setBpjsNumber] = useState("");
  const [selectedInsurance, setSelectedInsurance] = useState<DropdownOption | null>(null);

  // FUNC-REG-02: Referral fields
  const [referringDoctorName, setReferringDoctorName] = useState("");
  const [referralLetterNo, setReferralLetterNo] = useState("");
  const [encounterReason, setEncounterReason] = useState("");
  const [chiefComplaint, setChiefComplaint] = useState("");

  // Insurance enrollment state
  const [insuranceEnrollments, setInsuranceEnrollments] = useState<InsuranceEnrollment[]>([]);
  const [enrollmentLoading, setEnrollmentLoading] = useState(false);
  const [enrollmentChecked, setEnrollmentChecked] = useState(false);

  // UI state
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<FormErrors>({});
  const [generalError, setGeneralError] = useState<string | null>(null);

  // FUNC-REG-03: Always load insurance enrollments on mount (for badge display)
  useEffect(() => {
    let cancelled = false;
    setEnrollmentLoading(true);

    (async () => {
      try {
        const res = await apiClient.get(`/api/v1/patients/${patient.id}/insurances`);
        if (cancelled) return;
        const raw = res as unknown;
        let enrollments: InsuranceEnrollment[] = [];

        // Extract data from various response shapes
        const envelope = (raw && typeof raw === "object" && "data" in (raw as object))
          ? ((raw as Record<string, unknown>).data as unknown)
          : raw;
        const arr = Array.isArray(envelope) ? envelope : 
          (envelope && typeof envelope === "object" && "data" in (envelope as object))
            ? ((envelope as Record<string, unknown>).data as unknown[])
            : [];

        if (Array.isArray(arr)) {
          enrollments = (arr as Record<string, unknown>[]).map((e) => ({
            id: (e.id as string) || "",
            insuranceId: (e.insuranceId as string) || "",
            insuranceName: (e.insurance as Record<string, unknown>)?.name as string || (e.insuranceName as string) || "",
            memberNumber: (e.memberNumber as string) || undefined,
          }));
        }

        if (!cancelled) {
          setInsuranceEnrollments(enrollments);
          setEnrollmentChecked(true);
        }
      } catch {
        if (!cancelled) {
          setInsuranceEnrollments([]);
          setEnrollmentChecked(true);
        }
      } finally {
        if (!cancelled) setEnrollmentLoading(false);
      }
    })();

    return () => { cancelled = true; };
  }, [patient.id]);

  // Determine if insurance is available
  const hasInsuranceEnrollment = insuranceEnrollments.length > 0;

  // Check if form has any data entered
  const hasFormData = (): boolean => {
    return (
      paymentMethod !== "" ||
      bpjsNumber !== "" ||
      selectedInsurance !== null ||
      selectedDoctor !== null ||
      selectedClinic !== null ||
      referringDoctorName !== "" ||
      referralLetterNo !== "" ||
      encounterReason !== "" ||
      chiefComplaint !== ""
    );
  };

  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);

  // Handle back with unsaved data confirmation
  const handleBack = () => {
    if (hasFormData()) {
      setShowDiscardConfirm(true);
      return;
    }
    onBack();
  };

  // Fetch functions for dropdowns
  const fetchDoctors = useCallback(async (search: string): Promise<DropdownOption[]> => {
    try {
      const res = await apiClient.getDoctors({ search, limit: 20 });
      const envelope = (res?.data ?? res) as unknown;
      let raw: unknown[] = [];
      if (Array.isArray(envelope)) {
        raw = envelope;
      } else if (envelope && typeof envelope === "object" && "data" in envelope) {
        const inner = (envelope as { data: unknown }).data;
        raw = Array.isArray(inner) ? inner : [];
      }
      return (raw as Record<string, unknown>[]).map((d) => ({
        id: d.id as string,
        name: d.name as string,
        subtitle: (d.specialization as string) || undefined,
      }));
    } catch {
      return [];
    }
  }, []);

  const fetchClinics = useCallback(async (search: string): Promise<DropdownOption[]> => {
    try {
      const res = await apiClient.getClinics({ search, limit: 20 });
      const envelope = (res?.data ?? res) as unknown;
      let raw: unknown[] = [];
      if (Array.isArray(envelope)) {
        raw = envelope;
      } else if (envelope && typeof envelope === "object" && "data" in envelope) {
        const inner = (envelope as { data: unknown }).data;
        raw = Array.isArray(inner) ? inner : [];
      }
      return (raw as Record<string, unknown>[]).map((c) => ({
        id: c.id as string,
        name: c.name as string,
        subtitle: (c.address as string) || undefined,
      }));
    } catch {
      return [];
    }
  }, []);

  const fetchInsurances = useCallback(async (search: string): Promise<DropdownOption[]> => {
    try {
      const res = await apiClient.getInsurances({ search, limit: 20 });
      const envelope = (res?.data ?? res) as unknown;
      let raw: unknown[] = [];
      if (Array.isArray(envelope)) {
        raw = envelope;
      } else if (envelope && typeof envelope === "object" && "data" in envelope) {
        const inner = (envelope as { data: unknown }).data;
        raw = Array.isArray(inner) ? inner : [];
      }
      return (raw as Record<string, unknown>[]).map((i) => ({
        id: i.id as string,
        name: i.name as string,
        subtitle: (i.code as string) || undefined,
      }));
    } catch {
      return [];
    }
  }, []);

  // Validation
  const validate = (): boolean => {
    const newErrors: FormErrors = {};

    if (!paymentMethod) {
      newErrors.paymentMethod = "Pilih metode pembayaran";
    }

    if (paymentMethod === "BPJS") {
      if (!bpjsNumber) {
        newErrors.bpjsNumber = "Nomor BPJS wajib diisi";
      } else if (!/^\d{13}$/.test(bpjsNumber)) {
        newErrors.bpjsNumber = "Nomor BPJS harus terdiri dari 13 digit angka";
      }
    }

    if (paymentMethod === "INSURANCE") {
      if (!selectedInsurance) {
        newErrors.insurance = "Pilih penyedia asuransi";
      }
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const isFormValid = (() => {
    if (!paymentMethod) return false;
    if (paymentMethod === "BPJS" && (!bpjsNumber || !/^\d{13}$/.test(bpjsNumber))) return false;
    if (paymentMethod === "INSURANCE" && !selectedInsurance) return false;
    return true;
  })();

  // Form submission
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!validate()) return;

    setSubmitting(true);
    setErrors({});
    setGeneralError(null);

    try {
      const payload: Record<string, unknown> = {
        patientId: patient.id,
        paymentMethod: paymentMethod,
      };

      if (selectedDoctor) {
        payload.doctorId = selectedDoctor.id;
      }
      if (selectedClinic) {
        payload.clinicId = selectedClinic.id;
      }
      if (paymentMethod === "BPJS") {
        payload.bpjsNumber = bpjsNumber;
      }
      if (paymentMethod === "INSURANCE" && selectedInsurance) {
        payload.insuranceId = selectedInsurance.id;
      }

      // FUNC-REG-02: Include referral fields if provided
      if (referringDoctorName.trim()) payload.referringDoctorName = referringDoctorName.trim();
      if (referralLetterNo.trim()) payload.referralLetterNo = referralLetterNo.trim();
      if (encounterReason.trim()) payload.encounterReason = encounterReason.trim();
      if (chiefComplaint.trim()) payload.chiefComplaint = chiefComplaint.trim();

      const res = await apiClient.createVisit(payload);
      const data = (res?.data ?? res) as Record<string, unknown>;
      // Handle both envelope styles
      const visitData = (data?.data ?? data) as Record<string, unknown>;

      onVisitCreated({
        id: visitData.id as string,
        visitNumber: visitData.visitNumber as string,
      });
    } catch (err: unknown) {
      const parsed = parseApiErrors(err);
      const apiError = err as { errorCode?: string };

      // Handle specific known error codes with user-friendly messages
      if (apiError.errorCode === "ERR_DUPLICATE_ACTIVE_VISIT") {
        setGeneralError(
          "Pasien ini sudah memiliki kunjungan aktif hari ini. Gunakan kunjungan yang sudah ada atau batalkan terlebih dahulu."
        );
      } else if (apiError.errorCode === "ERR_NO_DEFAULT_INSURANCE") {
        setGeneralError(
          "Pasien tidak memiliki asuransi aktif terdaftar. Daftarkan asuransi pasien terlebih dahulu."
        );
      } else if (Object.keys(parsed.fields).length > 0) {
        const fieldErrors: FormErrors = {};
        for (const [field, msg] of Object.entries(parsed.fields)) {
          if (field === "bpjsNumber") {
            fieldErrors.bpjsNumber = msg;
          } else if (field === "insuranceId") {
            fieldErrors.insurance = msg;
          } else {
            fieldErrors.paymentMethod = msg; // fallback
          }
        }
        setErrors(fieldErrors);
      } else {
        setGeneralError(parsed.global || "Terjadi kesalahan saat mendaftarkan kunjungan. Silakan coba lagi.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  // Format date of birth in Indonesian locale
  const formattedDob = patient.dateOfBirth
    ? new Date(patient.dateOfBirth).toLocaleDateString("id-ID", {
        day: "2-digit",
        month: "long",
        year: "numeric",
      })
    : "-";

  const genderLabel = patient.gender === "MALE" ? "Laki-laki" : "Perempuan";

  return (
    <div className="space-y-6">
      {/* General Error Notification */}
      {generalError && (
        <div className="flex items-center justify-between rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-800 dark:bg-red-900/20 dark:text-red-300">
          <span>{generalError}</span>
          <button
            type="button"
            onClick={() => setGeneralError(null)}
            className="relative touch-target ml-3 rounded p-1 text-red-500 transition-colors hover:bg-red-100 hover:text-red-700 dark:hover:bg-red-800/30"
            aria-label="Tutup notifikasi"
          >
            ×
          </button>
        </div>
      )}

      {/* Patient Info Header */}
      <div className="rounded-2xl border border-border bg-card p-6 shadow-sm">
        <h2 className="mb-4 text-base font-semibold text-slate-900 dark:text-white">
          Data Pasien
        </h2>
        <div className="flex items-center gap-4">
          <PatientAvatar name={patient.name} gender={patient.gender} size="lg" className="h-12 w-12 text-lg" />
          <div className="min-w-0 flex-1">
            <p className="text-lg font-semibold text-slate-900 dark:text-white">
              {patient.name}
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-500 dark:text-slate-400">
              <span className="font-mono text-brand">{patient.mrn}</span>
              <span>{formattedDob}</span>
              <span>{genderLabel}</span>
              {/* FUNC-REG-03: Insurance enrollment badge */}
              {enrollmentChecked && (
                insuranceEnrollments.length > 0 ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-green-100 px-2 py-0.5 text-xs font-medium text-green-700 dark:bg-green-900/30 dark:text-green-300">
                    ✓ Asuransi: {insuranceEnrollments.map((e) => e.insuranceName).join(", ")}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                    Tidak ada asuransi terdaftar
                  </span>
                )
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Visit Creation Form */}
      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Doctor and Clinic */}
        <div className="rounded-2xl border border-border bg-card p-6 shadow-sm">
          <h2 className="mb-4 text-base font-semibold text-slate-900 dark:text-white">
            Detail Kunjungan
          </h2>
          <div className="space-y-4">
            <SearchableDropdown
              label="Dokter"
              placeholder="Pilih dokter (opsional)"
              value={selectedDoctor}
              onChange={setSelectedDoctor}
              fetchOptions={fetchDoctors}
            />
            <SearchableDropdown
              label="Klinik / Poli"
              placeholder="Pilih klinik (opsional)"
              value={selectedClinic}
              onChange={setSelectedClinic}
              fetchOptions={fetchClinics}
            />
          </div>
        </div>

        {/* FUNC-REG-02: Data Rujukan */}
        <div className="rounded-2xl border border-border bg-card p-6 shadow-sm">
          <h2 className="mb-4 text-base font-semibold text-slate-900 dark:text-white">
            Data Rujukan
            <span className="ml-2 text-xs font-normal text-slate-400">(opsional)</span>
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="visit-referring-doctor" className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
                Nama Dokter Perujuk
              </label>
              <input
                id="visit-referring-doctor"
                type="text"
                maxLength={100}
                placeholder="dr. Nama Dokter"
                value={referringDoctorName}
                onChange={(e) => setReferringDoctorName(e.target.value)}
                className="h-10 w-full rounded-xl border border-border bg-card px-3.5 text-sm outline-none transition-colors placeholder:text-slate-400 focus:border-brand focus:ring-2 focus:ring-brand/20 dark:text-slate-100"
              />
            </div>
            <div>
              <label htmlFor="visit-referral-no" className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
                No. Surat Rujukan
              </label>
              <input
                id="visit-referral-no"
                type="text"
                maxLength={50}
                placeholder="Nomor surat rujukan"
                value={referralLetterNo}
                onChange={(e) => setReferralLetterNo(e.target.value)}
                className="h-10 w-full rounded-xl border border-border bg-card px-3.5 text-sm outline-none transition-colors placeholder:text-slate-400 focus:border-brand focus:ring-2 focus:ring-brand/20 dark:text-slate-100"
              />
            </div>
            <div>
              <label htmlFor="visit-encounter-reason" className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
                Alasan Kunjungan
              </label>
              <input
                id="visit-encounter-reason"
                type="text"
                placeholder="Misal: Cek darah rutin, MCU"
                value={encounterReason}
                onChange={(e) => setEncounterReason(e.target.value)}
                className="h-10 w-full rounded-xl border border-border bg-card px-3.5 text-sm outline-none transition-colors placeholder:text-slate-400 focus:border-brand focus:ring-2 focus:ring-brand/20 dark:text-slate-100"
              />
            </div>
            <div>
              <label htmlFor="visit-chief-complaint" className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
                Keluhan Utama
              </label>
              <input
                id="visit-chief-complaint"
                type="text"
                placeholder="Keluhan pasien (opsional)"
                value={chiefComplaint}
                onChange={(e) => setChiefComplaint(e.target.value)}
                className="h-10 w-full rounded-xl border border-border bg-card px-3.5 text-sm outline-none transition-colors placeholder:text-slate-400 focus:border-brand focus:ring-2 focus:ring-brand/20 dark:text-slate-100"
              />
            </div>
          </div>
        </div>

        {/* Payment Method */}
        <div className="rounded-2xl border border-border bg-card p-6 shadow-sm">
          <h2 id="visit-paymentMethod-title" className="mb-4 text-base font-semibold text-slate-900 dark:text-white">
            Metode Pembayaran <span className="text-red-500">*</span>
          </h2>

          <div className="space-y-4">
            {/* Payment options — button-style grid */}
            <div
              className="grid grid-cols-3 gap-3 sm:grid-cols-4"
              role="group"
              aria-labelledby="visit-paymentMethod-title"
              aria-describedby={errors.paymentMethod ? "visit-paymentMethod-error" : undefined}
            >
              {(
                [
                  { value: "CASH", label: "Tunai (Cash)" },
                  { value: "TRANSFER", label: "Transfer" },
                  { value: "EDC", label: "EDC (Kartu)" },
                  { value: "BPJS", label: "BPJS" },
                  { value: "INSURANCE", label: "Asuransi" },
                  { value: "INSURANCE_CASH_FALLBACK", label: "Asuransi (Fallback)" },
                  { value: "CORPORATE_DEFERRED", label: "Korporat (Tertunda)" },
                ] as const
              ).map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => {
                    setPaymentMethod(option.value);
                    setErrors((prev) => ({
                      ...prev,
                      paymentMethod: undefined,
                      bpjsNumber: undefined,
                      insurance: undefined,
                    }));
                  }}
                  className={`rounded-xl border px-4 py-3 text-sm font-medium transition-colors ${
                    paymentMethod === option.value
                      ? "border-brand bg-brand/5 text-brand ring-2 ring-brand/20"
                      : "border-border text-slate-600 hover:border-slate-300 hover:bg-slate-50 dark:text-slate-400 dark:hover:border-slate-600"
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
            {errors.paymentMethod && (
              <p id="visit-paymentMethod-error" className="text-xs text-red-500">{errors.paymentMethod}</p>
            )}

            {/* BPJS Number (conditional) */}
            {paymentMethod === "BPJS" && (
              <div className="space-y-3">
                {/* Enrollment check warning */}
                {enrollmentLoading && (
                  <div className="flex items-center gap-2 rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-500 dark:bg-slate-800/50 dark:text-slate-400">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Memeriksa data BPJS pasien...
                  </div>
                )}
                {enrollmentChecked && !hasInsuranceEnrollment && (
                  <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 dark:border-amber-800 dark:bg-amber-900/20">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-500" />
                    <div>
                      <p className="text-sm font-medium text-amber-800 dark:text-amber-300">
                        Pasien belum memiliki data BPJS terdaftar
                      </p>
                      <p className="mt-1 text-xs text-amber-600 dark:text-amber-400">
                        Daftarkan data asuransi BPJS pasien terlebih dahulu di menu Pasien → Detail → Asuransi, atau gunakan metode pembayaran lain.
                      </p>
                    </div>
                  </div>
                )}
                {enrollmentChecked && hasInsuranceEnrollment && (
                  <div className="rounded-xl border border-green-200 bg-green-50 px-4 py-2.5 text-sm text-green-700 dark:border-green-800 dark:bg-green-900/20 dark:text-green-300">
                    ✓ Pasien terdaftar BPJS — {insuranceEnrollments[0]?.insuranceName}
                  </div>
                )}
                <div className="space-y-1.5">
                  <label htmlFor="visit-bpjsNumber" className="text-sm font-medium text-slate-700 dark:text-slate-300">
                    Nomor BPJS <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="visit-bpjsNumber"
                    type="text"
                    aria-invalid={!!errors.bpjsNumber}
                    aria-describedby={errors.bpjsNumber ? "visit-bpjsNumber-error" : undefined}
                    value={bpjsNumber}
                    onChange={(e) => {
                      const val = e.target.value.replace(/\D/g, "").slice(0, 13);
                      setBpjsNumber(val);
                      if (errors.bpjsNumber) {
                        setErrors((prev) => ({ ...prev, bpjsNumber: undefined }));
                      }
                    }}
                    placeholder="Masukkan 13 digit nomor BPJS"
                    maxLength={13}
                    className={`h-11 w-full rounded-xl border px-3.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-brand/40 transition-colors ${
                      errors.bpjsNumber
                        ? "border-red-300 bg-red-50 focus:border-red-500 focus:ring-2 focus:ring-red-200 dark:border-red-700 dark:bg-red-900/10"
                        : "border-border bg-card focus:border-brand focus:ring-2 focus:ring-brand/20"
                    } text-slate-900 placeholder:text-slate-400 dark:text-slate-100`}
                  />
                  <div className="flex items-center justify-between">
                    {errors.bpjsNumber ? (
                      <p id="visit-bpjsNumber-error" className="text-xs text-red-500">{errors.bpjsNumber}</p>
                    ) : (
                      <p className="text-xs text-slate-400">Contoh: 0001234567890</p>
                    )}
                    <span className="text-xs text-slate-400">{bpjsNumber.length}/13</span>
                  </div>
                </div>
              </div>
            )}

            {/* Insurance Selection (conditional) */}
            {paymentMethod === "INSURANCE" && (
              <div className="space-y-3">
                {/* Enrollment check warning */}
                {enrollmentLoading && (
                  <div className="flex items-center gap-2 rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-500 dark:bg-slate-800/50 dark:text-slate-400">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Memeriksa data asuransi pasien...
                  </div>
                )}
                {enrollmentChecked && !hasInsuranceEnrollment && (
                  <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 dark:border-amber-800 dark:bg-amber-900/20">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-500" />
                    <div>
                      <p className="text-sm font-medium text-amber-800 dark:text-amber-300">
                        Pasien belum memiliki data asuransi terdaftar
                      </p>
                      <p className="mt-1 text-xs text-amber-600 dark:text-amber-400">
                        Daftarkan data asuransi pasien terlebih dahulu di menu Pasien → Detail → Asuransi, atau gunakan metode pembayaran lain.
                      </p>
                    </div>
                  </div>
                )}
                {enrollmentChecked && hasInsuranceEnrollment && (
                  <div className="rounded-xl border border-green-200 bg-green-50 px-4 py-2.5 text-sm text-green-700 dark:border-green-800 dark:bg-green-900/20 dark:text-green-300">
                    ✓ Pasien memiliki {insuranceEnrollments.length} asuransi aktif
                  </div>
                )}
                <SearchableDropdown
                  label="Penyedia Asuransi"
                  placeholder="Pilih penyedia asuransi"
                  value={selectedInsurance}
                  onChange={(v) => {
                    setSelectedInsurance(v);
                    if (errors.insurance) {
                      setErrors((prev) => ({ ...prev, insurance: undefined }));
                    }
                  }}
                  fetchOptions={fetchInsurances}
                  required
                  error={errors.insurance}
                />
              </div>
            )}
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={handleBack}
            className="flex items-center gap-2 rounded-xl border border-border px-5 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <ArrowLeft className="h-4 w-4" />
            Kembali ke Pencarian
          </button>

          <button
            type="submit"
            disabled={submitting || !isFormValid || ((paymentMethod === "BPJS" || paymentMethod === "INSURANCE") && enrollmentChecked && !hasInsuranceEnrollment)}
            className="flex items-center gap-2 rounded-xl bg-brand px-6 py-3 text-sm font-semibold text-white shadow-sm transition-[color,background-color,border-color,box-shadow,transform,opacity] hover:bg-brand-dark hover:shadow-md active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:bg-brand disabled:hover:shadow-sm disabled:active:scale-100"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Mendaftarkan...
              </>
            ) : (
              "Daftarkan Kunjungan"
            )}
          </button>
        </div>
      </form>
      <DiscardChangesDialog
        open={showDiscardConfirm}
        onConfirm={() => {
          setShowDiscardConfirm(false);
          onBack();
        }}
        onCancel={() => setShowDiscardConfirm(false)}
      />
    </div>
  );
}
