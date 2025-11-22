import { WebSocket } from 'ws';
import { BaseMessage, GameRoom } from './types';
import {
  connections,
  getConnection,
  getRoom,
  getAvailableRooms,
  getWinners,
} from './store';

export const generateId = (): string => {
  return Math.random().toString(36).substring(2, 15);
};

export const logCommand = (type: string, data: any, result: string): void => {
  const timestamp = new Date().toISOString();
  console.log(
    `[${timestamp}] ${type}: { input: ${JSON.stringify(data)}, result: ${result} }`,
  );
};

export const sendMessage = (ws: WebSocket, type: string, data: any): void => {
  const message: BaseMessage = {
    type,
    data: JSON.stringify(data),
    id: 0,
  };
  ws.send(JSON.stringify(message));
};

export const broadcastToAll = (type: string, data: any): void => {
  Array.from(connections.values()).forEach((conn) => {
    if (conn.ws.readyState === WebSocket.OPEN) {
      sendMessage(conn.ws, type, data);
    }
  });
  logCommand('broadcastToAll', { type, data }, 'broadcasted');
};

export const sendToPlayers = (
  gameId: string,
  type: string,
  data: any,
): void => {
  const room = getRoom(gameId);
  if (room) {
    room.players.forEach((player) => {
      const connection = Array.from(connections.values()).find(
        (conn) => conn.username === player.username,
      );
      if (connection && connection.ws.readyState === WebSocket.OPEN) {
        sendMessage(connection.ws, type, data);
      }
    });
  }
};

export const sendError = (
  ws: WebSocket,
  type: string,
  errorText: string,
): void => {
  sendMessage(ws, type, { error: true, errorText });
};

export const validateMessage = (message: any): boolean => {
  // Basic validation: check for type and data properties
  return (
    typeof message === 'object' &&
    message !== null &&
    typeof message.type === 'string' &&
    message.data !== undefined
  );
};

export const broadcastUpdateRoom = (): void => {
  const availableRooms = getAvailableRooms();

  const roomData = availableRooms.map((room) => ({
    roomId: room.gameId,
    roomUsers: room.players.map((p) => ({
      name: p.username,
      index: p.username,
    })),
  }));

  broadcastToAll('update_room', roomData);
  logCommand('update_room', roomData, 'broadcasted');
};

export const broadcastUpdateWinners = (): void => {
  const winners = getWinners();
  broadcastToAll('update_winners', winners);
  logCommand('update_winners', winners, 'broadcasted');
};
