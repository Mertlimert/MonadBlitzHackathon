// Eski adı korunuyor: artık tek sunucu server.mjs. Bu dosya onu yerel zincir modunda başlatır.
//   node dev-api.mjs  ==  node server.mjs local   (port 3000; vite dev /api ve /ws'yi buraya yönlendirir)
process.env.CHAIN ||= 'local';
await import('./server.mjs');
