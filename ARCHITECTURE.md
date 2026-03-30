# Building a Personal Utility Bill Analyst with Claude AI, FastAPI, and Next.js

*How I turned a pile of PDF bills into an interactive data platform with an AI agent that actually knows your numbers*

---

## The Problem

Every month my electric and gas bills arrive as PDFs. Over years of bills, there's a goldmine of data buried in those documents — time-of-use rates, tiered gas pricing, a maze of surcharges and taxes — but extracting it manually is tedious and error-prone. Spreadsheets help, but they don't answer questions like "Why was my January bill 40% higher than last year?" or "What's my average cost per kWh on peak hours?"

I wanted something better: upload a PDF, get structured data, see charts, and ask questions in plain English. This post walks through how I built that — the architecture, the key design decisions, and where AI does the heavy lifting.

---

## Architecture at a Glance

The app is a standard three-layer web application, but with AI woven into both the data pipeline and the user interface.

```
PDF Upload
    │
    ▼
┌───────────────────────────────────────┐
│           FastAPI Backend             │
│                                       │
│  ┌─────────────┐  ┌────────────────┐  │
│  │ Claude API  │  │  SQLite / ORM  │  │
│  │ (parsing)   │  │  (storage)     │  │
│  └─────────────┘  └────────────────┘  │
│                                       │
│  ┌──────────────────────────────────┐  │
│  │  Agentic Chat Loop (Claude Opus) │  │
│  └──────────────────────────────────┘  │
└───────────────────────────────────────┘
    │
    ▼
┌───────────────────────────────────────┐
│         Next.js 14 Frontend           │
│                                       │
│  Dashboard   │  Document Manager      │
│  (Recharts)  │  (upload/manage)       │
│              │                        │
│  Chat Panel (SSE streaming)           │
└───────────────────────────────────────┘
```

**Backend:** Python 3.11, FastAPI, SQLAlchemy, SQLite
**Frontend:** Next.js 14 (App Router), TypeScript, Tailwind CSS, Recharts, SWR
**AI:** Anthropic Claude API (claude-opus-4-6 with extended thinking)

---

## The Backend

### Bill Ingestion: Let the LLM Read the Bill

The most interesting design decision in the entire app is the parsing pipeline. Utility bills are notoriously inconsistent — different layouts, fonts, multi-column structures, and a different mix of charges depending on your rate schedule. Rather than building brittle regex rules for every format, I send the raw PDF directly to Claude as a base64-encoded document block and ask it to return structured JSON.

The system prompt is carefully engineered:

```python
EXTRACTION_SYSTEM_PROMPT = """You are an expert at extracting structured data
from electric and gas utility bills (PG&E, SCE, SoCal Gas, Eversource, ConEd…).

Extract the following information and return ONLY a valid JSON object:
{
  "billing_period": "YYYY-MM",
  "total_amount": float or null,
  "electric_peak_usage": float or null,
  "electric_peak_rate": float or null,
  ...
  "overhead_details": {"Charge Name": dollar_amount, ...}
}
"""
```

The prompt includes specific domain knowledge — for example, that some solar billing plans have three separate rate components that must be summed to get the true per-kWh cost. This kind of knowledge would require dozens of specialized regex patterns if done locally; with a capable model, a clear instruction handles it.

The API call sends both the raw PDF bytes and a text instruction:

```python
response = client.messages.create(
    model="claude-opus-4-6",
    max_tokens=2000,
    system=EXTRACTION_SYSTEM_PROMPT,
    messages=[{
        "role": "user",
        "content": [
            {
                "type": "document",
                "source": {
                    "type": "base64",
                    "media_type": "application/pdf",
                    "data": pdf_base64,
                },
            },
            {"type": "text", "text": "Extract all billing data…"},
        ],
    }],
)
```

The response is parsed as JSON and validated into a Pydantic schema before being written to the database. If the model wraps the JSON in a code block (it sometimes does), a quick regex strips the fences.

### Deduplication

Every uploaded PDF is SHA-256 hashed before parsing. If the same file is uploaded twice, the second upload is a no-op — no wasted API calls, no duplicate records. If a different PDF covers the same billing period, the existing record is updated in-place.

### Data Model

The core `BillRecord` model captures about 25 fields covering three billing dimensions:

**Electric (Time-of-Use):**
- Peak, part-peak, and off-peak usage in kWh
- Combined rate per kWh for each tier
- Total electric charges from the bill summary

**Gas (Tiered):**
- Tier 1 and Tier 2 usage in therms, each at its own rate
- A PPP (Public Purpose Program) surcharge
- Total gas charges

**Overhead:**
- A JSON blob of individual line-item charges: distribution fees, wildfire surcharges, franchise fees, climate credits, utility users taxes, and more
- A single `overhead` float summing the JSON values (can be negative when credits dominate)

Overhead is stored as a `TEXT` column containing JSON rather than a separate normalized table. This keeps the schema simple and fast to query while preserving the full line-item breakdown for the AI agent to analyze.

### API Routes

Four routers handle all backend concerns:

| Router | Key Endpoints |
|--------|--------------|
| `bills` | `POST /upload`, `GET /`, `GET /stats/summary`, `DELETE /bulk` |
| `chat` | `POST /stream` (SSE), `GET /history/{id}`, `DELETE /history/{id}` |
| `overhead` | `POST /classify`, `GET /categories`, `POST /categories` |

The summary stats endpoint computes KPI aggregates in Python rather than SQL — average monthly cost, the most and least expensive months, and year-to-date electric and gas costs. Derived cost figures (usage × rate) are computed on the fly rather than stored, keeping the data model honest.

---

## The AI Chat Agent

The chat feature is where the app moves from "dashboard" to "analyst." It's an agentic loop built on Claude Opus 4.6 with extended thinking — the model reasons step-by-step before answering, which matters when questions involve multi-month comparisons or multi-field calculations.

### The Agentic Loop

The agent runs for up to 10 iterations. In each iteration:

1. Call Claude with the conversation history and available tools
2. Stream the response token-by-token to the frontend
3. If Claude invokes a tool, execute it against the database and feed the result back
4. Repeat until Claude produces a final text answer with no pending tool calls

```python
async def stream_agent_response(messages, db):
    for iteration in range(max_iterations):
        async with client.messages.stream(
            model="claude-opus-4-6",
            max_tokens=16000,
            thinking={"type": "adaptive"},
            tools=TOOLS,
            messages=working_messages,
        ) as stream:
            # stream thinking deltas, text deltas to frontend via SSE
            ...

        if no tool calls in final message:
            break
        else:
            execute tools, append results, continue loop
```

Extended thinking (`"type": "adaptive"`) is intentional here. Questions like "Is my electricity usage trending up or down?" require the model to consider which months to include, what field to use, whether to account for seasonality, and how to present the result clearly. Giving the model space to reason produces much more useful answers.

A critical implementation detail: thinking blocks returned by the API contain a cryptographic `signature` field. These signed blocks must be included verbatim in `messages[]` when continuing a multi-turn conversation — the API refuses to process the history otherwise. The solution is to preserve them in the in-memory `working_messages` list during the loop, but strip them before saving to the database (they're opaque binary blobs and can't be replayed).

### Available Tools

The agent has access to six tools:

| Tool | What It Does |
|------|-------------|
| `get_available_periods` | Returns all YYYY-MM periods in the DB. Always called first. |
| `get_all_bills` | Returns every bill as a JSON array |
| `get_bill_by_period` | Fetches one bill including raw extracted text |
| `get_bills_by_date_range` | Range query by billing period |
| `calculate_stats` | Computes avg/sum/min/max/trend for any numeric field |
| `get_overhead_by_category` | Returns overhead items organized by category |
| `ask_clarification` | Breaks the loop and returns a question to the user |

The `calculate_stats` tool deserves special mention. It handles both direct stored fields (`gas_usage`, `electric_peak_rate`) and derived fields computed on the fly (`total_electric_cost` = peak\_usage × peak\_rate + off\_peak\_usage × off\_peak\_rate). The `trend` statistic runs a linear regression in pure Python — no numpy — to return a slope in dollars-per-month that the model can interpret and explain in plain English.

The system prompt enforces a strict workflow: always call `get_available_periods` first, never stop after retrieving period names, always show the math behind dollar figures, and reference specific billing periods in every comparison. Without these guardrails, LLMs tend to answer prematurely before actually fetching the data.

---

## The Frontend

### Application Shell

The frontend is a Next.js 14 App Router application with a single-page shell (`AppShell`) that manages two tabs — Dashboard and Document Manager — alongside a persistent chat panel.

On desktop, the chat panel is a fixed 630px right sidebar always visible alongside the main content. On mobile it becomes a full-screen overlay toggled by a button. This is handled with a `useEffect` that watches a `matchMedia` query and adjusts layout in real time:

```tsx
const [isDesktop, setIsDesktop] = useState(false);

useEffect(() => {
  const mq = window.matchMedia("(min-width: 768px)");
  setIsDesktop(mq.matches);
  mq.addEventListener("change", (e) => setIsDesktop(e.matches));
}, []);
```

### Data Fetching

All data fetching uses SWR, Vercel's stale-while-revalidate library. The pattern is straightforward:

```tsx
const { data: bills, error } = useSWR("/api/bills", fetchBills);
```

This gives automatic caching, background revalidation on focus, and clean loading/error states with almost no boilerplate. The API client (`lib/api.ts`) is a thin fetch wrapper that throws typed errors on non-OK responses.

### Dashboard: Four Chart Sections

The dashboard is divided into three data sections — Electricity, Gas, and Overhead — each containing multiple Recharts charts. The charts are deliberately adaptive based on the data available in each bill:

**Electric Usage Chart:** If a bill has time-of-use data (peak/part-peak/off-peak kWh), it shows three stacked/grouped bars per month. If only a non-peak total is available (tiered or flat-rate billing), it falls back to a single bar. The `hasTOU` flag is computed per bill, not globally, so mixed bill formats in the same account are handled correctly.

**Gas Chart:** Similarly adaptive — shows Tier 1 and Tier 2 bars when the data exists, falls back to a total bar otherwise.

**Rate Chart:** A line chart showing the per-kWh electric rate over time. Since electricity rates change seasonally and with rate schedule adjustments, this chart often reveals step changes that explain cost swings even when usage stayed flat.

**Overhead Chart:** This one has two modes. The default view is a stacked area chart where each colored band represents a named overhead category (Distribution, Wildfire Surcharge, Climate Credit, etc.). Switching to detail view shows a filterable table where users can manually assign categories to line items they've never seen before — useful when a new charge appears on a bill.

### SSE Streaming: Why Not WebSocket or EventSource?

The chat uses Server-Sent Events for streaming, which requires a non-obvious implementation choice. The browser's native `EventSource` API doesn't support POST requests — it can only GET. Since the chat endpoint needs to receive a message body, `EventSource` is out.

Instead, the frontend opens a streaming fetch and reads the response body as a `ReadableStream`:

```typescript
export async function* parseSSEStream(response: Response): AsyncGenerator<SSEEvent> {
  const reader = response.body?.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";   // keep partial last line

    for (const line of lines) {
      if (line.trim().startsWith("data: ")) {
        yield JSON.parse(line.trim().slice(6));
      }
    }
  }
}
```

The partial-line buffering is important: TCP packets don't align with SSE message boundaries, so a raw chunk might end mid-JSON. Keeping the last incomplete line in `buffer` and prepending it to the next chunk handles this correctly.

### Chat UI: Thinking Blocks, Tool Calls, and Text

The chat component handles four distinct event types that arrive over the stream:

- **`thinking_delta`**: Appended into a collapsible "thinking" block shown in subdued styling — the model's reasoning, not its answer
- **`tool_call`**: Displayed as a compact pill showing the tool name and a truncated view of its inputs
- **`tool_result`**: A one-line summary of what the tool returned (e.g., "Retrieved 24 records" or "TREND of total_amount: +4.20")
- **`text_delta`**: The actual answer, streamed character-by-character and rendered as Markdown

This layered display gives power users visibility into what the agent is doing while keeping the experience clean for everyone else — the thinking and tool activity collapse by default.

---

## Key Design Decisions and Tradeoffs

**SQLite over Postgres.** This is a single-user personal finance app. SQLite eliminates operational overhead, the database is just a file, and the entire thing is trivially portable. SQLAlchemy makes swapping to Postgres a one-line change if needed.

**JSON blob for overhead details.** Normalizing overhead line items into a separate table would be cleaner relationally, but the set of line items varies by bill and by utility provider. Storing the items as a JSON blob in a TEXT column lets each bill carry its own schema while keeping queries simple.

**Claude for PDF parsing, always.** This approach trades per-upload API cost for zero maintenance. A regex-based parser requires ongoing updates every time a utility changes its bill format — and they do, regularly. Claude reads like a human and handles format variation gracefully.

**`fetch` over `EventSource` for SSE.** As noted above, `EventSource` doesn't support POST. The `ReadableStream` approach with manual SSE parsing is a few dozen lines of code and works identically across all modern browsers.

**Extended thinking for the agent.** The 10,000-token thinking budget is not free, but questions about multi-month trends genuinely benefit from the model reasoning through its approach before committing to an answer. For simple lookups the budget goes unused; it only activates when the question warrants it.

---

## What's Next

The core loop — upload a bill, see your data, ask questions — works well. Some natural extensions:

- **Multi-user support:** Add authentication and tenant isolation so the app can serve multiple households rather than just one
- **Anomaly alerts:** Automatically flag months where cost or usage is more than one standard deviation above the trailing average
- **Export:** Generate a monthly summary PDF or CSV for tax records or landlord reimbursement

---

## Conclusion

What makes this app interesting isn't any single technology choice — it's the combination of a capable LLM for the messy extraction problem, a structured database for reliable querying, and an agentic loop that lets the model pull exactly the data it needs to answer a question thoroughly.

The full stack is surprisingly small: roughly 1,000 lines of Python and 1,500 lines of TypeScript. The LLM does the work that would otherwise require hundreds of lines of domain-specific parsing logic or a complex NLP pipeline, and it does it flexibly enough to handle bill formats I've never seen before.

If you're building a document-centric application and spending your time on parsing rules, it's worth asking whether you should just let the model read the document instead.

---

*Built with FastAPI, Next.js 14, SQLAlchemy, Recharts, SWR, and the Anthropic Claude API.*
