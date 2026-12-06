/**
 * Reconciliation Service — TanStack Query hooks for cashier shift reconciliation
 */
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api";
import type { PaymentMethod } from "@/services/refunds";

export type ReconciliationStatus = "MATCHED" | "UNMATCHED" | "PENDING";

export interface ReconciliationComponent {
  id: string;
  orderId: string;
  paymentMethod: PaymentMethod;
  amount: number | string;
  insuranceId?: string | null;
  reference?: string | null;
  notes?: string | null;
  reconciliationStatus?: ReconciliationStatus | null;
  reconciledAt?: string | null;
  reconciliationRef?: string | null;
  paidAt: string;
  order?: {
    id: string;
    orderNumber: string;
    patient?: {
      id: string;
      name: string;
      mrn: string;
    };
  };
  insurance?: {
    id: string;
    name: string;
  } | null;
}

export interface ReconciliationSummary {
  totalCount: number;
  totalAmount: number;
  byMethod: Record<string, { count: number; amount: number }>;
  byStatus: {
    MATCHED: number;
    UNMATCHED: number;
    PENDING: number;
    UNRECONCILED: number;
  };
}

export interface ReconciliationListResponse {
  items: ReconciliationComponent[];
  summary: ReconciliationSummary;
}

export interface ReconciliationFilters {
  dateFrom?: string;
  dateTo?: string;
  paymentMethod?: PaymentMethod | "";
  status?: string;
  search?: string;
}

export function useReconciliation(filters: ReconciliationFilters) {
  return useQuery<ReconciliationListResponse>({
    queryKey: ["payment-reconciliation", filters],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (filters.dateFrom) params.set("dateFrom", filters.dateFrom);
      if (filters.dateTo) params.set("dateTo", filters.dateTo);
      if (filters.paymentMethod) params.set("paymentMethod", filters.paymentMethod);
      if (filters.status && filters.status !== "ALL") params.set("status", filters.status);
      if (filters.search) params.set("search", filters.search);
      const qs = params.toString();
      return apiClient.get<ReconciliationListResponse>(
        `/api/v1/payments/reconciliation${qs ? `?${qs}` : ""}`
      );
    },
  });
}

export function useReconcilePayments() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (items: {
      paymentComponentId: string;
      reconciliationStatus: ReconciliationStatus;
      reconciliationRef?: string;
    }[]) => {
      return apiClient.post<{
        totalProcessed: number;
        matched: number;
        unmatched: number;
        pending: number;
      }>("/api/v1/payments/reconcile", { items });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["payment-reconciliation"] });
    },
  });
}
