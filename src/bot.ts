import { Ship, ShipPosition, CellState } from './types';
import { validateShipPlacement, getShipCells, isShipKilled } from './game';

const BOARD_SIZE = 10;

const SHIP_DATA = [
  { type: 'huge', length: 4, count: 1 },
  { type: 'large', length: 3, count: 2 },
  { type: 'medium', length: 2, count: 3 },
  { type: 'small', length: 1, count: 4 },
] as const;

const getRandomPosition = (max: number): number =>
  Math.floor(Math.random() * max);
const getRandomDirection = (): boolean => Math.random() < 0.5;

const isPlacementValid = (newShip: Ship, existingShips: Ship[]): boolean => {
  const newCells = getShipCells(newShip);

  for (const cell of newCells) {
    if (
      cell.x < 0 ||
      cell.x >= BOARD_SIZE ||
      cell.y < 0 ||
      cell.y >= BOARD_SIZE
    ) {
      return false;
    }
  }

  const existingCells = existingShips.flatMap((s) => getShipCells(s));

  for (const nc of newCells) {
    for (const ec of existingCells) {
      if (Math.abs(nc.x - ec.x) <= 1 && Math.abs(nc.y - ec.y) <= 1) {
        return false;
      }
    }
  }
  return true;
};

export const generateRandomShips = (): Ship[] => {
  let ships: Ship[] = [];
  let attempts = 0;
  const MAX_ATTEMPTS = 1000;

  while (attempts < MAX_ATTEMPTS) {
    ships = [];
    let validGeneration = true;

    for (const shipType of SHIP_DATA) {
      for (let i = 0; i < shipType.count; i++) {
        let placed = false;
        let placementAttempts = 0;

        while (!placed && placementAttempts < 100) {
          const ship: Ship = {
            position: {
              x: getRandomPosition(BOARD_SIZE),
              y: getRandomPosition(BOARD_SIZE),
            },
            direction: getRandomDirection(),
            length: shipType.length,
            type: shipType.type as 'small' | 'medium' | 'large' | 'huge',
          };

          if (isPlacementValid(ship, ships)) {
            ships.push(ship);
            placed = true;
          }
          placementAttempts++;
        }

        if (!placed) {
          validGeneration = false;
          break;
        }
      }
      if (!validGeneration) break;
    }

    if (validGeneration) {
      if (validateShipPlacement(ships).valid) {
        return ships;
      }
    }
    attempts++;
  }

  throw new Error('Failed to generate valid bot ships');
};

export const getBotMove = (board: CellState[][]): ShipPosition | null => {
  // Hit but not killed
  const woundedShipIds = new Set<string>();

  for (let y = 0; y < BOARD_SIZE; y++) {
    for (let x = 0; x < BOARD_SIZE; x++) {
      const cell = board[y][x];
      if (cell.hasShip && cell.isHit && cell.shipId) {
        if (!isShipKilled(board, cell.shipId)) {
          woundedShipIds.add(cell.shipId);
        }
      }
    }
  }

  // Target Mode
  if (woundedShipIds.size > 0) {
    const targets: ShipPosition[] = [];
    const targetShipId = Array.from(woundedShipIds)[0];

    // Find all hit cells for this ship
    const hitCells: ShipPosition[] = [];
    for (let y = 0; y < BOARD_SIZE; y++) {
      for (let x = 0; x < BOARD_SIZE; x++) {
        if (board[y][x].shipId === targetShipId && board[y][x].isHit) {
          hitCells.push({ x, y });
        }
      }
    }

    if (hitCells.length > 1) {
      // Determine orientation (Vertical or Horizontal)
      const isVertical = hitCells[0].x === hitCells[1].x;
      const isHorizontal = hitCells[0].y === hitCells[1].y;

      // For every hit cell, add valid neighbors along the determined axis
      hitCells.forEach((cell) => {
        const potentialNeighbors: ShipPosition[] = [];

        if (isVertical) {
          potentialNeighbors.push({ x: cell.x, y: cell.y - 1 });
          potentialNeighbors.push({ x: cell.x, y: cell.y + 1 });
        } else if (isHorizontal) {
          potentialNeighbors.push({ x: cell.x - 1, y: cell.y });
          potentialNeighbors.push({ x: cell.x + 1, y: cell.y });
        }

        potentialNeighbors.forEach((n) => {
          if (n.x >= 0 && n.x < BOARD_SIZE && n.y >= 0 && n.y < BOARD_SIZE) {
            if (
              !board[n.y][n.x].isHit &&
              !targets.some((t) => t.x === n.x && t.y === n.y)
            ) {
              targets.push(n);
            }
          }
        });
      });
    } else {
      // Try all 4 directions
      const cell = hitCells[0];
      const neighbors = [
        { x: cell.x + 1, y: cell.y },
        { x: cell.x - 1, y: cell.y },
        { x: cell.x, y: cell.y + 1 },
        { x: cell.x, y: cell.y - 1 },
      ];

      neighbors.forEach((n) => {
        if (n.x >= 0 && n.x < BOARD_SIZE && n.y >= 0 && n.y < BOARD_SIZE) {
          if (!board[n.y][n.x].isHit) {
            targets.push(n);
          }
        }
      });
    }

    if (targets.length > 0) {
      const randomIndex = Math.floor(Math.random() * targets.length);
      return targets[randomIndex];
    }
  }

  // Random available cell
  const available: ShipPosition[] = [];
  for (let y = 0; y < BOARD_SIZE; y++) {
    for (let x = 0; x < BOARD_SIZE; x++) {
      if (!board[y][x].isHit) {
        available.push({ x, y });
      }
    }
  }

  if (available.length === 0) return null;
  const randomIndex = Math.floor(Math.random() * available.length);
  return available[randomIndex];
};
