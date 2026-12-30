// Confere a leitura da legenda e o casamento de título. Uso: node --experimental-transform-types teste.mjs
import assert from 'node:assert';
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
const src = readFileSync(new URL('./modelo.ts', import.meta.url), 'utf8');
const tmp = new URL('./.teste-tmp.ts', import.meta.url);
writeFileSync(tmp, 'type Cue = any;\nexport ' + src.slice(src.indexOf('function parseAss'), src.indexOf('async function loadCues')) + '\ntype Skip = any;\nconst SKIPS = ["intro", "credits", "recap"];\nexport ' + src.slice(src.indexOf('function readSkips'), src.indexOf('/** O trecho ligado')) + '\nexport ' + src.slice(src.indexOf('function dueSkip'), src.indexOf('setInterval', src.indexOf('function dueSkip'))) + '\nexport ' + src.slice(src.indexOf('const plain ='), src.indexOf('const samePick')) + '\nexport ' + src.slice(src.indexOf('const samePick'), src.indexOf('async function findFresh')).replaceAll('Fresh', 'any') + '\nconst PT = true, LANG = "", api = (url) => globalThis.pagina(url), localStorage = { getItem: () => null, setItem(_, v) { globalThis.guardado = JSON.parse(v); } };\n' + src.slice(src.indexOf('type Season ='), src.indexOf('const LANG =')).replace('const code =', 'export const code =').replace('function arrange', 'export function arrange').replace('async function numbering', 'export async function numbering') + '\nexport ' + src.slice(src.indexOf('function locate'), src.indexOf('type Listed =')));
try {
  const { readSkips, dueSkip, parseAss, samePick, code, arrange, numbering, locate } = await import(tmp);
  const d = (style, text) => `Dialogue: 0,0:01:07.38,0:01:12.17,${style},FERN,0,0,0,,${text}`;
  assert.deepEqual(parseAss(d('Default', '{\\i1}Oi, Stark,\\Ntudo bem?')), [{ start: 67.38, end: 72.17, text: 'Oi, Stark,\ntudo bem?', top: false }]);
  assert.equal(parseAss(d('Signs', 'Placa')).length, 0);
  assert.equal(parseAss(d('Default', '{\\pos(1,2)}Placa')).length, 0);
  assert.equal(parseAss(d('DefaultTop', 'Alto'))[0].top, true);
  const eps = { s2: [['13.5', 13], ['14', 14]], s3: [['48', 48]] };
  let pedidos = 0;
  globalThis.pagina = async (url) => (pedidos++, { data: url.includes('/seasons?') ? [['s1', 'JJK', 24], ['s2', 'JJK Season 2', 23], ['f', 'JJK: The Movie', 1], ['s3', '3ª Temporada', 12]].map(([id, title, n]) => ({ id, title, number_of_episodes: n, versions: [{ guid: id + 'pt' }] })) : eps[url.match(/seasons\/(\w+)/)[1]].map(([episode, episode_number]) => ({ episode, episode_number })) });
  const ep = (season_id, episode_number) => ({ series_id: 'JJ', series_title: 'JJK', season_id, season_number: 5, episode_number });
  const lista = [ep('s1', 7), ep('s2', 15), ep('s3pt', 48), ep('s3', 50), ep('f', 1)];
  await Promise.all([numbering(lista), numbering(lista)]);
  assert.deepEqual(lista.map(code), ['S01E07', 'S02E02', 'S03E01', 'S03E03', '']);
  // Temporada fora da lista: vale o número do site, sem perguntar de novo.
  const fora = ep('sumida', 4);
  fora.series_id = 'KK';
  await numbering([fora]);
  const antes = pedidos;
  await numbering([fora, ...lista]);
  assert.deepEqual([code(fora), pedidos - antes], ['S05E04', 0]);
  await numbering([{ ...fora, season_id: 'sumida2' }]);
  assert.deepEqual([guardado.KK.list.sumida, guardado.KK.list.sumida2], [null, null]);
  // Listas reais da Crunchyroll: [título, episódios].
  const abas = (nome, ...lista) => arrange(lista.map(([title, count]) => ({ title, count })), [nome]).map((s) => [s.top, s.sub].filter(Boolean).join(' / '));
  const DS = 'Demon Slayer: Kimetsu no Yaiba';
  assert.deepEqual(abas(DS, [DS, 26], ['The Movie: Mugen Train', 1], [`${DS} TV Specials`, 5], [`${DS} Arco do Trem Infinito`, 7], [`${DS} Hashira Training Arc`, 8]),
    ['Temporada 1', 'Temporada 2 / Arco do Trem Infinito', 'Temporada 3 / Hashira Training Arc', 'Mugen Train / Filme', 'TV Specials / Especial']);
  assert.deepEqual(abas('JUJUTSU KAISEN', ['JUJUTSU KAISEN', 24], ['JUJUTSU KAISEN Season 2', 23], ['JUJUTSU KAISEN: Hidden Inventory / Premature Death – The Movie', 1], ['3ª Temporada', 12]).slice(0, 3), ['Temporada 1', 'Temporada 2', 'Temporada 3']);
  assert.deepEqual(abas('My Hero Academia', ['My Hero Academia S6', 26], ['Memories', 4], ['My Hero Academia S6', 21], ['FINAL SEASON', 12]), ['Temporada 6', 'Temporada 7', 'Temporada 8 / FINAL SEASON', 'Memories / Especial']);
  assert.deepEqual(abas('One Piece', ['One Piece Edição Especial (HD) - East Blue (001-061)', 61], ['East Blue Special Edition HD, Subtitled (1-61)', 61], ['Alabasta (62-143)', 82], ['Elbaph (1156-current)', 25]),
    ['East Blue / 1–61', 'Alabasta / 62–143', 'Elbaph / 1156+', 'East Blue Special Edition HD, Subtitled (1-61) / Outra versão']);
  assert.deepEqual(abas('Black Clover', ['Season 1 Part 1', 51], ['Season 1 Part 2', 51], ['OVA', 1], ['Season 2', 13]), ['Temporada 1 · Parte 1 / 1–51', 'Temporada 1 · Parte 2 / 52–102', 'Temporada 2', 'OVA']);
  assert.deepEqual(abas('Blue Exorcist', ['Blue Exorcist', 25], ['(Leg) Blue Exorcist: Kyoto Saga', 12]), ['Temporada 1', 'Temporada 2 / Kyoto Saga']);
  assert.deepEqual(abas('Solo Leveling', ['Solo Leveling (Korean Version)', 13], ['Solo Leveling Season 2 -Arise from the Shadow- (Korean Version)', 13]), ['Temporada 1', 'Temporada 2 / Arise from the Shadow']);
  assert.deepEqual(abas('Naruto Shippuden', ['Part 1', 32], ['Part 2', 4]), ['Parte 1 / 1–32', 'Parte 2 / 33–36']);
  const achados = [{ id: 'A', title: 'Dororo (Clássico)', year: 1969 }, { id: 'B', title: 'DORORO!', year: 2019 }];
  assert.equal(samePick({ title: 'Dororo', year: 2019 }, achados), 'B');
  assert.equal(samePick({ title: 'Dororo', year: 1997 }, achados), '');
  assert.equal(code({ season_title: 'JUJUTSU KAISEN Season 3', season_number: 5, episode_number: 48 }), 'S03E48');
  assert.equal(code({ season_title: '2ª Temporada', season_number: 4, episode_number: 1 }), 'S02E01');
  assert.equal(code({ season_title: 'KILL BLUE', season_number: 1, episode_number: 2 }), 'S01E02');
  assert.equal(code({ season_title: 'Especiais', season_number: 1, episode_number: null, episode: 'OVA' }), 'OVA');
  const trechos = readSkips({ intro: { start: 94, end: 174 }, credits: { start: 1082, end: 1173 }, recap: { start: null, end: 9 }, mediaId: 'X' });
  assert.deepEqual(trechos.map((s) => s.kind), ['intro', 'credits']);
  assert.equal(readSkips({ recap: { start: 0, end: 60 } })[0].end, 60);
  const ligado = (kind) => kind === 'intro';
  assert.equal(dueSkip(trechos, 100, ligado).end, 174);
  assert.equal(dueSkip(trechos, 93, ligado), undefined);
  assert.equal(dueSkip(trechos, 1100, ligado), undefined);
  trechos[0].done = true;
  assert.equal(dueSkip(trechos, 100, ligado), undefined);
  // A lista vem dublada; quem vê legendado continua legendado, e o episódio sem essa versão usa a que há.
  const versoes = (...v) => v.map(([audio_locale, guid]) => ({ audio_locale, guid }));
  const temporada = [{ id: 'P1', versions: versoes(['pt-BR', 'P1'], ['ja-JP', 'J1']) }, { id: 'P2', versions: versoes(['pt-BR', 'P2'], ['ja-JP', 'J2']) }, { id: 'P3' }];
  assert.deepEqual(locate(temporada, 'J2', 'ja-JP'), { at: 1, ids: ['J1', 'J2', 'P3'] });
  assert.deepEqual(locate(temporada, 'P1', 'pt-BR'), { at: 0, ids: ['P1', 'P2', 'P3'] });
  assert.equal(locate(temporada, 'X', 'pt-BR').at, -1);
  console.log('ok');
} finally { rmSync(tmp); }
