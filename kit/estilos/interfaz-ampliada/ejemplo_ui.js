// La interfaz del ejemplo: la agenda de «Turnito», un sistema de reservas ficticio, en la Barbería Don Filo (ficticia).
// Nombres inventados. La usan la imagen y el video.
function agendaUI(camara) {
  const fila = (hora, c) => `<div class="ia-fila"><div class="ia-hora">${hora}</div><div class="ia-turno">${c}</div></div>`;
  const ocupada = (ini, color, nombre, servicio, chip = 'Confirmado', extra = '') =>
    `<div class="ia-tarjeta ${extra}"><div class="ia-inicial" style="background:${color}22;color:${color}">${ini}</div><div class="ia-quien"><b>${nombre}</b><span>${servicio}</span></div><div class="ia-chip ${chip === 'Nuevo' ? 'ok' : ''}">${chip}</div></div>`;
  const libre = (id, ini, color, nombre, servicio) =>
    `<div class="ia-tarjeta libre" id="${id}L">Libre</div><div id="${id}N" style="position:absolute;inset:0">${ocupada(ini, color, nombre, servicio, 'Nuevo', 'nueva')}</div>`;
  camara.innerHTML = `<div class="ia-app">
    <div class="ia-cab"><div><div class="ia-sobre">Barbería Don Filo</div><div class="ia-h1">Hoy, jueves</div></div><div class="ia-avatar">DF</div></div>
    <div class="ia-resumen">
      <div class="ia-dato" id="datoTurnos"><div class="n"><span id="nTurnos">6</span> <small>de 8</small></div><div class="t">turnos reservados</div><div class="ia-barrita"><i id="barra"></i></div></div>
      <div class="ia-dato"><div class="n">0</div><div class="t">llamadas para agendar</div><div class="ia-barrita"><i style="transform:scaleX(0)"></i></div></div>
    </div>
    <div class="ia-titulo"><span>Agenda</span><span>9:00 a 13:00</span></div>
    ${fila('9:00', ocupada('MR', '#5146e6', 'Mateo R.', 'Corte clásico'))}
    ${fila('9:45', ocupada('JP', '#d9730d', 'Julián P.', 'Corte y barba'))}
    ${fila('10:30', libre('a', 'SC', '#0f9d58', 'Samuel C.', 'Corte y barba'))}
    ${fila('11:15', ocupada('AV', '#c2255c', 'Andrés V.', 'Barba'))}
    ${fila('12:00', libre('b', 'TG', '#0f9d58', 'Tomás G.', 'Corte clásico'))}
    ${fila('12:45', ocupada('LM', '#1971c2', 'Lucas M.', 'Corte y cejas'))}
    <div class="ia-boton" id="boton">Enviar recordatorios<div class="hecho" id="hecho">Recordatorios enviados ✓</div></div>
  </div>`;
}
