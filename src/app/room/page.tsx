"use client";

import { useRouter, useSearchParams } from "next/navigation";
import React, { useState, useEffect, useRef, Suspense } from "react";
import { useAppSession } from "../../hooks/useAppSession";
import { io, Socket } from "socket.io-client";
import RummikubBoard from "@/components/RummikubBoard";
import { GameState } from "@/logic/types";

const RoomContent = () => {
    const { session } = useAppSession();
    const searchParams = useSearchParams();
    const roomId = searchParams.get("id");
    const router = useRouter();
    const socketRef = useRef<Socket | null>(null);

    const [players, setPlayers] = useState<{ id?: string; name: string; isHost: boolean; isAI?: boolean }[]>([]);
    const [gameState, setGameState] = useState<GameState | null>(null);
    const [playerIndex, setPlayerIndex] = useState<number>(-1);
    const [difficulty, setDifficulty] = useState<'Easy' | 'Medium' | 'Hard'>('Medium');
    const [connectionError, setConnectionError] = useState<string | null>(null);
    const [isConnected, setIsConnected] = useState(false);

    const myId = (session?.user as any)?.id;
    const myName = (session?.user?.name || "").trim();

    // Host check: first non-AI player is host. Match by ID or name.
    const currentIsHost = players.length === 0
        ? false
        : (!players[0].isAI && (players[0].id === myId || players[0].name === myName));

    useEffect(() => {
        if (!myId || !roomId) return;

        const wsUrl = process.env.NEXT_PUBLIC_WS_URL || "http://localhost:3003";

        // Create socket only once
        if (!socketRef.current) {
            socketRef.current = io(wsUrl, { autoConnect: true });
        }

        const socket = socketRef.current;

        const onConnect = () => {
            setConnectionError(null);
            setIsConnected(true);
            console.log("[Room] Socket connected:", socket.id);
            // Join room on connect/reconnect
            socket.emit("join_room", { roomId, name: myName, userId: myId });
        };

        const onConnectError = (err: Error) => {
            setConnectionError(`無法連線至伺服器: ${wsUrl}`);
            setIsConnected(false);
            console.error("[Room] Connection error:", err.message);
        };

        const onRoomUpdate = (data: any) => {
            setPlayers(data.players);
            if (data.difficulty) setDifficulty(data.difficulty);
        };

        const onDifficultyUpdate = (d: any) => setDifficulty(d);

        const onGameStart = (data: { state: GameState; playerIndex: number }) => {
            setGameState(data.state);
            setPlayerIndex(data.playerIndex);
        };

        const onStateUpdate = (state: GameState) => {
            setGameState(state);
        };

        socket.on("connect", onConnect);
        socket.on("connect_error", onConnectError);
        socket.on("room_update", onRoomUpdate);
        socket.on("difficulty_update", onDifficultyUpdate);
        socket.on("game_start", onGameStart);
        socket.on("state_update", onStateUpdate);

        // If already connected, join immediately
        if (socket.connected) {
            setIsConnected(true);
            socket.emit("join_room", { roomId, name: myName, userId: myId });
        }

        return () => {
            socket.off("connect", onConnect);
            socket.off("connect_error", onConnectError);
            socket.off("room_update", onRoomUpdate);
            socket.off("difficulty_update", onDifficultyUpdate);
            socket.off("game_start", onGameStart);
            socket.off("state_update", onStateUpdate);
            // Don't disconnect — keep socket alive
        };
    }, [myId, roomId, myName]);

    if (!session) return null;

    const emit = (event: string, data?: any) => {
        if (socketRef.current?.connected) {
            socketRef.current.emit(event, data);
        } else {
            console.warn("[Room] Socket not connected, cannot emit:", event);
        }
    };

    const startGame = () => emit("start_game", { roomId });

    const handleDifficultyChange = (d: 'Easy' | 'Medium' | 'Hard') => {
        setDifficulty(d);
        emit("set_difficulty", { roomId, difficulty: d });
    };

    const copyLink = () => {
        navigator.clipboard.writeText(window.location.href);
        alert("已複製邀請連結！");
    };

    const difficulties = [
        { id: 'Easy', name: '😊 簡單', color: 'from-green-600 to-green-700' },
        { id: 'Medium', name: '🤔 中等', color: 'from-blue-600 to-blue-700' },
        { id: 'Hard', name: '🔥 困難', color: 'from-red-600 to-red-700' },
    ];

    if (gameState && playerIndex >= 0) {
        return (
            <RummikubBoard
                initialGameState={gameState}
                playerIndex={playerIndex}
                socket={socketRef.current!}
                roomId={roomId as string}
                onExit={() => router.push("/lobby")}
                onNextGame={startGame}
                isHost={currentIsHost}
            />
        );
    }

    return (
        <div className="min-h-screen bg-[#0b1a10] flex flex-col items-center justify-center py-6 px-4 relative overflow-hidden">
            {/* Background */}
            <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[500px] h-[250px] bg-emerald-700/10 rounded-full blur-[100px] pointer-events-none" />

            <div className="w-full max-w-lg bg-white/5 backdrop-blur-xl rounded-3xl p-7 border border-white/10 shadow-2xl relative z-10">
                {/* Header */}
                <div className="flex justify-between items-start mb-6">
                    <div>
                        <h1 className="text-xl font-black text-white">🀱 房間 {roomId}</h1>
                        <p className="text-emerald-400/70 text-xs mt-0.5">
                            人數不足時，按下開始將自動以 AI 補滿 4 人
                        </p>
                    </div>
                    <button
                        onClick={copyLink}
                        className="px-4 py-2 bg-white/8 hover:bg-white/15 text-white/70 rounded-xl text-xs font-bold border border-white/10 transition-all active:scale-95"
                    >
                        📋 複製邀請
                    </button>
                </div>

                {!isConnected && (
                    <div className="mb-4 p-3 bg-yellow-900/30 border border-yellow-500/40 rounded-xl text-yellow-300 text-xs font-bold animate-pulse">
                        ⏳ 正在連線至遊戲伺服器...
                    </div>
                )}

                {connectionError && (
                    <div className="mb-4 p-3 bg-red-900/30 border border-red-500/40 rounded-xl text-red-300 text-xs font-bold animate-pulse">
                        ⚠️ {connectionError}
                    </div>
                )}

                {/* Player Slots */}
                <div className="space-y-2 mb-6">
                    {[0, 1, 2, 3].map(i => {
                        const p = players[i];
                        const isMe = p && ((p.id && p.id === myId) || p.name === myName);

                        const handleAddAI = () => emit("add_ai", { roomId });
                        const handleRemoveAI = (index: number) => emit("remove_ai", { roomId, index });

                        return (
                            <div key={i}
                                className={`flex items-center justify-between p-3.5 rounded-2xl border transition-all
                                    ${p
                                        ? isMe
                                            ? 'bg-emerald-900/30 border-emerald-400/40'
                                            : 'bg-white/5 border-white/10'
                                        : 'bg-white/2 border-white/5 border-dashed opacity-50'
                                    }`}
                            >
                                <div className="flex items-center gap-3">
                                    <div className={`w-10 h-10 rounded-full flex items-center justify-center text-base
                                        ${p ? (isMe ? 'bg-emerald-500 text-white' : 'bg-white/10 text-white') : 'bg-white/5'}`}>
                                        {p ? (p.isAI ? '🤖' : (isMe ? '⭐' : '👤')) : ''}
                                    </div>
                                    <div>
                                        <div className={`font-bold text-sm ${p ? 'text-white' : 'text-white/20'}`}>
                                            {p ? p.name : `等待玩家 ${i + 1}...`}
                                        </div>
                                        <div className="flex gap-1.5 mt-0.5">
                                            {p?.isHost && (
                                                <span className="text-[9px] bg-yellow-600/80 text-white px-2 py-0.5 rounded-full font-black">
                                                    房主
                                                </span>
                                            )}
                                            {p?.isAI && (
                                                <span className="text-[9px] bg-blue-600/80 text-white px-2 py-0.5 rounded-full font-black animate-pulse">
                                                    AI
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                </div>

                                {p ? (
                                    p.isAI && currentIsHost ? (
                                        <button
                                            onClick={() => handleRemoveAI(i)}
                                            className="px-2.5 py-1 bg-red-950/40 hover:bg-red-900/50 text-red-400 rounded-lg text-xs font-bold border border-red-500/20 active:scale-95 transition-all"
                                        >
                                            移除 AI
                                        </button>
                                    ) : (
                                        <div className="text-emerald-400 text-xs font-bold">已就緒 ✓</div>
                                    )
                                ) : (
                                    currentIsHost && (
                                        <button
                                            onClick={handleAddAI}
                                            className="px-2.5 py-1.5 bg-emerald-950/40 hover:bg-emerald-900/60 text-emerald-400 rounded-lg text-xs font-bold border border-emerald-500/20 active:scale-95 transition-all"
                                        >
                                            ＋ 補入 AI
                                        </button>
                                    )
                                )}
                            </div>
                        );
                    })}
                </div>

                {/* Difficulty */}
                <div className="bg-black/20 rounded-2xl p-4 mb-5 border border-white/5">
                    <div className="text-white/40 text-xs font-bold mb-3">🤖 AI 難度</div>
                    <div className="flex gap-2">
                        {difficulties.map(d => (
                            <button
                                key={d.id}
                                disabled={!currentIsHost}
                                onClick={() => handleDifficultyChange(d.id as any)}
                                className={`flex-1 py-2.5 rounded-xl font-black text-xs transition-all border-2
                                    ${difficulty === d.id
                                        ? `bg-gradient-to-b ${d.color} border-white/40 text-white shadow-lg`
                                        : 'bg-transparent border-transparent text-white/30 hover:text-white/60'
                                    }
                                    ${!currentIsHost ? 'cursor-default' : 'active:scale-95'}`}
                            >
                                {d.name}
                            </button>
                        ))}
                    </div>
                </div>

                {/* Start / Wait */}
                {currentIsHost ? (
                    <button
                        onClick={startGame}
                        disabled={!isConnected || players.length < 1}
                        className="w-full py-4 bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 disabled:opacity-40 text-white font-black rounded-2xl text-base shadow-[0_5px_0_rgba(6,80,50,1)] active:translate-y-1 active:shadow-none transition-all tracking-wider"
                    >
                        {!isConnected ? '⏳ 連線中...' : '開始遊戲 START'}
                    </button>
                ) : (
                    <div className="text-center text-white/30 font-bold text-sm py-4">
                        ⏳ 等待房主開始遊戲...
                    </div>
                )}

            </div>
        </div>
    );
};

const RoomPage = () => (
    <Suspense fallback={<div className="min-h-screen bg-[#0b1a10]" />}>
        <RoomContent />
    </Suspense>
);

export default RoomPage;
