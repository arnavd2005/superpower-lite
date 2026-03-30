import json
from typing import List

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from database import get_db
from models import ChatMessage
from schemas import ChatMessageSchema, ChatRequestSchema
from services.agent import stream_agent_response

router = APIRouter()


def _build_messages_for_agent(history: List[ChatMessage]) -> List[dict]:
    """Convert DB chat history to Claude API messages format (text only, no thinking blocks)."""
    messages = []
    for msg in history:
        messages.append({"role": msg.role, "content": msg.content})
    return messages


@router.post("/stream")
async def chat_stream(request: ChatRequestSchema, db: Session = Depends(get_db)):
    # Load history
    history = (
        db.query(ChatMessage)
        .filter(ChatMessage.session_id == request.session_id)
        .order_by(ChatMessage.timestamp)
        .all()
    )

    # Build messages for agent
    messages = _build_messages_for_agent(history)
    messages.append({"role": "user", "content": request.message})

    # Save user message to DB
    user_msg = ChatMessage(
        session_id=request.session_id,
        role="user",
        content=request.message,
    )
    db.add(user_msg)
    db.commit()

    # Collect assistant response text for saving to DB
    assistant_text_parts = []

    async def generate():
        async for chunk in stream_agent_response(messages, db):
            # Track text deltas for saving
            try:
                data = json.loads(chunk.removeprefix("data: ").strip())
                if data.get("type") == "text_delta":
                    assistant_text_parts.append(data.get("content", ""))
            except Exception:
                pass
            yield chunk

        # Save assistant message after streaming completes
        full_text = "".join(assistant_text_parts)
        if full_text:
            assistant_msg = ChatMessage(
                session_id=request.session_id,
                role="assistant",
                content=full_text,
            )
            db.add(assistant_msg)
            db.commit()

    return StreamingResponse(
        generate(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )


@router.get("/history/{session_id}", response_model=List[ChatMessageSchema])
def get_history(session_id: str, db: Session = Depends(get_db)):
    messages = (
        db.query(ChatMessage)
        .filter(ChatMessage.session_id == session_id)
        .order_by(ChatMessage.timestamp)
        .all()
    )
    return [ChatMessageSchema.model_validate(m) for m in messages]


@router.delete("/history/{session_id}", status_code=204)
def clear_history(session_id: str, db: Session = Depends(get_db)):
    db.query(ChatMessage).filter(ChatMessage.session_id == session_id).delete()
    db.commit()
