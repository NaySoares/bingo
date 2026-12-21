"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { boardColumns, letterFor, type MaxNumber } from "@bingo/shared";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3333";
const STORAGE_KEY = "bingo:operador";

interface Session {
  id: string;
  code: string;
  maxNumber: MaxNumber;
  drawn: number[];
  current: number | null;
  remainingCount: number;
  complete: boolean;
}

type Role = "operador" | "telao";

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  const body = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(body.error ?? "Algo deu errado. Tente de novo.");
  return body;
}

export default function Home() {
  const [session, setSession] = useState<Session | null>(null);
  const [role, setRole] = useState<Role>("operador");
  const [hostToken, setHostToken] = useState<string | null>(null);
  const [maxNumber, setMaxNumber] = useState<MaxNumber>(75);
  const [joinCode, setJoinCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [auto, setAuto] = useState(false);
  const [autoSeconds, setAutoSeconds] = useState(10);
  const [voice, setVoice] = useState(false);
  const previousCurrent = useRef<number | null>(null);

  // Recupera o sorteio do operador após atualizar a página, ou entra pelo
  // link do telão (?sala=CODIGO).
  useEffect(() => {
    const sala = new URLSearchParams(window.location.search).get("sala");
    if (sala) {
      api<Session>(`/sessions/by-code/${encodeURIComponent(sala.toUpperCase())}`)
        .then((found) => {
          setSession(found);
          setRole("telao");
        })
        .catch((e: Error) => setError(e.message));
      return;
    }
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (!saved) return;
    try {
      const { id, token } = JSON.parse(saved) as { id: string; token: string };
      api<Session>(`/sessions/${id}`)
        .then((found) => {
          setSession(found);
          setHostToken(token);
          setRole("operador");
        })
        .catch(() => window.localStorage.removeItem(STORAGE_KEY));
    } catch {
      window.localStorage.removeItem(STORAGE_KEY);
    }
  }, []);

  // Telão e operador acompanham o sorteio em tempo real.
  useEffect(() => {
    if (!session) return;
    const events = new EventSource(`${API_URL}/sessions/${session.id}/events`);
    events.onmessage = (message) => setSession(JSON.parse(message.data) as Session);
    return () => events.close();
    // Só reassina quando troca de sorteio; o estado chega pelos eventos.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.id]);

  // Anuncia o número em voz alta (opcional), sem repetir o da abertura da tela.
  useEffect(() => {
    const current = session?.current ?? null;
    if (current !== null && previousCurrent.current !== null && current !== previousCurrent.current && voice) {
      const letter = session ? letterFor(current, session.maxNumber) : null;
      const utterance = new SpeechSynthesisUtterance(letter ? `${letter}, ${current}` : `${current}`);
      utterance.lang = "pt-BR";
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(utterance);
    }
    previousCurrent.current = current;
  }, [session, voice]);

  const command = useCallback(
    async (action: "draw" | "undo" | "reset") => {
      if (!session || !hostToken || busy) return;
      setBusy(true);
      setError(null);
      try {
        const updated = await api<Session>(`/sessions/${session.id}/${action}`, {
          method: "POST",
          headers: { "x-host-token": hostToken },
          body: "{}",
        });
        setSession(updated);
        if (updated.complete) setAuto(false);
      } catch (e) {
        setError((e as Error).message);
        setAuto(false);
      } finally {
        setBusy(false);
      }
    },
    [session, hostToken, busy],
  );

  // Sorteio automático no intervalo escolhido.
  useEffect(() => {
    if (!auto || role !== "operador" || session?.complete) return;
    const timer = setInterval(() => void command("draw"), autoSeconds * 1000);
    return () => clearInterval(timer);
  }, [auto, autoSeconds, role, session?.complete, command]);

  // Espaço sorteia (quem comanda costuma estar longe do mouse).
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement;
      if (event.code === "Space" && role === "operador" && target.tagName !== "INPUT" && target.tagName !== "SELECT") {
        event.preventDefault();
        void command("draw");
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [role, command]);

  async function createSession() {
    setBusy(true);
    setError(null);
    try {
      const created = await api<Session & { hostToken: string }>("/sessions", {
        method: "POST",
        body: JSON.stringify({ maxNumber }),
      });
      setSession(created);
      setHostToken(created.hostToken);
      setRole("operador");
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ id: created.id, token: created.hostToken }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function joinAsDisplay() {
    setBusy(true);
    setError(null);
    try {
      const found = await api<Session>(`/sessions/by-code/${encodeURIComponent(joinCode.trim().toUpperCase())}`);
      setSession(found);
      setRole("telao");
      // Guarda o código na URL: reiniciar o navegador do telão volta ao sorteio.
      window.history.replaceState(null, "", `?sala=${found.code}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function leave() {
    setAuto(false);
    setSession(null);
    setHostToken(null);
    window.localStorage.removeItem(STORAGE_KEY);
    window.history.replaceState(null, "", window.location.pathname);
  }

  const letter = session?.current ? letterFor(session.current, session.maxNumber) : null;
  const progress = session ? Math.round((session.drawn.length / session.maxNumber) * 100) : 0;

  return (
    <main className="page">
      <header className="topbar">
        <div>
          <p className="eyebrow">Cartelas físicas, sorteio na tela</p>
          <h1>Bingo</h1>
        </div>
        {session && (
          <div className="session-meta">
            <span className="chip">
              Código da sala <strong>{session.code}</strong>
            </span>
            <span className="chip">{role === "operador" ? "Você comanda o sorteio" : "Telão (só acompanha)"}</span>
            <button className="ghost" onClick={leave}>
              Sair
            </button>
          </div>
        )}
      </header>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {!session ? (
        <section className="setup">
          <article className="panel setup-main">
            <h2>Começar um sorteio</h2>
            <p>Sem login e sem máquina de pedras: escolha o tamanho do globo conforme as cartelas físicas da mesa. Depois é só sortear — o site registra cada pedra que sai.</p>
            <div className="segmented" role="group" aria-label="Tamanho do globo">
              <button className={maxNumber === 75 ? "active" : ""} onClick={() => setMaxNumber(75)}>
                75 bolas <span>B-I-N-G-O</span>
              </button>
              <button className={maxNumber === 90 ? "active" : ""} onClick={() => setMaxNumber(90)}>
                90 bolas <span>1 a 90</span>
              </button>
            </div>
            <button className="primary big" onClick={createSession} disabled={busy}>
              {busy ? "Criando…" : "Criar sorteio e começar"}
            </button>
          </article>

          <article className="panel">
            <h2>Mostrar em outra tela</h2>
            <p>
              Abra esta página na TV ou no projetor e entre com o código da sala. O telão acompanha cada número, sem
              poder sortear.
            </p>
            <label className="field">
              Código da sala
              <input
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="Ex.: K7P2QX"
                maxLength={6}
                autoComplete="off"
              />
            </label>
            <button className="secondary" onClick={joinAsDisplay} disabled={busy || joinCode.trim().length < 6}>
              Entrar como telão
            </button>
          </article>
        </section>
      ) : (
        <section className="game">
          <article className="panel stage">
            <p className="stage-label">{session.complete ? "Globo vazio — fim do sorteio" : "Última pedra sorteada"}</p>
            <div className="ball" aria-live="polite">
              {session.current ? (
                <>
                  {letter && <span className="ball-letter">{letter}</span>}
                  <span className="ball-number">{session.current}</span>
                </>
              ) : (
                <span className="ball-empty">?</span>
              )}
            </div>
            {!session.current && <p className="hint">Nenhuma pedra saiu ainda. Quando a mesa estiver pronta, sorteie a primeira.</p>}

            <div className="progress" aria-hidden="true">
              <div style={{ width: `${progress}%` }} />
            </div>
            <p className="counts">
              <strong>{session.drawn.length}</strong> pedras sorteadas · <strong>{session.remainingCount}</strong> ainda no
              globo
            </p>

            {role === "operador" && (
              <>
                <button className="primary huge" onClick={() => void command("draw")} disabled={busy || session.complete}>
                  {session.complete ? "Todas as pedras saíram" : session.current ? "Sortear próxima pedra" : "Sortear primeira pedra"}
                </button>
                <p className="hint">Dica: a tecla espaço também sorteia.</p>
                <div className="controls">
                  <button className="secondary" onClick={() => void command("undo")} disabled={busy || session.drawn.length === 0}>
                    Desfazer último
                  </button>
                  <button
                    className="secondary"
                    onClick={() => {
                      if (window.confirm("Reiniciar o sorteio? Todas as pedras voltam para o globo.")) {
                        void command("reset");
                      }
                    }}
                    disabled={busy || session.drawn.length === 0}
                  >
                    Reiniciar
                  </button>
                  <button className="secondary" onClick={() => void document.documentElement.requestFullscreen?.()}>
                    Tela cheia
                  </button>
                </div>
                <div className="toggles">
                  <label>
                    <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} disabled={session.complete} />
                    Sortear sozinho a cada
                  </label>
                  <select value={autoSeconds} onChange={(e) => setAutoSeconds(Number(e.target.value))} aria-label="Intervalo do sorteio automático">
                    <option value={5}>5 segundos</option>
                    <option value={10}>10 segundos</option>
                    <option value={15}>15 segundos</option>
                    <option value={30}>30 segundos</option>
                  </select>
                  <label>
                    <input type="checkbox" checked={voice} onChange={(e) => setVoice(e.target.checked)} />
                    Anunciar em voz alta
                  </label>
                </div>
              </>
            )}
          </article>

          <article className="panel board-panel">
            <div className="board-head">
              <h2>Painel de números</h2>
              <p>Confira na cartela física: pedra acesa já saiu.</p>
            </div>
            <div className={`board cols-${boardColumns(session.maxNumber).length}`}>
              {boardColumns(session.maxNumber).map((column) => (
                <div key={column.label} className="board-column">
                  <span className="board-label">{column.label}</span>
                  {column.numbers.map((number) => (
                    <span
                      key={number}
                      className={
                        number === session.current
                          ? "cell current"
                          : session.drawn.includes(number)
                            ? "cell drawn"
                            : "cell"
                      }
                    >
                      {number}
                    </span>
                  ))}
                </div>
              ))}
            </div>
            <div className="history">
              <h3>Ordem em que saíram</h3>
              {session.drawn.length === 0 ? (
                <p className="hint">A sequência aparece aqui, do primeiro ao último.</p>
              ) : (
                <ol>
                  {session.drawn.map((number, index) => (
                    <li key={`${number}-${index}`} className={index === session.drawn.length - 1 ? "last" : ""}>
                      {letterFor(number, session.maxNumber) ? `${letterFor(number, session.maxNumber)}-${number}` : number}
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </article>
        </section>
      )}

      <footer className="footer">
        <p>
          Sorteador recreativo para cartelas físicas — sem dinheiro, apostas ou prêmios. Interface guiada pelos
          princípios de Revenue-Centric Design de Richard (@richardrx), via{" "}
          <a href="https://github.com/heliocosta-dev/revenue-centric-design" target="_blank" rel="noreferrer">
            heliocosta-dev/revenue-centric-design
          </a>
          .
        </p>
      </footer>
    </main>
  );
}
