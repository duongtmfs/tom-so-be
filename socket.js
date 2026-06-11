import { Server } from 'socket.io';
import { allowedOrigins } from './cors.js';

const rooms = {};

function publicRoom(room) {
  if (!room) return null;
  const { timerId, ...safeRoom } = room;
  return safeRoom;
}

// Helper: Shuffle numbers 1 to 100 and generate their grid positions
function generateMatrix() {
  const numbers = [];
  const values = Array.from({ length: 100 }, (_, i) => i + 1);

  // Fisher-Yates Shuffle
  for (let i = values.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [values[i], values[j]] = [values[j], values[i]];
  }

  for (let i = 0; i < 100; i++) {
    const col = i % 10;
    const row = Math.floor(i / 10);
    numbers.push({
      value: values[i],
      col,
      row,
      offsetX: Math.random() * 0.4 - 0.2, // -20% to +20% offset within cell
      offsetY: Math.random() * 0.4 - 0.2,
      lockedBy: null // null, 'host', or 'guest'
    });
  }
  return numbers;
}

export function initSocket(server) {
  const io = new Server(server, {
    cors: {
      origin: allowedOrigins,
      methods: ['GET', 'POST']
    }
  });

  io.on('connection', (socket) => {
    console.log(`🔌 Client connected: ${socket.id}`);

    let currentRoomId = null;
    let playerType = null; // 'host' or 'guest'

    // Create Room
    socket.on('createRoom', ({ hostName, rules, difficulty }) => {
      const roomId = Math.floor(100000 + Math.random() * 900000).toString(); // 6 digits
      const numbers = generateMatrix();

      rooms[roomId] = {
        id: roomId,
        host: { socketId: socket.id, name: hostName, score: 0 },
        guest: null,
        rules,
        difficulty,
        numbers,
        status: 'waiting',
        nextTarget: 1, // for sequential rule (1-100)
        targetNumber: null, // for assigned number rule
        targetIsEven: null, // for odd/even rule (true = even, false = odd)
        timeRemaining: 240, // 4 minutes (240s) for PvP
        timerId: null
      };

      currentRoomId = roomId;
      playerType = 'host';
      socket.join(roomId);

      console.log(`🏠 Room created: ${roomId} by Host: ${hostName}`);
      socket.emit('roomCreated', publicRoom(rooms[roomId]));
    });

    // Join Room
    socket.on('joinRoom', ({ roomId, guestName }) => {
      const room = rooms[roomId];
      if (!room) {
        return socket.emit('joinError', 'Phòng không tồn tại.');
      }
      if (room.guest) {
        return socket.emit('joinError', 'Phòng đã đầy.');
      }
      if (room.status !== 'waiting') {
        return socket.emit('joinError', 'Trận đấu đã bắt đầu.');
      }

      room.guest = { socketId: socket.id, name: guestName, score: 0 };
      currentRoomId = roomId;
      playerType = 'guest';
      socket.join(roomId);

      console.log(`👥 Guest joined: ${guestName} joined room ${roomId}`);
      io.to(roomId).emit('roomUpdated', publicRoom(room));
    });

    // Start Game (triggered by Host)
    socket.on('startGame', () => {
      const room = rooms[currentRoomId];
      if (!room || playerType !== 'host' || room.status !== 'waiting') return;

      room.status = 'playing';
      room.nextTarget = 1;
      room.host.score = 0;
      if (room.guest) room.guest.score = 0;

      // Select initial targets based on rules
      if (room.rules === 'assigned') {
        const randIndex = Math.floor(Math.random() * 100);
        room.targetNumber = room.numbers[randIndex].value;
      } else if (room.rules === 'even-odd') {
        room.targetIsEven = Math.random() < 0.5; // True = Even, False = Odd
      }

      io.to(currentRoomId).emit('gameStarted', publicRoom(room));

      // Start Server-Side Countdown
      room.timeRemaining = 240; // 4 minutes
      room.timerId = setInterval(() => {
        room.timeRemaining--;
        io.to(currentRoomId).emit('timeSync', { timeRemaining: room.timeRemaining });

        if (room.timeRemaining <= 0) {
          clearInterval(room.timerId);
          endGame(room);
        }
      }, 1000);
    });

    // Handle Number Click
    socket.on('clickNumber', ({ value }) => {
      const room = rooms[currentRoomId];
      if (!room || room.status !== 'playing') return;

      const number = room.numbers.find(n => n.value === value);
      if (!number || number.lockedBy) return; // Number not found or already locked

      let isCorrect = false;

      if (room.rules === 'sequence') {
        if (value === room.nextTarget) {
          isCorrect = true;
          room.nextTarget++;
        }
      } else if (room.rules === 'assigned') {
        if (value === room.targetNumber) {
          isCorrect = true;
          // Generate new target number from unlocked numbers
          const unlocked = room.numbers.filter(n => !n.lockedBy && n.value !== value);
          if (unlocked.length > 0) {
            const nextIdx = Math.floor(Math.random() * unlocked.length);
            room.targetNumber = unlocked[nextIdx].value;
          } else {
            room.targetNumber = null; // No numbers left
          }
        }
      } else if (room.rules === 'even-odd') {
        const isEven = value % 2 === 0;
        if (isEven === room.targetIsEven) {
          isCorrect = true;
          room.targetIsEven = !room.targetIsEven;
        }
      }

      if (isCorrect) {
        number.lockedBy = playerType; // 'host' or 'guest'
        
        if (playerType === 'host') {
          room.host.score++;
        } else if (playerType === 'guest') {
          room.guest.score++;
        }

        io.to(currentRoomId).emit('numberLocked', {
          value: value,
          lockedBy: playerType,
          hostScore: room.host.score,
          guestScore: room.guest ? room.guest.score : 0,
          nextTarget: room.nextTarget,
          targetNumber: room.targetNumber,
          targetIsEven: room.targetIsEven
        });

        // Check end condition
        const allLocked = room.numbers.every(n => n.lockedBy !== null);
        if (allLocked || (room.rules === 'assigned' && room.targetNumber === null) || room.nextTarget > 100) {
          clearInterval(room.timerId);
          endGame(room);
        }
      } else {
        // Opponent penalty inputs freeze for 2 seconds
        socket.emit('clickError', { value });
      }
    });

    // Sync Room State — role comes from client (host/guest), not gamerTag matching
    socket.on('syncRoom', ({ roomId, playerName, role }) => {
      const room = rooms[roomId];
      if (!room) return;

      socket.join(roomId);
      currentRoomId = roomId;

      if (role === 'guest' && room.guest) {
        room.guest.socketId = socket.id;
        playerType = 'guest';
      } else if (role === 'host') {
        room.host.socketId = socket.id;
        playerType = 'host';
      } else if (room.guest?.socketId === socket.id) {
        playerType = 'guest';
      } else if (room.host.socketId === socket.id) {
        playerType = 'host';
      }

      socket.emit('roomSynced', publicRoom(room));
    });

    // Leave Room
    socket.on('leaveRoom', () => {
      handlePlayerDeparture(socket);
    });

    // Disconnect
    socket.on('disconnect', () => {
      handlePlayerDeparture(socket);
    });

    function endGame(room) {
      room.status = 'finished';
      let winner = 'draw';
      if (room.guest) {
        if (room.host.score > room.guest.score) winner = 'host';
        else if (room.guest.score > room.host.score) winner = 'guest';
      } else {
        winner = 'host';
      }

      io.to(room.id).emit('gameOver', {
        hostScore: room.host.score,
        guestScore: room.guest ? room.guest.score : 0,
        winner: winner
      });
      console.log(`🏆 Game Over in room ${room.id}. Winner: ${winner}`);
    }

    function handlePlayerDeparture(s) {
      if (!currentRoomId) return;

      const room = rooms[currentRoomId];
      if (room) {
        if (room.timerId) {
          clearInterval(room.timerId);
        }

        if (playerType === 'host') {
          io.to(currentRoomId).emit('opponentLeft', { message: 'Chủ phòng đã rời trận. Phòng đã đóng.' });
          delete rooms[currentRoomId];
          console.log(`❌ Room ${currentRoomId} deleted because Host disconnected.`);
        } else if (playerType === 'guest') {
          room.guest = null;
          room.status = 'waiting';
          io.to(currentRoomId).emit('opponentLeft', { message: 'Đối thủ đã rời trận.' });
          io.to(currentRoomId).emit('roomUpdated', publicRoom(room));
          console.log(`👤 Guest disconnected from Room ${currentRoomId}.`);
        }
      }

      currentRoomId = null;
      playerType = null;
    }
  });
}
