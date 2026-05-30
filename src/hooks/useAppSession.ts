"use client";

import { useEffect, useState, useMemo } from "react";
import liff from "@line/liff";

export interface AppUser {
    id: string;
    name: string;
}

export const useAppSession = () => {
    const [user, setUser] = useState<AppUser | null>(null);
    const [status, setStatus] = useState<"loading" | "authenticated" | "unauthenticated">("loading");
    const liffId = process.env.NEXT_PUBLIC_LIFF_ID;

    useEffect(() => {
        const initSession = async () => {
            console.log("[AppSession] Initializing...");

            // 1. Check LocalStorage first
            const stored = localStorage.getItem("rummikub_user");
            if (stored) {
                try {
                    const parsed = JSON.parse(stored);
                    setUser(parsed);
                    setStatus("authenticated");
                    console.log("[AppSession] Authenticated via LocalStorage:", parsed.name);
                } catch (e) {
                    console.error("[AppSession] LocalStorage parse error");
                }
            }

            // 2. LIFF check
            if (liffId) {
                try {
                    console.log("[AppSession] Initializing LIFF:", liffId.trim());
                    await liff.init({ liffId: liffId.trim() });
                    if (liff.isLoggedIn()) {
                        const profile = await liff.getProfile();
                        console.log("[AppSession] LIFF Profile:", profile.displayName);
                        const newUser = { id: `line_${profile.userId}`, name: profile.displayName };
                        localStorage.setItem("rummikub_user", JSON.stringify(newUser));
                        setUser(newUser);
                        setStatus("authenticated");
                    } else if (!stored) {
                        setStatus("unauthenticated");
                    }
                } catch (err) {
                    console.error("[AppSession] LIFF Init Error:", err);
                    if (!stored) setStatus("unauthenticated");
                }
            } else if (!stored) {
                setStatus("unauthenticated");
            }
        };

        initSession();
    }, [liffId]);

    const login = (name: string) => {
        const newUser = { id: `user_${Math.random().toString(36).substr(2, 9)}`, name };
        localStorage.setItem("rummikub_user", JSON.stringify(newUser));
        setUser(newUser);
        setStatus("authenticated");
    };

    const logout = () => {
        localStorage.removeItem("rummikub_user");
        if (liffId && liff.isLoggedIn()) liff.logout();
        setUser(null);
        setStatus("unauthenticated");
        window.location.href = (process.env.NEXT_PUBLIC_BASE_PATH || "/rummikub") + "/auth/signin/";
    };

    const sessionObject = useMemo(() => (user ? { user } : null), [user]);
    return { session: sessionObject, status, login, logout };
};
