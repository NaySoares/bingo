# Bingo — sorteador para cartelas físicas

Monorepo com um sorteador de bingo: **o sistema só sorteia as pedras e registra as que saem**.
As cartelas são físicas, ficam na mão de quem joga — não há geração de cartela,
marcação digital, dinheiro, aposta ou prêmio no sistema. É um sorteador
recreativo para acompanhar a mesa e o telão.

## O que ele faz

- Globo de **75 bolas** (colunas B-I-N-G-O) ou **90 bolas** (1 a 90), escolhido ao criar o sorteio
- Sorteio sem repetição, comandado pelo servidor com gerador criptográfico (`crypto.randomInt`)
- Número atual gigante, painel completo (número aceso já saiu) e ordem em que os números saíram
- **Telão**: outra tela (TV/projetor) entra com o código da sala e acompanha em tempo real, sem poder sortear
- Sorteio automático em intervalo configurável, anúncio em voz alta (opcional), tecla espaço para sortear
- Desfazer o último número e reiniciar o sorteio, com confirmação
- Atualizar a página não perde o sorteio do operador (sessão recuperada do navegador)

## Estrutura

```
apps/
  web/      Next.js (App Router) — tela do operador e do telão
  api/      Node.js + Fastify — sessões de sorteio, comandos e eventos (SSE)
packages/
  shared/   Regras puras do sorteio (sem repetição, letras, painel) + testes
```

A API guarda as sessões em memória: reiniciar a API encerra os sorteios abertos,
e ela deve rodar em **uma instância só** (sem balanceamento entre réplicas).
Sessões sem uso por 12 horas expiram. Só quem criou o sorteio comanda
(sortear/desfazer/reiniciar), com um token guardado no navegador do operador;
o código da sala dá acesso apenas de leitura, para o telão.

## Como rodar

Requer Node.js 20+.

```bash
npm install
npm run dev
```

- Web: http://localhost:3000
- API: http://localhost:3333 (`GET /health` para conferir)

Para abrir o telão em outro aparelho da rede, aponte o web para o endereço da
API acessível por esse aparelho (veja `.env.example`):

```bash
NEXT_PUBLIC_API_URL=http://192.168.0.10:3333 npm run dev
```

O link direto do telão é `http://localhost:3000/?sala=CODIGO`.

## Testes e build

```bash
npm test        # regras (shared) + API
npm run build   # shared → api → web
```

O CI (`.github/workflows/ci.yml`) roda testes e build a cada push e PR.

## API

| Método | Rota | Quem pode | O que faz |
| --- | --- | --- | --- |
| `POST` | `/sessions` | qualquer um | Cria o sorteio (`{ "maxNumber": 75 }` ou `90`); devolve código e token do operador |
| `GET` | `/sessions/by-code/:code` | qualquer um | Estado atual pelo código da sala (telão) |
| `GET` | `/sessions/:id` | qualquer um | Estado atual pelo id |
| `GET` | `/sessions/:id/events` | qualquer um | Stream SSE com o estado a cada sorteio |
| `POST` | `/sessions/:id/draw` | operador (`x-host-token`) | Sorteia o próximo número |
| `POST` | `/sessions/:id/undo` | operador | Desfaz o último sorteio |
| `POST` | `/sessions/:id/reset` | operador | Volta todos os números para o globo |

## Decisões de tela

As telas seguem os princípios de **Revenue-Centric Design** de Richard
([@richardrx](https://x.com/richardrx)), na curadoria
[heliocosta-dev/revenue-centric-design](https://github.com/heliocosta-dev/revenue-centric-design):
o número atual é o elemento dominante da tela (o "KPI" que a mesa procura),
uma única ação primária evidente (sortear), painel escaneável sem ruído,
contexto por papel (operador comanda, telão só acompanha) e estado vazio que
orienta o próximo passo. A licença dessa skill proíbe o uso em produtos de
aposta/cassino/jogos de azar com dinheiro real — este projeto é recreativo e
sem dinheiro, e a atribuição acima é mantida conforme os termos dela.
