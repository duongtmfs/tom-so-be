import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import http from 'http';
import { initSocket } from './socket.js';
import gamesRouter from './routes/games.js';
import leaderboardRouter from './routes/leaderboard.js';
import profileRouter from './routes/profile.js';

const app = express();
const PORT = process.env.PORT || 3000;

const server = http.createServer(app);
initSocket(server);

app.use(cors({
  origin: ['http://localhost:4200', 'https://tom-so-be.onrender.com'],
  methods: ['GET', 'POST', 'PUT', 'DELETE'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));
app.use(express.json());
app.use(morgan('dev'));

app.use('/api', gamesRouter);
app.use('/api', leaderboardRouter);
app.use('/api', profileRouter);

app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date() });
});

server.listen(PORT, () => {
  console.log(`=========================================`);
  console.log(`🎮 Game Server is running on port ${PORT}`);
  console.log(`🔗 API Base URL: http://localhost:${PORT}/api`);
  console.log(`=========================================`);
});
