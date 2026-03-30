"use client";

import { useState, useEffect } from "react";
import { ErrorProvider } from "@/contexts/ErrorContext";
import TopToolbar from "@/components/layout/TopToolbar";
import DashboardPage from "@/components/dashboard/DashboardPage";
import DocumentManager from "@/components/documents/DocumentManager";
import ChatPage from "@/components/chat/ChatPage";

const CHAT_WIDTH = 630;

export default function AppShell() {
  const [activeTab, setActiveTab] = useState<"dashboard" | "documents">("dashboard");
  const [chatOpen, setChatOpen] = useState(false);
  const [isDesktop, setIsDesktop] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px)");
    setIsDesktop(mq.matches);
    const handler = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);

  // On desktop the chat is always visible; on mobile it's a toggled overlay
  const chatVisible = isDesktop || chatOpen;

  return (
    <ErrorProvider>
      <div className="flex h-screen w-screen overflow-hidden bg-slate-50">
        {/* Main content — on desktop, reserve right margin for the chat panel */}
        <div
          className="flex-1 flex flex-col overflow-hidden min-w-0"
          style={{ marginRight: isDesktop ? CHAT_WIDTH : 0 }}
        >
          <TopToolbar
            activeTab={activeTab}
            onTabChange={setActiveTab}
            chatOpen={chatOpen}
            onChatToggle={() => setChatOpen((v) => !v)}
          />
          <main className="flex-1 overflow-auto min-w-0">
            {activeTab === "dashboard" ? (
              <DashboardPage />
            ) : (
              <DocumentManager />
            )}
          </main>
        </div>

        {/* Chat panel — fixed right sidebar on desktop, full-screen overlay on mobile */}
        <div
          className={`fixed top-0 right-0 bottom-0 border-l border-slate-200 bg-white flex flex-col overflow-hidden z-40 transition-transform duration-300 ${
            chatVisible ? "translate-x-0" : "translate-x-full"
          }`}
          style={{ width: isDesktop ? CHAT_WIDTH : "100%" }}
        >
          <ChatPage onClose={() => setChatOpen(false)} />
        </div>
      </div>
    </ErrorProvider>
  );
}
