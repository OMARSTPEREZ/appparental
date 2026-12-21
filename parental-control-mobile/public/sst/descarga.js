async function comprobarDescarga() {
  const enlace = document.getElementById('descarga');
  const estado = document.getElementById('estado-descarga');
  try {
    const respuesta = await fetch(enlace.href, { method: 'HEAD', cache: 'no-store' });
    const tipo = respuesta.headers.get('content-type') || '';
    if (respuesta.ok && /application\/(vnd\.android\.package-archive|octet-stream)/i.test(tipo)) {
      enlace.hidden = false;
      document.getElementById('descarga-superior').hidden = false;
      estado.hidden = true;
    }
  } catch {
    // La página conserva el estado pendiente si el paquete aún no está disponible.
  }
}
void comprobarDescarga();
