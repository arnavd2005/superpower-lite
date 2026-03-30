import hashlib
import json
from datetime import datetime
from typing import List, Optional

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from sqlalchemy.orm import Session

from database import get_db
from models import BillRecord
from schemas import (
    BillRecordSchema,
    BillUploadResponse,
    BulkDeleteRequest,
    BulkDeleteResponse,
    SummaryStatsSchema,
)
from services.pdf_parser import parse_bill_with_claude

router = APIRouter()


def _overhead_to_db(overhead_details) -> Optional[str]:
    if isinstance(overhead_details, dict):
        return json.dumps(overhead_details)
    return None


def _apply_bill_data(record: BillRecord, bill_data, file_hash: str) -> None:
    """Write parsed bill fields onto a BillRecord (new or existing)."""
    record.filename = bill_data.filename
    record.file_hash = file_hash
    record.billing_period = bill_data.billing_period
    record.billing_year = bill_data.billing_year
    record.billing_month = bill_data.billing_month
    record.total_amount = bill_data.total_amount
    record.total_electric_charges = bill_data.total_electric_charges
    record.total_gas_charges = bill_data.total_gas_charges
    record.electric_peak_usage = bill_data.electric_peak_usage
    record.electric_part_peak_usage = bill_data.electric_part_peak_usage
    record.electric_off_peak_usage = bill_data.electric_off_peak_usage
    record.electric_non_peak_usage = bill_data.electric_non_peak_usage
    record.electric_peak_rate = bill_data.electric_peak_rate
    record.electric_part_peak_rate = bill_data.electric_part_peak_rate
    record.electric_off_peak_rate = bill_data.electric_off_peak_rate
    record.electric_non_peak_rate = bill_data.electric_non_peak_rate
    record.gas_usage = bill_data.gas_usage
    record.gas_rate = bill_data.gas_rate
    record.gas_tier1_usage = bill_data.gas_tier1_usage
    record.gas_tier1_rate = bill_data.gas_tier1_rate
    record.gas_tier2_usage = bill_data.gas_tier2_usage
    record.gas_tier2_rate = bill_data.gas_tier2_rate
    record.gas_ppp_surcharge = bill_data.gas_ppp_surcharge
    record.overhead = bill_data.overhead
    record.overhead_details = _overhead_to_db(bill_data.overhead_details)
    record.raw_text = bill_data.raw_text
    record.parsing_notes = bill_data.parsing_notes


@router.post("/upload", response_model=BillUploadResponse)
async def upload_bill(file: UploadFile = File(...), db: Session = Depends(get_db)):
    if not file.filename or not file.filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF files are accepted")

    pdf_bytes = await file.read()
    if len(pdf_bytes) == 0:
        raise HTTPException(status_code=400, detail="Empty file")

    file_hash = hashlib.sha256(pdf_bytes).hexdigest()

    # ── Dedup: identical file already exists ──────────────────────────────────
    existing_hash = db.query(BillRecord).filter(BillRecord.file_hash == file_hash).first()
    if existing_hash:
        schema = BillRecordSchema.model_validate(existing_hash)
        return BillUploadResponse(
            **schema.model_dump(),
            action="skipped",
            message=f"Identical file already uploaded for {existing_hash.billing_period}",
        )

    # ── Parse ─────────────────────────────────────────────────────────────────
    try:
        bill_data = parse_bill_with_claude(pdf_bytes, file.filename, db=db)
    except Exception as e:
        err_str = str(e)
        if "credit balance is too low" in err_str or "insufficient_quota" in err_str:
            detail = (
                "PDF could not be parsed by local parser and Claude API credits are exhausted. "
                "Add credits at console.anthropic.com/billing, or this bill format requires AI parsing."
            )
        elif "API key" in err_str or "api_key" in err_str.lower():
            detail = "ANTHROPIC_API_KEY not configured. Set it in backend/.env to parse this bill format."
        else:
            detail = f"Failed to parse bill: {err_str}"
        raise HTTPException(status_code=422, detail=detail)

    # ── Upsert: update if period exists, create otherwise ────────────────────
    existing_period = (
        db.query(BillRecord)
        .filter(BillRecord.billing_period == bill_data.billing_period)
        .first()
    )

    if existing_period:
        _apply_bill_data(existing_period, bill_data, file_hash)
        db.commit()
        db.refresh(existing_period)
        schema = BillRecordSchema.model_validate(existing_period)
        return BillUploadResponse(
            **schema.model_dump(),
            action="updated",
            message=f"Bill for {bill_data.billing_period} updated with new data",
        )
    else:
        new_bill = BillRecord()
        _apply_bill_data(new_bill, bill_data, file_hash)
        db.add(new_bill)
        db.commit()
        db.refresh(new_bill)
        schema = BillRecordSchema.model_validate(new_bill)
        return BillUploadResponse(
            **schema.model_dump(),
            action="created",
            message=f"Bill for {bill_data.billing_period} added",
        )


@router.delete("/bulk", response_model=BulkDeleteResponse)
def bulk_delete_bills(request: BulkDeleteRequest, db: Session = Depends(get_db)):
    if not request.ids:
        return BulkDeleteResponse(deleted=0)
    deleted = (
        db.query(BillRecord)
        .filter(BillRecord.id.in_(request.ids))
        .delete(synchronize_session=False)
    )
    db.commit()
    return BulkDeleteResponse(deleted=deleted)


@router.get("/stats/summary", response_model=SummaryStatsSchema)
def get_summary_stats(db: Session = Depends(get_db)):
    bills = db.query(BillRecord).order_by(BillRecord.billing_period).all()

    if not bills:
        return SummaryStatsSchema(total_bills=0, months_of_data=0)

    current_year = datetime.utcnow().year
    total_costs = []
    ytd_electric = 0.0
    ytd_gas = 0.0

    for bill in bills:
        electric_cost = 0.0
        if bill.electric_peak_usage and bill.electric_peak_rate:
            electric_cost += bill.electric_peak_usage * bill.electric_peak_rate
        if bill.electric_non_peak_usage and bill.electric_non_peak_rate:
            electric_cost += bill.electric_non_peak_usage * bill.electric_non_peak_rate

        gas_cost = 0.0
        if bill.gas_usage and bill.gas_rate:
            gas_cost = bill.gas_usage * bill.gas_rate

        overhead = bill.overhead or 0.0
        total = bill.total_amount if bill.total_amount else (electric_cost + gas_cost + overhead)
        total_costs.append((bill.billing_period, total))

        if bill.billing_year == current_year:
            ytd_electric += electric_cost
            ytd_gas += gas_cost

    amounts = [t for _, t in total_costs]
    avg = sum(amounts) / len(amounts) if amounts else None
    max_amount = max(amounts) if amounts else None
    min_amount = min(amounts) if amounts else None
    max_period = total_costs[amounts.index(max_amount)][0] if max_amount is not None else None
    min_period = total_costs[amounts.index(min_amount)][0] if min_amount is not None else None

    return SummaryStatsSchema(
        total_bills=len(bills),
        avg_monthly_cost=round(avg, 2) if avg else None,
        max_bill_amount=round(max_amount, 2) if max_amount else None,
        max_bill_period=max_period,
        min_bill_amount=round(min_amount, 2) if min_amount else None,
        min_bill_period=min_period,
        ytd_electric_cost=round(ytd_electric, 2) if ytd_electric else None,
        ytd_gas_cost=round(ytd_gas, 2) if ytd_gas else None,
        months_of_data=len(bills),
    )


@router.get("/", response_model=List[BillRecordSchema])
def list_bills(db: Session = Depends(get_db)):
    bills = db.query(BillRecord).order_by(BillRecord.billing_period.desc()).all()
    return [BillRecordSchema.model_validate(b) for b in bills]


@router.get("/{bill_id}", response_model=BillRecordSchema)
def get_bill(bill_id: int, db: Session = Depends(get_db)):
    bill = db.query(BillRecord).filter(BillRecord.id == bill_id).first()
    if not bill:
        raise HTTPException(status_code=404, detail="Bill not found")
    return BillRecordSchema.model_validate(bill)


@router.delete("/{bill_id}", status_code=204)
def delete_bill(bill_id: int, db: Session = Depends(get_db)):
    bill = db.query(BillRecord).filter(BillRecord.id == bill_id).first()
    if not bill:
        raise HTTPException(status_code=404, detail="Bill not found")
    db.delete(bill)
    db.commit()
