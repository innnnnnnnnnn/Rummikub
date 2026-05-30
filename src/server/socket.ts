import { createServer } from 'http';
import { Server } from 'socket.io';
import { initializeGame, drawTile, playMelds, computeAITurn } from '../logic/game';
import { GameState, Meld, Tile } from '../logic/types';

const httpServer = createServer((req, res) => {
    if (req.url === '/') {
        res.writeHead(200);
        res.end('Rummikub Game Server is running!');
    }
});

const io = new Server(httpServer, {
    cors: {
        origin: '*',
        methods: ['GET', 'POST'],
    },
});

// ─── Room State ───────────────────────────────────────────────────────────────

interface RoomPlayer {
    id: string;
    name: string;
    socketId: string;
    isHost: boolean;
    isAI?: boolean;
}

interface Room {
    id: string;
    players: RoomPlayer[];
    state: GameState | null;
    difficulty: 'Easy' | 'Medium' | 'Hard';
}

const rooms: Record<string, Room> = {};
const playerRoomMap: Record<string, string> = {}; // socketId → roomId

const DIFFICULTY_MAP = { Easy: '簡單', Medium: '中等', Hard: '困難' };

// ─── AI Delay ─────────────────────────────────────────────────────────────────

function aiDelay(difficulty: string): number {
    if (difficulty === 'Easy') return 2500;
    if (difficulty === 'Hard') return 700;
    return 1500;
}

// ─── Trigger AI Turn ──────────────────────────────────────────────────────────

function triggerAI(roomId: string) {
    const room = rooms[roomId];
    if (!room || !room.state || room.state.isFinished) return;

    const aiIndex = room.state.currentPlayerIndex;
    const aiPlayer = room.state.players[aiIndex];
    if (aiPlayer.isHuman) return;

    console.log(`[AI] ${aiPlayer.name} 正在思考...`);

    const result = computeAITurn(room.state, aiIndex);

    let newState: GameState | string;

    if (result.type === 'play') {
        newState = playMelds(room.state, aiIndex, result.newTable, result.newRack);
    } else {
        newState = drawTile(room.state, aiIndex);
    }

    if (typeof newState !== 'string') {
        room.state = newState;
        io.to(roomId).emit('state_update', newState);

        if (!newState.isFinished) {
            const nextPlayer = newState.players[newState.currentPlayerIndex];
            if (!nextPlayer.isHuman) {
                setTimeout(() => triggerAI(roomId), aiDelay(room.difficulty));
            }
        }
    } else {
        console.error(`[AI] Error: ${newState}`);
        // Force draw on error
        const drawResult = drawTile(room.state, aiIndex);
        if (typeof drawResult !== 'string') {
            room.state = drawResult;
            io.to(roomId).emit('state_update', drawResult);
            if (!drawResult.isFinished) {
                const nextPlayer = drawResult.players[drawResult.currentPlayerIndex];
                if (!nextPlayer.isHuman) {
                    setTimeout(() => triggerAI(roomId), aiDelay(room.difficulty));
                }
            }
        }
    }
}

// ─── Socket Events ────────────────────────────────────────────────────────────

io.on('connection', (socket) => {
    console.log(`[Server] Socket connected: ${socket.id}`);

    // ── Join Room ──────────────────────────────────────────────────────────
    socket.on('join_room', (data: { roomId: string; name: string; userId: string }) => {
        const { roomId, name, userId } = data;

        if (!rooms[roomId]) {
            rooms[roomId] = { id: roomId, players: [], state: null, difficulty: 'Medium' };
        }

        const room = rooms[roomId];
        const existingIndex = room.players.findIndex(p => p.id === userId);

        if (existingIndex !== -1) {
            // Reconnection
            const old = room.players[existingIndex];
            delete playerRoomMap[old.socketId];
            room.players[existingIndex].socketId = socket.id;
            room.players[existingIndex].name = name;
            playerRoomMap[socket.id] = roomId;
            console.log(`[Room] ${name} 重新連線至 ${roomId}`);
        } else {
            if (room.players.length >= 4) {
                socket.emit('error', '房間已滿');
                return;
            }
            const isHost = room.players.length === 0;
            room.players.push({ id: userId, name, socketId: socket.id, isHost });
            playerRoomMap[socket.id] = roomId;
            console.log(`[Room] ${name} 加入 ${roomId} (Host: ${isHost})`);
        }

        socket.join(roomId);

        // Re-assign host to first non-AI
        reassignHost(room);

        io.to(roomId).emit('room_update', {
            players: room.players.map(p => ({ id: p.id, name: p.name, isHost: p.isHost, isAI: p.isAI })),
            count: room.players.length,
            difficulty: room.difficulty,
        });
    });

    // ── Set Difficulty ─────────────────────────────────────────────────────
    socket.on('set_difficulty', (data: { roomId: string; difficulty: any }) => {
        const room = rooms[data.roomId];
        if (!room) return;
        const player = room.players.find(p => p.socketId === socket.id);
        if (!player?.isHost) return;

        room.difficulty = data.difficulty;
        io.to(data.roomId).emit('difficulty_update', room.difficulty);
    });

    // ── Add AI ─────────────────────────────────────────────────────────────
    socket.on('add_ai', (data: { roomId: string }) => {
        const room = rooms[data.roomId];
        if (!room) return;
        const player = room.players.find(p => p.socketId === socket.id);
        if (!player?.isHost) return;

        if (room.players.length >= 4) {
            socket.emit('error', '房間已滿，無法加入 AI');
            return;
        }

        const aiCount = room.players.filter(p => p.isAI).length;
        const aiId = `ai-${Date.now()}`;
        const aiName = `電腦 AI ${aiCount + 1}`;

        room.players.push({
            id: aiId,
            name: aiName,
            socketId: '', // AI has no socket client
            isHost: false,
            isAI: true
        });

        io.to(data.roomId).emit('room_update', {
            players: room.players.map(p => ({ id: p.id, name: p.name, isHost: p.isHost, isAI: p.isAI })),
            count: room.players.length,
            difficulty: room.difficulty,
        });
        console.log(`[AI] ${aiName} 加入了房間 ${data.roomId}`);
    });

    // ── Remove AI ──────────────────────────────────────────────────────────
    socket.on('remove_ai', (data: { roomId: string; index: number }) => {
        const room = rooms[data.roomId];
        if (!room) return;
        const player = room.players.find(p => p.socketId === socket.id);
        if (!player?.isHost) return;

        const target = room.players[data.index];
        if (target && target.isAI) {
            room.players.splice(data.index, 1);
            io.to(data.roomId).emit('room_update', {
                players: room.players.map(p => ({ id: p.id, name: p.name, isHost: p.isHost, isAI: p.isAI })),
                count: room.players.length,
                difficulty: room.difficulty,
            });
            console.log(`[AI] ${target.name} 被房主從房間 ${data.roomId} 移除`);
        }
    });


    // ── Start Game ─────────────────────────────────────────────────────────
    socket.on('start_game', (data: { roomId: string }) => {
        console.log(`[Start Game Request] Room: ${data.roomId}, Socket: ${socket.id}`);
        const room = rooms[data.roomId];
        if (!room) {
            console.log(`[Start Game Error] Room not found: ${data.roomId}`);
            return;
        }
        if (room.state && !room.state.isFinished) {
            console.log(`[Start Game Error] Game already running in Room: ${data.roomId}`);
            return;
        }

        const player = room.players.find(p => p.socketId === socket.id);
        console.log(`[Start Game Request] Player initiating:`, player);
        if (!player?.isHost) {
            console.log(`[Start Game Error] Player is not host. Host socket matching failed.`);
            return;
        }


        // Auto fill room with AI up to 4 players
        while (room.players.length < 4) {
            const aiCount = room.players.filter(p => p.isAI).length;
            const aiId = `ai-${Date.now()}-${room.players.length}`;
            const aiName = `電腦 AI ${aiCount + 1}`;
            room.players.push({
                id: aiId,
                name: aiName,
                socketId: '',
                isHost: false,
                isAI: true
            });
        }

        reassignHost(room);

        io.to(data.roomId).emit('room_update', {
            players: room.players.map(p => ({ id: p.id, name: p.name, isHost: p.isHost, isAI: p.isAI })),
            count: room.players.length,
            difficulty: room.difficulty,
        });


        const playerInfos = room.players.map((p, i) => ({
            name: p.name,
            isHuman: !p.isAI,
            score: room.state ? room.state.players[i]?.score ?? 0 : 0,
        }));

        room.state = initializeGame(playerInfos);
        console.log(`[Game] Room ${data.roomId} 開始，共 ${room.players.length} 人`);

        // Send individual rack info to each human player
        room.players.forEach((p, index) => {
            if (p.socketId) {
                io.to(p.socketId).emit('game_start', {
                    state: room.state,
                    playerIndex: index,
                });
            }
        });

        // Trigger AI if first player is AI
        if (room.state && !room.state.players[room.state.currentPlayerIndex].isHuman) {
            setTimeout(() => triggerAI(data.roomId), aiDelay(room.difficulty));
        }
    });

    // ── Play Melds ─────────────────────────────────────────────────────────
    socket.on('play_melds', (data: {
        roomId: string;
        newTable: Omit<Meld, 'id'>[];
        newRack: Tile[];
    }) => {
        const room = rooms[data.roomId];
        if (!room || !room.state) return;

        const playerIndex = room.players.findIndex(p => p.socketId === socket.id);
        if (playerIndex === -1 || playerIndex !== room.state.currentPlayerIndex) return;

        const result = playMelds(room.state, playerIndex, data.newTable, data.newRack);
        if (typeof result !== 'string') {
            room.state = result;
            io.to(data.roomId).emit('state_update', result);

            if (!result.isFinished) {
                const next = result.players[result.currentPlayerIndex];
                if (!next.isHuman) {
                    setTimeout(() => triggerAI(data.roomId), aiDelay(room.difficulty));
                }
            }
        } else {
            socket.emit('error', result);
        }
    });

    // ── Draw Tile ──────────────────────────────────────────────────────────
    socket.on('draw_tile', (data: { roomId: string }) => {
        const room = rooms[data.roomId];
        if (!room || !room.state) return;

        const playerIndex = room.players.findIndex(p => p.socketId === socket.id);
        if (playerIndex === -1 || playerIndex !== room.state.currentPlayerIndex) return;

        const result = drawTile(room.state, playerIndex);
        if (typeof result !== 'string') {
            room.state = result;
            io.to(data.roomId).emit('state_update', result);

            if (!result.isFinished) {
                const next = result.players[result.currentPlayerIndex];
                if (!next.isHuman) {
                    setTimeout(() => triggerAI(data.roomId), aiDelay(room.difficulty));
                }
            }
        } else {
            socket.emit('error', result);
        }
    });

    // ── Penalty Draw (Revert & Draw 3) ──────────────────────────────────────
    socket.on('penalty_draw', (data: { roomId: string }) => {
        const room = rooms[data.roomId];
        if (!room || !room.state) return;

        const playerIndex = room.players.findIndex(p => p.socketId === socket.id);
        if (playerIndex === -1 || playerIndex !== room.state.currentPlayerIndex) return;

        console.log(`[Penalty Draw] Player ${room.players[playerIndex].name} triggered penalty draw.`);

        let currentState = room.state;
        let finalState: GameState | string = currentState;

        for (let i = 0; i < 3; i++) {
            const nextResult = drawTile(currentState, playerIndex);
            if (typeof nextResult !== 'string') {
                currentState = nextResult;
                finalState = nextResult;
            } else {
                break;
            }
        }

        if (typeof finalState !== 'string') {
            room.state = finalState;
            io.to(data.roomId).emit('state_update', finalState);

            if (!finalState.isFinished) {
                const next = finalState.players[finalState.currentPlayerIndex];
                if (!next.isHuman) {
                    setTimeout(() => triggerAI(data.roomId), aiDelay(room.difficulty));
                }
            }
        } else {
            socket.emit('error', '罰抽牌失敗');
        }
    });

    // ── Disconnect ─────────────────────────────────────────────────────────
    socket.on('disconnect', () => {
        const roomId = playerRoomMap[socket.id];
        if (roomId) {
            const room = rooms[roomId];
            if (room) {
                room.players = room.players.filter(p => p.socketId !== socket.id);
                delete playerRoomMap[socket.id];
                if (room.players.length === 0) {
                    delete rooms[roomId];
                } else {
                    reassignHost(room);
                    io.to(roomId).emit('room_update', {
                        players: room.players.map(p => ({ id: p.id, name: p.name, isHost: p.isHost, isAI: p.isAI })),
                        count: room.players.length,
                        difficulty: room.difficulty,
                    });
                }
            }
        }
        console.log(`[Server] Socket disconnected: ${socket.id}`);
    });
});

// ─── Helpers ──────────────────────────────────────────────────────────────────

function reassignHost(room: Room) {
    let assigned = false;
    room.players.forEach(p => {
        if (!p.isAI && !assigned) {
            p.isHost = true;
            assigned = true;
        } else {
            p.isHost = false;
        }
    });
}

// ─── Start Server ─────────────────────────────────────────────────────────────

const PORT = process.env.PORT || 3003;
httpServer.listen(PORT, () => {
    console.log(`[Server] Rummikub game server running on port ${PORT}`);
});
