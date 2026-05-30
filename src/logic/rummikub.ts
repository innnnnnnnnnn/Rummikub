import { Tile, TileColor, Meld, MeldType } from './types';

// ─── Meld Validation ──────────────────────────────────────────────────────────

/**
 * Check if tiles form a valid Run: same color, consecutive numbers, ≥3 tiles.
 * Jokers are wildcards.
 */
export function isValidRun(tiles: Tile[]): boolean {
    if (tiles.length < 3) return false;

    const nonJokers = tiles.filter(t => !t.isJoker);
    if (nonJokers.length === 0) return false;

    // All non-jokers must be the same color
    const color = nonJokers[0].color;
    if (nonJokers.some(t => t.color !== color)) return false;

    // Numbers must be unique among non-jokers
    const nums = nonJokers.map(t => t.number);
    if (new Set(nums).size !== nums.length) return false;

    // Sort all numbers (treat jokers as placeholders)
    // We need to figure out what numbers the jokers represent
    const sortedNonJokerNums = [...nums].sort((a, b) => a - b);
    const jokerCount = tiles.filter(t => t.isJoker).length;

    const minNum = sortedNonJokerNums[0];
    const maxNum = sortedNonJokerNums[sortedNonJokerNums.length - 1];

    // The range must be exactly tiles.length
    if (maxNum - minNum + 1 !== tiles.length) return false;
    if (minNum < 1 || maxNum > 13) return false;

    // Count gaps = jokers needed
    let gaps = 0;
    for (let i = 1; i < sortedNonJokerNums.length; i++) {
        gaps += sortedNonJokerNums[i] - sortedNonJokerNums[i - 1] - 1;
    }
    return gaps === jokerCount;
}

/**
 * Check if tiles form a valid Group: same number, different colors, 3~4 tiles.
 * Jokers are wildcards.
 */
export function isValidGroup(tiles: Tile[]): boolean {
    if (tiles.length < 3 || tiles.length > 4) return false;

    const nonJokers = tiles.filter(t => !t.isJoker);
    if (nonJokers.length === 0) return false;

    // All non-jokers must have the same number
    const num = nonJokers[0].number;
    if (nonJokers.some(t => t.number !== num)) return false;

    // Colors must be unique among non-jokers
    const colors = nonJokers.map(t => t.color);
    if (new Set(colors).size !== colors.length) return false;

    return true;
}

/**
 * Determine the type of meld. Returns null if invalid.
 */
export function getMeldType(tiles: Tile[]): MeldType | null {
    if (isValidGroup(tiles)) return MeldType.Group;
    if (isValidRun(tiles)) return MeldType.Run;
    return null;
}

/**
 * Check if tiles form any valid meld.
 */
export function isValidMeld(tiles: Tile[]): boolean {
    return getMeldType(tiles) !== null;
}

/**
 * Calculate the point value of a set of tiles (for scoring and initial meld check).
 * Jokers count as 30 points.
 */
export function getTileValue(tile: Tile): number {
    return tile.isJoker ? 30 : tile.number;
}

export function getMeldValue(tiles: Tile[]): number {
    return tiles.reduce((sum, t) => sum + getTileValue(t), 0);
}

/**
 * Validate the entire table state — every meld must be valid.
 */
export function validateTableState(melds: Meld[]): boolean {
    return melds.every(meld => isValidMeld(meld.tiles));
}

// ─── Rack Scoring ─────────────────────────────────────────────────────────────

export function calculateRackScore(rack: Tile[]): number {
    return rack.reduce((sum, t) => sum + getTileValue(t), 0);
}

// ─── AI Logic ─────────────────────────────────────────────────────────────────

/**
 * Find all valid groups from a set of tiles.
 */
function findGroups(tiles: Tile[]): Tile[][] {
    const groups: Tile[][] = [];
    const byNumber = new Map<number, Tile[]>();

    for (const tile of tiles) {
        if (tile.isJoker) continue;
        const list = byNumber.get(tile.number) || [];
        list.push(tile);
        byNumber.set(tile.number, list);
    }

    const jokers = tiles.filter(t => t.isJoker);

    byNumber.forEach((samNum) => {
        // deduplicate by color
        const byColor = new Map<TileColor, Tile>();
        samNum.forEach(t => byColor.set(t.color, t));
        const uniq = Array.from(byColor.values());

        if (uniq.length >= 3) {
            groups.push(uniq.slice(0, 3));
            if (uniq.length === 4) groups.push(uniq.slice(0, 4));
        } else if (uniq.length === 2 && jokers.length >= 1) {
            groups.push([...uniq, jokers[0]]);
        } else if (uniq.length === 1 && jokers.length >= 2) {
            groups.push([uniq[0], jokers[0], jokers[1]]);
        }
    });

    return groups;
}

/**
 * Find all valid runs from a set of tiles for a given color.
 */
function findRunsForColor(tiles: Tile[], color: TileColor): Tile[][] {
    const runs: Tile[][] = [];
    const colorTiles = tiles.filter(t => t.color === color && !t.isJoker);
    const jokers = tiles.filter(t => t.isJoker);

    const nums = [...new Set(colorTiles.map(t => t.number))].sort((a, b) => a - b);
    if (nums.length === 0) return runs;

    // Try to extend runs greedily
    const used = new Set<number>();
    for (let i = 0; i < nums.length; i++) {
        if (used.has(nums[i])) continue;
        const run: Tile[] = [colorTiles.find(t => t.number === nums[i])!];
        used.add(nums[i]);

        let next = nums[i] + 1;
        let jokerBudget = jokers.length;

        while (next <= 13) {
            const found = colorTiles.find(t => t.number === next && !run.some(r => r.id === t.id));
            if (found) {
                run.push(found);
                used.add(next);
            } else if (jokerBudget > 0) {
                run.push(jokers[jokers.length - jokerBudget]);
                jokerBudget--;
            } else {
                break;
            }
            next++;
        }

        if (run.length >= 3) {
            runs.push(run);
        }
    }

    return runs;
}

/**
 * Find all possible melds from a rack (AI helper).
 */
export function findAIMelds(rack: Tile[]): Tile[][] {
    const melds: Tile[][] = [];
    const groups = findGroups(rack);
    melds.push(...groups);

    for (const color of [TileColor.Red, TileColor.Blue, TileColor.Yellow, TileColor.Black]) {
        const runs = findRunsForColor(rack, color);
        melds.push(...runs);
    }

    // Sort by value descending (play highest value first)
    return melds.sort((a, b) => getMeldValue(b) - getMeldValue(a));
}
