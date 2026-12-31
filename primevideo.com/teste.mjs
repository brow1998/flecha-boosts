// Confere as partes puras. Uso: node --experimental-transform-types primevideo.com/teste.mjs
import assert from 'node:assert';
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
const src = readFileSync(new URL('./modelo.ts', import.meta.url), 'utf8');
const tmp = new URL('./.teste-tmp.ts', import.meta.url);
const cut = (from, to) => src.slice(src.indexOf(from), src.indexOf(to));
writeFileSync(tmp, `type Access = any;\nexport ${cut('function access', '/** Os dados do cartão')}`);
try {
  const { access } = await import(tmp);
  // Frases que o site mandou de verdade.
  const cases = [
    ['Entitled', 'Incluído no Prime', 'prime', 'Incluso no Prime'],
    ['Entitled', 'Incluído no Prime e nas assinaturas de Universal+', 'prime', 'Incluso no Prime'],
    ['Entitled', 'Incluso com sua assinatura Universal+', 'canal', 'Sua assinatura Universal+'],
    ['Entitled', 'Episódio gratuito fornecido por Apple TV', 'gratis', 'Não incluso: episódio gratuito fornecido por Apple TV'],
    ['Unentitled', 'Assinar', 'fora', 'Não incluso: assinatura à parte'],
    ['Unentitled', 'Período de teste gratuito', 'fora', 'Não incluso: assinatura com teste grátis'],
    ['Unentitled', 'Assinar, comprar ou alugar', 'fora', 'Não incluso: assinatura à parte ou aluguel'],
    ['Unentitled', 'Alugue por R$ 11,90 ou compre por R$ 19,90', 'fora', 'Não incluso: aluguel a partir de R$ 11,90'],
    ['Unentitled', 'Compre por R$ 19,90', 'fora', 'Não incluso: compra a partir de R$ 19,90'],
  ];
  for (const [type, message, tone, label] of cases) assert.deepEqual(access(type, message), { tone, label }, message);
  assert.equal(access(undefined, undefined), undefined);
  console.log('ok');
} finally {
  rmSync(tmp);
}
