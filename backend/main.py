from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager
from database import init_db
from routers import bills, chat, overhead


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    yield


app = FastAPI(title="Electric Bill Analysis API", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(bills.router, prefix="/api/bills", tags=["bills"])
app.include_router(chat.router, prefix="/api/chat", tags=["chat"])
app.include_router(overhead.router, prefix="/api/overhead", tags=["overhead"])


@app.get("/")
def root():
    return {"status": "ok", "message": "Electric Bill Analysis API"}
