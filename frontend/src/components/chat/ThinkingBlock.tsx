"use client";

import { useState, useEffect } from "react";
import { ChevronDown, ChevronRight, Brain } from "lucide-react";

interface Props {
  content: string;
  isStreaming?: boolean;
}

export default function ThinkingBlock({ content, isStreaming }: Props) {
  // Auto-expand while streaming, collapse when done
  const [expanded, setExpanded] = useState(!!isStreaming);

  useEffect(() => {
    if (isStreaming) setExpanded(true);
  }, [isStreaming]);

  return (
    <div className="border border-purple-200 bg-purple-50 rounded-lg text-xs my-1">
      <button
        onClick={() => setExpanded(!expanded)}
        className="flex items-center gap-2 w-full px-3 py-2 text-purple-700 hover:bg-purple-100 rounded-lg transition-colors"
      >
        <Brain className={`w-3.5 h-3.5 ${isStreaming ? "animate-pulse" : ""}`} />
        <span className="font-medium">
          {isStreaming ? "Thinking…" : "Thinking"}
        </span>
        {expanded ? (
          <ChevronDown className="w-3 h-3 ml-auto" />
        ) : (
          <ChevronRight className="w-3 h-3 ml-auto" />
        )}
      </button>
      {expanded && (
        <div className="px-3 pb-3 pt-1 text-purple-800 whitespace-pre-wrap leading-relaxed font-mono text-xs max-h-64 overflow-y-auto">
          {content}
          {isStreaming && (
            <span className="inline-block w-1.5 h-3 bg-purple-400 ml-0.5 animate-pulse align-text-bottom" />
          )}
        </div>
      )}
    </div>
  );
}
