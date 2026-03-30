import json
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from models import BillRecord, OverheadCategory

# ── Tool Definitions for Claude API ──────────────────────────────────────────

TOOLS: List[Dict[str, Any]] = [
    {
        "name": "get_available_periods",
        "description": (
            "Returns the sorted list of billing periods (YYYY-MM strings) available in the database. "
            "ALWAYS call this tool first before any other tool to discover what data exists."
        ),
        "input_schema": {
            "type": "object",
            "properties": {},
            "required": [],
        },
    },
    {
        "name": "get_all_bills",
        "description": "Returns all bill records as a JSON array, ordered by billing period ascending.",
        "input_schema": {
            "type": "object",
            "properties": {},
            "required": [],
        },
    },
    {
        "name": "get_bill_by_period",
        "description": "Returns a single bill record for the specified billing period (YYYY-MM), including overhead_details and raw_text.",
        "input_schema": {
            "type": "object",
            "properties": {
                "period": {
                    "type": "string",
                    "description": "Billing period in YYYY-MM format, e.g. '2024-03'",
                }
            },
            "required": ["period"],
        },
    },
    {
        "name": "get_bills_by_date_range",
        "description": "Returns all bill records between start_period and end_period (inclusive), ordered ascending.",
        "input_schema": {
            "type": "object",
            "properties": {
                "start_period": {
                    "type": "string",
                    "description": "Start period in YYYY-MM format",
                },
                "end_period": {
                    "type": "string",
                    "description": "End period in YYYY-MM format",
                },
            },
            "required": ["start_period", "end_period"],
        },
    },
    {
        "name": "calculate_stats",
        "description": (
            "Calculate statistics (avg, sum, min, max, trend) for a numeric field across all or filtered bills. "
            "Supported direct fields: electric_peak_usage, electric_part_peak_usage, electric_off_peak_usage, "
            "electric_non_peak_usage, electric_peak_rate, electric_part_peak_rate, electric_off_peak_rate, "
            "total_electric_charges, gas_usage, gas_rate, gas_tier1_usage, gas_tier1_rate, "
            "gas_tier2_usage, gas_tier2_rate, gas_ppp_surcharge, total_gas_charges, overhead. "
            "Derived fields: total_electric_cost (uses total_electric_charges when available), "
            "total_gas_cost (uses total_gas_charges when available), "
            "total_cost (uses total_amount when available). "
            "Stat types: avg, sum, min, max, trend (linear regression slope per month). "
            "For overhead broken down by category (Taxes, Surcharges, Delivery, etc.) use get_overhead_by_category instead."
        ),
        "input_schema": {
            "type": "object",
            "properties": {
                "field": {
                    "type": "string",
                    "description": "The field to compute stats for",
                },
                "stat": {
                    "type": "string",
                    "enum": ["avg", "sum", "min", "max", "trend"],
                    "description": "Statistical operation to perform",
                },
                "periods": {
                    "type": "array",
                    "items": {"type": "string"},
                    "description": "Optional list of YYYY-MM periods to filter. If omitted, all bills are used.",
                },
            },
            "required": ["field", "stat"],
        },
    },
    {
        "name": "get_overhead_by_category",
        "description": (
            "Returns overhead/fees data organised by user-defined categories. "
            "Provides three views: "
            "(1) 'item_categories' — every unique overhead line-item name and its category; "
            "(2) 'monthly_by_category' — per billing-period cost breakdown by category (plus a 'total' column); "
            "(3) 'category_totals' — total spend per category summed across all months. "
            "Categories are taken from user confirmations first, then auto-classified by the local ML model. "
            "Use this tool to answer questions about fees, surcharges, taxes, credits, and how overhead "
            "spending is distributed across categories over time. "
            "Optionally filter to a subset of periods with the 'periods' argument."
        ),
        "input_schema": {
            "type": "object",
            "properties": {
                "periods": {
                    "type": "array",
                    "items": {"type": "string"},
                    "description": "Optional list of YYYY-MM periods to filter. If omitted, all bills are used.",
                }
            },
            "required": [],
        },
    },
    {
        "name": "ask_clarification",
        "description": (
            "Call this when you need more information from the user to answer their question. "
            "This will pause the agent and return your question to the user."
        ),
        "input_schema": {
            "type": "object",
            "properties": {
                "question": {
                    "type": "string",
                    "description": "The clarifying question to ask the user",
                }
            },
            "required": ["question"],
        },
    },
]


# ── Tool Implementations ───────────────────────────────────────────────────────


def _bill_to_dict(bill: BillRecord, include_raw_text: bool = False) -> Dict[str, Any]:
    overhead_details = bill.overhead_details
    if isinstance(overhead_details, str):
        try:
            overhead_details = json.loads(overhead_details)
        except Exception:
            overhead_details = None

    d = {
        "id": bill.id,
        "billing_period": bill.billing_period,
        "billing_year": bill.billing_year,
        "billing_month": bill.billing_month,
        "total_amount": bill.total_amount,
        "total_electric_charges": bill.total_electric_charges,
        "total_gas_charges": bill.total_gas_charges,
        "electric_peak_usage": bill.electric_peak_usage,
        "electric_part_peak_usage": bill.electric_part_peak_usage,
        "electric_off_peak_usage": bill.electric_off_peak_usage,
        "electric_non_peak_usage": bill.electric_non_peak_usage,
        "electric_peak_rate": bill.electric_peak_rate,
        "electric_part_peak_rate": bill.electric_part_peak_rate,
        "electric_off_peak_rate": bill.electric_off_peak_rate,
        "electric_non_peak_rate": bill.electric_non_peak_rate,
        "gas_usage": bill.gas_usage,
        "gas_rate": bill.gas_rate,
        "gas_tier1_usage": bill.gas_tier1_usage,
        "gas_tier1_rate": bill.gas_tier1_rate,
        "gas_tier2_usage": bill.gas_tier2_usage,
        "gas_tier2_rate": bill.gas_tier2_rate,
        "gas_ppp_surcharge": bill.gas_ppp_surcharge,
        "overhead": bill.overhead,
        "overhead_details": overhead_details,
        "parsing_notes": bill.parsing_notes,
    }
    if include_raw_text:
        d["raw_text"] = bill.raw_text
    return d


def _compute_derived(bill_dict: Dict[str, Any], field: str) -> Optional[float]:
    if field == "total_cost":
        # Prefer the actual billed amount
        if bill_dict.get("total_amount") is not None:
            return bill_dict["total_amount"]
        # Next: direct charge fields
        if bill_dict.get("total_electric_charges") and bill_dict.get("total_gas_charges"):
            return bill_dict["total_electric_charges"] + bill_dict["total_gas_charges"]
        elec = _compute_derived(bill_dict, "total_electric_cost") or 0
        gas = _compute_derived(bill_dict, "total_gas_cost") or 0
        overhead = bill_dict.get("overhead") or 0
        total = elec + gas + overhead
        return total if total > 0 else None
    elif field == "total_electric_cost":
        # Prefer direct field
        if bill_dict.get("total_electric_charges") is not None:
            return bill_dict["total_electric_charges"]
        peak = (bill_dict.get("electric_peak_usage") or 0) * (bill_dict.get("electric_peak_rate") or 0)
        non_peak = (bill_dict.get("electric_non_peak_usage") or 0) * (bill_dict.get("electric_non_peak_rate") or 0)
        return peak + non_peak if (peak + non_peak) > 0 else None
    elif field == "total_gas_cost":
        # Prefer direct field
        if bill_dict.get("total_gas_charges") is not None:
            return bill_dict["total_gas_charges"]
        usage = bill_dict.get("gas_usage")
        rate = bill_dict.get("gas_rate")
        if usage and rate:
            return usage * rate
        return None
    return None


def _linear_regression_slope(values: List[float]) -> float:
    n = len(values)
    if n < 2:
        return 0.0
    x_mean = (n - 1) / 2.0
    y_mean = sum(values) / n
    numerator = sum((i - x_mean) * (v - y_mean) for i, v in enumerate(values))
    denominator = sum((i - x_mean) ** 2 for i in range(n))
    if denominator == 0:
        return 0.0
    return numerator / denominator


def get_available_periods(db: Session) -> str:
    bills = db.query(BillRecord.billing_period).order_by(BillRecord.billing_period).all()
    periods = [b.billing_period for b in bills]
    return json.dumps({"periods": periods, "count": len(periods)})


def get_all_bills(db: Session) -> str:
    # Excludes raw_text to keep context size manageable
    bills = db.query(BillRecord).order_by(BillRecord.billing_period).all()
    return json.dumps([_bill_to_dict(b, include_raw_text=False) for b in bills])


def get_bill_by_period(period: str, db: Session) -> str:
    bill = db.query(BillRecord).filter(BillRecord.billing_period == period).first()
    if not bill:
        return json.dumps({"error": f"No bill found for period {period}"})
    return json.dumps(_bill_to_dict(bill, include_raw_text=True))


def get_bills_by_date_range(start_period: str, end_period: str, db: Session) -> str:
    bills = (
        db.query(BillRecord)
        .filter(BillRecord.billing_period >= start_period, BillRecord.billing_period <= end_period)
        .order_by(BillRecord.billing_period)
        .all()
    )
    return json.dumps([_bill_to_dict(b, include_raw_text=False) for b in bills])


def calculate_stats(field: str, stat: str, db: Session, periods: Optional[List[str]] = None) -> str:
    query = db.query(BillRecord).order_by(BillRecord.billing_period)
    if periods:
        query = query.filter(BillRecord.billing_period.in_(periods))
    bills = query.all()

    derived_fields = {"total_electric_cost", "total_gas_cost", "total_cost"}

    values_with_periods = []
    for bill in bills:
        b = _bill_to_dict(bill)
        if field in derived_fields:
            val = _compute_derived(b, field)
        else:
            val = b.get(field)
        if val is not None:
            values_with_periods.append((bill.billing_period, float(val)))

    if not values_with_periods:
        return json.dumps({"error": f"No data available for field '{field}'", "field": field, "stat": stat})

    values = [v for _, v in values_with_periods]

    result: Dict[str, Any] = {"field": field, "stat": stat, "n": len(values)}

    if stat == "avg":
        result["value"] = sum(values) / len(values)
    elif stat == "sum":
        result["value"] = sum(values)
    elif stat == "min":
        idx = values.index(min(values))
        result["value"] = min(values)
        result["period"] = values_with_periods[idx][0]
    elif stat == "max":
        idx = values.index(max(values))
        result["value"] = max(values)
        result["period"] = values_with_periods[idx][0]
    elif stat == "trend":
        slope = _linear_regression_slope(values)
        result["value"] = slope
        result["interpretation"] = f"${slope:+.2f}/month trend"

    return json.dumps(result)


def get_overhead_by_category(db: Session, periods: Optional[List[str]] = None) -> str:
    """
    Returns overhead data organised by category:
    - item_categories: {item_name: category} for all unique items seen across bills
    - monthly_by_category: [{period, <cat>: $, ..., total: $}] ordered ascending
    - category_totals: {category: total_$} summed across all months
    """
    query = db.query(BillRecord).order_by(BillRecord.billing_period)
    if periods:
        query = query.filter(BillRecord.billing_period.in_(periods))
    bills = query.all()

    # Collect all unique item names from overhead_details
    all_items: Dict[str, float] = {}  # item_name → last seen amount (for uniqueness)
    for bill in bills:
        details = bill.overhead_details
        if isinstance(details, str):
            try:
                details = json.loads(details)
            except Exception:
                details = None
        if isinstance(details, dict):
            for name in details:
                all_items.setdefault(name, 0.0)

    # Load confirmed categories from DB, then classify all items
    confirmed = {
        r.item_name: r.category
        for r in db.query(OverheadCategory).filter(OverheadCategory.confirmed == True).all()
    }
    item_categories = {k: (confirmed.get(k) or "Uncategorized") for k in all_items.keys()}

    # Build monthly breakdown
    monthly: List[Dict[str, Any]] = []
    all_categories: set = set(item_categories.values())

    for bill in bills:
        details = bill.overhead_details
        if isinstance(details, str):
            try:
                details = json.loads(details)
            except Exception:
                details = None
        if not isinstance(details, dict):
            details = {}

        cat_sums: Dict[str, float] = {}
        total = 0.0
        for name, amount in details.items():
            cat = item_categories.get(name, "Uncategorized")
            cat_sums[cat] = round(cat_sums.get(cat, 0.0) + float(amount), 2)
            total += float(amount)

        row: Dict[str, Any] = {"period": bill.billing_period}
        row.update(cat_sums)
        row["total"] = round(total, 2)
        monthly.append(row)

    # Aggregate category totals
    cat_totals: Dict[str, float] = {}
    for row in monthly:
        for key, val in row.items():
            if key in ("period", "total"):
                continue
            cat_totals[key] = round(cat_totals.get(key, 0.0) + val, 2)

    return json.dumps({
        "item_categories": item_categories,
        "monthly_by_category": monthly,
        "category_totals": cat_totals,
        "categories": sorted(all_categories),
        "periods_included": [b.billing_period for b in bills],
    })


def ask_clarification(question: str) -> str:
    return json.dumps({"clarification_needed": True, "question": question})


def dispatch_tool(name: str, tool_input: Dict[str, Any], db: Session) -> str:
    if name == "get_available_periods":
        return get_available_periods(db)
    elif name == "get_all_bills":
        return get_all_bills(db)
    elif name == "get_bill_by_period":
        return get_bill_by_period(tool_input["period"], db)
    elif name == "get_bills_by_date_range":
        return get_bills_by_date_range(tool_input["start_period"], tool_input["end_period"], db)
    elif name == "calculate_stats":
        return calculate_stats(
            field=tool_input["field"],
            stat=tool_input["stat"],
            db=db,
            periods=tool_input.get("periods"),
        )
    elif name == "get_overhead_by_category":
        return get_overhead_by_category(db=db, periods=tool_input.get("periods"))
    elif name == "ask_clarification":
        return ask_clarification(tool_input["question"])
    else:
        return json.dumps({"error": f"Unknown tool: {name}"})
