from sqlalchemy import Boolean, Column, Integer, Float, String, DateTime, Text
from sqlalchemy.ext.declarative import declarative_base
from datetime import datetime

Base = declarative_base()


class BillRecord(Base):
    __tablename__ = "bill_records"

    id = Column(Integer, primary_key=True, index=True)
    filename = Column(String, nullable=False)
    upload_date = Column(DateTime, default=datetime.utcnow)
    billing_period = Column(String, nullable=False)  # "YYYY-MM"
    billing_year = Column(Integer, nullable=False)
    billing_month = Column(Integer, nullable=False)  # 1-12

    # Electric usage — 3-tier TOU breakdown
    electric_peak_usage = Column(Float, nullable=True)          # kWh on-peak
    electric_part_peak_usage = Column(Float, nullable=True)     # kWh part-peak
    electric_off_peak_usage = Column(Float, nullable=True)      # kWh off-peak
    electric_non_peak_usage = Column(Float, nullable=True)      # kWh part-peak + off-peak (legacy sum)
    electric_peak_rate = Column(Float, nullable=True)           # $/kWh on-peak (PGE delivery)
    electric_part_peak_rate = Column(Float, nullable=True)      # $/kWh part-peak (PGE delivery)
    electric_off_peak_rate = Column(Float, nullable=True)       # $/kWh off-peak (PGE delivery)
    electric_non_peak_rate = Column(Float, nullable=True)       # $/kWh weighted avg non-peak (legacy)
    total_electric_charges = Column(Float, nullable=True)       # Total $ from bill (PGE + SVCE)

    # Gas usage — tiered breakdown
    gas_usage = Column(Float, nullable=True)            # total therms
    gas_rate = Column(Float, nullable=True)             # $/therm effective avg
    gas_tier1_usage = Column(Float, nullable=True)      # therms at tier 1
    gas_tier1_rate = Column(Float, nullable=True)       # $/therm tier 1
    gas_tier2_usage = Column(Float, nullable=True)      # therms at tier 2
    gas_tier2_rate = Column(Float, nullable=True)       # $/therm tier 2
    gas_ppp_surcharge = Column(Float, nullable=True)    # total $ PPP surcharge
    total_gas_charges = Column(Float, nullable=True)    # Total $ from bill

    # Dedup: SHA-256 hash of the raw PDF bytes
    file_hash = Column(String, nullable=True, index=True)

    # Actual total from bill (most reliable cost figure)
    total_amount = Column(Float, nullable=True)      # Amount due as printed on bill

    # Overhead: all additional fees/charges combined (taxes, delivery fees, etc.)
    overhead = Column(Float, nullable=True)
    overhead_details = Column(Text, nullable=True)  # JSON: {name: amount, ...}

    # Raw extracted text for AI context
    raw_text = Column(Text, nullable=True)

    # Parsing notes (what was found/not found)
    parsing_notes = Column(Text, nullable=True)


class OverheadCategory(Base):
    """Stores user-confirmed and auto-classified overhead line-item categories."""
    __tablename__ = "overhead_categories"

    id = Column(Integer, primary_key=True, index=True)
    item_name = Column(String, nullable=False, unique=True, index=True)
    category = Column(String, nullable=False)
    confirmed = Column(Boolean, nullable=False, default=False)  # True = user-set
    updated_at = Column(DateTime, default=datetime.utcnow)


class ChatMessage(Base):
    __tablename__ = "chat_messages"

    id = Column(Integer, primary_key=True, index=True)
    session_id = Column(String, nullable=False, index=True)
    role = Column(String, nullable=False)  # "user" or "assistant"
    content = Column(Text, nullable=False)
    timestamp = Column(DateTime, default=datetime.utcnow)


