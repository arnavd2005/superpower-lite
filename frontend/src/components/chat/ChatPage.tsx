"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { v4 as uuidv4 } from "uuid";
import { Trash2, X } from "lucide-react";
import { getChatStreamUrl, clearChatHistory } from "@/lib/api";
import { parseSSEStream } from "@/lib/sse";
import { UIMessage, UIToolCall } from "@/lib/types";
import MessageBubble from "./MessageBubble";
import ChatInput from "./ChatInput";
import LoadingSpinner from "@/components/ui/LoadingSpinner";

function getSessionId(): string {
  if (typeof window === "undefined") return uuidv4();
  let id = localStorage.getItem("chat_session_id");
  if (!id) {
    id = uuidv4();
    localStorage.setItem("chat_session_id", id);
  }
  return id;
}

export default function ChatPage({ onClose }: { onClose?: () => void }) {
  const [messages, setMessages] = useState<UIMessage[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const sessionId = useRef<string>("");
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    sessionId.current = getSessionId();
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const sendMessage = useCallback(async (text: string) => {
    if (isStreaming) return;

    const userMsg: UIMessage = {
      id: uuidv4(),
      role: "user",
      textContent: text,
    };

    const assistantMsgId = uuidv4();
    const assistantMsg: UIMessage = {
      id: assistantMsgId,
      role: "assistant",
      textContent: "",
      thinkingContent: "",
      toolCalls: [],
      isStreaming: true,
    };

    setMessages((prev) => [...prev, userMsg, assistantMsg]);
    setIsStreaming(true);

    try {
      const response = await fetch(getChatStreamUrl(), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session_id: sessionId.current, message: text }),
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      let currentThinking = "";
      let currentText = "";
      let toolCalls: UIToolCall[] = [];
      let pendingToolCall: UIToolCall | null = null;

      for await (const event of parseSSEStream(response)) {
        if (event.type === "thinking_delta") {
          currentThinking += event.content ?? "";
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId
                ? { ...m, thinkingContent: currentThinking }
                : m
            )
          );
        } else if (event.type === "thinking_complete") {
          // Thinking block complete — no action needed
        } else if (event.type === "tool_call") {
          const newToolCall: import("@/lib/types").UIToolCall = {
            id: event.id ?? crypto.randomUUID(),
            toolName: event.tool_name ?? "",
            toolInput: event.tool_input,
            summary: undefined,
          };
          toolCalls = [...toolCalls, newToolCall];
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId ? { ...m, toolCalls: [...toolCalls] } : m
            )
          );
        } else if (event.type === "tool_result") {
          // Match by tool_use_id for accurate pairing
          const resultId = event.id;
          toolCalls = toolCalls.map((tc) =>
            tc.id === resultId
              ? { ...tc, summary: event.summary ?? "" }
              : tc
          );
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId ? { ...m, toolCalls: [...toolCalls] } : m
            )
          );
        } else if (event.type === "text_delta") {
          currentText += event.content ?? "";
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId ? { ...m, textContent: currentText } : m
            )
          );
        } else if (event.type === "done") {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId ? { ...m, isStreaming: false } : m
            )
          );
          break;
        } else if (event.type === "error") {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId
                ? {
                    ...m,
                    textContent: currentText || `Error: ${event.message}`,
                    isStreaming: false,
                  }
                : m
            )
          );
          break;
        }
      }
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : "Unknown error";
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantMsgId
            ? { ...m, textContent: `Error: ${errMsg}`, isStreaming: false }
            : m
        )
      );
    } finally {
      setIsStreaming(false);
    }
  }, [isStreaming]);

  async function handleClear() {
    if (!confirm("Clear conversation history?")) return;
    try {
      await clearChatHistory(sessionId.current);
      setMessages([]);
    } catch {
      // ignore
    }
  }

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="border-b border-slate-200 bg-white px-6 py-4 flex items-center justify-between flex-shrink-0">
        <div>
          <h1 className="text-lg font-bold text-slate-900">AI Chat</h1>
          <p className="text-xs text-slate-500">Ask questions about your utility bills</p>
        </div>
        <div className="flex items-center gap-3">
          {isStreaming && <LoadingSpinner size="sm" />}
          <button
            onClick={handleClear}
            className="flex items-center gap-1.5 text-xs text-slate-500 hover:text-red-500 transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear
          </button>
          {onClose && (
            <button
              onClick={onClose}
              className="md:hidden flex items-center justify-center w-8 h-8 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
              aria-label="Close chat"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
        {messages.length === 0 && (
          <div className="flex flex-col items-center py-10 gap-5">
            <div className="text-center text-slate-400">
              <p className="text-sm font-medium mb-1">Ask me anything about your bills</p>
              <p className="text-xs">Select a question below or type your own</p>
            </div>
            <div className="flex flex-col gap-2 w-full">
              {[
                "Explain this month's bill to me",
                "How am I doing on energy this quarter?",
                "Why are my rates fluctuating so much month to month?",
                "Compare my gas usage over the last 6 months",
                "Compare my electricity usage this year over last year",
              ].map((q) => (
                <button
                  key={q}
                  onClick={() => sendMessage(q)}
                  className="text-left text-xs text-slate-600 bg-white border border-slate-200 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 rounded-xl px-4 py-2.5 transition-colors leading-snug"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        )}
        {messages.map((msg) => (
          <MessageBubble key={msg.id} message={msg} />
        ))}
        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <div className="flex-shrink-0 border-t border-slate-200 bg-white px-6 py-4">
        <ChatInput onSend={sendMessage} disabled={isStreaming} />
      </div>
    </div>
  );
}
