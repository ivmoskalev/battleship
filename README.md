# WebSocket Battleship Server

A real-time multiplayer Battleship game backend built with Node.js and WebSockets. This project implements game logic, room management, and an intelligent single-player bot using a dependency-free approach (only `ws` is used for transport).

## Installation

1. **Clone the repository**
2. **Install dependencies**:

   ```bash
   npm install
   ```

## Running the Server

### Development

Run with hot-reloading:

```bash
npm run dev
```

### Production Build

Compile TypeScript and run the JavaScript output:

```bash
npm run build
node dist/index.js
```

The server starts on **Port 3000** by default.

## Bot Strategy

The single-player bot implements the following logic:

1. **Random Deployment**: Places ships randomly while respecting all game rules.
2. **Hunt Mode**: Fires at random available cells to find targets.
3. **Target Mode**:  
   - If a ship is hit, the bot targets immediate neighbors.
   - If two or more parts of a ship are hit, the bot calculates the ship's orientation (horizontal/vertical) and fires along that line until the ship is destroyed.  
