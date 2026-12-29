/**
 * QC Service — TanStack Query hooks for Quality Control domain
 */
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api";

// ─── Types ───────────────────────────────────────────────────────────────────

export interface QCSample {
  id: string;
  name: string;
  lotNumber: string;
  manufacturer?: string;
  level: number;
  expiryDate: string;
  isActive: boolean;
  createdAt: string;
}

export interface QCTestStatus {
  testId: string;
  testName: string;
  testCode: string;
  lastRunDate?: string;
  passed: boolean;
  violatedRule?: string;
  totalRuns: number;
  passRate: number;
}

export interface QCDashboardData {
  totalSamples: number;
  activeSamples: number;
  totalRunsToday: number;
  passRate: number;
  testStatuses: QCTestStatus[];
  recentViolations: {
    id: string;
    testName: string;
    rule: string;
    date: string;
    value: number;
  }[];
}

export interface LeveyJenningsData {
  /** Tests that have QC runs for this sample */
  tests: { id: string; code: string; name: string }[];
  /** Test the data points belong to (requested, or the first in `tests`) */
  testId: string | null;
  /** Current target (from the latest result); null when there are no runs */
  mean: number | null;
  sd: number | null;
  dataPoints: {
    date: string;
    value: number;
    zScore: number;
    westgardPass: boolean;
    violatedRule?: string | null;
  }[];
}

export interface RecordQCRunPayload {
  qcSampleId: string;
  testId: string;
  equipmentId?: string;
  notes?: string;
  results: { resultValue: number; expectedMean: number; expectedSD: number }[];
}

export interface QCRunResponse {
  id: string;
  results: { zScore: number; westgardPass: boolean; violatedRule: string | null }[];
}

export interface CreateQCSamplePayload {
  name: string;
  lotNumber: string;
  manufacturer?: string;
  level: number;
  expiryDate: string;
}

// ─── Query Keys ──────────────────────────────────────────────────────────────

export const qcKeys = {
  all: ["qc"] as const,
  dashboard: () => [...qcKeys.all, "dashboard"] as const,
  samples: (params?: Record<string, unknown>) => [...qcKeys.all, "samples", params] as const,
  leveyJennings: (sampleId: string, testId?: string) =>
    [...qcKeys.all, "levey-jennings", sampleId, testId] as const,
  testStatus: (testId: string) => [...qcKeys.all, "test-status", testId] as const,
};

// ─── Hooks ───────────────────────────────────────────────────────────────────

export function useQCDashboard() {
  return useQuery({
    queryKey: qcKeys.dashboard(),
    queryFn: () => apiClient.get<QCDashboardData>("/api/v1/qc/dashboard"),
  });
}

export function useQCSamples() {
  return useQuery({
    queryKey: qcKeys.samples(),
    queryFn: () => apiClient.get<QCSample[]>("/api/v1/qc/samples"),
  });
}

export function useLeveyJennings(sampleId: string, testId?: string) {
  const query = testId ? `?testId=${encodeURIComponent(testId)}` : "";
  return useQuery({
    queryKey: qcKeys.leveyJennings(sampleId, testId),
    queryFn: () =>
      apiClient.get<LeveyJenningsData>(`/api/v1/qc/samples/${sampleId}/levey-jennings${query}`),
    enabled: !!sampleId,
  });
}

export function useRecordQCRun() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: RecordQCRunPayload) =>
      apiClient.post<QCRunResponse>("/api/v1/qc/runs", data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: qcKeys.all });
    },
  });
}

export function useCreateQCSample() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: CreateQCSamplePayload) =>
      apiClient.post("/api/v1/qc/samples", data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: qcKeys.samples() });
      queryClient.invalidateQueries({ queryKey: qcKeys.dashboard() });
    },
  });
}
