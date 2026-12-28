const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const loaded = { exports: {} };
const source = fs.readFileSync(path.resolve(__dirname, '../src/event-commerce/buyerCpf.ts'), 'utf8');
new Function('module', 'exports', ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)(loaded, loaded.exports);
const { buyerCpfDigits, formatBuyerCpf, validBuyerCpf } = loaded.exports;

test('buyer CPF accepts valid check digits in plain or formatted input', () => {
  assert.equal(validBuyerCpf('52998224725'), true);
  assert.equal(validBuyerCpf('529.982.247-25'), true);
  assert.equal(buyerCpfDigits('529.982.247-25'), '52998224725');
  assert.equal(formatBuyerCpf('52998224725'), '529.982.247-25');
});

test('buyer CPF rejects missing, repeated, truncated and invalid check digits', () => {
  for (const value of ['', '5299822472', '529982247250', '52998224724', '52998224715', '5299822472a']) assert.equal(validBuyerCpf(value), false, value);
  for (let digit = 0; digit < 10; digit++) assert.equal(validBuyerCpf(String(digit).repeat(11)), false);
});

test('buyer CPF formatting preserves partial entry and limits pasted values', () => {
  assert.equal(formatBuyerCpf(''), '');
  assert.equal(formatBuyerCpf('5299'), '529.9');
  assert.equal(formatBuyerCpf('5299822'), '529.982.2');
  assert.equal(buyerCpfDigits('529.982.247-25 extra 000'), '52998224725');
});
