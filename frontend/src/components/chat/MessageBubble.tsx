"use client";

import { UIMessage } from "@/lib/types";
import ThinkingBlock from "./ThinkingBlock";
import ToolCallDisplay from "./ToolCallDisplay";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

interface Props {
  message: UIMessage;
}

function WorkingIndicator({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-2 text-sm text-slate-500 bg-white border border-slate-200 rounded-2xl rounded-tl-sm px-4 py-2.5">
      <span>{label}</span>
      <span className="flex gap-0.5">
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className="w-1.5 h-1.5 bg-slate-400 rounded-full animate-bounce"
            style={{ animationDelay: `${i * 150}ms` }}
          />
        ))}
      </span>
    </div>
  );
}

export default function MessageBubble({ message }: Props) {
  const isUser = message.role === "user";

  if (isUser) {
    return (
      <div className="flex justify-end">
        <div className="max-w-[75%] bg-blue-600 text-white rounded-2xl rounded-tr-sm px-4 py-2.5 text-sm">
          {message.textContent}
        </div>
      </div>
    );
  }

  const hasThinking = !!message.thinkingContent;
  const hasToolCalls = (message.toolCalls?.length ?? 0) > 0;
  const hasText = !!message.textContent;
  const isStreaming = !!message.isStreaming;

  // Determine working status label
  let workingLabel = "Working";
  if (isStreaming && !hasText) {
    if (hasToolCalls) {
      const lastTool = message.toolCalls![message.toolCalls!.length - 1];
      if (lastTool.summary === undefined) {
        workingLabel = `Calling ${lastTool.toolName}`;
      } else {
        workingLabel = "Analyzing results";
      }
    } else if (hasThinking) {
      workingLabel = "Thinking";
    }
  }

  return (
    <div className="flex justify-start">
      <div className="max-w-[85%] space-y-1">
        {hasThinking && (
          <ThinkingBlock
            content={message.thinkingContent!}
            isStreaming={isStreaming && !hasText}
          />
        )}
        {message.toolCalls?.map((tc, i) => (
          <ToolCallDisplay key={i} toolCall={tc} />
        ))}
        {hasText ? (
          <div className="bg-white border border-slate-200 rounded-2xl rounded-tl-sm px-4 py-2.5 text-sm text-slate-800">
            <div className="prose prose-sm prose-slate max-w-none
              prose-p:my-1 prose-p:leading-relaxed
              prose-headings:font-semibold prose-headings:text-slate-900
              prose-h1:text-base prose-h2:text-sm prose-h3:text-sm
              prose-ul:my-1 prose-ul:pl-4 prose-ol:my-1 prose-ol:pl-4
              prose-li:my-0.5
              prose-code:bg-slate-100 prose-code:px-1 prose-code:py-0.5 prose-code:rounded prose-code:text-xs prose-code:font-mono prose-code:text-slate-700 prose-code:before:content-none prose-code:after:content-none
              prose-pre:bg-slate-100 prose-pre:rounded-lg prose-pre:p-3 prose-pre:overflow-x-auto
              prose-blockquote:border-l-2 prose-blockquote:border-slate-300 prose-blockquote:pl-3 prose-blockquote:text-slate-600 prose-blockquote:not-italic
              prose-strong:font-semibold prose-strong:text-slate-900
              prose-table:text-xs prose-th:font-semibold prose-th:text-left
              prose-a:text-blue-600 prose-a:no-underline hover:prose-a:underline">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>
                {message.textContent}
              </ReactMarkdown>
            </div>
            {isStreaming && (
              <span className="inline-block w-0.5 h-4 bg-slate-400 ml-0.5 animate-pulse align-text-bottom" />
            )}
          </div>
        ) : isStreaming ? (
          <WorkingIndicator label={workingLabel} />
        ) : null}
      </div>
    </div>
  );
}
