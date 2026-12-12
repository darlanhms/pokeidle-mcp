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

Toda resposta diz de onde veio e de qual versão do jogo.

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

Clientes que só aceitam servidor remoto (claude.ai no navegador, ChatGPT) vão precisar do transporte HTTP, que ainda
não existe.

## Como funciona

1. Lê a versão do jogo em `pokeidle.io/app` (e relê a cada 10 minutos).
2. Baixa o módulo pedido e todos os imports dele para `~/.cache/pokeidle-mcp/<versão>/` (ou `$POKEIDLE_MCP_CACHE`),
   reescrevendo os caminhos para funcionarem no disco. Uma versão nova do jogo baixa tudo de novo numa pasta nova.
3. Importa no Node. A wiki converte HTML em markdown com `document`, que aqui é o [linkedom](https://github.com/WebReflection/linkedom).

Os trechos da wiki que dependem da conta logada (texto da loja, bolas) saem genéricos.

## Desenvolvimento

```sh
npm test               # unitários, sem rede
ONLINE=1 npm test      # inclui o teste contra o pokeidle.io de verdade
npm run typecheck
```

O código roda direto em TypeScript pelo Node (sem build), então use só sintaxe que o Node consegue apagar.
