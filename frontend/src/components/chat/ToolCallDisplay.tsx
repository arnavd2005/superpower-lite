"use client";

import { Wrench, CheckCircle } from "lucide-react";
import { UIToolCall } from "@/lib/types";

interface Props {
  toolCall: UIToolCall;
}

export default function ToolCallDisplay({ toolCall }: Props) {
  return (
    <div className="flex items-start gap-2 text-xs border border-slate-200 bg-slate-50 rounded-lg px-3 py-2 my-1">
      {toolCall.summary ? (
        <CheckCircle className="w-3.5 h-3.5 text-green-500 mt-0.5 flex-shrink-0" />
      ) : (
        <Wrench className="w-3.5 h-3.5 text-slate-400 mt-0.5 flex-shrink-0 animate-spin" />
      )}
      <div className="min-w-0">
        <span className="font-mono font-medium text-slate-700">{toolCall.toolName}</span>
        {toolCall.toolInput && Object.keys(toolCall.toolInput).length > 0 && (
          <span className="text-slate-400 ml-1">
            ({Object.entries(toolCall.toolInput)
              .map(([k, v]) => `${k}=${JSON.stringify(v)}`)
              .join(", ")})
          </span>
        )}
        {toolCall.summary && (
          <p className="text-slate-500 mt-0.5 truncate">{toolCall.summary}</p>
        )}
      </div>
    </div>
  );
}
