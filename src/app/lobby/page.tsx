"use client";

import { useAppSession } from "../../hooks/useAppSession";
import { useRouter } from "next/navigation";
import React, { useState } from "react";

const GAME_RULES = [
    "2~4 人對戰，每人起手 14 張牌",
    "首次出牌需純手牌組合 ≥30 分",
    "順子：同色連續 ≥3 張",
    "同數組：同數字不同色 3~4 張",
    "最先出完手牌者獲勝 🏆",
];

const LobbyPage = () => {
    const { session, status, logout } = useAppSession();
    const router = useRouter();
    const [roomId, setRoomId] = useState("");

    if (status === "loading") return <div className="min-h-screen bg-[#0b1a10]" />;
    if (!session) {
        router.push("/auth/signin");
        return null;
    }

    const createRoom = () => {
        const id = Math.random().toString(36).substring(2, 8).toUpperCase();
        router.push(`/room?id=${id}`);
    };

    const joinRoom = (e: React.FormEvent) => {
        e.preventDefault();
        if (roomId.trim()) router.push(`/room?id=${roomId.toUpperCase()}`);
    };

    return (
        <div className="min-h-screen bg-[#0b1a10] flex flex-col items-center justify-center p-4 relative overflow-hidden">
            {/* Background */}
            <div className="absolute inset-0 pointer-events-none">
                <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[600px] h-[300px] bg-emerald-700/10 rounded-full blur-[100px]" />
                <div className="absolute bottom-0 left-0 w-[400px] h-[300px] bg-teal-700/8 rounded-full blur-[100px]" />
            </div>

            {/* Header */}
            <div className="w-full max-w-2xl flex justify-between items-center mb-8 relative z-10">
                <div>
                    <h1 className="text-2xl font-black text-white">🀱 Rummikub 大廳</h1>
                    <p className="text-white/40 text-sm">線上多人拉密對戰</p>
                </div>
                <div className="flex items-center gap-3 bg-white/5 border border-white/10 rounded-2xl px-4 py-3">
                    <div>
                        <div className="text-white font-bold text-sm">{session.user?.name}</div>
                        <div className="text-emerald-400 text-xs">已登入</div>
                    </div>
                    <button onClick={logout} className="text-white/40 hover:text-white text-xs transition-colors ml-2">
                        登出
                    </button>
                </div>
            </div>

            <div className="w-full max-w-2xl grid grid-cols-1 md:grid-cols-2 gap-4 relative z-10">
                {/* Create Room */}
                <div className="bg-white/5 backdrop-blur-xl border border-white/10 rounded-3xl p-7 flex flex-col items-center gap-5 hover:bg-white/8 transition-all hover:border-emerald-500/30 group">
                    <div className="text-6xl group-hover:scale-110 transition-transform">🎯</div>
                    <div className="text-center">
                        <h2 className="text-xl font-black text-white mb-1">建立新牌桌</h2>
                        <p className="text-white/40 text-sm">邀請朋友一起對戰拉密</p>
                    </div>
                    <button
                        onClick={createRoom}
                        className="w-full py-4 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black rounded-2xl transition-all shadow-[0_5px_0_rgba(6,90,50,1)] active:translate-y-1 active:shadow-none text-sm tracking-wider"
                    >
                        建立房間 CREATE
                    </button>
                </div>

                {/* Join Room */}
                <div className="bg-white/5 backdrop-blur-xl border border-white/10 rounded-3xl p-7 flex flex-col items-center gap-5 hover:bg-white/8 transition-all hover:border-blue-500/30 group">
                    <div className="text-6xl group-hover:scale-110 transition-transform">🔗</div>
                    <div className="text-center">
                        <h2 className="text-xl font-black text-white mb-1">加入現有房間</h2>
                        <p className="text-white/40 text-sm">輸入房間代碼加入好友</p>
                    </div>
                    <form onSubmit={joinRoom} className="w-full space-y-3">
                        <input
                            type="text"
                            value={roomId}
                            onChange={e => setRoomId(e.target.value.toUpperCase())}
                            placeholder="房間代碼（如 AB1C2D）"
                            maxLength={8}
                            className="w-full py-3 bg-black/40 border border-white/10 rounded-xl text-center text-white font-bold placeholder:text-white/20 text-sm focus:border-blue-400/50 focus:outline-none transition-all tracking-widest"
                        />
                        <button
                            type="submit"
                            disabled={!roomId.trim()}
                            className="w-full py-4 bg-gradient-to-r from-blue-600 to-blue-800 hover:from-blue-500 hover:to-blue-700 disabled:opacity-30 text-white font-black rounded-2xl transition-all shadow-[0_5px_0_rgba(20,40,100,1)] active:translate-y-1 active:shadow-none text-sm tracking-wider"
                        >
                            加入房間 JOIN
                        </button>
                    </form>
                </div>

                {/* Rules Card */}
                <div className="md:col-span-2 bg-white/3 border border-white/5 rounded-2xl p-5">
                    <h3 className="text-white/50 text-xs font-black uppercase tracking-widest mb-3">📖 遊戲規則</h3>
                    <div className="flex flex-wrap gap-x-6 gap-y-1">
                        {GAME_RULES.map((rule, i) => (
                            <div key={i} className="text-white/40 text-xs flex items-center gap-1.5">
                                <span className="text-emerald-500/60 font-black">{i + 1}.</span>
                                {rule}
                            </div>
                        ))}
                    </div>
                </div>
            </div>
        </div>
    );
};

export default LobbyPage;
