import type { MarketListing } from './market.ts';
import type { SpeciesSheet } from './species.ts';

export function sheetToText(s: SpeciesSheet): string {
  const st = s.stats;
  const lines = [
    `## ${s.name} (#${s.pokeId})${s.isMega ? ' · mega' : ''}`,
    `Types: ${s.types.join('/')} · Rarity: ${s.rarity ?? '?'}`,
    `Base stats: HP ${st.hp} · ATK ${st.atk} · DEF ${st.def} · SP.ATK ${st.spAtk} · SP.DEF ${st.spDef} · SPEED ${st.speed} · total ${st.total}`,
  ];
  const evolution = [
    ...s.evolution.from.map((e) => `evolves from ${e.name} (lv ${e.level})`),
    s.evolution.to && `evolves into ${s.evolution.to.name} (lv ${s.evolution.to.level})`,
    s.megaOf && `mega of ${s.megaOf}`,
    ...s.megas.map((m) => `mega: ${m.name}${m.stone ? ` (${m.stone})` : ''}`),
  ].filter(Boolean);
  if (evolution.length) lines.push(`Evolution: ${evolution.join(' · ')}`);

  const p = s.pvp.passive;
  lines.push(
    '',
    '### PvP (board)',
    `Range: ${s.pvp.range} (${s.pvp.style})`,
    p ? `Passive: ${p.name} (${p.type}), ${p.trigger}: ${p.effect}` : 'Passive: none',
  );

  lines.push('', '### PvE');
  lines.push(`Hunt level: ${s.pve.huntLevel ?? '?'} · Capture cap: ${s.pve.captureCap ?? '?'} · NPC value: ${s.pve.npcValue ?? '?'}`);
  if (s.pve.loot.length) lines.push(`Loot: ${s.pve.loot.map((l) => `${l.item} ${l.chancePct}% (x${l.quantity})`).join(' · ')}`);

  if (s.defense) {
    const list = (o: Record<string, number>) => Object.entries(o).map(([t, v]) => `${t} ×${v}`).join(', ') || 'none';
    lines.push('', '### Defense', `Weak to: ${list(s.defense.weak)}`, `Resists: ${list(s.defense.resists)}`, `Immune: ${s.defense.immune.join(', ') || 'none'}`);
  } else {
    lines.push('', 'Weaknesses: unavailable (the type chart comes from the game server and was not available).');
  }

  lines.push('', '### Moves', '| Move | Type | Category | Power | Cooldown | Level |', '| --- | --- | --- | --- | --- | --- |');
  for (const m of s.moves) {
    lines.push(`| ${m.name} | ${m.type} | ${m.category} | ${m.power} | ${m.cooldownS != null ? `${m.cooldownS} s` : '?'} | ${m.level ?? '?'} |`);
  }
  return lines.join('\n');
}

export function sheetToLine(s: SpeciesSheet): string {
  const passive = s.pvp.passive ? ` · passive ${s.pvp.passive.name}` : '';
  const st = s.stats;
  return `- ${s.name} (#${s.pokeId}) ${s.types.join('/')} · total ${st.total} (HP ${st.hp}/ATK ${st.atk}/DEF ${st.def}/SPA ${st.spAtk}/SPD ${st.spDef}/SPE ${st.speed}) · range ${s.pvp.range}${passive} · hunt lv ${s.pve.huntLevel ?? '?'}`;
}

export function listingToLine(l: MarketListing): string {
  const ivs = l.ivs ? ` · IVs ${['hp', 'atk', 'def', 'spAtk', 'spDef', 'speed'].map((k) => l.ivs![k] ?? '?').join('/')} (${l.ivTotal ?? '?'})` : '';
  const pvp = l.pvpRange != null ? ` · PvP range ${l.pvpRange}${l.pvpPassive ? `, passive ${l.pvpPassive}` : ''}` : '';
  return `- ${l.pokemon}${l.shiny ? ' ✨' : ''} · ${l.price.toLocaleString('en-US')} ${l.currency} · grade ${l.grade ?? '?'} · P${l.potential ?? '?'} · lv ${l.level ?? '?'}${ivs} · power ${l.power ?? '?'} · ${l.types.join('/')}${pvp} · listing #${l.listingId}`;
}
