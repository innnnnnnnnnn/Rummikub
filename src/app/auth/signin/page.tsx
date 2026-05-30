"use client";

import { useAppSession } from "../../../hooks/useAppSession";
import React, { useState, useEffect } from "react";
import liff from "@line/liff";

const SignInPage = () => {
    const [guestName, setGuestName] = useState("");
    const { status, login } = useAppSession();
    const [liffError, setLiffError] = useState<string | null>(null);
    const [isLoading, setIsLoading] = useState(false);

    const liffId = process.env.NEXT_PUBLIC_LIFF_ID;

    useEffect(() => {
        if (status === "authenticated") {
            window.location.href = "/rummikub/lobby/";
        }
    }, [status]);

    const handleGuestLogin = (e: React.FormEvent) => {
        e.preventDefault();
        if (guestName.trim()) login(guestName.trim());
    };

    const handleLineLogin = async () => {
        if (!liffId) {
            setLiffError("尚未設定 NEXT_PUBLIC_LIFF_ID");
            return;
        }
        setIsLoading(true);
        try {
            await liff.init({ liffId: liffId.trim() });
            if (!liff.isLoggedIn()) {
                liff.login();
            } else {
                const profile = await liff.getProfile();
                login(profile.displayName);
            }
        } catch (err: any) {
            setLiffError("LINE 登入失敗: " + err.message);
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <div className="min-h-screen bg-[#0b1a10] flex flex-col items-center justify-center p-4 relative overflow-hidden">
            {/* Decorative background orbs */}
            <div className="absolute top-1/4 left-1/4 w-64 h-64 bg-emerald-600/10 rounded-full blur-[80px] pointer-events-none" />
            <div className="absolute bottom-1/4 right-1/4 w-64 h-64 bg-teal-600/10 rounded-full blur-[80px] pointer-events-none" />

            <div className="w-full max-w-sm bg-white/5 backdrop-blur-xl rounded-3xl p-8 border border-white/10 shadow-2xl relative z-10">
                {/* Logo */}
                <div className="text-center mb-8">
                    <div className="text-5xl mb-3">🀱</div>
                    <h1 className="text-4xl font-black bg-gradient-to-r from-emerald-300 via-teal-300 to-green-400 bg-clip-text text-transparent leading-tight">
                        Rummikub
                    </h1>
                    <p className="text-white/40 text-sm mt-1 font-medium">拉密 — 線上多人對戰</p>
                </div>

                {/* Tile decorations */}
                <div className="flex justify-center gap-2 mb-8 opacity-60">
                    {[
                        { num: 5, color: 'bg-red-600' },
                        { num: 6, color: 'bg-blue-600' },
                        { num: 7, color: 'bg-yellow-500' },
                        { num: 8, color: 'bg-gray-700' },
                    ].map(({ num, color }) => (
                        <div key={num}
                            className={`w-9 h-12 ${color} rounded-lg flex items-center justify-center font-black text-white text-sm border border-white/20 shadow-lg`}
                            style={{ boxShadow: '0 3px 6px rgba(0,0,0,0.4), inset 0 1px 3px rgba(255,255,255,0.2)' }}>
                            {num}
                        </div>
                    ))}
                </div>

                {/* Error */}
                {liffError && (
                    <div className="mb-5 p-3 bg-red-500/15 border border-red-400/40 rounded-2xl text-red-300 text-xs text-center">
                        ⚠️ {liffError}
                    </div>
                )}

                {/* LINE Login */}
                <button
                    onClick={handleLineLogin}
                    disabled={isLoading}
                    className="w-full py-4 bg-[#06C755] hover:bg-[#05b14c] active:bg-[#04a044] text-white font-black rounded-2xl flex items-center justify-center gap-3 transition-all active:scale-95 shadow-[0_4px_20px_rgba(6,199,85,0.3)] mb-4 disabled:opacity-60"
                >
                    <span className="text-xl">💬</span>
                    <span>{isLoading ? '登入中...' : '使用 LINE 帳號登入'}</span>
                </button>

                {/* Divider */}
                <div className="flex items-center gap-3 mb-4">
                    <div className="flex-1 h-px bg-white/10" />
                    <span className="text-white/30 text-xs">或</span>
                    <div className="flex-1 h-px bg-white/10" />
                </div>

                {/* Guest Login */}
                <form onSubmit={handleGuestLogin} className="space-y-3">
                    <div className="text-white/40 text-xs text-center">訪客登入（不需帳號）</div>
                    <div className="flex gap-2">
                        <input
                            type="text"
                            placeholder="輸入暱稱..."
                            value={guestName}
                            onChange={e => setGuestName(e.target.value)}
                            maxLength={12}
                            className="flex-1 bg-black/30 border border-white/10 rounded-xl px-4 py-3 text-white text-sm placeholder:text-white/20 focus:border-emerald-500/60 focus:outline-none focus:bg-black/50 transition-all"
                        />
                        <button
                            type="submit"
                            disabled={!guestName.trim()}
                            className="bg-emerald-600 hover:bg-emerald-500 disabled:opacity-30 text-white font-black px-5 py-3 rounded-xl transition-all active:scale-95 text-sm"
                        >
                            開始!
                        </button>
                    </div>
                </form>

                <div className="mt-8 text-center text-white/20 text-xs">
                    登入即表示您同意服務條款
                </div>

                {/* Debug */}
                <div className="mt-4 pt-3 border-t border-white/5 opacity-0 hover:opacity-100 transition-opacity">
                    <p className="text-[9px] text-white/30 text-center font-mono">
                        LIFF: {liffId ? `${liffId.substring(0, 8)}...` : 'NOT SET'}
                    </p>
                </div>
            </div>
        </div>
    );
};

export default SignInPage;
