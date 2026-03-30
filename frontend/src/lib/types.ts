export interface BillRecord {
  id: number;
  filename: string;
  upload_date: string;
  billing_period: string;
  billing_year: number;
  billing_month: number;
  // Electric — 3-tier TOU
  electric_peak_usage: number | null;
  electric_part_peak_usage: number | null;
  electric_off_peak_usage: number | null;
  electric_non_peak_usage: number | null;
  electric_peak_rate: number | null;
  electric_part_peak_rate: number | null;
  electric_off_peak_rate: number | null;
  electric_non_peak_rate: number | null;
  total_electric_charges: number | null;
  // Gas — tiered
  gas_usage: number | null;
  gas_rate: number | null;
  gas_tier1_usage: number | null;
  gas_tier1_rate: number | null;
  gas_tier2_usage: number | null;
  gas_tier2_rate: number | null;
  gas_ppp_surcharge: number | null;
  total_gas_charges: number | null;
  // Totals
  total_amount: number | null;
  overhead: number | null;
  overhead_details: Record<string, number> | null;
  raw_text: string | null;
  parsing_notes: string | null;
}

export interface BillUploadResponse extends BillRecord {
  action: "created" | "updated" | "skipped";
  message: string;
}

export interface SummaryStats {
  total_bills: number;
  avg_monthly_cost: number | null;
  max_bill_amount: number | null;
  max_bill_period: string | null;
  min_bill_amount: number | null;
  min_bill_period: string | null;
  ytd_electric_cost: number | null;
  ytd_gas_cost: number | null;
  months_of_data: number;
}

// Overhead categories
export type OverheadCategories = Record<string, string | null>; // item_name → category

export interface ChatMessage {
  id: number;
  session_id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: string;
}

export type SSEEventType =
  | "thinking_delta"
  | "thinking_complete"
  | "tool_call"
  | "tool_result"
  | "text_delta"
  | "done"
  | "error";

export interface SSEEvent {
  type: SSEEventType;
  id?: string;
  content?: string;
  tool_name?: string;
  tool_input?: Record<string, unknown>;
  summary?: string;
  message?: string;
}

// UI-only types for the chat component
export interface UIMessage {
  id: string;
  role: "user" | "assistant";
  textContent: string;
  thinkingContent?: string;
  toolCalls?: UIToolCall[];
  isStreaming?: boolean;
}

export interface UIToolCall {
  id: string;
  toolName: string;
  toolInput?: Record<string, unknown>;
  summary?: string;
}
