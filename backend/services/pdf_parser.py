import base64
import json
import re
from io import BytesIO
from typing import Optional

import anthropic
from pypdf import PdfReader

from config import get_settings
from schemas import BillCreateSchema

settings = get_settings()

EXTRACTION_SYSTEM_PROMPT = """You are an expert at extracting structured data from electric and gas utility bills (PG&E, SCE, SoCal Gas, Eversource, ConEd, etc.).

Extract the following information and return ONLY a valid JSON object with these exact fields:
{
  "billing_period": "YYYY-MM",
  "billing_year": integer,
  "billing_month": integer (1-12),
  "total_amount": float or null,
  "electric_peak_usage": float or null,
  "electric_non_peak_usage": float or null,
  "electric_peak_rate": float or null,
  "electric_non_peak_rate": float or null,
  "gas_usage": float or null,
  "gas_rate": float or null,
  "overhead": float or null,
  "overhead_details": object or null,
  "parsing_notes": string
}

## CRITICAL FIELDS — extract these first:

**total_amount** (MOST IMPORTANT):
The actual total amount the customer owes/paid this billing period. Look for:
- "Total Amount Due", "Amount Due", "New Charges", "Total New Charges"
- "Total Electric Charges" + "Total Gas Charges" (sum them)
- The prominent dollar amount in the Account Summary or Bill Summary box
- On PG&E bills: look in the "Account Summary" section for "New charges" or "Amount due"
- This should be a positive number reflecting the TOTAL bill. Credits reduce it.
- If there is a CA Climate Credit or other credit, it is already reflected in the total.

**billing_period**: The month/year the service was FOR (not when billed). Format: "YYYY-MM"

## Usage and rate fields:

**electric_peak_usage** / **electric_non_peak_usage** (kWh):
- Look for "On-Peak", "Peak", "Part-Peak", "Off-Peak", "Super Off-Peak" kWh amounts
- For TOU (Time-of-Use) bills: peak = on-peak kWh, non-peak = off-peak + super off-peak kWh combined
- For tiered (non-TOU) bills: put all usage in electric_non_peak_usage, leave peak as null

**electric_peak_rate** / **electric_non_peak_rate** ($/kWh):
- For PG&E + SVCE (Silicon Valley Clean Energy) Solar Billing Plan bills, the true rate per kWh has THREE components that must ALL be added together:
  1. Energy Produced rate (from the "Energy Produced" section of the Solar Billing Plan)
  2. Energy Delivered rate (from the "Energy Delivered" section of the Solar Billing Plan)
  3. SBP E-ELEC generation rate (from "Rate Schedule: SBP E-ELEC" in the SVCE section, "Generation - On/Part/Off Peak - Winter/Summer" lines)
- Sum all three components: peak_rate = produced_rate + delivered_rate + sbp_generation_rate
- For non-SVCE bills: use the rate directly from the bill

**gas_usage** (therms) and **gas_rate** ($/therm):
- Gas consumption in therms and the rate charged per therm
- If only total gas charges shown (no unit rate), divide total gas $ by therms to get rate

**overhead** and **overhead_details**:
- ONLY include fixed taxes, surcharges, and credits that are NOT already captured in the per-kWh rate
- Include: Utility Users Tax (Gas, Electric, SVCE), Franchise Fee Surcharge, Energy Commission Surcharge, CA Climate Credit (Gas and Electric separately), Gas PPP Surcharge, Gas Procurement Costs, Base Services Charge, Non-Bypassable Charges, PCIA (Power Charge Indifference Adjustment)
- DO NOT include: Transmission, Distribution, Generation charges or credits, Energy Delivered charges, Energy Produced charges, SVCE Generation charges — these are already in the per-kWh electric rate
- DO NOT include: "Generation Credit", "SVCE Net Generation Charges", "Electric Delivery Energy Charges" — these are usage-based electric costs, not overhead
- overhead_details: {"Charge Name": dollar_amount, ...} — credits like CA Climate Credit use NEGATIVE values
- overhead = sum of all overhead_details values (can be negative if credits dominate)

## Important rules:
- billing_period is the SERVICE month, not the bill date
- total_amount is the net amount due including all credits and charges
- Use null for any field you genuinely cannot find
- Do NOT invent or estimate numbers not on the bill
- Return ONLY the JSON object, no explanation
"""

_OVERHEAD_SKIP = re.compile(
    r"(?i)"
    r"transmission"
    r"|distribution"
    r"|generation\s+charge"
    r"|generation\s+credit"
    r"|svce\s+(?:net\s+)?generation"
    r"|svce\s+generation\s+-"
    r"|silicon\s+valley\s+clean\s+energy\s+generation"
    r"|energy\s+delivered"
    r"|energy\s+produced"
    r"|electric\s+delivery\s+energy"
    r"|peak\s+energy"
)


def _filter_overhead(details: dict) -> dict:
    """Remove electric delivery/generation items that are already in the per-kWh rate."""
    return {k: v for k, v in details.items() if not _OVERHEAD_SKIP.search(k)}


def extract_text_from_pdf(pdf_bytes: bytes) -> str:
    try:
        reader = PdfReader(BytesIO(pdf_bytes))
        text_parts = []
        for page in reader.pages:
            t = page.extract_text()
            if t:
                text_parts.append(t)
        return "\n\n".join(text_parts)
    except Exception as e:
        return f"Error extracting text: {str(e)}"


def parse_bill_with_claude(
    pdf_bytes: bytes, filename: str, db: Optional[object] = None
) -> BillCreateSchema:
    """Parse a bill PDF using Claude AI."""
    raw_text = extract_text_from_pdf(pdf_bytes)

    if not settings.anthropic_api_key:
        raise ValueError(
            "ANTHROPIC_API_KEY is not set. Set your API key in backend/.env to parse bills."
        )

    pdf_base64 = base64.standard_b64encode(pdf_bytes).decode("utf-8")
    client = anthropic.Anthropic(api_key=settings.anthropic_api_key)

    response = client.messages.create(
        model="claude-opus-4-6",
        max_tokens=2000,
        system=EXTRACTION_SYSTEM_PROMPT,
        messages=[
            {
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
                    {
                        "type": "text",
                        "text": "Extract all billing data from this utility bill and return the JSON object as specified. Pay special attention to the total_amount field — find the actual total amount due on this bill.",
                    },
                ],
            }
        ],
    )

    response_text = response.content[0].text.strip()
    json_match = re.search(r"```(?:json)?\s*([\s\S]*?)\s*```", response_text)
    json_str = json_match.group(1) if json_match else response_text
    extracted = json.loads(json_str)

    overhead_details = extracted.get("overhead_details")
    if isinstance(overhead_details, dict):
        overhead_details = _filter_overhead(overhead_details)

    notes = f"[claude] {extracted.get('parsing_notes', '')}".strip()

    return BillCreateSchema(
        filename=filename,
        billing_period=extracted["billing_period"],
        billing_year=int(extracted["billing_year"]),
        billing_month=int(extracted["billing_month"]),
        total_amount=extracted.get("total_amount"),
        electric_peak_usage=extracted.get("electric_peak_usage"),
        electric_non_peak_usage=extracted.get("electric_non_peak_usage"),
        electric_peak_rate=extracted.get("electric_peak_rate"),
        electric_non_peak_rate=extracted.get("electric_non_peak_rate"),
        gas_usage=extracted.get("gas_usage"),
        gas_rate=extracted.get("gas_rate"),
        overhead=extracted.get("overhead"),
        overhead_details=overhead_details if isinstance(overhead_details, dict) else None,
        raw_text=raw_text,
        parsing_notes=notes,
    )
