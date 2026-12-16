const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');
const jsx = require('react/jsx-runtime');
const { renderToStaticMarkup } = require('react-dom/server');

function historyHarness() {
  const context = { auth: { isAuthenticated: true, user: { userId: 'buyer-a' } }, branding: { branding: { organization_id: 'org-a' }, selectedCampus: { id: 'campus-a' }, isResolved: true } };
  const calls = { clients: [], orders: [], keys: [], back: 0 };
  const request = () => { throw Error('A render cannot submit a request.'); };
  const Orders = props => { calls.orders.push(props); return React.createElement('div', { 'data-existing-purchases': true }, 'Histórico existente'); };
  const runtime = { ...jsx, jsx: (type, props, key) => { if (type === Orders) calls.keys.push(key); return jsx.jsx(type, props, key); } };
  const requireMock = name => {
    if (name === 'react') return React;
    if (name === 'react/jsx-runtime') return runtime;
    if (name === '../context/AuthContext') return { useAuth: () => context.auth };
    if (name === '../context/BrandingContext') return { useBranding: () => context.branding };
    if (name === '../event-commerce/client') return { commerceClient: (...args) => { calls.clients.push(args); return request; } };
    if (name === '../event-commerce/EventCommerce') return { EventOrders: Orders };
    throw Error('Unexpected module: ' + name);
  };
  const file = path.join(__dirname, '../src/components/EventPurchaseHistory.tsx');
  const output = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', output)(requireMock, module, module.exports);
  const render = () => renderToStaticMarkup(React.createElement(module.exports.EventPurchaseHistory, { onBack: () => calls.back++ }));
  return { context, calls, render };
}

test('purchase history renders existing orders without enabling caravan creation or requiring sales flags', () => {
  const h = historyHarness(), html = h.render();
  assert.match(html, /Meus ingressos/);
  assert.match(html, /Histórico existente/);
  assert.match(html, /Voltar/);
  assert.deepEqual(h.calls.clients, [['org-a', 'campus-a']]);
  assert.equal(h.calls.orders.length, 1);
  assert.equal(h.calls.orders[0].canIndividualCaravan, false);
  assert.doesNotMatch(html, /Comprar ingresso|Organizar caravana|Confirmar inscrição/);
});

test('purchase history never mounts owned data for a guest or an unresolved church', () => {
  const h = historyHarness();
  h.context.auth = { isAuthenticated: false, user: null };
  assert.match(h.render(), /Entre com a conta/);
  assert.equal(h.calls.orders.length, 0);
  h.context.auth = { isAuthenticated: true, user: { userId: 'buyer-a' } };
  h.context.branding.isResolved = false;
  h.calls.clients.length = 0;
  assert.match(h.render(), /Carregando sua comunidade/);
  assert.equal(h.calls.orders.length, 0);
  assert.equal(h.calls.clients.length, 0);
});

test('switching tenant, campus or buyer gives the history a fresh React identity', () => {
  const h = historyHarness();
  h.render();
  h.context.auth.user.userId = 'buyer-b'; h.render();
  h.context.branding.selectedCampus.id = 'campus-b'; h.render();
  h.context.branding.branding.organization_id = 'org-b'; h.render();
  assert.equal(new Set(h.calls.keys).size, 4, 'A previous selected order or coordinator panel must not survive a scope change.');
  assert.deepEqual(h.calls.clients.at(-1), ['org-b', 'campus-b']);
});

const descendants = source => {
  const result = [];
  const visit = node => { result.push(node); ts.forEachChild(node, visit); };
  visit(source); return result;
};
const attribute = (node, name) => node.attributes?.properties.find(p => ts.isJsxAttribute(p) && p.name.getText() === name);

test('both PWA shells expose profile history and retain the sales gate with an owned-history fallback', () => {
  for (const file of ['v1/AppContentV1.tsx', 'v2/AppContentV2.tsx']) {
    const source = ts.createSourceFile(file, fs.readFileSync(path.join(__dirname, '../src', file), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const nodes = descendants(source);
    const gate = nodes.find(n => ts.isJsxOpeningElement(n) && n.tagName.getText() === 'FeatureGate' && attribute(n, 'flag')?.initializer?.text === 'events.module_enabled');
    assert.ok(gate, file + ' must keep the module gate on new sales');
    const fallback = attribute(gate, 'fallback')?.initializer?.expression;
    assert.ok(fallback && ts.isJsxSelfClosingElement(fallback) && fallback.tagName.getText() === 'EventPurchaseHistory', file + ' must preserve owned history with the module disabled');
    assert.ok(attribute(fallback, 'onBack'));
    const profile = nodes.find(n => ts.isJsxSelfClosingElement(n) && n.tagName.getText() === 'Profile');
    const callback = attribute(profile, 'onOpenEventHistory')?.initializer?.expression;
    assert.ok(callback && ts.isArrowFunction(callback) && ts.isCallExpression(callback.body));
    assert.equal(callback.body.expression.getText(), 'setSubView');
    assert.equal(callback.body.arguments[0].text, 'event_history');
    assert.ok(nodes.some(n=>ts.isBinaryExpression(n)&&n.left.getText()==='subView'&&n.right.text==='event_history'),file+' must render history directly, regardless of sales flags');
    assert.ok(nodes.some(n=>ts.isJsxSelfClosingElement(n)&&n.tagName.getText()==='EventPurchaseHistory'&&n.parent.kind!==ts.SyntaxKind.JsxExpression),file+' must have a direct history view outside the sales fallback');
  }
  const profile = fs.readFileSync(path.join(__dirname, '../src/pages/Profile.tsx'), 'utf8');
  assert.match(profile, /onClick=\{onOpenEventHistory\}/);
  assert.match(profile, /Meus ingressos/);
});
