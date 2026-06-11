import express from 'express';
import { readDb, writeDb } from '../db.js';

const router = express.Router();

// Get profile
router.get('/profile', async (req, res) => {
  const db = await readDb();
  res.json(db.profile);
});

// Update profile
router.put('/profile', async (req, res) => {
  const { gamerTag, avatar, theme, soundEnabled, notificationsEnabled } = req.body;
  const db = await readDb();

  const oldTag = db.profile.gamerTag;
  if (gamerTag && gamerTag !== oldTag) {
    db.profile.gamerTag = gamerTag;
    
    // Update lobby player lists and creators
    db.lobbies.forEach(lobby => {
      if (lobby.creator === oldTag) {
        lobby.creator = gamerTag;
      }
      lobby.players = lobby.players.map(p => p === oldTag ? gamerTag : p);
    });
  }

  if (avatar !== undefined) db.profile.avatar = avatar;
  if (theme !== undefined) db.profile.theme = theme;
  if (soundEnabled !== undefined) db.profile.soundEnabled = soundEnabled;
  if (notificationsEnabled !== undefined) db.profile.notificationsEnabled = notificationsEnabled;

  await writeDb(db);
  res.json(db.profile);
});

export default router;
