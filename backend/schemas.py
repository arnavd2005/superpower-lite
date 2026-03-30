from pydantic import BaseModel, field_validator
from typing import Optional, Dict, Any, List, Literal
from datetime import datetime
import json


class BillRecordBase(BaseModel):
    billing_period: str
    billing_year: int
    billing_month: int
    # Electric — 3-tier TOU
    electric_peak_usage: Optional[float] = None
    electric_part_peak_usage: Optional[float] = None
    electric_off_peak_usage: Optional[float] = None
    electric_non_peak_usage: Optional[float] = None       # legacy: part_peak + off_peak
    electric_peak_rate: Optional[float] = None
    electric_part_peak_rate: Optional[float] = None
    electric_off_peak_rate: Optional[float] = None
    electric_non_peak_rate: Optional[float] = None        # legacy weighted avg
    total_electric_charges: Optional[float] = None
    # Gas — tiered
    gas_usage: Optional[float] = None
    gas_rate: Optional[float] = None
    gas_tier1_usage: Optional[float] = None
    gas_tier1_rate: Optional[float] = None
    gas_tier2_usage: Optional[float] = None
    gas_tier2_rate: Optional[float] = None
    gas_ppp_surcharge: Optional[float] = None
    total_gas_charges: Optional[float] = None
    # Totals
    total_amount: Optional[float] = None
    overhead: Optional[float] = None
    overhead_details: Optional[Dict[str, Any]] = None
    raw_text: Optional[str] = None
    parsing_notes: Optional[str] = None


class BillCreateSchema(BillRecordBase):
    filename: str


class BillRecordSchema(BaseModel):
    id: int
    filename: str
    upload_date: datetime
    billing_period: str
    billing_year: int
    billing_month: int
    # Electric
    electric_peak_usage: Optional[float] = None
    electric_part_peak_usage: Optional[float] = None
    electric_off_peak_usage: Optional[float] = None
    electric_non_peak_usage: Optional[float] = None
    electric_peak_rate: Optional[float] = None
    electric_part_peak_rate: Optional[float] = None
    electric_off_peak_rate: Optional[float] = None
    electric_non_peak_rate: Optional[float] = None
    total_electric_charges: Optional[float] = None
    # Gas
    gas_usage: Optional[float] = None
    gas_rate: Optional[float] = None
    gas_tier1_usage: Optional[float] = None
    gas_tier1_rate: Optional[float] = None
    gas_tier2_usage: Optional[float] = None
    gas_tier2_rate: Optional[float] = None
    gas_ppp_surcharge: Optional[float] = None
    total_gas_charges: Optional[float] = None
    # Totals
    total_amount: Optional[float] = None
    overhead: Optional[float] = None
    overhead_details: Optional[Dict[str, Any]] = None
    raw_text: Optional[str] = None
    parsing_notes: Optional[str] = None

    @field_validator("overhead_details", mode="before")
    @classmethod
    def parse_overhead_details(cls, v):
        if isinstance(v, str):
            try:
                return json.loads(v)
            except (json.JSONDecodeError, TypeError):
                return None
        return v

    model_config = {"from_attributes": True}


class SummaryStatsSchema(BaseModel):
    total_bills: int
    avg_monthly_cost: Optional[float] = None
    max_bill_amount: Optional[float] = None
    max_bill_period: Optional[str] = None
    min_bill_amount: Optional[float] = None
    min_bill_period: Optional[str] = None
    ytd_electric_cost: Optional[float] = None
    ytd_gas_cost: Optional[float] = None
    months_of_data: int = 0


class BillUploadResponse(BillRecordSchema):
    action: Literal["created", "updated", "skipped"]
    message: str


class BulkDeleteRequest(BaseModel):
    ids: List[int]


class BulkDeleteResponse(BaseModel):
    deleted: int


class ChatMessageSchema(BaseModel):
    id: int
    session_id: str
    role: str
    content: str
    timestamp: datetime

    model_config = {"from_attributes": True}


class ChatRequestSchema(BaseModel):
    session_id: str
    message: str
