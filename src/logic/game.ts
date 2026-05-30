import { Tile, TileColor, Meld, MeldType, Player, GameState } from './types';
import { validateTableState, getMeldType, calculateRackScore, findAIMelds, getMeldValue } from './rummikub';

// ─── Tile Pool Creation ───────────────────────────────────────────────────────

export function createTilePool(): Tile[] {
    const tiles: Tile[] = [];
    const colors = [TileColor.Red, TileColor.Blue, TileColor.Yellow, TileColor.Black];

    // Two sets of 1-13 in four colors
    for (let set = 0; set < 2; set++) {
        for (const color of colors) {
            for (let num = 1; num <= 13; num++) {
                tiles.push({
                    id: `${color}-${num}-${set}`,
                    color,
                    number: num,
                    isJoker: false,
                });
            }
        }
    }

    // 2 Jokers
    for (let i = 0; i < 2; i++) {
        tiles.push({
            id: `joker-${i}`,
            color: TileColor.Joker,
            number: 0,
            isJoker: true,
        });
    }

    return tiles;
}

export function shufflePool(pool: Tile[]): Tile[] {
    const shuffled = [...pool];
    for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled;
}

// ─── Initialize Game ──────────────────────────────────────────────────────────

export function initializeGame(
    playerInfos: { name: string; isHuman: boolean; score?: number }[]
): GameState {
    const pool = shufflePool(createTilePool());
    const INITIAL_DRAW = 14;

    const players: Player[] = playerInfos.map((info, i) => {
        const rack = pool.splice(0, INITIAL_DRAW);
        return {
            id: `p${i}`,
            name: info.name,
            rack,
            score: info.score || 0,
            hasInitialMeld: false,
            isHuman: info.isHuman,
        };
    });

    return {
        players,
        pool,
        table: [],
        currentPlayerIndex: 0,
        isFinished: false,
        winners: [],
        roundNumber: 1,
        lastAction: null,
    };
}

// ─── Draw Tile ────────────────────────────────────────────────────────────────

export function drawTile(state: GameState, playerIndex: number): GameState | string {
    if (state.currentPlayerIndex !== playerIndex) return 'Not your turn';
    if (state.isFinished) return 'Game already finished';

    const nextState = { ...state };

    if (nextState.pool.length === 0) {
        // Pool empty — just pass turn (按規則 pass)
        nextState.lastAction = `${state.players[playerIndex].name} 無牌可抽，跳過`;
        nextState.currentPlayerIndex = (playerIndex + 1) % state.players.length;
        return nextState;
    }

    const [drawn, ...rest] = nextState.pool;
    const nextPlayers = [...nextState.players];
    nextPlayers[playerIndex] = {
        ...nextPlayers[playerIndex],
        rack: [...nextPlayers[playerIndex].rack, drawn],
    };

    nextState.pool = rest;
    nextState.players = nextPlayers;
    nextState.lastAction = `${state.players[playerIndex].name} 抽了一張牌`;
    nextState.currentPlayerIndex = (playerIndex + 1) % state.players.length;

    return nextState;
}

// ─── Play Melds ───────────────────────────────────────────────────────────────

/**
 * Player submits a new complete table state.
 * Server validates: all melds valid, tiles accounted for (original table + played from rack).
 */
export function playMelds(
    state: GameState,
    playerIndex: number,
    newTable: Omit<Meld, 'id'>[],
    newRack: Tile[]
): GameState | string {
    if (state.currentPlayerIndex !== playerIndex) return 'Not your turn';
    if (state.isFinished) return 'Game already finished';

    const player = state.players[playerIndex];

    // Build melds with IDs
    const builtTable: Meld[] = newTable.map((m, i) => ({
        ...m,
        id: `meld-${Date.now()}-${i}`,
        type: getMeldType(m.tiles) as MeldType,
    }));

    // Validate all melds
    if (!validateTableState(builtTable)) {
        return '桌面上有無效的組合';
    }

    // Verify tile accounting:
    // All tiles on the new table = old table tiles + tiles played from rack
    const oldTableTileIds = new Set(state.table.flatMap(m => m.tiles.map(t => t.id)));
    const newTableTileIds = builtTable.flatMap(m => m.tiles.map(t => t.id));

    // Tiles played from rack = tiles in new table that weren't on old table
    const tilesPlayedIds = newTableTileIds.filter(id => !oldTableTileIds.has(id));

    // Verify these tiles came from player's rack
    const rackIds = new Set(player.rack.map(t => t.id));
    for (const id of tilesPlayedIds) {
        if (!rackIds.has(id)) {
            return '出牌包含非法牌';
        }
    }

    // Verify no old table tiles were removed
    const newTableIdSet = new Set(newTableTileIds);
    for (const id of oldTableTileIds) {
        if (!newTableIdSet.has(id)) {
            return '不可移除桌面上的組合中的牌（只能新增）';
        }
    }

    // Must play at least one tile from rack
    if (tilesPlayedIds.length === 0) {
        return '必須至少出一張手牌';
    }

    // Initial meld check: first time playing must be ≥30 points FROM RACK ONLY
    if (!player.hasInitialMeld) {
        // Tiles played from rack value
        const playedFromRack = builtTable
            .flatMap(m => m.tiles)
            .filter(t => rackIds.has(t.id));

        // However we need to find melds that consist ONLY of rack tiles (no mixing old table tiles)
        // Simplified: check if pure new melds (all tiles from rack) sum to ≥30
        const pureNewMelds = builtTable.filter(m =>
            m.tiles.every(t => rackIds.has(t.id))
        );
        const initialMeldValue = pureNewMelds.reduce((sum, m) =>
            sum + m.tiles.reduce((s, t) => s + (t.isJoker ? 30 : t.number), 0), 0
        );

        if (pureNewMelds.length === 0 || initialMeldValue < 30) {
            return `初始出牌總分必須 ≥30 分（純手牌組合目前為 ${initialMeldValue} 分）`;
        }
    }

    // Update state
    const nextPlayers = [...state.players];
    nextPlayers[playerIndex] = {
        ...player,
        rack: newRack,
        hasInitialMeld: true,
    };

    const nextState: GameState = {
        ...state,
        players: nextPlayers,
        table: builtTable,
        currentPlayerIndex: (playerIndex + 1) % state.players.length,
        lastAction: `${player.name} 出了 ${tilesPlayedIds.length} 張牌`,
    };

    // Check win condition
    if (newRack.length === 0) {
        return finishGame(nextState, playerIndex);
    }

    return nextState;
}

// ─── Finish Game ──────────────────────────────────────────────────────────────

function finishGame(state: GameState, winnerIndex: number): GameState {
    const winner = state.players[winnerIndex];
    const nextPlayers = [...state.players];
    let totalPoints = 0;

    for (let i = 0; i < state.players.length; i++) {
        if (i === winnerIndex) continue;
        const penalty = calculateRackScore(nextPlayers[i].rack);
        nextPlayers[i] = {
            ...nextPlayers[i],
            score: nextPlayers[i].score - penalty,
        };
        totalPoints += penalty;
    }

    nextPlayers[winnerIndex] = {
        ...winner,
        score: winner.score + totalPoints,
    };

    return {
        ...state,
        players: nextPlayers,
        isFinished: true,
        winners: [winner.id],
        lastAction: `🏆 ${winner.name} 贏了！`,
    };
}

// ─── AI Turn ──────────────────────────────────────────────────────────────────

export type AIResult = 
    | {
          type: 'play';
          newTable: Omit<Meld, 'id'>[];
          newRack: Tile[];
      }
    | {
          type: 'draw';
      };


export function computeAITurn(state: GameState, aiIndex: number): AIResult {
    const player = state.players[aiIndex];
    const rack = player.rack;

    // Find playable melds from rack
    const possibleMelds = findAIMelds(rack);

    if (possibleMelds.length === 0) {
        return { type: 'draw' };
    }

    // Greedy: play the highest-value meld first
    let usedIds = new Set<string>();
    const meldsToPlay: Omit<Meld, 'id'>[] = [];

    for (const meldTiles of possibleMelds) {
        // Check none already used
        if (meldTiles.some(t => usedIds.has(t.id))) continue;

        // Initial meld check
        if (!player.hasInitialMeld) {
            const val = getMeldValue(meldTiles);
            if (val < 30) continue;
        }

        meldsToPlay.push({
            type: getMeldType(meldTiles) as MeldType,
            tiles: meldTiles,
        });
        meldTiles.forEach(t => usedIds.add(t.id));
        break; // Play one meld per turn for simplicity
    }

    if (meldsToPlay.length === 0) {
        return { type: 'draw' };
    }

    // Build new table = old table + new melds
    const newTable: Omit<Meld, 'id'>[] = [
        ...state.table.map(m => ({ type: m.type, tiles: m.tiles })),
        ...meldsToPlay,
    ];

    const newRack = rack.filter(t => !usedIds.has(t.id));

    return { type: 'play', newTable, newRack };
}
