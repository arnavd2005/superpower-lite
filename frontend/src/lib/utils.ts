export function formatCurrency(value: number | null | undefined): string {
  if (value === null || value === undefined) return "—";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatNumber(
  value: number | null | undefined,
  decimals = 2
): string {
  if (value === null || value === undefined) return "—";
  return value.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function formatPeriod(period: string): string {
  // "2024-03" → "Mar 2024"
  const [year, month] = period.split("-");
  const date = new Date(parseInt(year), parseInt(month) - 1, 1);
  return date.toLocaleDateString("en-US", { month: "short", year: "numeric" });
}

export function formatDateTime(isoString: string): string {
  return new Date(isoString).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function computeTotalCost(bill: {
  total_amount?: number | null;
  total_electric_charges?: number | null;
  total_gas_charges?: number | null;
  electric_peak_usage?: number | null;
  electric_peak_rate?: number | null;
  electric_non_peak_usage?: number | null;
  electric_non_peak_rate?: number | null;
  gas_usage?: number | null;
  gas_rate?: number | null;
  overhead?: number | null;
}): number {
  // Prefer the actual billed amount
  if (bill.total_amount != null) return bill.total_amount;
  // Next best: direct charge fields from bill
  if (bill.total_electric_charges != null && bill.total_gas_charges != null) {
    return bill.total_electric_charges + bill.total_gas_charges;
  }
  // Fallback: computed from usage × rate
  const peak = (bill.electric_peak_usage ?? 0) * (bill.electric_peak_rate ?? 0);
  const nonPeak =
    (bill.electric_non_peak_usage ?? 0) * (bill.electric_non_peak_rate ?? 0);
  const gas = (bill.gas_usage ?? 0) * (bill.gas_rate ?? 0);
  const overhead = bill.overhead ?? 0;
  return peak + nonPeak + gas + overhead;
}

export function computeElectricCost(bill: {
  total_electric_charges?: number | null;
  electric_peak_usage?: number | null;
  electric_peak_rate?: number | null;
  electric_part_peak_usage?: number | null;
  electric_part_peak_rate?: number | null;
  electric_off_peak_usage?: number | null;
  electric_off_peak_rate?: number | null;
  electric_non_peak_usage?: number | null;
  electric_non_peak_rate?: number | null;
}): number {
  // Prefer direct charge field
  if (bill.total_electric_charges != null) return bill.total_electric_charges;
  const peak = (bill.electric_peak_usage ?? 0) * (bill.electric_peak_rate ?? 0);
  const partPeak = bill.electric_part_peak_usage != null
    ? (bill.electric_part_peak_usage ?? 0) * (bill.electric_part_peak_rate ?? 0)
    : (bill.electric_non_peak_usage ?? 0) * (bill.electric_non_peak_rate ?? 0);
  const offPeak = bill.electric_part_peak_usage != null
    ? (bill.electric_off_peak_usage ?? 0) * (bill.electric_off_peak_rate ?? 0)
    : 0;
  return peak + partPeak + offPeak;
}

export function computeGasCost(bill: {
  total_gas_charges?: number | null;
  gas_tier1_usage?: number | null;
  gas_tier1_rate?: number | null;
  gas_tier2_usage?: number | null;
  gas_tier2_rate?: number | null;
  gas_ppp_surcharge?: number | null;
  gas_usage?: number | null;
  gas_rate?: number | null;
}): number {
  // Prefer direct charge field
  if (bill.total_gas_charges != null) return bill.total_gas_charges;
  // Try tier-based computation
  if (bill.gas_tier1_usage != null || bill.gas_tier2_usage != null) {
    const t1 = (bill.gas_tier1_usage ?? 0) * (bill.gas_tier1_rate ?? 0);
    const t2 = (bill.gas_tier2_usage ?? 0) * (bill.gas_tier2_rate ?? 0);
    const ppp = bill.gas_ppp_surcharge ?? 0;
    return t1 + t2 + ppp;
  }
  return (bill.gas_usage ?? 0) * (bill.gas_rate ?? 0);
}
