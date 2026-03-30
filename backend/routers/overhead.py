from typing import Dict, List, Optional

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.orm import Session

from database import get_db
from models import OverheadCategory

router = APIRouter()


class SetCategoryRequest(BaseModel):
    item_name: str
    category: str


class ClassifyRequest(BaseModel):
    item_names: List[str]


def _confirmed_map(db: Session) -> Dict[str, str]:
    rows = db.query(OverheadCategory).filter(OverheadCategory.confirmed == True).all()
    return {r.item_name: r.category for r in rows}


@router.get("/categories", response_model=Dict[str, str])
def get_categories(db: Session = Depends(get_db)):
    """Return all user-confirmed overhead categories."""
    return _confirmed_map(db)


@router.post("/categories")
def set_category(request: SetCategoryRequest, db: Session = Depends(get_db)):
    """Save or update a user-confirmed category for an overhead item name."""
    row = (
        db.query(OverheadCategory)
        .filter(OverheadCategory.item_name == request.item_name)
        .first()
    )
    if row:
        row.category = request.category
        row.confirmed = True
    else:
        row = OverheadCategory(
            item_name=request.item_name,
            category=request.category,
            confirmed=True,
        )
        db.add(row)
    db.commit()
    return {"ok": True}


@router.post("/classify", response_model=Dict[str, Optional[str]])
def classify(request: ClassifyRequest, db: Session = Depends(get_db)):
    """
    Classify overhead item names using confirmed DB entries only.
    Returns {item_name: category_or_null} for every input name.
    """
    if not request.item_names:
        return {}
    confirmed = _confirmed_map(db)
    return {name: confirmed.get(name) for name in request.item_names}
