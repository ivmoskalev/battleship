import { Ship, ShipPosition, CellState } from './types';

const BOARD_SIZE = 10;

// Helper function to get all cells occupied by a ship
export const getShipCells = (ship: Ship): ShipPosition[] => {
  const cells: ShipPosition[] = [];
  for (let i = 0; i < ship.length; i++) {
    if (ship.direction) {
      // true for horizontal
      cells.push({ x: ship.position.x, y: ship.position.y + i });
    } else {
      // false for vertical
      cells.push({ x: ship.position.x + i, y: ship.position.y });
    }
  }
  return cells;
};

// Helper function to validate a single ship's placement (within bounds)
const validateSingleShip = (ship: Ship): boolean => {
  const cells = getShipCells(ship);
  for (const cell of cells) {
    if (
      cell.x < 0 ||
      cell.x >= BOARD_SIZE ||
      cell.y < 0 ||
      cell.y >= BOARD_SIZE
    ) {
      return false; // Out of bounds
    }
  }
  return true;
};

// Helper function to check if two ships are touching (including diagonally)
const shipsTouch = (ship1: Ship, ship2: Ship): boolean => {
  const cells1 = getShipCells(ship1);
  const cells2 = getShipCells(ship2);

  for (const c1 of cells1) {
    for (const c2 of cells2) {
      // Check 8 surrounding cells
      if (Math.abs(c1.x - c2.x) <= 1 && Math.abs(c1.y - c2.y) <= 1) {
        return true;
      }
    }
  }
  return false;
};

export const validateShipPlacement = (
  ships: Ship[],
): { valid: boolean; error?: string } => {
  // 1. Check ship count and types
  const shipCounts = {
    huge: 0,
    large: 0,
    medium: 0,
    small: 0,
  };

  ships.forEach((ship) => shipCounts[ship.type]++);

  if (
    shipCounts.huge !== 1 ||
    shipCounts.large !== 2 ||
    shipCounts.medium !== 3 ||
    shipCounts.small !== 4
  ) {
    return {
      valid: false,
      error:
        'Invalid ship configuration: 1 huge, 2 large, 3 medium, 4 small ships required.',
    };
  }

  // 2. Validate each ship is within bounds
  for (const ship of ships) {
    if (!validateSingleShip(ship)) {
      return {
        valid: false,
        error: `Ship of type ${ship.type} is out of bounds.`,
      };
    }
  }

  // 3. Check for overlaps
  const occupiedCells = new Set<string>();
  for (const ship of ships) {
    const cells = getShipCells(ship);
    for (const cell of cells) {
      const key = `${cell.x},${cell.y}`;
      if (occupiedCells.has(key)) {
        return { valid: false, error: 'Ships overlap.' };
      }
      occupiedCells.add(key);
    }
  }

  // 4. Check ships don't touch (including diagonally)
  for (let i = 0; i < ships.length; i++) {
    for (let j = i + 1; j < ships.length; j++) {
      if (shipsTouch(ships[i], ships[j])) {
        return { valid: false, error: 'Ships are touching each other.' };
      }
    }
  }

  return { valid: true };
};

export const createEmptyBoard = (): CellState[][] => {
  const board: CellState[][] = [];
  for (let y = 0; y < BOARD_SIZE; y++) {
    board[y] = [];
    for (let x = 0; x < BOARD_SIZE; x++) {
      board[y][x] = {
        hasShip: false,
        isHit: false,
        shipId: null,
      };
    }
  }
  return board;
};

export const placeShipsOnBoard = (
  board: CellState[][],
  ships: Ship[],
): void => {
  ships.forEach((ship, index) => {
    const shipId = `ship_${index}`;
    const cells = getShipCells(ship);

    cells.forEach((cell) => {
      board[cell.y][cell.x] = {
        hasShip: true,
        isHit: false,
        shipId,
      };
    });
  });
};

export const isShipKilled = (board: CellState[][], shipId: string): boolean => {
  for (let y = 0; y < BOARD_SIZE; y++) {
    for (let x = 0; x < BOARD_SIZE; x++) {
      const cell = board[y][x];
      if (cell.shipId === shipId && !cell.isHit) {
        return false; // Found unhit part of the ship
      }
    }
  }
  return true; // All parts of the ship are hit
};

export const processAttack = (
  board: CellState[][],
  x: number,
  y: number,
): { status: 'miss' | 'shot' | 'killed'; shipId?: string } => {
  // Validate coordinates
  if (x < 0 || x >= BOARD_SIZE || y < 0 || y >= BOARD_SIZE) {
    throw new Error('Invalid coordinates');
  }

  const cell = board[y][x];

  // Check if already hit
  if (cell.isHit) {
    throw new Error('Cell already attacked');
  }

  // Mark as hit
  cell.isHit = true;

  // Miss
  if (!cell.hasShip) {
    return { status: 'miss' };
  }

  // Hit - check if ship is killed
  const shipId = cell.shipId!;
  const killed = isShipKilled(board, shipId);

  return {
    status: killed ? 'killed' : 'shot',
    shipId: killed ? shipId : undefined,
  };
};

export const getCellsAroundShip = (
  board: CellState[][],
  shipId: string,
): ShipPosition[] => {
  const shipCells: ShipPosition[] = [];
  const surroundingCells = new Set<string>();

  // Find all ship cells
  for (let y = 0; y < BOARD_SIZE; y++) {
    for (let x = 0; x < BOARD_SIZE; x++) {
      if (board[y][x].shipId === shipId) {
        shipCells.push({ x, y });
      }
    }
  }

  // For each ship cell, get 8 surrounding cells
  shipCells.forEach(({ x, y }) => {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue; // Skip the ship cell itself

        const nx = x + dx;
        const ny = y + dy;

        // Check bounds
        if (nx >= 0 && nx < BOARD_SIZE && ny >= 0 && ny < BOARD_SIZE) {
          // Don't include ship cells themselves
          if (board[ny][nx].shipId !== shipId) {
            surroundingCells.add(`${nx},${ny}`);
          }
        }
      }
    }
  });

  // Convert back to coordinates
  return Array.from(surroundingCells).map((key) => {
    const [x, y] = key.split(',').map(Number);
    return { x, y };
  });
};

export const markCellsAsMiss = (
  board: CellState[][],
  cells: ShipPosition[],
): void => {
  cells.forEach(({ x, y }) => {
    if (!board[y][x].isHit) {
      board[y][x].isHit = true;
    }
  });
};

export const checkWinCondition = (board: CellState[][]): boolean => {
  for (let y = 0; y < BOARD_SIZE; y++) {
    for (let x = 0; x < BOARD_SIZE; x++) {
      const cell = board[y][x];
      if (cell.hasShip && !cell.isHit) {
        return false; // Found unhit ship cell
      }
    }
  }
  return true; // All ships destroyed
};

export const selectRandomUnattackedCell = (
  board: CellState[][],
): ShipPosition | null => {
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
