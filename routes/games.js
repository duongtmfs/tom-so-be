import express from 'express';
import { readDb, writeDb } from '../db.js';

const router = express.Router();

// Get all games
router.get('/games', async (req, res) => {
  const db = await readDb();
  res.json(db.games);
});

// Get active lobbies
router.get('/lobbies', async (req, res) => {
  const db = await readDb();
  res.json(db.lobbies);
});

// Create lobby
router.post('/lobbies', async (req, res) => {
  const { gameId, name, creator } = req.body;
  if (!gameId || !name || !creator) {
    return res.status(400).json({ error: 'Missing required fields' });
  }

  const db = await readDb();
  const newLobby = {
    id: `lobby-${Date.now()}`,
    gameId,
    name,
    creator,
    players: [creator],
    maxPlayers: 4,
    status: 'waiting'
  };

  db.lobbies.push(newLobby);
  await writeDb(db);

  res.status(201).json(newLobby);
});

// Join lobby
router.post('/lobbies/:id/join', async (req, res) => {
  const { id } = req.params;
  const { player } = req.body;

  if (!player) {
    return res.status(400).json({ error: 'Player name is required' });
  }

  const db = await readDb();
  const lobbyIndex = db.lobbies.findIndex(l => l.id === id);

  if (lobbyIndex === -1) {
    return res.status(404).json({ error: 'Lobby not found' });
  }

  const lobby = db.lobbies[lobbyIndex];

  if (lobby.players.includes(player)) {
    return res.json(lobby);
  }

  if (lobby.players.length >= lobby.maxPlayers) {
    return res.status(400).json({ error: 'Lobby is full' });
  }

  lobby.players.push(player);
  if (lobby.players.length === lobby.maxPlayers) {
    lobby.status = 'ready';
  }

  await writeDb(db);
  res.json(lobby);
});

// Leave lobby
router.post('/lobbies/:id/leave', async (req, res) => {
  const { id } = req.params;
  const { player } = req.body;

  if (!player) {
    return res.status(400).json({ error: 'Player name is required' });
  }

  const db = await readDb();
  const lobbyIndex = db.lobbies.findIndex(l => l.id === id);

  if (lobbyIndex === -1) {
    return res.status(404).json({ error: 'Lobby not found' });
  }

  const lobby = db.lobbies[lobbyIndex];
  lobby.players = lobby.players.filter(p => p !== player);

  if (lobby.players.length === 0) {
    db.lobbies = db.lobbies.filter(l => l.id !== id);
  } else {
    if (lobby.creator === player) {
      lobby.creator = lobby.players[0];
    }
    lobby.status = 'waiting';
  }

  await writeDb(db);
  res.json({ message: 'Left lobby successfully', lobbies: db.lobbies });
});

export default router;
