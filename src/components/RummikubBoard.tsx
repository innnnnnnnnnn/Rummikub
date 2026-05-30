"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { GameState, Tile as TileType, Meld, MeldType } from "../logic/types";
import { Socket } from "socket.io-client";
import { isValidMeld, getMeldValue, getMeldType } from "../logic/rummikub";
import TileComponent from "./Tile";

interface RummikubBoardProps {
    initialGameState: GameState;
    playerIndex: number;
    socket: Socket;
    roomId: string;
    onExit: () => void;
    onNextGame: () => void;
    isHost: boolean;
}

const RummikubBoard: React.FC<RummikubBoardProps> = ({
    initialGameState, playerIndex, socket, roomId, onExit, onNextGame, isHost,
}) => {
    const [gameState, setGameState] = useState<GameState>(initialGameState);
    const [sortPreference, setSortPreference] = useState<'color' | 'number' | null>(null);

    // Helpers to sort tiles
    const sortTiles = useCallback((tiles: TileType[], pref: 'color' | 'number' | null) => {
        if (!pref) return tiles;
        const colorOrder: Record<string, number> = { red: 1, blue: 2, yellow: 3, black: 4, joker: 5 };
        if (pref === 'color') {
            return [...tiles].sort((a, b) => {
                const colorDiff = (colorOrder[a.color] || 99) - (colorOrder[b.color] || 99);
                if (colorDiff !== 0) return colorDiff;
                return a.number - b.number;
            });
        } else {
            return [...tiles].sort((a, b) => {
                const numA = a.isJoker ? 99 : a.number;
                const numB = b.isJoker ? 99 : b.number;
                if (numA !== numB) return numA - numB;
                return (colorOrder[a.color] || 99) - (colorOrder[b.color] || 99);
            });
        }
    }, []);

    // ─── Play Workspace States ──────────────────────────────────────────────
    const [rack, setRack] = useState<TileType[]>(() => 
        sortTiles(initialGameState.players[playerIndex].rack, null)
    );
    const [workingTable, setWorkingTable] = useState<Meld[]>(initialGameState.table);
    const [stagingPool, setStagingPool] = useState<TileType[]>([]); // holds selected hand tiles + detached table tiles
    const [selectedStagingTiles, setSelectedStagingTiles] = useState<TileType[]>([]); // subset of stagingPool selected to build/append
    
    const [error, setError] = useState<string | null>(null);
    const [hasActed, setHasActed] = useState(false);

    const isMyTurn = gameState.currentPlayerIndex === playerIndex;
    const me = gameState.players[playerIndex];

    // Track original rack IDs to identify tile source (hand vs table)
    const originalRackIds = useMemo(() => {
        return new Set(gameState.players[playerIndex].rack.map(t => t.id));
    }, [gameState, playerIndex]);

    // Check if table has been modified from committed server state
    const isTableModified = useMemo(() => {
        if (stagingPool.length > 0) return true;
        if (workingTable.length !== gameState.table.length) return true;
        
        // Match melds by content
        for (let i = 0; i < gameState.table.length; i++) {
            const serverMeld = gameState.table[i];
            const workingMeld = workingTable.find(m => m.id === serverMeld.id);
            if (!workingMeld) return true;
            if (workingMeld.tiles.length !== serverMeld.tiles.length) return true;
            for (let j = 0; j < serverMeld.tiles.length; j++) {
                if (workingMeld.tiles[j].id !== serverMeld.tiles[j].id) return true;
            }
        }
        return false;
    }, [workingTable, gameState.table, stagingPool]);

    // ─── Socket Listeners ───────────────────────────────────────────────────
    useEffect(() => {
        socket.on("state_update", (state: GameState) => {
            setGameState(state);
            const sortedRack = sortTiles(state.players[playerIndex].rack, sortPreference);
            setRack(sortedRack);
            setWorkingTable(state.table);
            setStagingPool([]);
            setSelectedStagingTiles([]);
            setError(null);
            setHasActed(false);
        });

        socket.on("game_start", (data: { state: GameState; playerIndex: number }) => {
            setGameState(data.state);
            const sortedRack = sortTiles(data.state.players[data.playerIndex].rack, sortPreference);
            setRack(sortedRack);
            setWorkingTable(data.state.table);
            setStagingPool([]);
            setSelectedStagingTiles([]);
            setError(null);
            setHasActed(false);
        });

        socket.on("error", (msg: string) => {
            setError(msg);
            setTimeout(() => setError(null), 4000);
        });

        return () => {
            socket.off("state_update");
            socket.off("game_start");
            socket.off("error");
        };
    }, [socket, playerIndex, sortPreference, sortTiles]);

    // ─── Interaction Handlers ──────────────────────────────────────────────

    // Click hand tile -> Move to workspace
    const handleRackTileClick = (tile: TileType) => {
        if (!isMyTurn) return;
        setRack(prev => prev.filter(t => t.id !== tile.id));
        setStagingPool(prev => [...prev, tile]);
        setSelectedStagingTiles(prev => [...prev, tile]); // select by default
        setHasActed(true);
    };

    // Click table tile -> Detach to workspace
    const handleTableTileClick = (tile: TileType) => {
        if (!isMyTurn) return;
        
        // Remove from local table melds
        setWorkingTable(prev => prev.map(m => ({
            ...m,
            tiles: m.tiles.filter(t => t.id !== tile.id)
        })).filter(m => m.tiles.length > 0));

        setStagingPool(prev => [...prev, tile]);
        setSelectedStagingTiles(prev => [...prev, tile]); // select by default
        setHasActed(true);
    };

    // Click staging tile -> Toggle placement selection or Return to hand
    const handleStagingTileClick = (tile: TileType) => {
        const isFromHand = originalRackIds.has(tile.id);
        if (isFromHand) {
            // Return to hand rack
            setStagingPool(prev => prev.filter(t => t.id !== tile.id));
            setSelectedStagingTiles(prev => prev.filter(t => t.id !== tile.id));
            setRack(prev => sortTiles([...prev, tile], sortPreference));
        } else {
            // Toggle selection in staging pool for placement
            setSelectedStagingTiles(prev =>
                prev.some(t => t.id === tile.id)
                    ? prev.filter(t => t.id !== tile.id)
                    : [...prev, tile]
            );
        }
    };

    // Build new meld from selected staging tiles
    const createStagingMeld = () => {
        if (selectedStagingTiles.length === 0) return;
        
        const newMeld: Meld = {
            id: `meld-staging-${Date.now()}`,
            type: getMeldType(selectedStagingTiles) as MeldType,
            tiles: [...selectedStagingTiles],
        };

        setWorkingTable(prev => [...prev, newMeld]);

        const placedIds = new Set(selectedStagingTiles.map(t => t.id));
        setStagingPool(prev => prev.filter(t => !placedIds.has(t.id)));
        setSelectedStagingTiles([]);
        setHasActed(true);
    };

    // Append selected staging tiles to an existing table meld
    const addToTableMeld = (meldId: string) => {
        if (selectedStagingTiles.length === 0) return;

        setWorkingTable(prev => prev.map(m => {
            if (m.id === meldId) {
                const combined = [...m.tiles, ...selectedStagingTiles];
                return {
                    ...m,
                    tiles: combined,
                    type: getMeldType(combined) as MeldType,
                };
            }
            return m;
        }));

        const placedIds = new Set(selectedStagingTiles.map(t => t.id));
        setStagingPool(prev => prev.filter(t => !placedIds.has(t.id)));
        setSelectedStagingTiles([]);
        setHasActed(true);
    };

    // Reset whole workspace to server state
    const handleReset = () => {
        setWorkingTable(gameState.table);
        setRack(sortTiles(gameState.players[playerIndex].rack, sortPreference));
        setStagingPool([]);
        setSelectedStagingTiles([]);
        setHasActed(false);
    };

    // Commit: Submit new table
    const handleCommit = () => {
        if (!isMyTurn) return;

        // 1. Staging pool must be completely placed
        if (stagingPool.length > 0) {
            setError(`尚有 ${stagingPool.length} 張牌在暫存工作區，必須放回桌面組合！`);
            return;
        }

        // 2. All melds on workingTable must be valid
        const invalid = workingTable.find(m => !isValidMeld(m.tiles));
        if (invalid) {
            setError(`組合「${invalid.tiles.map(t => t.isJoker ? '鬼牌' : t.number).join(' ')}」無效，請重新調整`);
            return;
        }

        // 3. Must play at least one tile from hand
        const tilesPlayedCount = originalRackIds.size - rack.length;
        if (tilesPlayedCount === 0) {
            setError("您必須至少打出一張手牌！");
            return;
        }

        // 4. Initial meld check (>=30 points consisting purely of hand tiles)
        if (!me.hasInitialMeld) {
            const pureNewMelds = workingTable.filter(m =>
                m.tiles.every(t => originalRackIds.has(t.id))
            );
            const initialMeldValue = pureNewMelds.reduce((sum, m) =>
                sum + m.tiles.reduce((s, t) => s + (t.isJoker ? 30 : t.number), 0), 0
            );

            if (pureNewMelds.length === 0 || initialMeldValue < 30) {
                setError(`首次出牌必須大於或等於 30 分（純手牌出牌目前為 ${initialMeldValue} 分）`);
                return;
            }
        }

        // Emit new table state to server
        socket.emit("play_melds", {
            roomId,
            newTable: workingTable.map(m => ({ type: m.type, tiles: m.tiles })),
            newRack: rack,
        });
    };

    // Draw / Pass turn
    const handleDraw = () => {
        if (!isMyTurn) return;

        if (isTableModified) {
            // Confirm penalty draw 3
            const confirmPenalty = window.confirm(
                "偵測到您已移動了桌面上的牌！\n\n確定要放棄此次搬風、重置桌面並「罰抽 3 張牌」結束回合嗎？"
            );
            if (confirmPenalty) {
                socket.emit("penalty_draw", { roomId });
            }
        } else {
            // Safe regular draw 1
            socket.emit("draw_tile", { roomId });
        }
    };

    // Sort buttons handler
    const handleSort = (pref: 'color' | 'number') => {
        setSortPreference(pref);
        setRack(prev => sortTiles(prev, pref));
    };

    // Layout helper for opponents
    const playerCount = gameState.players.length;
    const opponents = Array.from({ length: playerCount - 1 }, (_, i) =>
        (playerIndex + i + 1) % playerCount
    );

    return (
        <div className="fixed inset-0 w-full h-[100dvh] bg-[#0b1a10] flex flex-col overflow-hidden touch-none select-none">
            {/* Background Radial Light */}
            <div className="fixed inset-0 pointer-events-none bg-[radial-gradient(ellipse_at_50%_20%,rgba(16,185,129,0.06),transparent_75%)]" />
            <div className="fixed inset-0 pointer-events-none opacity-5"
                style={{ backgroundImage: 'repeating-linear-gradient(0deg,transparent,transparent 40px,rgba(255,255,255,0.03) 40px,rgba(255,255,255,0.03) 41px),repeating-linear-gradient(90deg,transparent,transparent 40px,rgba(255,255,255,0.03) 40px,rgba(255,255,255,0.03) 41px)' }} />

            {/* ── Top Bar: Opponents + Status ─────────────────────────── */}
            <div className="flex-none h-[14vh] min-h-[75px] bg-black/60 backdrop-blur-2xl border-b border-white/10 z-30 flex items-center justify-between px-3 gap-2">
                {/* Opponents info */}
                <div className="flex items-center gap-2 flex-1 overflow-x-auto scrollbar-hide">
                    {opponents.map(idx => {
                        const p = gameState.players[idx];
                        const isCurrent = gameState.currentPlayerIndex === idx;
                        return (
                            <div key={idx}
                                className={`flex flex-col items-center px-2.5 py-1.5 rounded-2xl transition-all flex-none border
                                    ${isCurrent 
                                        ? 'bg-yellow-500/15 border-yellow-500/40 scale-105 shadow-[0_0_15px_rgba(234,179,8,0.15)]' 
                                        : 'bg-white/2 border-white/5 opacity-60'}`}
                            >
                                <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-black mb-0.5
                                    ${isCurrent ? 'bg-yellow-500 text-black' : 'bg-white/10 text-white'}`}>
                                    {isCurrent ? '⭐' : '👤'}
                                </div>
                                <div className="text-white text-[9px] font-bold truncate max-w-[60px]">{p.name}</div>
                                <div className="text-emerald-400 text-[8px] font-black">{p.rack.length} 張</div>
                                {p.hasInitialMeld && <div className="text-green-400 text-[7px] font-bold">✓ 已起牌</div>}
                            </div>
                        );
                    })}
                </div>

                {/* My Info */}
                <div className="flex items-center gap-2 flex-none">
                    <div className="bg-white/5 border border-white/10 rounded-2xl px-3 py-1 text-right">
                        <div className="text-white font-bold text-xs">{me.name}</div>
                        <div className="text-yellow-400 font-extrabold text-[11px]">💰 {me.score.toLocaleString()}</div>
                        <div className="text-white/40 text-[9px]">手牌: {rack.length}</div>
                    </div>
                    <button onClick={onExit}
                        className="px-3.5 py-2.5 bg-red-950/40 hover:bg-red-900/50 text-red-300 rounded-2xl text-sm font-black border border-red-500/20 transition-all active:scale-95 cursor-pointer">
                        🚪
                    </button>
                </div>
            </div>

            {/* ── Table Area ────────────────────────────────────────────── */}
            <div className="flex-1 overflow-y-auto overflow-x-hidden px-3 py-3 z-10 min-h-0">
                <div className="text-white/30 text-[9px] font-black uppercase tracking-widest text-center mb-3">
                    🎲 桌面牌組 — 剩餘 {gameState.pool.length} 張牌
                </div>

                {gameState.lastAction && (
                    <div className="text-center text-yellow-400/70 text-[10px] mb-3 italic bg-yellow-500/5 border border-yellow-500/10 rounded-full py-1 px-4 max-w-sm mx-auto">
                        📢 {gameState.lastAction}
                    </div>
                )}

                {/* Local Interactive Table Melds */}
                <div className="flex flex-wrap gap-2.5 justify-center mb-4">
                    {workingTable.map(meld => {
                        const isValid = isValidMeld(meld.tiles);
                        return (
                            <div key={meld.id}
                                className={`flex gap-1 border rounded-2xl p-2 items-center transition-all shadow-md relative
                                    ${isMyTurn
                                        ? isValid
                                            ? 'bg-white/5 border-white/10 hover:border-emerald-500/50'
                                            : 'bg-red-950/30 border-red-500/50 shadow-[0_0_10px_rgba(239,68,68,0.1)]'
                                        : 'bg-white/3 border-white/5'
                                    }`}
                            >
                                {meld.tiles.map(tile => (
                                    <button
                                        key={tile.id}
                                        disabled={!isMyTurn}
                                        onClick={() => handleTableTileClick(tile)}
                                        className="relative group transition-transform active:scale-90 focus:outline-none cursor-pointer"
                                        title={isMyTurn ? "點擊拆解拿至暫存區" : undefined}
                                    >
                                        <TileComponent tile={tile} small />
                                        {isMyTurn && (
                                            <div className="absolute inset-0 flex items-center justify-center bg-black/75 rounded-md opacity-0 group-hover:opacity-100 text-yellow-400 text-[10px] font-bold transition-opacity">
                                                拆 ✂️
                                            </div>
                                        )}
                                    </button>
                                ))}

                                {/* Add selected staging tiles to this meld */}
                                {isMyTurn && selectedStagingTiles.length > 0 && (
                                    <button
                                        onClick={() => addToTableMeld(meld.id)}
                                        className="ml-1.5 px-2 py-1 bg-emerald-500 hover:bg-emerald-400 text-black font-black rounded-lg text-[9px] active:scale-95 transition-all shadow-md cursor-pointer"
                                    >
                                        ＋拼入
                                    </button>
                                )}

                                {/* Invalid flag */}
                                {!isValid && (
                                    <div className="absolute -top-2 -right-2 bg-red-500 text-white rounded-full w-4.5 h-4.5 flex items-center justify-center text-[9px] font-black border border-[#0d1f15] animate-pulse">
                                        ✗
                                    </div>
                                )}
                            </div>
                        );
                    })}

                    {workingTable.length === 0 && (
                        <div className="text-white/20 text-xs italic py-6">桌面空白 — 雙擊或選取手牌建立首個組合！</div>
                    )}
                </div>
            </div>

            {/* ── Bottom Controls & Rack ────────────────────────────────── */}
            <div className="flex-none bg-gradient-to-t from-black via-[#06120b] to-transparent z-40 pb-[env(safe-area-inset-bottom)]">

                {/* Error Toast */}
                {error && (
                    <div className="mx-4 mb-2 px-4 py-2.5 bg-red-950/90 border border-red-500/50 rounded-2xl text-red-200 text-xs font-bold text-center backdrop-blur shadow-2xl animate-bounce">
                        ⚠️ {error}
                    </div>
                )}

                {/* Turn status indicator */}
                <div className={`text-center text-xs font-black mb-2 transition-all ${isMyTurn ? 'text-yellow-400 animate-pulse' : 'text-white/30'}`}>
                    {isMyTurn 
                        ? (isTableModified ? '🛠️ 正在重新編排桌面...' : '🎯 你的回合！請打牌或抽牌') 
                        : `⏳ 等待 ${gameState.players[gameState.currentPlayerIndex].name} 行動...`}
                </div>

                {/* Staging Workspace Area */}
                {isMyTurn && stagingPool.length > 0 && (
                    <div className="mx-3 mb-2 p-2 bg-yellow-500/5 border border-yellow-500/25 rounded-2xl backdrop-blur-md shadow-2xl">
                        <div className="text-yellow-400/80 text-[9px] uppercase font-black tracking-wider text-center mb-1 flex justify-between items-center px-1">
                            <span>🛠️ 暫存工作區（選取牌以建立新組合或拼入桌上）</span>
                            <span className="text-[8px] text-white/40">點擊 ⭐ 牌可回手牌</span>
                        </div>
                        <div className="flex flex-wrap justify-center gap-1 max-h-[80px] overflow-y-auto py-1">
                            {stagingPool.map(tile => {
                                const isSelected = selectedStagingTiles.some(t => t.id === tile.id);
                                const isFromHand = originalRackIds.has(tile.id);
                                return (
                                    <div key={tile.id} className="relative">
                                        <button
                                            onClick={() => handleStagingTileClick(tile)}
                                            className="relative focus:outline-none transition-transform active:scale-90 cursor-pointer"
                                        >
                                            <TileComponent tile={tile} selected={isSelected} small />
                                            {isFromHand && (
                                                <div className="absolute -top-1 -right-1 w-3.5 h-3.5 bg-emerald-500 text-black text-[8px] font-black rounded-full flex items-center justify-center border border-[#0d1f15]" title="來自手牌">
                                                    ⭐
                                                </div>
                                            )}
                                        </button>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                )}

                {/* Controls buttons row */}
                {isMyTurn && (
                    <div className="flex items-center justify-center gap-2 px-3 mb-3">
                        {/* New Meld */}
                        <button
                            disabled={selectedStagingTiles.length === 0}
                            onClick={createStagingMeld}
                            className="flex-1 py-2.5 bg-gradient-to-b from-emerald-500 to-emerald-700 disabled:from-emerald-950 disabled:to-emerald-950 text-white font-black rounded-2xl text-xs border border-emerald-400/30 disabled:opacity-30 shadow-lg active:scale-95 transition-all cursor-pointer"
                        >
                            + 新組合
                            {selectedStagingTiles.length > 0 && ` (${selectedStagingTiles.length})`}
                        </button>

                        {/* Confirm Submit */}
                        <button
                            onClick={handleCommit}
                            className="flex-1 py-2.5 bg-gradient-to-b from-yellow-400 to-yellow-600 text-yellow-950 font-black rounded-2xl text-xs border border-yellow-300 shadow-lg active:scale-95 transition-all cursor-pointer"
                        >
                            ✓ 確認出牌
                        </button>

                        {/* Reset */}
                        {isTableModified && (
                            <button
                                onClick={handleReset}
                                className="px-3.5 py-2.5 bg-white/10 hover:bg-white/15 text-white font-black rounded-2xl text-xs border border-white/10 active:scale-95 transition-all cursor-pointer"
                                title="還原桌面與手牌"
                            >
                                ↩ 重設
                            </button>
                        )}

                        {/* Draw / Revert & Penalty Draw 3 */}
                        <button
                            onClick={handleDraw}
                            className={`flex-1 py-2.5 font-black rounded-2xl text-xs shadow-lg active:scale-95 transition-all cursor-pointer border
                                ${isTableModified 
                                    ? 'bg-gradient-to-b from-red-600 to-red-800 border-red-500 text-white' 
                                    : 'bg-gradient-to-b from-blue-500 to-blue-700 border-blue-400 text-white'
                                }`}
                        >
                            {isTableModified ? '⚠️ 罰抽 3 張' : '抽牌/過'}
                        </button>
                    </div>
                )}

                {/* Initial meld warning */}
                {isMyTurn && !me.hasInitialMeld && (
                    <div className="text-center text-amber-400/80 text-[10px] mb-1.5 px-3 font-semibold">
                        💡 首次出牌需組出 ≥30 分的「純手牌組合」（不可與桌上牌混合）
                    </div>
                )}

                {/* Player Rack Hand */}
                <div className="px-3 pb-3">
                    <div className="flex justify-between items-center px-3 mb-2">
                        <div className="text-white/30 text-[9px] uppercase tracking-widest font-bold">
                            我的手牌 ({rack.length})
                        </div>
                        <div className="flex gap-2">
                            <button
                                onClick={() => handleSort('color')}
                                className={`px-2.5 py-1 rounded-lg text-[9px] font-bold border transition-all active:scale-95 cursor-pointer
                                    ${sortPreference === 'color'
                                        ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                                        : 'bg-white/5 border-white/10 text-white/60 hover:text-white hover:bg-white/10'
                                    }`}
                            >
                                🎨 花色
                            </button>
                            <button
                                onClick={() => handleSort('number')}
                                className={`px-2.5 py-1 rounded-lg text-[9px] font-bold border transition-all active:scale-95 cursor-pointer
                                    ${sortPreference === 'number'
                                        ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                                        : 'bg-white/5 border-white/10 text-white/60 hover:text-white hover:bg-white/10'
                                    }`}
                            >
                                🔢 數字
                            </button>
                        </div>
                    </div>

                    <div className="flex flex-wrap justify-center gap-1 max-h-[120px] overflow-y-auto">
                        {rack.map(tile => (
                            <button
                                key={tile.id}
                                disabled={!isMyTurn}
                                onClick={() => handleRackTileClick(tile)}
                                className="focus:outline-none transition-transform active:scale-90 disabled:opacity-40 disabled:scale-95 cursor-pointer"
                            >
                                <TileComponent tile={tile} />
                            </button>
                        ))}
                        {rack.length === 0 && (
                            <div className="text-white/30 text-xs italic py-2">手牌已全部出完！</div>
                        )}
                    </div>
                </div>
            </div>

            {/* ── Game Finish Overlay ────────────────────────────────────── */}
            {gameState.isFinished && (
                <div className="absolute inset-0 bg-black/95 z-[100] flex flex-col items-center justify-center p-8 backdrop-blur-xl">
                    <div className="text-5xl md:text-7xl mb-4 animate-bounce">🏆</div>
                    <div className="text-3xl font-black text-yellow-400 mb-2 text-center">
                        {gameState.winners.length > 0
                            ? `${gameState.players.find(p => p.id === gameState.winners[0])?.name} 獲勝！`
                            : '遊戲結束'}
                    </div>

                    <div className="w-full max-w-md bg-white/5 border border-white/10 rounded-3xl p-6 mb-8 space-y-3">
                        {gameState.players.map(p => (
                            <div key={p.id} className="flex justify-between items-center border-b border-white/5 last:border-0 pb-3 last:pb-0">
                                <div>
                                    <div className="font-black text-white text-lg">{p.name}</div>
                                    <div className="text-white/40 text-xs">{p.rack.length} 張剩餘</div>
                                </div>
                                <div className={`font-black text-2xl ${p.score >= 0 ? 'text-green-400' : 'text-red-400'}`}>
                                    {p.score > 0 ? '+' : ''}{p.score.toLocaleString()} 💰
                                </div>
                            </div>
                        ))}
                    </div>

                    <div className="flex gap-4 w-full max-w-md">
                        <button onClick={onNextGame} disabled={!isHost}
                            className={`flex-1 py-4 rounded-2xl font-black text-xl transition-all cursor-pointer ${isHost ? 'bg-yellow-500 text-black shadow-lg active:scale-95' : 'bg-gray-700 text-white/20 cursor-not-allowed'}`}>
                            {isHost ? '再來一局' : '等待房主...'}
                        </button>
                        <button onClick={onExit}
                            className="flex-1 py-4 bg-white/10 text-white font-black rounded-2xl text-xl border border-white/20 active:scale-95 transition-all cursor-pointer">
                            離開
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
};

export default RummikubBoard;
