"use client";

import { useAppSession } from "../hooks/useAppSession";
import { useEffect } from "react";

export default function Home() {
  const { status } = useAppSession();

  useEffect(() => {
    if (status === "unauthenticated") {
      window.location.href = "/rummikub/auth/signin/";
    } else if (status === "authenticated") {
      window.location.href = "/rummikub/lobby/";
    }
  }, [status]);

  return (
    <main className="min-h-screen bg-[#0b1a10] flex items-center justify-center">
      <div className="text-emerald-400 font-black text-2xl animate-pulse tracking-widest">
        🀱 Rummikub 載入中...
      </div>
    </main>
  );
}
