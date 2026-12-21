import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "./app.js";

describe("API do sorteador", () => {
  let app: FastifyInstance;

  beforeEach(async () => {
    app = buildApp();
    await app.ready();
  });

  afterEach(async () => {
    await app.close();
  });

  async function createSession(maxNumber = 75) {
    const response = await app.inject({
      method: "POST",
      url: "/sessions",
      payload: { maxNumber },
    });
    expect(response.statusCode).toBe(201);
    return response.json();
  }

  it("cria sorteio com código e sorteia sem repetir", async () => {
    const session = await createSession();
    expect(session.code).toHaveLength(6);
    expect(session.drawn).toEqual([]);

    const drawn = new Set<number>();
    for (let i = 0; i < 20; i += 1) {
      const response = await app.inject({
        method: "POST",
        url: `/sessions/${session.id}/draw`,
        headers: { "x-host-token": session.hostToken },
      });
      expect(response.statusCode).toBe(200);
      const body = response.json();
      expect(drawn.has(body.current)).toBe(false);
      drawn.add(body.current);
      expect(body.remainingCount).toBe(75 - (i + 1));
    }
  });

  it("telão entra pelo código, mas não comanda o sorteio", async () => {
    const session = await createSession(90);

    const byCode = await app.inject({ method: "GET", url: `/sessions/by-code/${session.code}` });
    expect(byCode.statusCode).toBe(200);
    expect(byCode.json().maxNumber).toBe(90);
    expect(byCode.json().hostToken).toBeUndefined();

    const forbidden = await app.inject({ method: "POST", url: `/sessions/${session.id}/draw` });
    expect(forbidden.statusCode).toBe(403);
  });

  it("desfazer e reiniciar voltam o estado", async () => {
    const session = await createSession();
    const headers = { "x-host-token": session.hostToken };
    await app.inject({ method: "POST", url: `/sessions/${session.id}/draw`, headers });
    await app.inject({ method: "POST", url: `/sessions/${session.id}/draw`, headers });

    const undone = await app.inject({ method: "POST", url: `/sessions/${session.id}/undo`, headers });
    expect(undone.json().drawn).toHaveLength(1);

    const reset = await app.inject({ method: "POST", url: `/sessions/${session.id}/reset`, headers });
    expect(reset.json().drawn).toEqual([]);
    expect(reset.json().current).toBeNull();
  });

  it("valida o tamanho do globo e código inexistente", async () => {
    const invalid = await app.inject({ method: "POST", url: "/sessions", payload: { maxNumber: 60 } });
    expect(invalid.statusCode).toBe(400);

    const missing = await app.inject({ method: "GET", url: "/sessions/by-code/ZZZZZZ" });
    expect(missing.statusCode).toBe(404);
  });
});
