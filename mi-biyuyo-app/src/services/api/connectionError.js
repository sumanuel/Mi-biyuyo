// Fallos de conexión: la petición salió pero no llegó ninguna respuesta (sin internet, red que
// bloquea la app, servidor inalcanzable o tiempo agotado). axios los describe en inglés
// («Network Error», «timeout of 15000ms exceeded»), así que se cambia por un aviso entendible.
export const CONNECTION_MESSAGE =
  "No pudimos conectar. Revisa tu conexión o prueba con otra red.";

export const isConnectionError = (err) =>
  Boolean(err?.isAxiosError) && !err.response && err.code !== "ERR_CANCELED";

// Interceptor de respuesta: solo cambia el texto; el resto del error queda igual.
export function describeConnectionError(err) {
  if (isConnectionError(err)) err.message = CONNECTION_MESSAGE;
  return Promise.reject(err);
}

// Para las pantallas que muestran un texto propio cuando el servidor no envía uno.
export const apiError = (err, fallback) =>
  err?.response?.data?.error ||
  (isConnectionError(err) ? CONNECTION_MESSAGE : fallback);
