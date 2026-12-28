// Both real checkout implementations, loopback Vite and in-memory API only.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const puppeteer = require('puppeteer-core');
const workspace = path.resolve(__dirname, '../..');
const repositories = ['faith-hub-pwa', 'faith-hub-site'];
const fixtureName = '.event-buyer-document-browser.tsx';
const fixture = `import React from 'react';
import{createRoot}from'react-dom/client';
import{EventCheckout}from'./src/event-commerce/EventCommerce';
window.__writes=[];window.__failNext=false;
function Harness(){const[scope,setScope]=React.useState(()=>JSON.parse(sessionStorage.getItem('fixture-scope')||'{"organizationId":"org-a","eventId":"event-a","buyerId":"buyer-a"}'));const[mode,setMode]=React.useState('split');window.__scope=value=>{sessionStorage.setItem('fixture-scope',JSON.stringify(value));setScope(value);};window.__renderedScope=scope;window.__mode=setMode;
const request=React.useCallback(async(path,body)=>{if(path.endsWith('/offers'))return{event_id:scope.eventId,buyer_document_required:mode==='split'?true:undefined,offers:[{lot_id:'paid',name:'Lote pago',price_cents:1000,available_capacity:20,offer_version:'v1'},{lot_id:'free',name:'Lote gratuito',price_cents:0,available_capacity:20,offer_version:'v1'}],can_checkout:true,caravan_enabled:true,payment_methods:['PIX','FREE'],caravan_rules:{min_size:2,max_size:10}};if(path==='/event-caravans/me')return[];if(path==='/event-orders'){window.__writes.push(structuredClone(body));if(window.__failNext){window.__failNext=false;throw Error('Resposta não confirmada');}return{id:'order-test',event_id:scope.eventId,status:body.lot_id==='free'?'PAID':'AWAITING_PAYMENT',total_cents:body.lot_id==='free'?0:1000,currency:'BRL',items:[]};}throw Error('Unexpected isolated route: '+path);},[scope.eventId,mode]);
return <EventCheckout {...scope} request={request} canCaravan={true} buyerName="Comprador de teste" buyerEmail="buyer@example.test"/>;}
createRoot(document.getElementById('root')).render(<Harness/>);`;

(async () => {
  const { createServer } = await import('vite');
  const react = (await import('@vitejs/plugin-react')).default;
  const cacheRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'faith-buyer-document-'));
  let browser;
  try {
    browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--disable-background-networking', '--no-first-run', '--no-default-browser-check'] });
    for (const repository of repositories) {
      const root = path.join(workspace, repository), entry = path.join(root, fixtureName);
      let server, page, wroteEntry = false;
      const errors = [], external = [];
      try {
        assert.equal(fs.existsSync(entry), false, 'Do not overwrite an existing fixture');
        fs.writeFileSync(entry, fixture); wroteEntry = true;
        server = await createServer({ root, configFile: false, envFile: false, logLevel: 'error', cacheDir: path.join(cacheRoot, repository), plugins: [react(), { name: 'buyer-document-fixture', configureServer(vite) { vite.middlewares.use((req, res, next) => { if (req.url?.split('?')[0] !== '/') return next(); res.setHeader('Content-Type', 'text/html'); res.end('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/' + fixtureName + '"></script></body></html>'); }); } }], server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
        await server.listen();
        const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
        page = await browser.newPage();
        page.on('pageerror', error => errors.push(error.message));
        await page.setRequestInterception(true);
        page.on('request', request => { if (request.url().startsWith(origin + '/') || request.url().startsWith('data:')) return request.continue(); external.push(request.url()); return request.abort(); });
        const labelInput = async text => {
          const input = await page.evaluateHandle(text => [...document.querySelectorAll('label')].find(label => label.childNodes[0]?.textContent === text)?.querySelector('input'), text);
          assert.ok(input.asElement(), text); return input.asElement();
        };
        const cpf = () => labelInput('CPF do comprador');
        const replaceCpf = async value => { const input = await cpf(); await input.click({ clickCount: 3 }); await input.press('Backspace'); await input.type(value); };
        const review = () => page.evaluate(() => [...document.querySelectorAll('label')].find(label => label.textContent.trim() === 'Conferi participantes, lote e valor total.').querySelector('input').click());
        const submit = () => page.click('button[type="submit"]');
        const ready = () => page.waitForSelector('.ec-checkout input[inputmode="numeric"]');
        const scope = async value => { await page.evaluate(value => window.__scope(value), value); await page.waitForFunction(value => JSON.stringify(window.__renderedScope) === JSON.stringify(value), {}, value); await ready(); };
        await page.goto(origin, { waitUntil: 'networkidle0' }); await ready();
        assert.equal(await (await cpf()).evaluate(input => input.value), '');
        await replaceCpf('11111111111'); await review(); await submit();
        await page.waitForFunction(() => document.body.textContent.includes('Informe um CPF válido'));
        assert.equal(await page.evaluate(() => window.__writes.length), 0);
        await replaceCpf('52998224725');
        assert.equal(await (await cpf()).evaluate(input => input.value), '529.982.247-25');
        await page.evaluate(() => [...document.querySelectorAll('button')].find(button => button.textContent === 'Salvar rascunho').click());
        assert.equal(await page.evaluate(() => Object.entries(sessionStorage).filter(([key]) => key.startsWith('faithhub:event-draft:')).some(([, value]) => /529|cpf/i.test(value))), false);
        await page.reload({ waitUntil: 'networkidle0' }); await ready();
        assert.equal(await (await cpf()).evaluate(input => input.value), '');
        // Entering a different tenant, event or buyer remounts the form.
        for (const next of [{ organizationId: 'org-b', eventId: 'event-a', buyerId: 'buyer-a' }, { organizationId: 'org-b', eventId: 'event-b', buyerId: 'buyer-a' }, { organizationId: 'org-b', eventId: 'event-b', buyerId: 'buyer-b' }]) {
          await replaceCpf('52998224725'); await scope(next);
          assert.equal(await (await cpf()).evaluate(input => input.value), '');
        }
        await replaceCpf('52998224725');
        await page.select('.ec-checkout select', 'free');
        assert.equal(await page.$('input[inputmode="numeric"]'), null);
        await review(); await submit(); await page.waitForSelector('.ec-order');
        assert.equal(await page.evaluate(() => 'cpf' in window.__writes.at(-1).buyer), false);
        await scope({ organizationId: 'org-c', eventId: 'event-c', buyerId: 'buyer-c' });
        await page.evaluate(() => window.__mode('legacy'));
        await page.waitForFunction(() => document.querySelector('.ec-checkout') && !document.querySelector('input[inputmode="numeric"]'));
        await review(); await submit(); await page.waitForSelector('.ec-order');
        assert.equal(await page.evaluate(() => 'cpf' in window.__writes.at(-1).buyer), false);
        await page.evaluate(() => window.__mode('split'));
        await scope({ organizationId: 'org-d', eventId: 'event-d', buyerId: 'buyer-d' });
        await replaceCpf('52998224725'); await review(); await page.evaluate(() => { window.__failNext = true; }); await submit();
        await page.waitForFunction(() => document.body.textContent.includes('Não foi possível confirmar a resposta.'));
        const uncertainBody = await page.evaluate(() => window.__writes.at(-1));
        assert.equal(uncertainBody.buyer.cpf, '52998224725');
        assert.equal(await (await cpf()).evaluate(input => input.matches(':disabled')), true);
        assert.equal(await page.$eval('.ec-checkout fieldset', node => node.disabled), true);
        await page.reload({ waitUntil: 'networkidle0' }); await ready();
        assert.equal(await (await cpf()).evaluate(input => input.value), '529.982.247-25');
        const frozenBody = await page.evaluate(() => JSON.parse(sessionStorage.getItem('faithhub:event-draft:org-d:event-d:buyer-d:pending-intent')).body);
        assert.deepEqual(frozenBody, uncertainBody);
        await submit(); await page.waitForSelector('.ec-order');
        assert.deepEqual(await page.evaluate(() => window.__writes.at(-1)), uncertainBody);
        await scope({ organizationId: 'org-e', eventId: 'event-e', buyerId: 'buyer-e' });
        await page.setViewport({ width: 360, height: 800 });
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
        assert.deepEqual(errors, []); assert.deepEqual(external, []);
        console.log(`PASS ${repository}: CPF required only for paid split, checksum before POST, no CPF in drafts/free/legacy, scope reset, exact pending replay, 360px, zero external requests.`);
      } finally {
        await page?.close(); await server?.close();
        if (wroteEntry && fs.existsSync(entry)) fs.unlinkSync(entry);
      }
    }
  } finally { await browser?.close(); fs.rmSync(cacheRoot, { recursive: true, force: true }); }
})().catch(error => { console.error(error); process.exitCode = 1; });
