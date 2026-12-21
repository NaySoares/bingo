import { randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import cors from "@fastify/cors";
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from "fastify";
import {
  createDrawState,
  currentNumber,
  drawNext,
  isComplete,
  isMaxNumber,
  resetDraw,
  undoLast,
  type DrawState,
  type MaxNumber,
} from "@bingo/shared";

interface Session {
  id: string;
  code: string;
  hostToken: string;
  state: DrawState;
  createdAt: number;
  updatedAt: number;
  listeners: Set<FastifyReply>;
}

export interface PublicSession {
  id: string;
  code: string;
  maxNumber: MaxNumber;
  drawn: number[];
  current: number | null;
  remainingCount: number;
  complete: boolean;
  updatedAt: string;
}

const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

function makeCode(existing: Map<string, Session>): string {
  for (;;) {
    let code = "";
    for (let i = 0; i < 6; i += 1) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
    if (![...existing.values()].some((s) => s.code === code)) return code;
  }
}

function toPublic(session: Session): PublicSession {
  return {
    id: session.id,
    code: session.code,
    maxNumber: session.state.maxNumber,
    drawn: session.state.drawn,
    current: currentNumber(session.state),
    remainingCount: session.state.maxNumber - session.state.drawn.length,
    complete: isComplete(session.state),
    updatedAt: new Date(session.updatedAt).toISOString(),
  };
}

function tokenMatches(received: unknown, expected: string): boolean {
  if (typeof received !== "string") return false;
  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function buildApp(): FastifyInstance {
  const app = Fastify({ logger: false });
  const sessions = new Map<string, Session>();

  void app.register(cors, {
    origin: process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(",") : true,
  });

  function findSession(id: string): Session | null {
    const session = sessions.get(id);
    if (!session) return null;
    if (Date.now() - session.updatedAt > SESSION_TTL_MS) {
      sessions.delete(id);
      return null;
    }
    return session;
  }

  function broadcast(session: Session): void {
    const payload = `data: ${JSON.stringify(toPublic(session))}\n\n`;
    for (const listener of session.listeners) {
      try {
        listener.raw.write(payload);
      } catch {
        session.listeners.delete(listener);
      }
    }
  }

  function requireHost(request: FastifyRequest, reply: FastifyReply): Session | null {
    const { id } = request.params as { id: string };
    const session = findSession(id);
    if (!session) {
      void reply.code(404).send({ error: "Sorteio não encontrado ou expirado." });
      return null;
    }
    if (!tokenMatches(request.headers["x-host-token"], session.hostToken)) {
      void reply.code(403).send({ error: "Só quem criou o sorteio pode comandá-lo." });
      return null;
    }
    return session;
  }

  app.get("/health", async () => ({ ok: true }));

  app.post("/sessions", async (request, reply) => {
    const body = (request.body ?? {}) as { maxNumber?: unknown };
    const maxNumber = body.maxNumber ?? 75;
    if (!isMaxNumber(maxNumber)) {
      return reply.code(400).send({ error: "maxNumber deve ser 75 ou 90." });
    }
    const now = Date.now();
    const session: Session = {
      id: randomUUID(),
      code: makeCode(sessions),
      hostToken: randomUUID(),
      state: createDrawState(maxNumber),
      createdAt: now,
      updatedAt: now,
      listeners: new Set(),
    };
    sessions.set(session.id, session);
    return reply.code(201).send({ ...toPublic(session), hostToken: session.hostToken });
  });

  app.get("/sessions/:id", async (request, reply) => {
    const session = findSession((request.params as { id: string }).id);
    if (!session) return reply.code(404).send({ error: "Sorteio não encontrado ou expirado." });
    return toPublic(session);
  });

  app.get("/sessions/by-code/:code", async (request, reply) => {
    const code = (request.params as { code: string }).code.toUpperCase();
    const session = [...sessions.values()].find((s) => s.code === code && findSession(s.id));
    if (!session) return reply.code(404).send({ error: "Código não encontrado. Confira e tente de novo." });
    return toPublic(session);
  });

  app.post("/sessions/:id/draw", async (request, reply) => {
    const session = requireHost(request, reply);
    if (!session) return reply;
    const result = drawNext(session.state, (count) => randomInt(count));
    if (result.number === null) {
      return reply.code(409).send({ error: "Todos os números já foram sorteados." });
    }
    session.state = result.state;
    session.updatedAt = Date.now();
    broadcast(session);
    return toPublic(session);
  });

  app.post("/sessions/:id/undo", async (request, reply) => {
    const session = requireHost(request, reply);
    if (!session) return reply;
    session.state = undoLast(session.state);
    session.updatedAt = Date.now();
    broadcast(session);
    return toPublic(session);
  });

  app.post("/sessions/:id/reset", async (request, reply) => {
    const session = requireHost(request, reply);
    if (!session) return reply;
    session.state = resetDraw(session.state);
    session.updatedAt = Date.now();
    broadcast(session);
    return toPublic(session);
  });

  // Telão: o navegador assina e recebe o estado a cada sorteio (Server-Sent Events).
  app.get("/sessions/:id/events", async (request, reply) => {
    const session = findSession((request.params as { id: string }).id);
    if (!session) return reply.code(404).send({ error: "Sorteio não encontrado ou expirado." });

    reply.raw.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
      "Access-Control-Allow-Origin": "*",
    });
    reply.raw.write(`data: ${JSON.stringify(toPublic(session))}\n\n`);
    session.listeners.add(reply);

    const heartbeat = setInterval(() => {
      try {
        reply.raw.write(": ping\n\n");
      } catch {
        clearInterval(heartbeat);
      }
    }, 25_000);

    request.raw.on("close", () => {
      clearInterval(heartbeat);
      session.listeners.delete(reply);
    });

    return reply;
  });

  return app;
}
