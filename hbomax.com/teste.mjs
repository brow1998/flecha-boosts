// Confere as partes puras. Uso: node --experimental-transform-types hbomax.com/teste.mjs
import assert from 'node:assert';
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
const src = readFileSync(new URL('./modelo.ts', import.meta.url), 'utf8');
const tmp = new URL('./.teste-tmp.ts', import.meta.url);
const cut = (from, to) => src.slice(src.indexOf(from), src.indexOf(to));
writeFileSync(tmp, `${cut('type Node_', '// A API só')}\n${cut('/** Segue', '// ---- home ----')}\nexport { linked, image };`);
try {
  const { linked, image } = await import(tmp);
  const show = { id: 's', type: 'show', attributes: {}, relationships: { images: { data: [{ id: '1', type: 'image' }, { id: '2', type: 'image' }] }, edit: { data: { id: '1', type: 'edit' } } } };
  const doc = { included: [show, { id: '1', type: 'edit', attributes: {} }, { id: '1', type: 'image', attributes: { kind: 'default', src: 'a' } }, { id: '2', type: 'image', attributes: { kind: 'cover', src: 'b' } }] };
  assert.equal(linked(doc, show, 'edit')[0].type, 'edit');
  assert.deepEqual(linked(doc, show, 'nada'), []);
  assert.equal(image(doc, show, 'cover', 'default'), 'b?h=300&f=webp');
  assert.equal(image(doc, show, 'falta', 'default'), 'a?h=300&f=webp');
  assert.equal(image(doc, undefined, 'default'), '');
  console.log('ok');
} finally {
  rmSync(tmp);
}
