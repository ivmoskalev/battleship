import { WebSocket } from 'ws';
import { ClientConnection, User, GameRoom, PlayerGameState } from './types';
import { generateId } from './utils';

// Connection management
export const connections = new Map<string, ClientConnection>();

// User database
const users = new Map<string, User>();

// Room/Game management
const rooms = new Map<string, GameRoom>();

// Winners leaderboard
const winners: Array<{ name: string; wins: number }> = [];

// CRUD operations for connections
export const addConnection = (id: string, ws: WebSocket): void => {
  connections.set(id, { ws, username: null, currentGameId: null, idPlayer: null });
};

export const removeConnection = (id: string): void => {
  connections.delete(id);
};

export const getConnection = (id: string): ClientConnection | undefined => {
  return connections.get(id);
};

// CRUD operations for users
export const createUser = (username: string, password: string): void => {
  users.set(username, { username, password, wins: 0 });
};

export const getUser = (username: string): User | undefined => {
  return users.get(username);
};

export const validateUser = (username: string, password: string): boolean => {
  const user = users.get(username);
  return user ? user.password === password : false;
};

// CRUD operations for rooms
export const createRoom = (username: string): string => {
  const gameId = Math.random().toString(36).substring(2, 9); // Simple ID generation
  const player: PlayerGameState = {
    username,
    idPlayer: generateId(),
    ships: [],
    board: [],
    shipsRemaining: 0,
  };
  rooms.set(gameId, {
    gameId,
    players: [player],
    currentTurn: null,
    state: 'waiting_for_ships',
  });
  return gameId;
};

export const addPlayerToRoom = (roomId: string, username: string): void => {
  const room = rooms.get(roomId);
  if (room && room.players.length < 2) {
    const player: PlayerGameState = {
      username,
      idPlayer: generateId(),
      ships: [],
      board: [],
      shipsRemaining: 0,
    };
    (room.players as [PlayerGameState, PlayerGameState]).push(player);
  }
};

export const getRoom = (roomId: string): GameRoom | undefined => {
  return rooms.get(roomId);
};

// Winners leaderboard operations
export const updateWinners = (): void => {
  // This function might need more logic depending on how winners are determined and stored
  // For now, it's a placeholder.
};

export const getWinners = (): Array<{ name: string; wins: number }> => {
  // Convert map to array and sort by wins
  return Array.from(users.values())
    .map((user) => ({ name: user.username, wins: user.wins }))
    .sort((a, b) => b.wins - a.wins);
};

export const incrementUserWins = (username: string): void => {
  const user = users.get(username);
  if (user) {
    user.wins++;
  }
};

// Helper functions
export const getAvailableRooms = (): GameRoom[] => {
  return Array.from(rooms.values()).filter((room) => room.players.length === 1);
};

export const cleanupRoom = (gameId: string): void => {
  rooms.delete(gameId);
};
