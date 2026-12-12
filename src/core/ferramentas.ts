import { z } from 'zod';
import type { Wiki } from './wiki.ts';

export interface Contexto {
  wiki: Wiki;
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
];
