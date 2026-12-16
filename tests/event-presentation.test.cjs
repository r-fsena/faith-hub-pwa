const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const source = fs.readFileSync(path.resolve(__dirname, '../src/event-commerce/presentation.ts'), 'utf8');
const moduleValue = { exports: {} };
new Function('module', 'exports', ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)(moduleValue, moduleValue.exports);
const { eventCalendarDate, eventTextPalette } = moduleValue.exports;

test('organizer calendar day survives date-only, midnight ISO and MySQL serialization without an invented event time', () => {
  for (const value of ['2027-01-23', '2027-01-23T00:00:00.000Z', '2027-01-23 00:00:00', '2027-01-23T12:00:00Z']) {
    assert.equal(eventCalendarDate(value), '23 de janeiro de 2027');
    assert.match(eventCalendarDate(value, { day: '2-digit', month: 'short' }), /^23/);
  }
  assert.equal(eventCalendarDate('2027-02-30'), 'Data a confirmar');
});

test('custom light/dark canvases receive a readable page palette', () => {
  assert.equal(eventTextPalette('#000000', '#0f766e').text, '#f1f5f9');
  assert.equal(eventTextPalette('#ffffff', '#0f766e').text, '#142d38');
  assert.notEqual(eventTextPalette('#000000', '#000000').accent, '#000000');
});
