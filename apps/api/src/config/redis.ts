import { Redis } from 'ioredis';

const redisUrl = process.env.REDIS_URL || 'redis://127.0.0.1:6379';

// Cria conexão resiliente (não derruba o servidor caso o túnel esteja temporariamente fechado)
export const redis = new Redis(redisUrl, {
  maxRetriesPerRequest: null,
  lazyConnect: true,
  retryStrategy(times) {
    const delay = Math.min(times * 500, 5000);
    return delay;
  },
});

redis.on('error', (err) => {
  // Apenas loga aviso de túnel/conexão sem derrubar processo Fastify
  if (process.env.NODE_ENV === 'development') {
    // Modo dev: suprime spam se túnel SSH estiver desconectado
  }
});
