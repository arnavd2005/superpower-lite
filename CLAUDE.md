# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Full-stack electric/gas bill analysis app. Upload PDF bills → extract structured data via Claude AI → visualize trends → chat with an AI agent about your bills.

- **Backend**: Python/FastAPI at `backend/`
- **Frontend**: Next.js 14 (App Router) + Recharts at `frontend/`
- **DB**: SQLite via SQLAlchemy (`bills.db`)

## Commands

### Backend
```bash
cd backend
source venv/bin/activate
uvicorn main:app --reload --port 8000
```

### Frontend
```bash
cd frontend
npm run dev        # http://localhost:3000
npm run build
npm run lint
```

## Architecture

### Bill Parsing Pipeline

All PDF parsing uses Claude AI (claude-opus-4-6). The flow:

1. **`services/pdf_parser.py`**: Receives PDF bytes, extracts text via pypdf, sends the PDF to Claude API as a base64 document block, parses the JSON response into a `BillCreateSchema`.

The system prompt instructs Claude to extract: billing period, total amount, electric usage/rates (peak/non-peak), gas usage/rates, and overhead details (taxes, surcharges, credits).

### Data Model

Key `BillRecord` fields:
- `billing_period` (YYYY-MM) — unique constraint, prevents duplicate uploads
- `electric_peak_rate` / `electric_non_peak_rate` — combined rates ($/kWh)
- `total_electric_charges` / `total_gas_charges` / `total_amount` — authoritative totals from bill summary page
- `overhead_details` — stored as JSON string in DB; line-item breakdown (Transmission, Distribution, PCIA, Wildfire, etc.)
- `overhead` — sum of `overhead_details` values

### API Routes

- `POST /api/bills/upload` — PDF upload → parse via Claude → store (409 on duplicate period)
- `GET /api/bills/stats/summary` — KPI cards data
- `POST /api/chat/stream` — SSE streaming agentic chat
- `GET/DELETE /api/chat/history/{session_id}`
- `POST /api/overhead/classify` — batch classify overhead line item names
- `POST /api/overhead/categories` — save user-confirmed category

### Agent Architecture

`services/agent.py` runs an agentic loop (max 10 iterations) using `claude-opus-4-6` with extended thinking (`budget_tokens: 10000`). Tools in `services/agent_tools.py`:
- `get_available_periods` — always call first
- `get_all_bills`, `get_bill_by_period`, `get_bills_by_date_range`
- `calculate_stats` — avg/sum/min/max/trend (linear regression) for any numeric field
- `get_overhead_by_category` — overhead data organized by category
- `ask_clarification` — breaks loop, returns question to user

**Important**: Thinking blocks are included in `messages[]` during the loop (API requires) but excluded when saving to DB for history replay.

### Frontend Charts

All in `frontend/src/components/dashboard/`:
- `UsageChart` — per-bill `hasTOU` flag for peak/non-peak vs total fallback
- `GasChart` — per-bill `hasTierData` flag for tier1/tier2 vs total fallback
- `RateChart` — shows electric rates over time
- `OverheadChart` — default view: stacked area by category + total line; detail view: filterable table with inline category editing

### SSE Streaming

Frontend uses `fetch` + `ReadableStream` (not `EventSource` — can't POST with EventSource). Event types: `thinking_delta`, `thinking_complete`, `tool_call`, `tool_result`, `text_delta`, `done`, `error`.

## Key Constraints

- `overhead_details` is `Text` (JSON string) in DB; deserialize when reading
- `max_tokens` (16000) must exceed `budget_tokens` (10000) for extended thinking
- Derived cost fields (`total_electric_cost` etc.) are computed in `calculate_stats`, not stored
- Linear regression for `trend` is pure Python (no numpy dependency in the agent tools)
