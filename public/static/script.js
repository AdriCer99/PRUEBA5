const socket = io();

let miIndice = null;   // 0 = jugador 1 (X), 1 = jugador 2 (O)
let miCodigo = null;
let ultimoEstado = null;

// ---------- referencias ----------
const pantallaMenu = document.getElementById('pantalla-menu');
const pantallaEspera = document.getElementById('pantalla-espera');
const pantallaJuego = document.getElementById('pantalla-juego');

const inputNombre = document.getElementById('input-nombre');
const inputCode = document.getElementById('input-code');
const btnCrear = document.getElementById('btn-crear');
const btnUnirse = document.getElementById('btn-unirse');
const menuError = document.getElementById('menu-error');

const codigoMostrado = document.getElementById('codigo-mostrado');
const btnCopiar = document.getElementById('btn-copiar');

const codigoEnJuego = document.getElementById('codigo-en-juego');
const btnExit = document.getElementById('btn-exit');
const lblX = document.getElementById('lbl-x');
const lblY = document.getElementById('lbl-y');
const lblZ = document.getElementById('lbl-z');
const lineaEstado = document.getElementById('linea-estado');
const lineaTurno = document.getElementById('linea-turno');
const tableroDiv = document.getElementById('tablero');

const modalFondo = document.getElementById('modal-fondo');
const modalTexto = document.getElementById('modal-texto');
const modalBotones = document.getElementById('modal-botones');

function mostrarPantalla(p) {
  pantallaMenu.style.display = 'none';
  pantallaEspera.style.display = 'none';
  pantallaJuego.style.display = 'none';
  p.style.display = 'flex';
}

function mostrarModal(texto, botones) {
  modalTexto.textContent = texto;
  modalBotones.innerHTML = '';
  botones.forEach(b => {
    const el = document.createElement('button');
    el.textContent = b.texto;
    el.onclick = () => { ocultarModal(); b.click(); };
    modalBotones.appendChild(el);
  });
  modalFondo.style.display = 'flex';
}
function ocultarModal() { modalFondo.style.display = 'none'; }

// ---------- menú ----------
btnCrear.onclick = () => {
  menuError.textContent = '';
  socket.emit('crear_sala', { nombre: inputNombre.value });
};

btnUnirse.onclick = () => {
  menuError.textContent = '';
  const code = inputCode.value.trim().toUpperCase();
  if (!code) { menuError.textContent = 'Escribe un código de sala.'; return; }
  socket.emit('unirse_sala', { nombre: inputNombre.value, code });
};

socket.on('error_sala', (data) => {
  if (pantallaMenu.style.display !== 'none') {
    menuError.textContent = data.mensaje;
  } else {
    mostrarModal(data.mensaje, [{ texto: 'OK', click: () => {} }]);
  }
});

// ---------- sala creada / unida ----------
socket.on('sala_creada', (data) => {
  miIndice = data.player_index;
  miCodigo = data.code;
  codigoMostrado.textContent = data.code;
  mostrarPantalla(pantallaEspera);
});

socket.on('sala_unida', (data) => {
  miIndice = data.player_index;
  miCodigo = data.code;
});

btnCopiar.onclick = () => {
  navigator.clipboard.writeText(codigoMostrado.textContent);
  btnCopiar.textContent = 'Copiado ✓';
  setTimeout(() => { btnCopiar.textContent = 'Copiar código'; }, 1500);
};

// ---------- inicio y actualización del juego ----------
socket.on('juego_iniciado', (estado) => {
  miCodigo = estado.code;
  codigoEnJuego.textContent = estado.code;
  construirTablero();
  actualizarEstado(estado);
  mostrarPantalla(pantallaJuego);
});

socket.on('estado_actualizado', (estado) => {
  actualizarEstado(estado);
});

socket.on('rival_desconectado', () => {
  mostrarModal('El otro jugador se ha desconectado.', [
    { texto: 'Volver al menú', click: volverAlMenu }
  ]);
});

function construirTablero() {
  tableroDiv.innerHTML = '';
  // 4 capas, mostradas de Z=3 a Z=0, igual que el orden del programa original
  for (let z = 3; z >= 0; z--) {
    const envoltorio = document.createElement('div');
    envoltorio.className = 'capa-envoltorio';

    const titulo = document.createElement('div');
    titulo.className = 'capa-titulo';
    titulo.textContent = 'Z=' + z;
    envoltorio.appendChild(titulo);

    const capa = document.createElement('div');
    capa.className = 'capa';
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 4; x++) {
        const btn = document.createElement('button');
        btn.className = 'casilla';
        btn.dataset.z = z; btn.dataset.y = y; btn.dataset.x = x;
        btn.onclick = () => clickCasilla(z, y, x);
        capa.appendChild(btn);
      }
    }
    envoltorio.appendChild(capa);
    tableroDiv.appendChild(envoltorio);
  }
}

function clickCasilla(z, y, x) {
  lblX.textContent = 'X=' + x;
  lblY.textContent = 'Y=' + y;
  lblZ.textContent = 'Z=' + z;

  if (!ultimoEstado || ultimoEstado.ganador !== null) return;

  socket.emit('jugar', { code: miCodigo, z, y, x });
}

function actualizarEstado(estado) {
  ultimoEstado = estado;

  // pintar casillas
  document.querySelectorAll('.casilla').forEach(btn => {
    const z = +btn.dataset.z, y = +btn.dataset.y, x = +btn.dataset.x;
    const v = estado.jugadas[z][y][x];
    btn.classList.remove('x', 'o', 'ganadora');
    if (v === -1) { btn.textContent = 'X'; btn.classList.add('x'); }
    else if (v === 1) { btn.textContent = 'O'; btn.classList.add('o'); }
    else { btn.textContent = ''; }
  });

  if (estado.celdas_ganadoras) {
    estado.celdas_ganadoras.forEach(([z, y, x]) => {
      const sel = `.casilla[data-z="${z}"][data-y="${y}"][data-x="${x}"]`;
      const el = tableroDiv.querySelector(sel);
      if (el) el.classList.add('ganadora');
    });
  }

  const nombre0 = estado.nombres[0] || 'Jugador 1';
  const nombre1 = estado.nombres[1] || 'Jugador 2';

  if (estado.ganador === 'empate') {
    lineaEstado.textContent = 'Empate';
    lineaTurno.textContent = '';
    preguntarSeguir('Empate. ¿Quieres jugar de nuevo?');
  } else if (estado.ganador !== null) {
    const nombreGanador = estado.ganador === 0 ? nombre0 : nombre1;
    lineaEstado.textContent = 'Jugador ' + (estado.ganador + 1) + ' (' + nombreGanador + ') GANO';
    lineaTurno.textContent = '';
    preguntarSeguir('Jugador ' + (estado.ganador + 1) + ' GANO. ¿Quieres jugar de nuevo?');
  } else {
    lineaEstado.textContent = '';
    const nombreTurno = estado.turno === 0 ? nombre0 : nombre1;
    let texto = 'Jugador ' + (estado.turno + 1) + ' (' + nombreTurno + ')';
    if (estado.turno === miIndice) texto += ' — tu turno';
    lineaTurno.textContent = texto;
  }
}

let modalDeFinMostrado = false;
function preguntarSeguir(texto) {
  if (modalDeFinMostrado) return;
  modalDeFinMostrado = true;
  mostrarModal(texto, [
    { texto: 'Sí', click: () => { modalDeFinMostrado = false; socket.emit('reiniciar', { code: miCodigo }); } },
    { texto: 'No', click: () => { modalDeFinMostrado = false; volverAlMenu(); } },
  ]);
}

// ---------- exit ----------
btnExit.onclick = () => {
  mostrarModal('FINALIZAR. ¿Quieres salir?', [
    { texto: 'Sí', click: volverAlMenu },
    { texto: 'No', click: () => {} },
  ]);
};

function volverAlMenu() {
  window.location.reload();
}
