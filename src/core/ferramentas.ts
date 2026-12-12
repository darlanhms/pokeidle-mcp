import { z } from 'zod';
import { STATS, TIPOS, type Especies } from './especies.ts';
import { fichaEmTexto, resumoEmLinha } from './formatar.ts';
import type { Wiki } from './wiki.ts';

export interface Contexto {
  wiki: Wiki;
  especies: Especies;
}

/** Resposta neutra: o transporte decide como entregar (texto para o modelo, dados estruturados para quem quiser). */
export interface Resultado {
  texto: string;
  dados?: Record<string, unknown>;
  erro?: boolean;
}

export interface Ferramenta<E extends z.ZodRawShape = z.ZodRawShape> {
  nome: string;
  titulo: string;
  descricao: string;
  entrada: E;
  executar(args: z.infer<z.ZodObject<E>>, ctx: Contexto): Promise<Resultado>;
}

const idioma = z.enum(['pt', 'en', 'es']).default('pt').describe('Idioma da wiki: pt, en ou es');

function fonte(versao: string): string {
  return `Fonte: Pokepédia do PokeIdle (pokeidle.io/pokepedia.mjs), versão ${versao} do jogo.`;
}

function fonteCatalogo(versao: string): string {
  return `Fonte: catálogo de espécies do PokeIdle (pokeidle.io/assets/creatures*.json montado pelo código do jogo), versão ${versao}.`;
}

function definir<E extends z.ZodRawShape>(f: Ferramenta<E>): Ferramenta<E> {
  return f;
}

export const FERRAMENTAS = [
  definir({
    nome: 'wiki_capitulos',
    titulo: 'Capítulos da wiki do PokeIdle',
    descricao:
      'Lista os capítulos da wiki oficial do PokeIdle (id, título e grupo). A wiki é gerada pelo próprio jogo a partir das regras em vigor, então reflete a versão atual. Use para descobrir qual capítulo ler com wiki_capitulo.',
    entrada: { idioma },
    async executar({ idioma }, { wiki }) {
      const w = await wiki.carregar(idioma);
      const capitulos = w.capitulos.map(({ id, titulo, grupo }) => ({ id, titulo, grupo }));
      const linhas = capitulos.map((c) => `- ${c.id}: ${c.titulo} (${c.grupo})`);
      return { texto: `${linhas.join('\n')}\n\n${fonte(w.versao)}`, dados: { versao: w.versao, capitulos } };
    },
  }),
  definir({
    nome: 'wiki_capitulo',
    titulo: 'Ler um capítulo da wiki do PokeIdle',
    descricao:
      'Devolve o texto completo (markdown) de um capítulo da wiki oficial do PokeIdle, por id (ex.: pvp, passivas, nota, combate, tipos, market, torre). Os números e regras vêm do código atual do jogo.',
    entrada: { id: z.string().describe('Id do capítulo, como listado por wiki_capitulos'), idioma },
    async executar({ id, idioma }, { wiki }) {
      const achado = await wiki.capitulo(id, idioma);
      if (!achado) {
        const w = await wiki.carregar(idioma);
        return { erro: true, texto: `Capítulo "${id}" não existe. Ids válidos: ${w.capitulos.map((c) => c.id).join(', ')}` };
      }
      const { capitulo, versao } = achado;
      return {
        texto: `# ${capitulo.titulo}\n\n${capitulo.texto}\n\n${fonte(versao)}`,
        dados: { versao, ...capitulo },
      };
    },
  }),
  definir({
    nome: 'wiki_buscar',
    titulo: 'Buscar na wiki do PokeIdle',
    descricao:
      'Procura um termo em toda a wiki oficial do PokeIdle (sem diferenciar acentos e maiúsculas) e devolve os capítulos com mais ocorrências, com trechos. Bom para achar onde a wiki fala de um pokémon, item, mecânica ou passiva.',
    entrada: {
      termo: z.string().min(2).describe('Texto a procurar, ex.: "Dragonite", "alcance", "Leftovers"'),
      idioma,
      limite: z.number().int().min(1).max(20).default(8),
    },
    async executar({ termo, idioma, limite }, { wiki }) {
      const { versao, achados } = await wiki.buscar(termo, idioma, limite);
      if (!achados.length) return { texto: `Nada encontrado para "${termo}". ${fonte(versao)}`, dados: { versao, achados } };
      const blocos = achados.map((a) => `## ${a.titulo} (id: ${a.id}, ${a.ocorrencias}x)\n${a.trechos.map((t) => `- ${t}`).join('\n')}`);
      return { texto: `${blocos.join('\n\n')}\n\n${fonte(versao)}`, dados: { versao, achados } };
    },
  }),
  definir({
    nome: 'especie',
    titulo: 'Ficha de uma espécie do PokeIdle',
    descricao:
      'Ficha completa de um pokémon no PokeIdle, como o jogo o define hoje: tipos, stats base, evoluções e megas, alcance e passiva no PvP de tabuleiro, nível de hunt, teto de captura, valor no NPC, loot e todos os golpes (tipo, categoria, poder, cooldown). Os nomes das espécies são em inglês (ex.: "Dragonite"); também aceita o número. Use para responder se um pokémon é bom para PvE ou PvP.',
    entrada: {
      nome: z.string().min(1).describe('Nome em inglês (ex.: "Charizard", "Mega Dragonite") ou número da espécie no jogo'),
      idioma,
    },
    async executar({ nome, idioma }, { especies }) {
      const r = await especies.ficha(nome, idioma);
      if ('sugestoes' in r) {
        return { erro: true, texto: `Espécie "${nome}" não encontrada. Talvez: ${r.sugestoes.join(', ') || 'nenhuma parecida'}.` };
      }
      return { texto: `${fichaEmTexto(r.ficha)}\n\n${fonteCatalogo(r.versao)}`, dados: { versao: r.versao, ...r.ficha } };
    },
  }),
  definir({
    nome: 'especies_buscar',
    titulo: 'Buscar espécies do PokeIdle por critério',
    descricao:
      'Lista espécies do PokeIdle filtradas e ordenadas: por tipo, alcance no PvP (perto = corpo a corpo, longe = à distância, ou 1 a 4), passiva do PvP, parte do nome, e ordenadas por um stat base, pelo total ou pelo nível de hunt. Megas ficam de fora a menos que incluirMegas seja true. Use para achar candidatos para um time; depois veja os detalhes com especie.',
    entrada: {
      tipo: z.enum(TIPOS).optional().describe('Tipo do pokémon, em inglês e maiúsculas (ex.: DRAGON)'),
      alcance: z.union([z.enum(['perto', 'longe']), z.number().int().min(1).max(4)]).optional(),
      passiva: z.string().optional().describe('Nome ou id da passiva do PvP (ex.: "Burn", "rain_dance")'),
      nome: z.string().optional().describe('Parte do nome'),
      incluirMegas: z.boolean().default(false),
      ordenarPor: z.enum([...STATS, 'total', 'nivelDeHunt']).default('total'),
      ordem: z.enum(['desc', 'asc']).default('desc'),
      limite: z.number().int().min(1).max(50).default(15),
    },
    async executar(filtro, { especies }) {
      const r = await especies.buscar(filtro);
      if (!r.fichas.length) return { texto: `Nenhuma espécie com esses filtros. ${fonteCatalogo(r.versao)}`, dados: { versao: r.versao, total: 0, especies: [] } };
      const cabeca = `${r.total} espécies batem; mostrando ${r.fichas.length}, por ${filtro.ordenarPor} (${filtro.ordem}).`;
      return {
        texto: `${cabeca}\n${r.fichas.map(resumoEmLinha).join('\n')}\n\n${fonteCatalogo(r.versao)}`,
        dados: { versao: r.versao, total: r.total, especies: r.fichas },
      };
    },
  }),
];
