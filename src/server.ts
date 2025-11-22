import { WebSocketServer, WebSocket } from 'ws';
import {
  connections,
  addConnection,
  removeConnection,
  getConnection,
  getRoom,
  updateWinners,
  createRoom,
  addPlayerToRoom,
  cleanupRoom,
  incrementUserWins,
  createUser,
  getUser,
  validateUser,
} from './store';
import {
  validateShipPlacement,
  createEmptyBoard,
  placeShipsOnBoard,
  processAttack,
  getCellsAroundShip,
  markCellsAsMiss,
  checkWinCondition,
  selectRandomUnattackedCell,
} from './game';
import {
  generateId,
  logCommand,
  sendMessage,
  sendToPlayers,
  broadcastToAll,
  validateMessage,
  sendError,
  broadcastUpdateRoom,
  broadcastUpdateWinners,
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

    // Message Handlers
    const handleRegistration = (connectionId: string, data: any) => {
      const connection = getConnection(connectionId);
      if (!connection) {
        logCommand('reg', data, 'Connection not found');
        return;
      }

      const { name, password } = data;

      if (!name || !password) {
        sendError(connection.ws, 'reg', 'Name and password required');
        return;
      }

      const existingUser = getUser(name);

      if (existingUser) {
        if (existingUser.password !== password) {
          sendMessage(connection.ws, 'reg', {
            name,
            index: 0,
            error: true,
            errorText: 'Invalid password',
          });
          return;
        }
      } else {
        createUser(name, password);
      }

      connection.username = name;

      sendMessage(connection.ws, 'reg', {
        name,
        index: name,
        error: false,
        errorText: '',
      });

      broadcastUpdateRoom();
      broadcastUpdateWinners();

      logCommand('reg', data, `User ${name} logged in`);
    };

    const handleCreateRoom = (connectionId: string, data: any) => {
      const connection = getConnection(connectionId);
      if (!connection) {
        logCommand('create_room', data, 'Connection not found');
        return;
      }

      if (!connection.username) {
        sendError(connection.ws, 'create_room', 'Must be logged in');
        return;
      }

      if (connection.currentGameId) {
        sendError(connection.ws, 'create_room', 'Already in a game');
        return;
      }

      const roomId = createRoom(connection.username);
      connection.currentGameId = roomId;

      broadcastUpdateRoom();

      logCommand('create_room', data, `Room ${roomId} created`);
    };

    const handleAddUserToRoom = (connectionId: string, data: any) => {
      const connection = getConnection(connectionId);
      if (!connection) {
        logCommand('add_user_to_room', data, 'Connection not found');
        return;
      }

      const { indexRoom } = data;

      if (!connection.username) {
        sendError(connection.ws, 'add_user_to_room', 'Must be logged in');
        return;
      }

      // Robustly handle room ID lookup
      const room = getRoom(String(indexRoom));

      if (!room) {
        sendError(connection.ws, 'add_user_to_room', 'Room not found');
        return;
      }

      if (room.players.length >= 2) {
        sendError(connection.ws, 'add_user_to_room', 'Room is full');
        return;
      }

      addPlayerToRoom(String(indexRoom), connection.username);
      connection.currentGameId = String(indexRoom);

      const gameId = String(indexRoom);
      const [player1, player2] = room.players;

      // Send specific ID to Player 1
      if (player1) {
        const conn1 = Array.from(connections.values()).find(
          (c) => c.username === player1.username,
        );
        if (conn1) {
          sendMessage(conn1.ws, 'create_game', {
            idGame: gameId,
            idPlayer: player1.idPlayer,
          });
        }
      }

      // Send specific ID to Player 2
      if (player2) {
        const conn2 = Array.from(connections.values()).find(
          (c) => c.username === player2.username,
        );
        if (conn2) {
          sendMessage(conn2.ws, 'create_game', {
            idGame: gameId,
            idPlayer: player2.idPlayer,
          });
        }
      }

      broadcastUpdateRoom();
      logCommand('add_user_to_room', data, `Player joined room ${indexRoom}`);
    };

    const handleAddShips = (connectionId: string, data: any) => {
      const connection = getConnection(connectionId);
      if (!connection) {
        logCommand('add_ships', data, 'Connection not found');
        return;
      }

      const { gameId, ships, indexPlayer } = data;
      const safeGameId = String(gameId);
      const safeIndexPlayer = String(indexPlayer);

      if (connection.currentGameId !== safeGameId) {
        sendError(connection.ws, 'add_ships', 'Not in this game');
        return;
      }

      const room = getRoom(safeGameId);
      if (!room) {
        sendError(connection.ws, 'add_ships', 'Game not found');
        return;
      }

      const validation = validateShipPlacement(ships);
      if (!validation.valid) {
        sendError(connection.ws, 'add_ships', validation.error!);
        return;
      }

      // Find player using strict string comparison
      const player = room.players.find((p) => p.idPlayer === safeIndexPlayer);
      if (!player) {
        sendError(connection.ws, 'add_ships', 'Player not found');
        return;
      }

      player.ships = ships;
      player.board = createEmptyBoard();
      placeShipsOnBoard(player.board, ships);
      player.shipsRemaining = ships.length;

      logCommand('add_ships', data, `Ships placed for player ${indexPlayer}`);

      // Check if both players have placed ships
      const [p1, p2] = room.players;

      // Explicitly check that p1 and p2 exist and have ships
      if (
        p1 &&
        p2 &&
        p1.ships &&
        p1.ships.length > 0 &&
        p2.ships &&
        p2.ships.length > 0
      ) {
        startGame(room);
      }
    };

    const startGame = (room: GameRoom): void => {
      const startingPlayerIndex = Math.floor(Math.random() * 2);
      room.currentTurn = room.players[startingPlayerIndex].idPlayer;
      room.state = 'in_progress';

      // Send start_game to each player
      room.players.forEach((player) => {
        const connection = Array.from(connections.values()).find(
          (c) => c.username === player.username,
        );

        if (connection) {
          sendMessage(connection.ws, 'start_game', {
            ships: player.ships,
            currentPlayerIndex: player.idPlayer,
          });
        }
      });

      // Send turn notification
      sendToPlayers(room.gameId, 'turn', {
        currentPlayer: room.currentTurn,
      });

      logCommand('start_game', { gameId: room.gameId }, 'Game started');
    };

    const handleAttack = (connectionId: string, data: any) => {
      const connection = getConnection(connectionId);
      if (!connection) {
        logCommand('attack', data, 'Connection not found');
        return;
      }

      const { gameId, x, y, indexPlayer } = data;
      const safeGameId = String(gameId);
      const safeIndexPlayer = String(indexPlayer);

      const room = getRoom(safeGameId);
      if (!room || room.state !== 'in_progress') {
        sendError(connection.ws, 'attack', 'Invalid game state');
        return;
      }

      if (room.currentTurn !== safeIndexPlayer) {
        sendError(connection.ws, 'attack', 'Not your turn');
        return;
      }

      const attacker = room.players.find((p) => p.idPlayer === safeIndexPlayer);
      const defender = room.players.find((p) => p.idPlayer !== safeIndexPlayer);

      if (!attacker || !defender) {
        sendError(connection.ws, 'attack', 'Player not found');
        return;
      }

      try {
        const result = processAttack(defender.board, x, y);

        sendToPlayers(safeGameId, 'attack', {
          position: { x, y },
          currentPlayer: safeIndexPlayer,
          status: result.status,
        });

        logCommand('attack', data, `Attack result: ${result.status}`);

        if (result.status === 'killed') {
          const surroundingCells = getCellsAroundShip(
            defender.board,
            result.shipId!,
          );
          markCellsAsMiss(defender.board, surroundingCells);

          surroundingCells.forEach((cell) => {
            sendToPlayers(safeGameId, 'attack', {
              position: { x: cell.x, y: cell.y },
              currentPlayer: safeIndexPlayer,
              status: 'miss',
            });
          });
        }

        if (checkWinCondition(defender.board)) {
          handleGameFinish(room, attacker.idPlayer);
          return;
        }

        if (result.status === 'miss') {
          room.currentTurn = defender.idPlayer;
        }

        sendToPlayers(safeGameId, 'turn', {
          currentPlayer: room.currentTurn,
        });
      } catch (error: any) {
        sendError(connection.ws, 'attack', error.message);
        logCommand('attack', data, `Error: ${error.message}`);
      }
    };

    const handleRandomAttack = (connectionId: string, data: any) => {
      const connection = getConnection(connectionId);
      if (!connection) {
        logCommand('randomAttack', data, 'Connection not found');
        return;
      }

      const { gameId, indexPlayer } = data;
      const safeGameId = String(gameId);
      const safeIndexPlayer = String(indexPlayer);

      const room = getRoom(safeGameId);
      if (!room || room.state !== 'in_progress') {
        sendError(connection.ws, 'randomAttack', 'Invalid game state');
        return;
      }

      const defender = room.players.find((p) => p.idPlayer !== safeIndexPlayer);
      if (!defender) {
        sendError(connection.ws, 'randomAttack', 'Opponent not found');
        return;
      }

      const target = selectRandomUnattackedCell(defender.board);
      if (!target) {
        sendError(connection.ws, 'randomAttack', 'No available cells');
        return;
      }

      handleAttack(connectionId, {
        gameId: safeGameId,
        x: target.x,
        y: target.y,
        indexPlayer: safeIndexPlayer,
      });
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

      let parsedData: any;

      if (typeof message.data === 'object' && message.data !== null) {
        parsedData = message.data;
      } else if (typeof message.data === 'string') {
        if (message.data === '') {
          parsedData = {};
        } else {
          try {
            parsedData = JSON.parse(message.data);
          } catch (e) {
            sendMessage(connection.ws, message.type, {
              error: true,
              errorText: 'Invalid data format',
            });
            logCommand('error', message.data, `Error parsing data: ${e}`);
            return;
          }
        }
      } else {
        parsedData = {};
      }

      switch (message.type) {
        case 'reg':
          handleRegistration(connectionId, parsedData);
          break;
        case 'create_room':
          handleCreateRoom(connectionId, parsedData);
          break;
        case 'add_user_to_room':
          handleAddUserToRoom(connectionId, parsedData);
          break;
        case 'add_ships':
          handleAddShips(connectionId, parsedData);
          break;
        case 'attack':
          handleAttack(connectionId, parsedData);
          break;
        case 'randomAttack':
          handleRandomAttack(connectionId, parsedData);
          break;
        default:
          sendMessage(connection.ws, message.type, {
            error: true,
            errorText: 'Unknown message type',
          });
          logCommand('error', message, 'Unknown message type');
      }
    }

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
        sendToPlayers(room.gameId, 'finish', {
          winPlayer: opponent.idPlayer,
        });

        incrementUserWins(opponent.username);
        broadcastUpdateWinners();
        broadcastUpdateRoom();
      }

      cleanupRoom(room.gameId);
      logCommand(
        'forfeit',
        { gameId: room.gameId, username: connection.username },
        'player forfeited',
      );
    };

    const handleGameFinish = (room: GameRoom, winnerIdPlayer: string): void => {
      room.state = 'finished';

      sendToPlayers(room.gameId, 'finish', {
        winPlayer: winnerIdPlayer,
      });

      const winner = room.players.find((p) => p.idPlayer === winnerIdPlayer);
      if (winner) {
        incrementUserWins(winner.username);
      }

      broadcastUpdateWinners();

      room.players.forEach((player) => {
        const connection = Array.from(connections.values()).find(
          (c) => c.username === player.username,
        );
        if (connection) {
          connection.currentGameId = null;
        }
      });

      cleanupRoom(room.gameId);
      broadcastUpdateRoom();

      logCommand(
        'finish',
        { gameId: room.gameId, winner: winnerIdPlayer },
        'Game finished',
      );
    };

    ws.on('close', () => {
      const connection = getConnection(connectionId);
      if (connection) {
        if (connection.currentGameId) {
          handlePlayerForfeit(connection);
        }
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
