import express from 'express';
import { readDb, writeDb } from '../db.js';

const router = express.Router();

// Get leaderboard
router.get('/leaderboard', async (req, res) => {
  const { gameId } = req.query;
  const db = await readDb();

  let scores = db.leaderboard;
  if (gameId) {
    scores = scores.filter(s => s.gameId === gameId);
  }

  // Sort descending by score
  scores.sort((a, b) => b.score - a.score);

  // Take top 10
  const topScores = scores.slice(0, 10);
  res.json(topScores);
});

// Submit score
router.post('/leaderboard', async (req, res) => {
  const { name, score, gameId } = req.body;

  if (!name || score === undefined || !gameId) {
    return res.status(400).json({ error: 'Name, score, and gameId are required' });
  }

  const db = await readDb();

  const newEntry = {
    name,
    score: parseInt(score, 10),
    gameId,
    date: new Date().toISOString()
  };

  db.leaderboard.push(newEntry);
  
  // Award some XP to the user when they submit a score!
  // If the score was posted by the user, we can auto-level them up
  if (name === db.profile.gamerTag) {
    const xpAwarded = Math.floor(newEntry.score / 10);
    db.profile.xp += xpAwarded;
    if (db.profile.xp >= db.profile.xpNextLevel) {
      db.profile.level += 1;
      db.profile.xp -= db.profile.xpNextLevel;
      db.profile.xpNextLevel = Math.floor(db.profile.xpNextLevel * 1.5);
    }
  }

  await writeDb(db);

  // Return the updated leaderboard for that game
  let scores = db.leaderboard.filter(s => s.gameId === gameId);
  scores.sort((a, b) => b.score - a.score);

  res.status(201).json(scores.slice(0, 10));
});

export default router;
