"use client";

import { useCallback } from "react";
import useSWR from "swr";
import { fetchBills, fetchSummaryStats } from "@/lib/api";
import { BillRecord } from "@/lib/types";
import BillUpload from "@/components/bills/BillUpload";
import BillList from "@/components/bills/BillList";
import LoadingSpinner from "@/components/ui/LoadingSpinner";

export default function DocumentManager() {
  const { data: bills, mutate: mutateBills } = useSWR("/api/bills", fetchBills, {
    refreshInterval: 0,
  });
  const { mutate: mutateStats } = useSWR("/api/bills/stats/summary", fetchSummaryStats, {
    refreshInterval: 0,
  });

  const handleUploadSuccess = useCallback(
    async (_bill: BillRecord) => {
      await mutateBills();
      await mutateStats();
    },
    [mutateBills, mutateStats]
  );

  const handleBillDeleted = useCallback(
    async (_ids: number[]) => {
      await mutateBills();
      await mutateStats();
    },
    [mutateBills, mutateStats]
  );

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Document Manager</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Upload and manage your utility bill PDFs
        </p>
      </div>
      <BillUpload onSuccess={handleUploadSuccess} />
      <div className="bg-white rounded-xl border border-slate-200 p-5">
        <h2 className="text-sm font-semibold text-slate-700 mb-3">
          Uploaded Bills ({bills?.length ?? 0})
        </h2>
        {!bills ? (
          <div className="flex justify-center py-6">
            <LoadingSpinner />
          </div>
        ) : (
          <BillList bills={bills} onBillDeleted={handleBillDeleted} />
        )}
      </div>
    </div>
  );
}
