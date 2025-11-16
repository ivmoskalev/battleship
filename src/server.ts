import { WebSocketServer, WebSocket } from 'ws';
import {
  addConnection,
  removeConnection,
  getConnection,
  getRoom,
  updateWinners,
  cleanupRoom,
  incrementUserWins,
} from './store';
import {
  generateId,
  logCommand,
  sendMessage,
  sendToPlayers,
  broadcastToAll,
  validateMessage,
} from './utils';
import { ClientConnection, GameRoom, BaseMessage } from './types';

const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;
let wss: WebSocketServer;

export const startServer = (): void => {
  wss = new WebSocketServer({ port: PORT });

  wss.on('listening', () => {
    console.log(`WebSocket server started on port ${PORT}`);
    console.log(`Server parameters: { port: ${PORT}, status: 'listening' }`);
  });

  wss.on('connection', (ws: WebSocket) => {
    const connectionId = generateId();
    addConnection(connectionId, ws);
    logCommand('connection', { connectionId }, 'connected');

    // Placeholder message handlers (will be implemented in Stage 3 and 5)
    const handleRegistration = (connectionId: string, data: any) => {
      logCommand('reg', data, 'handler not implemented yet');
    };
    const handleCreateRoom = (connectionId: string, data: any) => {
      logCommand('create_room', data, 'handler not implemented yet');
    };
    const handleAddUserToRoom = (connectionId: string, data: any) => {
      logCommand('add_user_to_room', data, 'handler not implemented yet');
    };
    const handleAddShips = (connectionId: string, data: any) => {
      logCommand('add_ships', data, 'handler not implemented yet');
    };
    const handleAttack = (connectionId: string, data: any) => {
      logCommand('attack', data, 'handler not implemented yet');
    };
    const handleRandomAttack = (connectionId: string, data: any) => {
      logCommand('randomAttack', data, 'handler not implemented yet');
    };

    function routeMessage(connectionId: string, message: BaseMessage) {
      const connection = getConnection(connectionId);
      if (!connection) {
        logCommand(
          'error',
          { connectionId },
          'Connection not found for routing',
        );
        return;
      }
      switch (message.type) {
        case 'reg':
          handleRegistration(connectionId, message.data);
          break;
        case 'create_room':
          handleCreateRoom(connectionId, message.data);
          break;
        case 'add_user_to_room':
          handleAddUserToRoom(connectionId, message.data);
          break;
        case 'add_ships':
          handleAddShips(connectionId, message.data);
          break;
        case 'attack':
          handleAttack(connectionId, message.data);
          break;
        case 'randomAttack':
          handleRandomAttack(connectionId, message.data);
          break;
        default:
          sendMessage(connection.ws, message.type, {
            error: true,
            errorText: 'Unknown message type',
          });
          logCommand('error', message, 'Unknown message type');
      }
    }

    // ... inside startServer function, within wss.on('connection') ...
    ws.on('message', (message: string) => {
      try {
        const parsed = JSON.parse(message);

        if (!validateMessage(parsed)) {
          sendMessage(ws, 'error', {
            error: true,
            errorText: 'Invalid message format',
          });
          logCommand('error', parsed, 'Invalid message format');
          return;
        }

        logCommand(parsed.type, parsed.data, 'received');

        // Route to appropriate handler
        routeMessage(connectionId, parsed);
      } catch (error: any) {
        sendMessage(ws, 'error', { error: true, errorText: 'Invalid JSON' });
        logCommand('error', message, `Error: ${error.message}`);
      }
    });

    const handlePlayerForfeit = (connection: ClientConnection): void => {
      if (!connection.currentGameId) return;

      const room = getRoom(connection.currentGameId);
      if (!room) return;

      const opponent = room.players.find(
        (p) => p.username !== connection.username,
      );

      if (opponent) {
        // Send finish message to opponent (winner)
        sendToPlayers(room.gameId, 'finish', {
          winPlayer: opponent.idPlayer,
        });

        // Update winner table
        incrementUserWins(opponent.username);
        // broadcastUpdateWinners(); // Will be implemented in Stage 3.4
        // broadcastUpdateRoom(); // Will be implemented in Stage 3.4
      }

      // Cleanup
      cleanupRoom(room.gameId);
      logCommand(
        'forfeit',
        { gameId: room.gameId, username: connection.username },
        'player forfeited',
      );
    };

    // ... inside startServer function, within wss.on('connection') ...
    ws.on('close', () => {
      const connection = getConnection(connectionId);
      if (connection) {
        // Handle mid-game disconnection
        if (connection.currentGameId) {
          handlePlayerForfeit(connection);
        }
        // Cleanup
        removeConnection(connectionId);
        logCommand('disconnect', { connectionId }, 'disconnected');
      }
    });

    ws.on('error', (error: Error) => {
      logCommand(
        'error',
        { connectionId, error: error.message },
        'WebSocket error',
      );
    });
  });

  // Graceful shutdown
  process.on('SIGINT', () => {
    console.log('Shutting down server...');
    wss.clients.forEach((client) => {
      if (client.readyState === WebSocket.OPEN) {
        client.close(1000, 'Server shutting down');
      }
    });
    wss.close(() => {
      console.log('WebSocket server closed.');
      process.exit(0);
    });
  });

  process.on('SIGTERM', () => {
    console.log('Shutting down server...');
    wss.clients.forEach((client) => {
      if (client.readyState === WebSocket.OPEN) {
        client.close(1000, 'Server shutting down');
      }
    });
    wss.close(() => {
      console.log('WebSocket server closed.');
      process.exit(0);
    });
  });
};
