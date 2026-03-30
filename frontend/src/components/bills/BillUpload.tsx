"use client";

import { useCallback, useState } from "react";
import { Upload, FileText, CheckCircle, AlertCircle, RefreshCw, SkipForward, X } from "lucide-react";
import { uploadBill } from "@/lib/api";
import { BillRecord, BillUploadResponse } from "@/lib/types";
import LoadingSpinner from "@/components/ui/LoadingSpinner";
import { formatPeriod } from "@/lib/utils";
import { useErrors } from "@/contexts/ErrorContext";

interface FileStatus {
  file: File;
  state: "pending" | "processing" | "created" | "updated" | "skipped" | "error";
  message: string;
  result?: BillUploadResponse;
}

interface Props {
  onSuccess: (bill: BillRecord) => void;
}

const stateIcon = {
  pending: null,
  processing: <LoadingSpinner size="sm" />,
  created: <CheckCircle className="w-4 h-4 text-green-500" />,
  updated: <RefreshCw className="w-4 h-4 text-blue-500" />,
  skipped: <SkipForward className="w-4 h-4 text-slate-400" />,
  error: <AlertCircle className="w-4 h-4 text-red-500" />,
};

const stateColor = {
  pending: "text-slate-400",
  processing: "text-blue-600",
  created: "text-green-700",
  updated: "text-blue-700",
  skipped: "text-slate-500",
  error: "text-red-700",
};

export default function BillUpload({ onSuccess }: Props) {
  const [isDragging, setIsDragging] = useState(false);
  const [fileStatuses, setFileStatuses] = useState<FileStatus[]>([]);
  const [isRunning, setIsRunning] = useState(false);
  const { addError } = useErrors();

  const processFiles = useCallback(
    async (files: File[]) => {
      const pdfs = files.filter((f) => f.name.toLowerCase().endsWith(".pdf"));
      if (pdfs.length === 0) return;

      const initial: FileStatus[] = pdfs.map((f) => ({
        file: f,
        state: "pending",
        message: "Waiting…",
      }));
      setFileStatuses((prev) => [...prev, ...initial]);
      setIsRunning(true);

      // Process sequentially to avoid rate limits
      for (let i = 0; i < pdfs.length; i++) {
        const globalIdx = fileStatuses.length + i;
        setFileStatuses((prev) =>
          prev.map((s, idx) =>
            idx === globalIdx
              ? { ...s, state: "processing", message: "Parsing…" }
              : s
          )
        );

        try {
          const result = await uploadBill(pdfs[i]);
          setFileStatuses((prev) =>
            prev.map((s, idx) =>
              idx === globalIdx
                ? { ...s, state: result.action, message: result.message, result }
                : s
            )
          );
          if (result.action !== "skipped") {
            onSuccess(result);
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : "Upload failed";
          setFileStatuses((prev) =>
            prev.map((s, idx) =>
              idx === globalIdx ? { ...s, state: "error", message: msg } : s
            )
          );
          // Push to global error bar
          addError(`${pdfs[i].name}: ${msg}`);
        }
      }

      setIsRunning(false);
    },
    [fileStatuses.length, onSuccess, addError]
  );

  const onDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setIsDragging(false);
      processFiles(Array.from(e.dataTransfer.files));
    },
    [processFiles]
  );

  const onInputChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      if (e.target.files) processFiles(Array.from(e.target.files));
      e.target.value = "";
    },
    [processFiles]
  );

  // Progress stats
  const total = fileStatuses.length;
  const done = fileStatuses.filter((s) => s.state !== "pending" && s.state !== "processing").length;
  const processing = fileStatuses.filter((s) => s.state === "processing").length;
  const progressPct = total > 0 ? Math.round((done / total) * 100) : 0;

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-6">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-base font-semibold text-slate-800 flex items-center gap-2">
          <Upload className="w-5 h-5 text-blue-500" />
          Upload Bills
        </h2>
        {fileStatuses.length > 0 && !isRunning && (
          <button
            onClick={() => setFileStatuses([])}
            className="text-xs text-slate-400 hover:text-slate-600 flex items-center gap-1"
          >
            <X className="w-3 h-3" /> Clear
          </button>
        )}
      </div>

      <label
        className={`block border-2 border-dashed rounded-lg p-6 text-center cursor-pointer transition-colors ${
          isDragging
            ? "border-blue-400 bg-blue-50"
            : "border-slate-300 hover:border-blue-400 hover:bg-slate-50"
        } ${isRunning ? "pointer-events-none opacity-60" : ""}`}
        onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={onDrop}
      >
        <input
          type="file"
          accept=".pdf"
          multiple
          className="sr-only"
          onChange={onInputChange}
          disabled={isRunning}
        />
        <FileText className="w-8 h-8 text-slate-400 mx-auto mb-2" />
        <p className="text-sm font-medium text-slate-700">
          Drop PDFs here or click to browse
        </p>
        <p className="text-xs text-slate-400 mt-1">
          Multiple files supported · Duplicates auto-detected · Existing periods auto-updated
        </p>
      </label>

      {/* Progress bar — shown while running with multiple files */}
      {isRunning && total > 1 && (
        <div className="mt-3">
          <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
            <span>
              {processing > 0 ? "Parsing with AI…" : "Processing…"}
            </span>
            <span>{done} / {total} files</span>
          </div>
          <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-blue-500 rounded-full transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      )}

      {/* Single file processing indicator */}
      {isRunning && total === 1 && (
        <div className="mt-3 flex items-center gap-2 text-xs text-blue-600">
          <LoadingSpinner size="sm" />
          <span>Parsing with AI…</span>
        </div>
      )}

      {/* Per-file status list */}
      {fileStatuses.length > 0 && (
        <div className="mt-3 space-y-1.5 max-h-56 overflow-y-auto">
          {fileStatuses.map((s, i) => (
            <div
              key={i}
              className="flex items-center gap-2.5 text-xs rounded-lg bg-slate-50 border border-slate-100 px-3 py-2"
            >
              <span className="flex-shrink-0">
                {stateIcon[s.state] ?? <span className="w-4 h-4 block" />}
              </span>
              <span className="flex-1 min-w-0 truncate text-slate-600 font-medium">
                {s.file.name}
              </span>
              <span className={`flex-shrink-0 ${stateColor[s.state]} text-right max-w-[200px] truncate`}>
                {s.message}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
