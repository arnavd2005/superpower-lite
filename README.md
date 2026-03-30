# Superpower — Electric & Gas Bill Analyzer

Upload your PG&E/SVCE PDF bills, visualize usage and cost trends, and chat with an AI agent about your energy data.

## Features

- **PDF bill parsing** — local parser handles all PG&E + SVCE bills (SBP solar and EV2A home-charging rate plans); falls back to Claude API only when local parsing fails
- **Dashboard charts** — usage, rates, costs, and overhead breakdown over time
- **AI chat** — agentic assistant with extended thinking answers questions about your bills
- **Overhead classification** — ML classifier (TF-IDF + regex) categorizes line items like Transmission, PCIA, Wildfire, etc.

## Tech Stack

| Layer | Tech |
|-------|------|
| Backend | Python 3.11+, FastAPI, SQLAlchemy, SQLite |
| PDF parsing | pypdf, pdfplumber, Tesseract OCR (pdf2image) |
| AI | Anthropic Claude API (`claude-opus-4-6`, extended thinking) |
| Frontend | Next.js 14 (App Router), TypeScript, Tailwind CSS |
| Charts | Recharts |
| Data fetching | SWR |

## Prerequisites

- Python 3.11+
- Node.js 18+
- [Tesseract OCR](https://github.com/tesseract-ocr/tesseract) — required for older bills with Type3 custom font encoding
  ```bash
  brew install tesseract        # macOS
  sudo apt install tesseract-ocr  # Debian/Ubuntu
  ```
- An [Anthropic API key](https://console.anthropic.com/)

## Setup

### Backend

```bash
cd backend
python -m venv venv
source venv/bin/activate
pip install -r requirements.txt
```

Create a `.env` file in `backend/`:
```
ANTHROPIC_API_KEY=sk-ant-...
```

Start the server:
```bash
uvicorn main:app --reload --port 8000
```

### Frontend

```bash
cd frontend
npm install
npm run dev     # http://localhost:3000
```

## Usage

1. Open `http://localhost:3000`
2. Upload your PG&E PDF bills via the **Documents** tab
3. View trends on the **Dashboard** tab
4. Ask questions in the **Chat** tab — e.g. *"What was my highest electricity bill this year?"* or *"How has my off-peak rate changed over time?"*

## Project Structure

```
backend/
  main.py                  # FastAPI app entry point
  models.py                # SQLAlchemy models (BillRecord, etc.)
  routers/                 # API route handlers
  services/
    pdf_parser.py          # Orchestrates local + Claude fallback parsing
    local_parser.py        # Primary PG&E/SVCE bill parser
    agent.py               # Agentic chat loop (Claude + tools)
    agent_tools.py         # Tool definitions for the agent
    overhead_classifier.py # ML classifier for overhead line items

frontend/
  src/
    app/                   # Next.js App Router pages
    components/
      dashboard/           # UsageChart, RateChart, GasChart, OverheadChart
      chat/                # SSE streaming chat UI
      layout/              # AppShell, TopToolbar
    lib/                   # API client, types, utilities
```

## Running Tests

Tests parse real PDFs and are slow by design:

```bash
cd backend && source venv/bin/activate
python -m pytest tests/test_bill_math.py -v
```

## Bill Support

Tested against 27 PG&E + SVCE bills covering 2023–2025. Supports:

- **SBP (Solar Billing Plan)** — three-component rates (on-peak / part-peak / off-peak), net energy metering
- **EV2A (Home Charging)** — two-component rates, time-of-use tiers
- Both standard font and Type3-encoded PDFs (OCR fallback for older bills)

## Roadmap

See [ROADMAP.md](ROADMAP.md) for planned features, including weather correlation analysis (HDD/CDD regression + consumption forecasting via Open-Meteo).
