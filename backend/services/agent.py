import json
from typing import AsyncGenerator, List

import anthropic
from sqlalchemy.orm import Session

from config import get_settings
from services.agent_tools import TOOLS, dispatch_tool

settings = get_settings()

AGENT_SYSTEM_PROMPT = """You are an expert analyst for electric and gas utility bills. Your job is to fully answer the user's question using the available tools — never stop halfway.

## Workflow you MUST follow for every question:

1. Call get_available_periods to see what data exists.
2. Call whatever additional tools are needed to gather the relevant data (get_all_bills, calculate_stats, get_bill_by_period, etc.).
3. Analyze the data thoroughly.
4. Provide a complete, specific answer with numbers from the actual bills.

## Rules:
- Never stop after just getting the available periods — always continue to retrieve and analyze the actual bill data.
- Never say "Let me check..." or "I'll look at..." and then stop — always complete the analysis in the same response.
- Use only data from the user's actual bills. No industry averages or guesses.
- Show your math: usage × rate + overhead = total cost.
- Reference specific billing periods (YYYY-MM) when making comparisons.
- If data is missing or null for a field, say so clearly.
- If you need clarification, call ask_clarification instead of guessing.
- Round dollar amounts to 2 decimal places.
"""


def _build_sse_event(event_type: str, data: dict) -> str:
    payload = {"type": event_type, **data}
    return f"data: {json.dumps(payload)}\n\n"


async def stream_agent_response(
    messages: List[dict],
    db: Session,
) -> AsyncGenerator[str, None]:
    client = anthropic.AsyncAnthropic(api_key=settings.anthropic_api_key)

    working_messages = list(messages)
    max_iterations = 10

    try:
        for iteration in range(max_iterations):
            # Track SSE events to emit during streaming
            current_tool_input_json = ""
            current_block_idx = -1

            async with client.messages.stream(
                model="claude-opus-4-6",
                max_tokens=16000,
                thinking={"type": "adaptive"},
                system=AGENT_SYSTEM_PROMPT,
                tools=TOOLS,
                messages=working_messages,
            ) as stream:
                async for event in stream:
                    etype = event.type

                    if etype == "content_block_start":
                        block = event.content_block
                        current_block_idx = event.index
                        current_tool_input_json = ""
                        if block.type == "thinking":
                            yield _build_sse_event("thinking_delta", {"content": ""})
                        # tool_use: will emit tool_call when we see its full input at block_stop

                    elif etype == "content_block_delta":
                        delta = event.delta
                        if delta.type == "thinking_delta":
                            yield _build_sse_event("thinking_delta", {"content": delta.thinking})
                        elif delta.type == "text_delta":
                            yield _build_sse_event("text_delta", {"content": delta.text})
                        elif delta.type == "input_json_delta":
                            current_tool_input_json += delta.partial_json

                    elif etype == "content_block_stop":
                        # Emit thinking_complete or tool_call at block boundary
                        pass  # handled via final_message below

                # Get the final message with properly-signed thinking blocks
                # (required for valid multi-turn history)
                final_message = await stream.get_final_message()

            # Emit thinking_complete after stream ends
            for block in final_message.content:
                if block.type == "thinking":
                    yield _build_sse_event("thinking_complete", {})
                    break

            # Build assistant content for message history using the signed blocks
            assistant_content = []
            for block in final_message.content:
                if block.type == "thinking":
                    assistant_content.append({
                        "type": "thinking",
                        "thinking": block.thinking,
                        "signature": block.signature,
                    })
                elif block.type == "text":
                    assistant_content.append({"type": "text", "text": block.text})
                elif block.type == "tool_use":
                    assistant_content.append({
                        "type": "tool_use",
                        "id": block.id,
                        "name": block.name,
                        "input": block.input,
                    })

            working_messages.append({"role": "assistant", "content": assistant_content})

            # Extract tool uses from final message
            tool_uses = [
                (block.id, block.name, block.input)
                for block in final_message.content
                if block.type == "tool_use"
            ]

            # Emit tool_call SSE events (include id for frontend matching)
            for tool_use_id, tool_name, tool_input in tool_uses:
                yield _build_sse_event("tool_call", {"id": tool_use_id, "tool_name": tool_name, "tool_input": tool_input})

            # Execute tools
            if tool_uses:
                tool_results = []
                should_break = False

                for tool_use_id, tool_name, tool_input in tool_uses:
                    result_str = dispatch_tool(tool_name, tool_input, db)

                    try:
                        result_data = json.loads(result_str)
                        if isinstance(result_data, list):
                            summary = f"Retrieved {len(result_data)} records"
                        elif isinstance(result_data, dict):
                            if "error" in result_data:
                                summary = f"Error: {result_data['error']}"
                            elif "periods" in result_data:
                                preview = ", ".join(result_data["periods"][:5])
                                ellipsis = "..." if result_data["count"] > 5 else ""
                                summary = f"Found {result_data['count']} periods: {preview}{ellipsis}"
                            elif "value" in result_data:
                                summary = f"{result_data['stat'].upper()} of {result_data['field']}: {result_data['value']:.2f}"
                            elif "clarification_needed" in result_data:
                                summary = f"Question: {result_data['question']}"
                            else:
                                summary = result_str[:200]
                        else:
                            summary = str(result_data)[:200]
                    except Exception:
                        summary = result_str[:200]

                    yield _build_sse_event("tool_result", {"id": tool_use_id, "tool_name": tool_name, "summary": summary})

                    tool_results.append({
                        "type": "tool_result",
                        "tool_use_id": tool_use_id,
                        "content": result_str,
                    })

                    try:
                        result_data = json.loads(result_str)
                        if isinstance(result_data, dict) and result_data.get("clarification_needed"):
                            yield _build_sse_event("text_delta", {"content": result_data["question"]})
                            should_break = True
                    except Exception:
                        pass

                working_messages.append({"role": "user", "content": tool_results})

                if should_break:
                    break
            else:
                # No tool calls — Claude gave its final answer
                break

            if final_message.stop_reason == "end_turn":
                break

    except Exception as e:
        yield _build_sse_event("error", {"message": str(e)})

    yield _build_sse_event("done", {})
