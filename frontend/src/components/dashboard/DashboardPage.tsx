"use client";

import useSWR from "swr";
import { fetchBills } from "@/lib/api";
import SummaryStatsGrid from "./SummaryStats";
import ElectricitySection from "./ElectricitySection";
import GasSection from "./GasSection";
import OverheadSection from "./OverheadSection";
import ErrorBanner from "@/components/ui/ErrorBanner";

export default function DashboardPage() {
  const { data: bills, error: billsError } = useSWR("/api/bills", fetchBills, {
    refreshInterval: 0,
  });

  const isLoading = !bills && !billsError;

  return (
    <div className="px-3 py-3 space-y-4 w-full">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Dashboard</h1>
        <p className="text-xs text-slate-500 mt-0.5">Your utility bill analysis</p>
      </div>

      {billsError && (
        <ErrorBanner message="Failed to load data. Is the backend running?" />
      )}

      {bills && bills.length > 0 && <SummaryStatsGrid bills={bills} />}

      {bills && bills.length > 0 ? (
        <div className="space-y-6">
          {/* ── Electricity ── */}
          <ElectricitySection bills={bills} />

          {/* ── Gas ── */}
          <GasSection bills={bills} />

          {/* ── Overhead / Fees ── */}
          <OverheadSection bills={bills} />
        </div>
      ) : (
        !isLoading && (
          <div className="bg-white rounded-xl border border-slate-200 p-12 text-center">
            <p className="text-slate-400 text-sm">
              Upload a bill in Document Manager to see charts here.
            </p>
          </div>
        )
      )}
    </div>
  );
}
