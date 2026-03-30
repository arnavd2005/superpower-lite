import { BillRecord, BillUploadResponse, ChatMessage, SummaryStats } from "./types";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const error = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(error.detail || `HTTP ${res.status}`);
  }
  return res.json();
}

// Bills
export async function uploadBill(file: File): Promise<BillUploadResponse> {
  const formData = new FormData();
  formData.append("file", file);
  const res = await fetch(`${API_URL}/api/bills/upload`, {
    method: "POST",
    body: formData,
  });
  return handleResponse<BillUploadResponse>(res);
}

export async function bulkDeleteBills(ids: number[]): Promise<{ deleted: number }> {
  const res = await fetch(`${API_URL}/api/bills/bulk`, {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ids }),
  });
  return handleResponse<{ deleted: number }>(res);
}

export async function fetchBills(): Promise<BillRecord[]> {
  const res = await fetch(`${API_URL}/api/bills/`);
  return handleResponse<BillRecord[]>(res);
}

export async function fetchBill(id: number): Promise<BillRecord> {
  const res = await fetch(`${API_URL}/api/bills/${id}`);
  return handleResponse<BillRecord>(res);
}

export async function deleteBill(id: number): Promise<void> {
  const res = await fetch(`${API_URL}/api/bills/${id}`, { method: "DELETE" });
  if (!res.ok && res.status !== 204) {
    const error = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(error.detail || `HTTP ${res.status}`);
  }
}

export async function fetchSummaryStats(): Promise<SummaryStats> {
  const res = await fetch(`${API_URL}/api/bills/stats/summary`);
  return handleResponse<SummaryStats>(res);
}

// Overhead categories
export async function classifyOverheadItems(
  item_names: string[]
): Promise<Record<string, string | null>> {
  const res = await fetch(`${API_URL}/api/overhead/classify`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ item_names }),
  });
  return handleResponse<Record<string, string | null>>(res);
}

export async function setOverheadCategory(
  item_name: string,
  category: string
): Promise<void> {
  const res = await fetch(`${API_URL}/api/overhead/categories`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ item_name, category }),
  });
  await handleResponse<{ ok: boolean }>(res);
}

// Chat
export async function fetchChatHistory(sessionId: string): Promise<ChatMessage[]> {
  const res = await fetch(`${API_URL}/api/chat/history/${sessionId}`);
  return handleResponse<ChatMessage[]>(res);
}

export async function clearChatHistory(sessionId: string): Promise<void> {
  const res = await fetch(`${API_URL}/api/chat/history/${sessionId}`, {
    method: "DELETE",
  });
  if (!res.ok && res.status !== 204) {
    const error = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(error.detail || `HTTP ${res.status}`);
  }
}

export function getChatStreamUrl(): string {
  return `${API_URL}/api/chat/stream`;
}

