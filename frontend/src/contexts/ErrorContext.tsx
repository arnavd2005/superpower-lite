"use client";

import { createContext, useContext, useState, useCallback, ReactNode } from "react";

export interface AppError {
  id: string;
  message: string;
  timestamp: Date;
}

interface ErrorContextValue {
  errors: AppError[];
  addError: (message: string) => void;
  dismissError: (id: string) => void;
  dismissAll: () => void;
}

const ErrorContext = createContext<ErrorContextValue | null>(null);

export function ErrorProvider({ children }: { children: ReactNode }) {
  const [errors, setErrors] = useState<AppError[]>([]);

  const addError = useCallback((message: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setErrors((prev) => [...prev, { id, message, timestamp: new Date() }]);
  }, []);

  const dismissError = useCallback((id: string) => {
    setErrors((prev) => prev.filter((e) => e.id !== id));
  }, []);

  const dismissAll = useCallback(() => {
    setErrors([]);
  }, []);

  return (
    <ErrorContext.Provider value={{ errors, addError, dismissError, dismissAll }}>
      {children}
    </ErrorContext.Provider>
  );
}

export function useErrors() {
  const ctx = useContext(ErrorContext);
  if (!ctx) throw new Error("useErrors must be used inside ErrorProvider");
  return ctx;
}
