# Tom So - Backend

Node.js API + Socket.io server cho game Tìm Số.

## Chạy local

```bash
npm install
npm start
```

Server chạy tại `http://localhost:3000`

## API

- `GET /health` — health check
- `GET /api/profile` — lấy profile
- `PUT /api/profile` — cập nhật profile
- `GET /api/games` — danh sách game
- `GET /api/leaderboard` — bảng xếp hạng

## Socket.io

Hỗ trợ chế độ PVP: tạo phòng, join, start game, click số realtime.
