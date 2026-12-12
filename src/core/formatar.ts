import type { Ficha } from './especies.ts';

const pct = (v: number) => `${String(v).replace('.', ',')}%`;

export function fichaEmTexto(f: Ficha): string {
  const s = f.stats;
  const linhas = [
    `## ${f.nome} (#${f.pokeId})${f.mega ? ' · mega' : ''}`,
    `Tipos: ${f.tipos.join('/')} · Raridade: ${f.raridade ?? '?'}`,
    `Stats base: HP ${s.hp} · ATK ${s.atk} · DEF ${s.def} · SP.ATK ${s.spAtk} · SP.DEF ${s.spDef} · SPEED ${s.speed} · total ${s.total}`,
  ];
  const evo = [
    ...f.evolucao.vemDe.map((e) => `vem de ${e.nome} (nv ${e.nivel})`),
    f.evolucao.evoluiPara && `evolui para ${f.evolucao.evoluiPara.nome} (nv ${f.evolucao.evoluiPara.nivel})`,
    f.megaDe && `mega de ${f.megaDe}`,
    ...f.megas.map((m) => `mega: ${m.nome}${m.pedra ? ` (${m.pedra})` : ''}`),
  ].filter(Boolean);
  if (evo.length) linhas.push(`Evolução: ${evo.join(' · ')}`);

  const p = f.pvp.passiva;
  linhas.push(
    '',
    '### PvP (tabuleiro)',
    `Alcance: ${f.pvp.alcance} (${f.pvp.estilo})`,
    p ? `Passiva: ${p.nome} (${p.tipo}), ${p.quando}: ${p.efeito}` : 'Passiva: nenhuma',
  );

  linhas.push('', '### PvE');
  linhas.push(`Nível de hunt: ${f.pve.nivelDeHunt ?? '?'} · Teto de captura: ${f.pve.tetoDeCaptura ?? '?'} · Valor no NPC: ${f.pve.valorNpc ?? '?'}`);
  if (f.pve.loot.length) linhas.push(`Loot: ${f.pve.loot.map((l) => `${l.item} ${pct(l.chancePct)} (x${l.quantidade})`).join(' · ')}`);

  if (f.defesa) {
    const lista = (o: Record<string, number>) => Object.entries(o).map(([t, v]) => `${t} ×${String(v).replace('.', ',')}`).join(', ') || 'nenhum';
    linhas.push('', '### Defesa', `Fraco a: ${lista(f.defesa.fraco)}`, `Resiste: ${lista(f.defesa.resiste)}`, `Imune: ${f.defesa.imune.join(', ') || 'nenhum'}`);
  } else {
    linhas.push('', 'Fraquezas: indisponíveis (a tabela de tipos vem do servidor do jogo e não estava disponível).');
  }

  linhas.push('', '### Golpes', '| Golpe | Tipo | Categoria | Poder | Cooldown | Nível |', '| --- | --- | --- | --- | --- | --- |');
  for (const g of f.golpes) {
    linhas.push(`| ${g.nome} | ${g.tipo} | ${g.categoria} | ${g.poder} | ${g.cooldownS != null ? `${String(g.cooldownS).replace('.', ',')} s` : '?'} | ${g.nivel ?? '?'} |`);
  }
  return linhas.join('\n');
}

export function resumoEmLinha(f: Ficha): string {
  const p = f.pvp.passiva ? ` · passiva ${f.pvp.passiva.nome}` : '';
  return `- ${f.nome} (#${f.pokeId}) ${f.tipos.join('/')} · total ${f.stats.total} (HP ${f.stats.hp}/ATK ${f.stats.atk}/DEF ${f.stats.def}/SPA ${f.stats.spAtk}/SPD ${f.stats.spDef}/SPE ${f.stats.speed}) · alcance ${f.pvp.alcance}${p} · hunt nv ${f.pve.nivelDeHunt ?? '?'}`;
}
