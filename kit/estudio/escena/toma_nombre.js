// Cómo se llama la carpeta con los cuadros de una toma. Lo usan Node (la escribe) y la página (la lee).
export const esVideo = v => /\.(mp4|mov|m4v|webm|mkv|avi)$/i.test(v);
export const nombreToma = (v, fps) => `${v.replace(/[^\w.-]+/g, '_')}_${fps}.cuadros`;
