import Fastify from 'fastify';
import cors from '@fastify/cors';
import dotenv from 'dotenv';
import { MultiEmpresaHeaderSchema } from '@licitaweb/shared';
import { registerRoutes } from './modules/routes.js';

dotenv.config();

const app = Fastify({
  logger: {
    transport: {
      target: 'pino-pretty',
      options: {
        translateTime: 'HH:MM:ss Z',
        ignore: 'pid,hostname',
      },
    },
  },
});

await app.register(cors, {
  origin: true,
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
});

// Health check
app.get('/health', async () => {
  return { status: 'ok', service: 'LicitaWeb API', timestamp: new Date().toISOString() };
});

// Middleware Global Multi-Empresa para rotas de negócio protegidas
app.addHook('preHandler', async (request, reply) => {
  const publicPaths = ['/health', '/api/auth/login', '/api/public'];
  if (publicPaths.some((path) => request.url.startsWith(path))) {
    return;
  }

  const parseResult = MultiEmpresaHeaderSchema.safeParse(request.headers);
  if (!parseResult.success) {
    return reply.status(400).send({
      statusCode: 400,
      error: 'Bad Request',
      message: 'O cabeçalho "x-empresa-id" é obrigatório e deve ser um UUID válido.',
      issues: parseResult.error.issues,
    });
  }

  // Anexa o ID da empresa no request para uso nos módulos
  (request as any).empresaId = parseResult.data['x-empresa-id'];
});

// Registra rotas de negócio
registerRoutes(app);

const PORT = Number(process.env.PORT || 3001);
const HOST = process.env.HOST || '0.0.0.0';

async function bootstrap() {
  try {
    await app.listen({ port: PORT, host: HOST });
    console.log(`🚀 [LicitaWeb API] Servidor rodando em http://${HOST}:${PORT}`);
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
}

bootstrap();
