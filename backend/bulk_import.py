#!/usr/bin/env python3
"""
Bulk import PDFs from ../bill_import/ directory.
Run from the backend/ directory:
    python bulk_import.py [--reimport]

--reimport  Delete existing bills and re-parse all PDFs (use after schema changes)
"""
import sys
import os
import json
import hashlib
import argparse

sys.path.insert(0, os.path.dirname(__file__))

from pathlib import Path
from database import init_db, SessionLocal
from services.pdf_parser import parse_bill_with_claude
from models import BillRecord


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--reimport", action="store_true",
                        help="Delete all existing bills and re-parse from scratch")
    args = parser.parse_args()

    init_db()
    bill_import_dir = Path(__file__).parent.parent / "bill_import"

    if not bill_import_dir.exists():
        print(f"Directory not found: {bill_import_dir}")
        return

    pdfs = sorted(bill_import_dir.glob("*.pdf"))
    print(f"Found {len(pdfs)} PDFs in {bill_import_dir}")

    db = SessionLocal()
    try:
        if args.reimport:
            count = db.query(BillRecord).delete()
            db.commit()
            print(f"Deleted {count} existing bills.\n")

        ok = skipped = failed = 0
        for pdf_path in pdfs:
            print(f"Processing: {pdf_path.name} ... ", end="", flush=True)
            try:
                pdf_bytes = pdf_path.read_bytes()
                file_hash = hashlib.sha256(pdf_bytes).hexdigest()

                # Skip identical file
                if db.query(BillRecord).filter(BillRecord.file_hash == file_hash).first():
                    print("SKIP (identical file already imported)")
                    skipped += 1
                    continue

                bill_data = parse_bill_with_claude(pdf_bytes, pdf_path.name)
                overhead_details_db = json.dumps(bill_data.overhead_details) if isinstance(bill_data.overhead_details, dict) else None

                fields = dict(
                    filename=bill_data.filename,
                    file_hash=file_hash,
                    billing_period=bill_data.billing_period,
                    billing_year=bill_data.billing_year,
                    billing_month=bill_data.billing_month,
                    total_amount=bill_data.total_amount,
                    electric_peak_usage=bill_data.electric_peak_usage,
                    electric_non_peak_usage=bill_data.electric_non_peak_usage,
                    electric_peak_rate=bill_data.electric_peak_rate,
                    electric_non_peak_rate=bill_data.electric_non_peak_rate,
                    gas_usage=bill_data.gas_usage,
                    gas_rate=bill_data.gas_rate,
                    overhead=bill_data.overhead,
                    overhead_details=overhead_details_db,
                    raw_text=bill_data.raw_text,
                    parsing_notes=bill_data.parsing_notes,
                )

                existing = db.query(BillRecord).filter(BillRecord.billing_period == bill_data.billing_period).first()
                if existing:
                    for k, v in fields.items():
                        setattr(existing, k, v)
                    action = "UPDATED"
                else:
                    db.add(BillRecord(**fields))
                    action = "OK"

                db.commit()
                total_str = f"${bill_data.total_amount:.2f}" if bill_data.total_amount else "total=?"
                print(f"{action}  {bill_data.billing_period}  {total_str}")
                ok += 1

            except Exception as e:
                db.rollback()
                print(f"FAIL: {e}")
                failed += 1

        print(f"\nDone: {ok} imported, {skipped} skipped, {failed} failed")

    finally:
        db.close()


if __name__ == "__main__":
    main()
