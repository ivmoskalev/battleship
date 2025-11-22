import { WebSocket } from 'ws';

// Message types for protocol
export interface BaseMessage {
  type: string;
  data: any;
  id: number;
}

// Ship types
export interface ShipPosition {
  x: number;
  y: number;
}

export interface Ship {
  position: ShipPosition;
  direction: boolean;
  length: number;
  type: 'small' | 'medium' | 'large' | 'huge';
}

// Board cell state
export interface CellState {
  hasShip: boolean;
  isHit: boolean;
  shipId: string | null;
}

// Game state
export interface PlayerGameState {
  username: string;
  idPlayer: string;
  ships: Ship[];
  board: CellState[][];
  shipsRemaining: number;
}

export interface GameRoom {
  gameId: string;
  players: [PlayerGameState, PlayerGameState] | [PlayerGameState];
  currentTurn: string | null;
  state: 'waiting_for_ships' | 'in_progress' | 'finished';
}

// User data
export interface User {
  username: string;
  password: string;
  wins: number;
}

// Connection tracking
export interface ClientConnection {
  ws: WebSocket;
  username: string | null;
  currentGameId: string | null;
  idPlayer: string | null;
}
