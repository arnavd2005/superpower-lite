import { Zap } from "lucide-react";

export default function Sidebar() {
  return (
    <aside className="w-16 bg-slate-900 flex flex-col flex-shrink-0 h-full">
      <div className="p-4 flex justify-center">
        <Zap className="w-5 h-5 text-blue-400" />
      </div>
    </aside>
  );
}
