// ─── Tile Types ───────────────────────────────────────────────────────────────

export enum TileColor {
    Red = 'red',
    Blue = 'blue',
    Yellow = 'yellow',
    Black = 'black',
    Joker = 'joker',
}

export interface Tile {
    id: string;        // unique id e.g. "red-7-0", "joker-0"
    color: TileColor;
    number: number;    // 1-13 for normal tiles, 0 for joker
    isJoker: boolean;
}

// ─── Meld (組合) ──────────────────────────────────────────────────────────────

export enum MeldType {
    Run = 'Run',     // 順子: 同色連續 ≥3
    Group = 'Group', // 同數組: 同數字不同色 3~4 張
}

export interface Meld {
    id: string;
    type: MeldType;
    tiles: Tile[];
}

// ─── Player ───────────────────────────────────────────────────────────────────

export interface Player {
    id: string;
    name: string;
    rack: Tile[];       // 手牌
    score: number;
    hasInitialMeld: boolean;  // 是否已完成初始出牌 (≥30分)
    isHuman: boolean;
}

// ─── Game State ───────────────────────────────────────────────────────────────

export interface GameState {
    players: Player[];
    pool: Tile[];           // 剩餘牌堆
    table: Meld[];          // 桌面上的所有組合
    currentPlayerIndex: number;
    isFinished: boolean;
    winners: string[];      // 獲勝順序 (player id)
    roundNumber: number;
    lastAction: string | null; // 用於 UI 顯示
}
