"use client";

import { useRouter } from "next/navigation";
import { useBoot } from "@/app/stores/boot";
import { useConversations } from "@/app/stores/conversations-store";
import Logo from "../components/Logo";
import Sea from "../components/Sea";

export default function Home() {
  const router = useRouter();
  const { optimisticAddConversation } = useConversations();
  const { boot } = useBoot();


  // The page is built ahead of time, so only the browser knows the hour.
  const hour = boot ? new Date().getHours() : 0;
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  const handleNewChat = () => {
    router.push(`/chats/${optimisticAddConversation({ title: "New Chat" })}`);
  };

  return (
    <div className="min-h-dvh flex flex-col items-center bg-surface">
      <div className="relative z-10 flex-1 flex items-center justify-center w-full p-4 pt-16 md:pt-4">
      <div className="w-full sm:w-[80%] md:w-[60%] flex flex-col gap-1  p-4 sm:p-8 ">
        <div className="flex items-center justify-start gap-2">
          <Logo size={60}/>
          <h1 className="text-2xl font-bold text-on-surface">SailorAI</h1>
        </div>
        <div className="flex items-center gap-2 ">
          <p className="text-xl max-sm:text-lg  text-on-surface-variant">
           {greeting}, <span className="text-3xl font-carattere max-sm:text-xl font-bold text-on-surface-variant">{boot ? (boot.user?.name.split('@')[0] ?? "Guest") : "\u00a0"}</span>
          </p>
        </div>
        <div className="flex items-center gap-2 mt-2 mb-3">
          <p className="text-lg   max-sm:text-[16px]  text-on-surface-variant">
            Start by Creating a New Chat
          </p>
        </div>
        <button
          onClick={handleNewChat}
          className="flex justify-center items-center gap-2.5 w-full px-4 py-3 rounded-full bg-primary text-primary-foreground text-sm font-semibold cursor-pointer transition-transform hover:scale-[1.02] active:scale-[0.98] whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
          title="New Chat"
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="shrink-0"
          >
            <path d="M12 5v14M5 12h14" />
          </svg>
          New Chat
        </button>
      </div>
      </div>
      <Sea className="relative w-full shrink-0 h-[44vh]" />
    </div>
  );
}
