from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import sessionmaker, Session
from typing import Generator
from models import Base
from config import get_settings


settings = get_settings()

engine = create_engine(
    settings.database_url,
    connect_args={"check_same_thread": False} if "sqlite" in settings.database_url else {},
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


def init_db() -> None:
    Base.metadata.create_all(bind=engine)
    # Add new columns to existing tables without data loss
    if "sqlite" in settings.database_url:
        inspector = inspect(engine)
        try:
            existing = {c["name"] for c in inspector.get_columns("bill_records")}
            new_columns = [
                ("total_amount", "FLOAT"),
                ("file_hash", "VARCHAR"),
                ("electric_part_peak_usage", "FLOAT"),
                ("electric_off_peak_usage", "FLOAT"),
                ("electric_part_peak_rate", "FLOAT"),
                ("electric_off_peak_rate", "FLOAT"),
                ("total_electric_charges", "FLOAT"),
                ("gas_tier1_usage", "FLOAT"),
                ("gas_tier1_rate", "FLOAT"),
                ("gas_tier2_usage", "FLOAT"),
                ("gas_tier2_rate", "FLOAT"),
                ("gas_ppp_surcharge", "FLOAT"),
                ("total_gas_charges", "FLOAT"),
            ]
            with engine.connect() as conn:
                for col_name, col_type in new_columns:
                    if col_name not in existing:
                        conn.execute(text(f"ALTER TABLE bill_records ADD COLUMN {col_name} {col_type}"))
                conn.commit()
        except Exception:
            pass
        # overhead_categories table is created by Base.metadata.create_all above
        # but ensure it exists if created before this model was added
        try:
            tables = inspector.get_table_names()
            if "overhead_categories" not in tables:
                with engine.connect() as conn:
                    conn.execute(text(
                        "CREATE TABLE IF NOT EXISTS overhead_categories ("
                        "id INTEGER PRIMARY KEY AUTOINCREMENT, "
                        "item_name VARCHAR NOT NULL UNIQUE, "
                        "category VARCHAR NOT NULL, "
                        "confirmed BOOLEAN NOT NULL DEFAULT 0, "
                        "updated_at DATETIME"
                        ")"
                    ))
                    conn.commit()
        except Exception:
            pass



def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
