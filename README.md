# pokeidle-mcp

Servidor [MCP](https://modelcontextprotocol.io) com os dados do [PokeIdle](https://pokeidle.io) para qualquer
assistente de IA que fale MCP (Claude, ChatGPT, Cursor, VS Code, Gemini CLI…).

Os dados não são copiados para cá. Ele lê o **código público do próprio jogo** (a Pokepédia em `pokepedia.mjs`, as
regras em `shared/*.mjs` e o catálogo em `assets/creatures*.json`), então acompanha cada atualização do jogo sozinho.

> [!IMPORTANT]
> **Projeto arquivado (27/12/2026).** Os [Termos do PokeIdle](https://pokeidle.io/termos) passaram a proibir, desde
> 27/12/2026, qualquer automação de fora do jogo que "jogue, clique, negocie ou mande comandos no lugar da pessoa",
> citando também inteligência artificial (seção 5, "Automação"). Por isso:
>
> - a busca no Mercado ao vivo (`market_search`), que pedia a listagem do Mercado pela conta aberta no PokeIdle Deck,
>   foi **removida** na versão 0.2.0;
> - o projeto não recebe mais atualizações.
>
> O que sobrou só lê dados públicos do jogo (wiki, espécies, tabela de tipos) e as regras que o servidor já mandou
> para a sua conta, sem enviar nenhum comando ao jogo. Ele continua funcionando enquanto o código do jogo não mudar
> de formato, mas não recebe mais correções.

## Instalar no Claude Desktop (recomendado)

1. Baixe [`pokeidle-mcp-plugin.zip`](https://github.com/darlanhms/pokeidle-mcp/releases/latest/download/pokeidle-mcp-plugin.zip).
2. No Claude Desktop, abra **Configurações → Plugins → Enviar um plugin**, escolha o arquivo e confirme. Não precisa
   instalar mais nada. Em versões antigas do Claude Desktop, que ainda têm **Configurações → Extensões**, instale o
   [`pokeidle-mcp.mcpb`](https://github.com/darlanhms/pokeidle-mcp/releases/latest/download/pokeidle-mcp.mcpb) por lá.
3. Se você usa o [PokeIdle Deck](https://github.com/darlanhms/pokeidleDeck), reabra o deck e entre no jogo: as regras
   que o servidor manda para a sua conta (chance de shiny, tamanho da equipe, hunts) passam a aparecer.

A opção "Connect to the PokeIdle Deck", nas configurações da extensão, vem ligada. Desligada, a extensão não mexe no
deck.

## Usar sem instalar nada

Cadastre esta URL como conector MCP personalizado no seu assistente:

```
https://dz74tych5jqj5hhyztwdz4wwm40xdctc.lambda-url.us-east-2.on.aws/mcp/6c05841214de3043a8cadafe
```

- **claude.ai** (navegador, app e celular): Configurações → Conectores → Adicionar conector personalizado → cole a
  URL. Não precisa de autenticação.
- **ChatGPT**: Configurações → Apps e conectores → Avançado → ative o modo desenvolvedor → Criar → cole a URL, sem
  autenticação.
- **Claude Code**: `claude mcp add --transport http pokeidle <URL>`

Depois é só perguntar, por exemplo: "monta um time de PvP com pokémon de alcance 3 ou mais" ou "o Lucario é bom pra
hunt?".

É gratuito e sem garantia: se a URL for abusada, o servidor se desliga sozinho e a URL pode ser trocada. A nova
sempre estará aqui no README.

O código é aberto e dá para conferir o que ele acessa: veja [Segurança](#segurança-o-que-ele-faz-e-o-que-não-faz).

## Ferramentas

| Ferramenta | O que faz |
|---|---|
| `wiki_chapters` | Lista os capítulos da wiki do jogo |
| `wiki_chapter` | Texto completo de um capítulo (`pvp`, `passivas`, `nota`, `tipos`, `market`…) |
| `wiki_search` | Procura um termo na wiki inteira e devolve trechos |
| `species` | Ficha de um pokémon: tipos, stats, evoluções e megas, alcance e passiva no PvP, nível de hunt, loot, golpes |
| `species_search` | Lista espécies por tipo, alcance, passiva ou nome, ordenadas por um stat, pelo total ou pelo nível de hunt |

Todas são só de leitura, e toda resposta diz de onde veio e de qual versão do jogo.

### O que depende do servidor do jogo

Parte das regras o servidor do jogo só manda depois do login: a tabela de efetividade de tipos, a chance de shiny,
o tamanho da equipe, os locais de hunt, preços da gema. Este projeto nunca faz login, então:

- **A tabela de tipos** fica copiada no repositório ([`data/type-chart.json`](data/type-chart.json)), porque é igual
  para todo mundo. É com ela que as fichas mostram fraquezas, inclusive na URL pública.
- **O resto** só aparece rodando o MCP local junto do [PokeIdle Deck](https://github.com/darlanhms/pokeidleDeck)
  (veja abaixo). Sem ele, a wiki mostra "?" nesses pontos, com um aviso.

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

**Clientes remotos** (claude.ai no navegador e no celular, ChatGPT): cadastre a URL de um servidor HTTP como conector
personalizado. Para rodar um:

```sh
npm run http                      # http://127.0.0.1:3333/mcp
docker build -t pokeidle-mcp .    # ou em container: HOST=0.0.0.0, porta 3333
docker run -p 3333:3333 pokeidle-mcp
```

O HTTP não guarda sessão: cada pedido é independente. Rodando em `127.0.0.1`, ele só aceita o Host `localhost`; atrás
de um túnel, liste o domínio público em `POKEIDLE_MCP_HOSTS`. Precisa de Node de verdade: Cloudflare Workers e
parecidos não servem, porque só rodam código que veio no deploy.

## Com o PokeIdle Deck (só local)

O MCP local pode ler do [PokeIdle Deck](https://github.com/darlanhms/pokeidleDeck) aberto na mesma máquina as regras
que o servidor manda para a sua conta logada. Nada disso existe na URL pública.

1. Ligue a ponte: a extensão do Claude Desktop faz isso sozinha (opção "Connect to the PokeIdle Deck"); rodando pelo
   código, use `npm run enable-deck-bridge`. Os dois criam o arquivo `mcp-bridge.json` na pasta de dados do deck, com
   uma porta e um token. O deck não tem botão para isso: a ponte só existe para quem instalou o MCP.
2. Reabra o deck (uma versão com a ponte do MCP) e entre no jogo.
3. Pronto: o MCP local acha o deck sozinho.

A ponte do deck só escuta em `127.0.0.1`, só responde `GET` com o token e recusa pedidos vindos de páginas da web.
Ela entrega uma lista fixa de campos de regra do jogo (nick, ouro, itens, equipe e chat ficam de fora) e não manda
nenhum comando ao jogo.

Para atualizar a tabela de tipos do repositório depois de uma mudança no jogo: `npm run sync-type-chart`, confira o
diff e faça o commit.

## Segurança: o que ele faz e o que não faz

Dá para confirmar lendo o código que este projeto não mexe na sua conta do jogo.

**Não faz:**

- Não pede login, senha, e-mail, token nem cookie do jogo. Nenhuma ferramenta recebe dados de conta.
- Não conecta no WebSocket do jogo (onde ficam conta, mercado e compras). O WebSocket fica desligado no processo.
- Não envia nada para lugar nenhum: não existe requisição `POST`, nem para o jogo nem para terceiros.
- Fora o site do jogo, só fala com o PokeIdle Deck **na sua própria máquina** (`127.0.0.1`), e só se você ligou a
  ponte dele (veja acima). A versão hospedada nunca fala com o deck.
- Não grava nada além de um cache dos arquivos públicos do jogo (em `~/.cache/pokeidle-mcp`) e, se você usa o deck, o
  arquivo que liga a ponte dele (`mcp-bridge.json`, na pasta do deck).

**Faz:**

- Baixa, com `GET`, arquivos públicos de `https://pokeidle.io`: os mesmos que o seu navegador baixa ao abrir o jogo,
  antes de qualquer login.
- Executa no servidor do MCP (não no seu navegador) as regras do jogo desses arquivos, para montar a wiki e as fichas
  exatamente como o jogo monta.

**Como conferir:**

| Onde | O que garante |
|---|---|
| [`src/core/game-site.ts`](src/core/game-site.ts) | É o único arquivo que acessa a rede. Só aceita `https://pokeidle.io` (e o deck em `127.0.0.1`), só `GET`, sem credenciais, e recusa redirecionamentos. Também trava o `fetch` e o `WebSocket` do processo inteiro, então nem o código baixado do jogo consegue falar com outro endereço. |
| [`test/audit.test.ts`](test/audit.test.ts) | Testes que falham se qualquer outro arquivo fizer requisição, abrir socket, rodar outro processo, usar `eval`, citar outro endereço, ganhar uma dependência nova ou declarar uma ferramenta que altera algo. |
| [`test/game-site.test.ts`](test/game-site.test.ts) | Prova que, com a trava ligada, requisições para outro host, `POST` e `WebSocket` são bloqueados. |
| [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) | Os testes rodam no GitHub a cada mudança, e o deploy só acontece se todos passarem. |

**A versão hospedada é este código, sem mudanças.** Ela só é publicada pelo
[pipeline público](https://github.com/darlanhms/pokeidle-mcp/actions) do GitHub, a partir da branch `main` deste
repositório: em cada execução dá para ver qual commit foi para o ar. O servidor não registra o conteúdo das perguntas.

## Como funciona

1. Lê a versão do jogo em `pokeidle.io/app` (e relê a cada 10 minutos).
2. Baixa o módulo pedido e todos os imports dele para `~/.cache/pokeidle-mcp/<versão>/` (ou `$POKEIDLE_MCP_CACHE`),
   reescrevendo os caminhos para funcionarem no disco. Uma versão nova do jogo baixa tudo de novo numa pasta nova.
3. Importa no Node. A wiki converte HTML em markdown com `document`, que aqui é o [linkedom](https://github.com/WebReflection/linkedom).
4. O catálogo de espécies o jogo monta dentro do `app.js`, juntando os `creatures*.json` com vários ajustes de
   `shared/`. Só essa função é recortada do `app.js` da versão atual (com [acorn](https://github.com/acornjs/acorn)) e
   rodada aqui com os mesmos imports. Nada mais do `app.js` (tela, login, socket) é executado.

## Deploy na AWS (Lambda)

O jeito hospedado é uma função Lambda com Function URL, criada pelo CDK em `infra/` e publicada pelo GitHub Actions a
cada push na `main`. Fica dentro do free tier do Lambda.

- **Endpoints:** `<BaseUrl>mcp/<chave>`. A chave pública fica em `infra/public-access.json` (é a URL do README);
  a privada, no SSM (`/pokeidle-mcp/token`). Qualquer outro caminho é 404. Para aposentar a URL pública, troque a
  chave no JSON e no README num commit só; o pipeline publica.
- **Teto de custo:** no máximo 2 execuções simultâneas; o excedente recebe 429 e não é cobrado.
- **Disjuntor:** mais de 3000 chamadas em 5 minutos zera a concorrência da função (ela para de responder). Para
  religar: `aws lambda put-function-concurrency --function-name <FunctionName> --reserved-concurrent-executions 2`.
- **Aquecimento:** a cada 5 minutos a função é chamada para manter o jogo baixado e o catálogo montado.
- **Avisos:** com a variável `ALERT_EMAIL` no repositório, o disjuntor e um orçamento de US$ 1/mês do Lambda mandam
  e-mail (a inscrição precisa ser confirmada pelo link que chega).

Preparação, uma vez por conta (perfil com permissão de admin):

```sh
aws ssm put-parameter --name /pokeidle-mcp/token --type String --value "$(openssl rand -hex 24)"
npx cdk deploy PokeidleMcpGithub          # provedor OIDC do GitHub + role do pipeline
gh variable set AWS_DEPLOY_ROLE_ARN --body <DeployRoleArn>
```

## Desenvolvimento

```sh
npm test               # unitários e auditoria, sem rede
ONLINE=1 npm test      # inclui o teste contra o pokeidle.io de verdade
npm run typecheck
npm run build:mcpb     # gera dist/pokeidle-mcp.mcpb e dist/pokeidle-mcp-plugin.zip
```

Para publicar uma versão da extensão: suba a versão no `package.json` e crie a tag `v<versão>`; o workflow
`release.yml` roda os testes e anexa o `.mcpb` e o plugin `.zip` ao release.

O código roda direto em TypeScript pelo Node (sem build), então use só sintaxe que o Node consegue apagar.
