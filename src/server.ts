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

    // Placeholder message handlers (will be implemented in Stage 3 and 5)
    const handleRegistration = (connectionId: string, data: any) => {
      const connection = getConnection(connectionId);
      if (!connection) {
        logCommand('reg', data, 'Connection not found');
        return;
      }

      const { name, password } = data;

      // Validate input
      if (!name || !password) {
        sendError(connection.ws, 'reg', 'Name and password required');
        return;
      }

      const existingUser = getUser(name);

      if (existingUser) {
        // User exists - validate password
        if (existingUser.password !== password) {
          sendMessage(connection.ws, 'reg', {
            name,
            index: 0,
            error: true,
            errorText: 'Invalid password',
          });
          return;
        }
        // Password correct
      } else {
        // Create new user
        createUser(name, password);
      }

      // Update connection with username
      connection.username = name;

      // Send success response
      sendMessage(connection.ws, 'reg', {
        name,
        index: name, // Using username as index
        error: false,
        errorText: '',
      });

      // Broadcast updates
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

      // Check if user already in a room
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

      const room = getRoom(indexRoom);

      // Validate room exists and has space
      if (!room) {
        sendError(connection.ws, 'add_user_to_room', 'Room not found');
        return;
      }

      if (room.players.length >= 2) {
        sendError(connection.ws, 'add_user_to_room', 'Room is full');
        return;
      }

      // Add player to room
      addPlayerToRoom(indexRoom, connection.username);
      connection.currentGameId = indexRoom;

      // Room now has 2 players - send create_game to both
      const gameId = indexRoom;
      const [player1, player2] = room.players;

      if (player1) {
        sendToPlayers(gameId, 'create_game', {
          idGame: gameId,
          idPlayer: player1.idPlayer, // Send to player1
        });
      }
      if (player2) {
        sendToPlayers(gameId, 'create_game', {
          idGame: gameId,
          idPlayer: player2.idPlayer, // Send to player2
        });
      }

      // Broadcast updated room list (this room should disappear)
      broadcastUpdateRoom(); // Will be implemented in Stage 3.4

      logCommand('add_user_to_room', data, `Player joined room ${indexRoom}`);
    };
    const handleAddShips = (connectionId: string, data: any) => {
      const connection = getConnection(connectionId);
      if (!connection) {
        logCommand('add_ships', data, 'Connection not found');
        return;
      }

      const { gameId, ships, indexPlayer } = data;

      // Validate user is in this game
      if (connection.currentGameId !== gameId) {
        sendError(connection.ws, 'add_ships', 'Not in this game');
        return;
      }

      const room = getRoom(gameId);
      if (!room) {
        sendError(connection.ws, 'add_ships', 'Game not found');
        return;
      }

      // Validate ships
      const validation = validateShipPlacement(ships);
      if (!validation.valid) {
        sendError(connection.ws, 'add_ships', validation.error!);
        return;
      }

      // Find player in game
      const player = room.players.find((p) => p.idPlayer === indexPlayer);
      if (!player) {
        sendError(connection.ws, 'add_ships', 'Player not found');
        return;
      }

      // Store ships
      player.ships = ships;
      player.board = createEmptyBoard();
      placeShipsOnBoard(player.board, ships);
      player.shipsRemaining = ships.length;

      logCommand('add_ships', data, `Ships placed for player ${indexPlayer}`);

      // Check if both players have placed ships
      if (
        room.players.length === 2 &&
        room.players[0].ships.length > 0 &&
        room.players[1].ships.length > 0
      ) {
        startGame(room);
      }
    };

    const startGame = (room: GameRoom): void => {
      // Randomly select starting player
      const startingPlayerIndex = Math.floor(Math.random() * 2);
      room.currentTurn = room.players[startingPlayerIndex].idPlayer;
      room.state = 'in_progress';

      // Send start_game to each player with their own ships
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

      // Validate game
      const room = getRoom(gameId);
      if (!room || room.state !== 'in_progress') {
        sendError(connection.ws, 'attack', 'Invalid game state');
        return;
      }

      // Validate turn
      if (room.currentTurn !== indexPlayer) {
        sendError(connection.ws, 'attack', 'Not your turn');
        return;
      }

      // Find attacker and defender
      const attacker = room.players.find((p) => p.idPlayer === indexPlayer);
      const defender = room.players.find((p) => p.idPlayer !== indexPlayer);

      if (!attacker || !defender) {
        sendError(connection.ws, 'attack', 'Player not found');
        return;
      }

      try {
        // Process attack
        const result = processAttack(defender.board, x, y);

        // Send attack result to both players
        sendToPlayers(gameId, 'attack', {
          position: { x, y },
          currentPlayer: indexPlayer,
          status: result.status,
        });

        logCommand('attack', data, `Attack result: ${result.status}`);

        // Handle killed ship - send misses for surrounding cells
        if (result.status === 'killed') {
          const surroundingCells = getCellsAroundShip(
            defender.board,
            result.shipId!,
          );
          markCellsAsMiss(defender.board, surroundingCells);

          // Send miss for each surrounding cell
          surroundingCells.forEach((cell) => {
            sendToPlayers(gameId, 'attack', {
              position: { x: cell.x, y: cell.y },
              currentPlayer: indexPlayer,
              status: 'miss',
            });
          });
        }

        // Check win condition
        if (checkWinCondition(defender.board)) {
          handleGameFinish(room, attacker.idPlayer);
          return;
        }

        // Update turn
        if (result.status === 'miss') {
          room.currentTurn = defender.idPlayer;
        }
        // If shot or killed, attacker keeps the turn

        // Send turn update
        sendToPlayers(gameId, 'turn', {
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

      const room = getRoom(gameId);
      if (!room || room.state !== 'in_progress') {
        sendError(connection.ws, 'randomAttack', 'Invalid game state');
        return;
      }

      // Find defender
      const defender = room.players.find((p) => p.idPlayer !== indexPlayer);
      if (!defender) {
        sendError(connection.ws, 'randomAttack', 'Opponent not found');
        return;
      }

      // Select random cell
      const target = selectRandomUnattackedCell(defender.board);
      if (!target) {
        sendError(connection.ws, 'randomAttack', 'No available cells');
        return;
      }

      // Process as normal attack
      handleAttack(connectionId, {
        gameId,
        x: target.x,
        y: target.y,
        indexPlayer,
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
        broadcastUpdateWinners();
        broadcastUpdateRoom();
      }

      // Cleanup
      cleanupRoom(room.gameId);
      logCommand(
        'forfeit',
        { gameId: room.gameId, username: connection.username },
        'player forfeited',
      );
    };

    const handleGameFinish = (room: GameRoom, winnerIdPlayer: string): void => {
      room.state = 'finished';

      // Send finish message
      sendToPlayers(room.gameId, 'finish', {
        winPlayer: winnerIdPlayer,
      });

      // Find winner username and update wins
      const winner = room.players.find((p) => p.idPlayer === winnerIdPlayer);
      if (winner) {
        incrementUserWins(winner.username);
      }

      // Broadcast updated winners
      broadcastUpdateWinners();

      // Clean up connections
      room.players.forEach((player) => {
        const connection = Array.from(connections.values()).find(
          (c) => c.username === player.username,
        );
        if (connection) {
          connection.currentGameId = null;
        }
      });

      // Clean up room
      cleanupRoom(room.gameId);

      // Broadcast updated room list
      broadcastUpdateRoom();

      logCommand(
        'finish',
        { gameId: room.gameId, winner: winnerIdPlayer },
        'Game finished',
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
