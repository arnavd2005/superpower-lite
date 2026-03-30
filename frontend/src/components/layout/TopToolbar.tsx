"use client";

import { useState, useRef, useEffect } from "react";
import { Zap, AlertCircle, X, CheckCheck, ChevronDown, MessageSquare } from "lucide-react";
import { useErrors } from "@/contexts/ErrorContext";

interface TopToolbarProps {
  activeTab: "dashboard" | "documents";
  onTabChange: (tab: "dashboard" | "documents") => void;
  chatOpen?: boolean;
  onChatToggle?: () => void;
}

export default function TopToolbar({ activeTab, onTabChange, chatOpen, onChatToggle }: TopToolbarProps) {
  const { errors, dismissError, dismissAll } = useErrors();
  const [open, setOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function handleClick(e: MouseEvent) {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [open]);

  useEffect(() => {
    if (errors.length > 0) setOpen(true);
  }, [errors.length]);

  return (
    <div className="h-12 bg-white border-b border-slate-200 flex items-center px-4 gap-3 flex-shrink-0">
      {/* Brand */}
      <span className="text-sm font-bold text-slate-900 flex items-center gap-1.5 flex-shrink-0">
        <Zap className="w-4 h-4 text-blue-600" />
        <span className="hidden sm:inline">BillTracker</span>
      </span>

      {/* Tabs */}
      <div className="flex items-center gap-1">
        {(["dashboard", "documents"] as const).map((tab) => (
          <button
            key={tab}
            onClick={() => onTabChange(tab)}
            className={`px-3 py-1.5 text-sm rounded-md font-medium transition-colors ${
              activeTab === tab
                ? "bg-blue-600 text-white"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            {tab === "dashboard" ? "Dashboard" : <span><span className="hidden sm:inline">Document </span>Manager</span>}
          </button>
        ))}
      </div>

      {/* Right side */}
      <div className="ml-auto flex items-center gap-2">
        {/* Error badge */}
        {errors.length > 0 && (
          <div ref={panelRef} className="relative">
            <button
              onClick={() => setOpen((v) => !v)}
              className="flex items-center gap-2 px-3 py-1 rounded-full bg-red-600 text-white text-xs font-semibold hover:bg-red-700 transition-colors"
            >
              <AlertCircle className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{errors.length} error{errors.length > 1 ? "s" : ""}</span>
              <span className="sm:hidden">{errors.length}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform ${open ? "rotate-180" : ""}`}
              />
            </button>

            {open && (
              <div className="absolute right-0 mt-1.5 w-[min(420px,90vw)] bg-white rounded-xl shadow-lg border border-red-200 overflow-hidden z-50">
                <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-100">
                  <span className="text-xs font-semibold text-slate-700">
                    {errors.length} Upload Error{errors.length > 1 ? "s" : ""}
                  </span>
                  <button
                    onClick={() => { dismissAll(); setOpen(false); }}
                    className="flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800 transition-colors"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    Dismiss all
                  </button>
                </div>
                <ul className="max-h-72 overflow-y-auto divide-y divide-slate-50">
                  {errors.map((err) => (
                    <li key={err.id} className="flex items-start gap-2.5 px-4 py-2.5">
                      <AlertCircle className="w-3.5 h-3.5 text-red-500 flex-shrink-0 mt-0.5" />
                      <span className="flex-1 text-xs text-slate-700 leading-relaxed">
                        {err.message}
                      </span>
                      <button
                        onClick={() => dismissError(err.id)}
                        className="text-slate-300 hover:text-slate-600 flex-shrink-0"
                        aria-label="Dismiss"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {/* Chat toggle — mobile only */}
        {onChatToggle && (
          <button
            onClick={onChatToggle}
            className={`md:hidden flex items-center justify-center w-9 h-9 rounded-md transition-colors ${
              chatOpen ? "bg-blue-600 text-white" : "text-slate-600 hover:bg-slate-100"
            }`}
            aria-label="Toggle chat"
          >
            <MessageSquare className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
}
