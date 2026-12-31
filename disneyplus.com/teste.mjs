// Confere as partes puras. Uso: node --experimental-transform-types disneyplus.com/teste.mjs
import assert from 'node:assert';
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
const src = readFileSync(new URL('./modelo.ts', import.meta.url), 'utf8');
const tmp = new URL('./.teste-tmp.ts', import.meta.url);
const cut = (from, to) => src.slice(src.indexOf(from), src.indexOf(to));
writeFileSync(tmp, `type Kind = any; type Skip = any; const CARD = 480;\nexport ${cut('const smaller', 'const sized')}\nexport ${cut('function pickRows', 'function paintRows')}\nexport ${cut('function readSkips', '/** O trecho ligado')}\nexport ${cut('function dueSkip', 'let skipped')}`);
try {
  const { smaller, pickRows, readSkips, dueSkip } = await import(tmp);
  assert.equal(smaller('https://x/compose?format=webp&label=a_067&width=800'), 'https://x/compose?format=webp&label=a_067&width=480');
  assert.equal(smaller('https://x/trim?format=webp&max=800%7C450'), 'https://x/trim?format=webp&max=480%7C270');
  assert.equal(smaller('https://x/compose?width=2880'), 'https://x/compose?width=2880');

  const rows = [{ id: 'a', visuals: { name: 'Minha Lista' }, style: { name: 'x' } }, { id: 'b', visuals: { name: 'Continue Assistindo' }, style: { name: 'continue_watching' } }, { id: 'c', style: { name: 'x' } }];
  assert.deepEqual(pickRows(rows, 'Minha Lista'), ['b', 'a']);
  assert.deepEqual(pickRows(rows, ''), ['b']);

  // Bleach T1:E1.
  const marks = Object.entries({ intro_start: 1043, FFEI: 1043, intro_end: 107900, FFEC: 1318151, up_next: 1392559 }).map(([label, startPositionMs]) => ({ label, startPositionMs }));
  assert.deepEqual(readSkips(marks), [{ kind: 'intro', start: 1043, end: 107900 }, { kind: 'credits', start: 1318151, end: 1392559 }]);
  // Cena depois dos créditos: para nela, sem pular.
  assert.equal(readSkips([...marks, { label: 'tag_start', startPositionMs: 1350000 }]).at(-1).end, 1350000);
  // Os marcadores chegam aos poucos: só o começo não é trecho.
  assert.deepEqual(readSkips(marks.slice(0, 2)), []);

  const skips = readSkips(marks), done = new Set();
  assert.equal(dueSkip(skips, 5000, done, () => true).kind, 'intro');
  assert.equal(dueSkip(skips, 5000, done, (k) => k !== 'intro'), undefined);
  assert.equal(dueSkip(skips, 107500, done, () => true), undefined);
  done.add('intro');
  assert.equal(dueSkip(skips, 5000, done, () => true), undefined);
  console.log('ok');
} finally {
  rmSync(tmp);
}
