const { test } = require('node:test');
const assert = require('node:assert/strict'), fs = require('node:fs'), ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true }
}).outputText, filename);
const { normalizeRole, getRoleLabel } = require('../src/config/userRoles.ts');
const { checkIsMasterOrAdmin, canManageCell, getOperationalToolPermissions } = require('../src/utils/roles.ts');

test('PWA recognizes the same canonical pastoral and treasury aliases', () => {
  assert.equal(normalizeRole('Pastor de Unidade'), 'PASTOR');
  assert.equal(normalizeRole('Pastor Regional'), 'PASTOR');
  assert.equal(getRoleLabel('Tesouraria'), 'Tesoureiro');
  assert.equal(checkIsMasterOrAdmin('member@example.test', 'Pastor Regional'), true);
  assert.equal(checkIsMasterOrAdmin('admin@faithhub.com', 'MEMBER'), false);
});
test('cell management requires an administrative profile or the actual assigned leader', () => {
  assert.equal(canManageCell('Líder de Célula', 'member-a', 'member-a'), true);
  assert.equal(canManageCell('LEADER', 'member-a', 'member-b'), false);
  assert.equal(canManageCell('MEMBER', 'member-a', 'member-a'), false);
  assert.equal(canManageCell('LEADER', undefined, undefined), false);
  assert.equal(canManageCell('Pastor Regional', 'member-a', 'member-b'), true);
});
test('unknown titles and member permissions cannot fabricate operator roles', () => {
  for (const role of ['STAFF', 'EDUCADOR', 'OBREIRO', 'MEMBER']) {
    assert.deepEqual(getOperationalToolPermissions(role, ['kids_checkin', 'events_checkin']), []);
  }
  assert.deepEqual(getOperationalToolPermissions('Tesouraria'), ['events_checkin']);
});
test('explicit operational selections narrow existing leader/volunteer shortcuts', () => {
  assert.equal(getOperationalToolPermissions('Voluntário').length, 4);
  assert.deepEqual(getOperationalToolPermissions('LEADER', ['kids_checkout']), ['kids_checkout']);
  assert.deepEqual(getOperationalToolPermissions('VOLUNTEER', ['secretariat.view']), []);
});
