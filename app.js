const express = require('express');
const http = require('http');
const path = require('path');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' }
});

app.use(express.static(path.join(__dirname, 'public')));

const C = [
  [1, 1, 0],
  [1, 0, 1],
  [0, 1, 1],
  [1, 0, 0],
  [1, -1, 0],
  [0, 0, 1],
  [-1, 0, 1],
  [0, 1, 0],
  [0, 1, -1],
  [0, -1, -1],
  [0, -1, 0],
  [0, 0, -1],
  [0, 0, 0]
];

const rooms = {};
const sidToRoom = {};

function nuevaMatriz() {
  return Array.from({ length: 4 }, () =>
    Array.from({ length: 4 }, () => Array(4).fill(0))
  );
}

function revisarLinea(jugadas, z, y, x, c) {
  const [tz, ty, tx] = C[c];
  const z1 = tz > 0 ? z : -1;
  const y1 = ty > 0 ? y : -1;
  const x1 = tx > 0 ? x : -1;
  let s = 0;
  const celdas = [];

  for (let i = 0; i < 4; i++) {
    const cz = z1 >= 0 ? z : (tz ? 3 - i : i);
    const cy = y1 >= 0 ? y : (ty ? 3 - i : i);
    const cx = x1 >= 0 ? x : (tx ? 3 - i : i);
    s += jugadas[cz][cy][cx];
    celdas.push([cz, cy, cx]);
  }

  if (-4 < s && s < 4) return null;
  return celdas;
}

function revisarGanador(jugadas, z, y, x) {
  for (let c = 0; c < 13; c++) {
    const celdas = revisarLinea(jugadas, z, y, x, c);
    if (celdas) return celdas;
  }
  return null;
}

function genCodigo() {
  const alfabeto = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  do {
    code = Array.from({ length: 5 }, () =>
      alfabeto[Math.floor(Math.random() * alfabeto.length)]
    ).join('');
  } while (rooms[code]);
  return code;
}

function estadoPublico(code) {
  const room = rooms[code];
  const nombres = {};
  for (const [sid, info] of Object.entries(room.players)) {
    nombres[info.index] = info.name;
  }

  return {
    code,
    jugadas: room.jugadas,
    turno: room.turno,
    ganador: room.ganador,
    celdas_ganadoras: room.celdas_ganadoras,
    jugadas_hechas: room.jugadas_hechas,
    nombres,
    lleno: Object.keys(room.players).length === 2
  };
}

function limpiarNombre(nombre, fallback) {
  const limpio = String(nombre || '').trim().slice(0, 20);
  return limpio || fallback;
}

io.on('connection', (socket) => {
  socket.on('crear_sala', (data = {}) => {
    const nombre = limpiarNombre(data.nombre, 'Jugador 1');
    const code = genCodigo();

    rooms[code] = {
      players: { [socket.id]: { index: 0, name: nombre } },
      order: [socket.id],
      jugadas: nuevaMatriz(),
      turno: 0,
      ganador: null,
      celdas_ganadoras: null,
      jugadas_hechas: 0
    };
    sidToRoom[socket.id] = code;
    socket.join(code);
    socket.emit('sala_creada', { code, player_index: 0 });
  });

  socket.on('unirse_sala', (data = {}) => {
    const code = String(data.code || '').trim().toUpperCase();
    const nombre = limpiarNombre(data.nombre, 'Jugador 2');
    const room = rooms[code];

    if (!room) {
      socket.emit('error_sala', { mensaje: 'No existe ninguna sala con ese codigo.' });
      return;
    }
    if (Object.keys(room.players).length >= 2) {
      socket.emit('error_sala', { mensaje: 'Esa sala ya esta llena.' });
      return;
    }

    room.players[socket.id] = { index: 1, name: nombre };
    room.order.push(socket.id);
    sidToRoom[socket.id] = code;
    socket.join(code);

    socket.emit('sala_unida', { code, player_index: 1 });
    io.to(code).emit('juego_iniciado', estadoPublico(code));
  });

  socket.on('jugar', (data = {}) => {
    const code = data.code;
    const room = rooms[code];
    if (!room || !room.players[socket.id]) {
      socket.emit('error_sala', { mensaje: 'La sala ya no existe.' });
      return;
    }
    if (Object.keys(room.players).length < 2) {
      socket.emit('error_sala', { mensaje: 'Espera a que se una el segundo jugador.' });
      return;
    }
    if (room.ganador !== null) return;

    const miIndice = room.players[socket.id].index;
    if (miIndice !== room.turno) {
      socket.emit('error_sala', { mensaje: 'No es tu turno.' });
      return;
    }

    const z = Number.parseInt(data.z, 10);
    const y = Number.parseInt(data.y, 10);
    const x = Number.parseInt(data.x, 10);
    if (![z, y, x].every(n => Number.isInteger(n) && n >= 0 && n < 4)) return;
    if (room.jugadas[z][y][x] !== 0) {
      socket.emit('error_sala', { mensaje: 'Esa casilla ya esta ocupada.' });
      return;
    }

    const valor = miIndice === 0 ? -1 : 1;
    room.jugadas[z][y][x] = valor;
    room.jugadas_hechas += 1;

    const celdasGanadoras = revisarGanador(room.jugadas, z, y, x);
    if (celdasGanadoras) {
      room.ganador = miIndice;
      room.celdas_ganadoras = celdasGanadoras;
    } else if (room.jugadas_hechas === 64) {
      room.ganador = 'empate';
    } else {
      room.turno = 1 - room.turno;
    }

    io.to(code).emit('estado_actualizado', estadoPublico(code));
  });

  socket.on('reiniciar', (data = {}) => {
    const room = rooms[data.code];
    if (!room) return;
    room.jugadas = nuevaMatriz();
    room.turno = 0;
    room.ganador = null;
    room.celdas_ganadoras = null;
    room.jugadas_hechas = 0;
    io.to(data.code).emit('estado_actualizado', estadoPublico(data.code));
  });

  socket.on('disconnect', () => {
    const code = sidToRoom[socket.id];
    delete sidToRoom[socket.id];
    if (!code || !rooms[code]) return;

    const room = rooms[code];
    delete room.players[socket.id];
    room.order = room.order.filter(id => id !== socket.id);

    if (Object.keys(room.players).length === 0) {
      delete rooms[code];
    } else {
      io.to(code).emit('rival_desconectado', {});
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Servidor corriendo en http://localhost:${PORT}`);
});
