# pokeidle-mcp

Servidor [MCP](https://modelcontextprotocol.io) com os dados do [PokeIdle](https://pokeidle.io) para qualquer
assistente de IA que fale MCP (Claude, ChatGPT, Cursor, VS Code, Gemini CLI…).

Os dados não são copiados para cá. Ele lê o **código público do próprio jogo** (a Pokepédia em `pokepedia.mjs` e as
regras em `shared/*.mjs`), então acompanha cada atualização do jogo sozinho.

## Ferramentas

| Ferramenta | O que faz |
|---|---|
| `wiki_capitulos` | Lista os capítulos da wiki do jogo |
| `wiki_capitulo` | Texto completo de um capítulo (`pvp`, `passivas`, `nota`, `tipos`, `market`…) |
| `wiki_buscar` | Procura um termo na wiki inteira e devolve trechos |
| `especie` | Ficha de um pokémon: tipos, stats, evoluções e megas, alcance e passiva no PvP, nível de hunt, loot, golpes |
| `especies_buscar` | Lista espécies por tipo, alcance, passiva ou nome, ordenadas por um stat, pelo total ou pelo nível de hunt |

Toda resposta diz de onde veio e de qual versão do jogo.

### O que ainda não tem

Parte das regras o servidor do jogo só manda depois do login: a tabela de efetividade de tipos, a chance de shiny,
o tamanho da equipe, preços da gema. Sem uma conta conectada, a wiki mostra "?" nesses pontos (com um aviso) e as
fichas saem sem fraquezas. Os locais de hunt de cada espécie também vêm do servidor. Um retrato desses valores pode
ser passado em `POKEIDLE_MCP_DADOS_SERVIDOR` (JSON `{ "em": <ms>, "valores": { ... } }`).

## Instalar

Precisa do Node 24 ou mais novo.

```sh
git clone https://github.com/darlanhms/pokeidle-mcp.git
cd pokeidle-mcp
npm install
```

**Claude Code**

```sh
claude mcp add --scope user pokeidle -- node "$PWD/src/transports/stdio.ts"
```

**Outros clientes locais** (Claude Desktop, Cursor, VS Code…): no arquivo de MCP do cliente,

```json
{ "mcpServers": { "pokeidle": { "command": "node", "args": ["/caminho/para/pokeidle-mcp/src/transports/stdio.ts"] } } }
```

**Clientes remotos** (claude.ai no navegador e no celular, ChatGPT): rode o transporte HTTP num servidor público e
cadastre a URL `https://<seu-host>/mcp` como conector personalizado.

```sh
npm run http                      # http://127.0.0.1:3333/mcp
docker build -t pokeidle-mcp .    # ou em container: HOST=0.0.0.0, porta 3333
docker run -p 3333:3333 pokeidle-mcp
```

O HTTP não guarda sessão: cada pedido é independente, então dá para rodar várias cópias. Rodando em `127.0.0.1`, ele
só aceita o Host `localhost`; atrás de um túnel, liste o domínio público em `POKEIDLE_MCP_HOSTS`.

Precisa de um Node de verdade (Docker, VPS, Render, Fly, Railway…). Cloudflare Workers e parecidos não servem: o
servidor importa o código do jogo baixado na hora, e esses ambientes só rodam código que veio no deploy.

## Deploy na AWS (Lambda)

O jeito hospedado é uma função Lambda com Function URL, criada pelo CDK em `infra/` e publicada pelo GitHub Actions
a cada push na `main` (`.github/workflows/deploy.yml`). Fica dentro do free tier do Lambda.

- **Endpoint:** `<UrlBase>/mcp/<token>`. O token mora no SSM (`/pokeidle-mcp/token`); qualquer outro caminho é 404.
- **Teto de custo:** no máximo 2 execuções simultâneas; o excedente recebe 429 e não é cobrado.
- **Disjuntor:** mais de 3000 chamadas em 5 minutos zera a concorrência da função (ela para de responder). Para
  religar: `aws lambda put-function-concurrency --function-name <NomeDaFuncao> --reserved-concurrent-executions 2`.
- **Aquecimento:** a cada 5 minutos a função é chamada para manter o jogo baixado e o catálogo montado.
- **Avisos:** com a variável `ALERT_EMAIL` no repositório, o disjuntor e um orçamento de US$ 1/mês do Lambda mandam
  e-mail (a inscrição precisa ser confirmada pelo link que chega).

Preparação, uma vez por conta (perfil com permissão de admin):

```sh
aws ssm put-parameter --name /pokeidle-mcp/token --type String --value "$(openssl rand -hex 24)"
npx cdk deploy PokeidleMcpGithub          # provedor OIDC do GitHub + role do pipeline
gh variable set AWS_DEPLOY_ROLE_ARN --body <DeployRoleArn>
```

## Como funciona

1. Lê a versão do jogo em `pokeidle.io/app` (e relê a cada 10 minutos).
2. Baixa o módulo pedido e todos os imports dele para `~/.cache/pokeidle-mcp/<versão>/` (ou `$POKEIDLE_MCP_CACHE`),
   reescrevendo os caminhos para funcionarem no disco. Uma versão nova do jogo baixa tudo de novo numa pasta nova.
3. Importa no Node. A wiki converte HTML em markdown com `document`, que aqui é o [linkedom](https://github.com/WebReflection/linkedom).
4. O catálogo de espécies o jogo monta dentro do `app.js`, juntando os `creatures*.json` com vários ajustes de
   `shared/`. Essa função é recortada do `app.js` da versão atual (com [acorn](https://github.com/acornjs/acorn)) e
   rodada aqui com os mesmos imports, então sai igual à do jogo.

Os trechos da wiki que dependem da conta logada (texto da loja, bolas) saem genéricos.

## Desenvolvimento

```sh
npm test               # unitários, sem rede
ONLINE=1 npm test      # inclui o teste contra o pokeidle.io de verdade
npm run typecheck
```

O código roda direto em TypeScript pelo Node (sem build), então use só sintaxe que o Node consegue apagar.
