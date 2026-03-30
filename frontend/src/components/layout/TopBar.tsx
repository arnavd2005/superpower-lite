"use client";

import { useState, useRef, useEffect } from "react";
import { AlertCircle, X, CheckCheck, ChevronDown } from "lucide-react";
import { useErrors } from "@/contexts/ErrorContext";

export default function TopBar() {
  const { errors, dismissError, dismissAll } = useErrors();
  const [open, setOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  // Close panel when clicking outside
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

  // Auto-open when new errors arrive
  useEffect(() => {
    if (errors.length > 0) setOpen(true);
  }, [errors.length]);

  if (errors.length === 0) return null;

  return (
    <div className="relative z-50 flex justify-end px-4 py-1.5 bg-red-50 border-b border-red-200">
      <div ref={panelRef} className="relative">
        {/* Badge button */}
        <button
          onClick={() => setOpen((v) => !v)}
          className="flex items-center gap-2 px-3 py-1 rounded-full bg-red-600 text-white text-xs font-semibold hover:bg-red-700 transition-colors"
        >
          <AlertCircle className="w-3.5 h-3.5" />
          {errors.length} error{errors.length > 1 ? "s" : ""}
          <ChevronDown
            className={`w-3.5 h-3.5 transition-transform ${open ? "rotate-180" : ""}`}
          />
        </button>

        {/* Dropdown panel */}
        {open && (
          <div className="absolute right-0 mt-1.5 w-[420px] bg-white rounded-xl shadow-lg border border-red-200 overflow-hidden">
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
    </div>
  );
}
