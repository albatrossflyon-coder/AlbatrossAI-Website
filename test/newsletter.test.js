// Runs the real js/newsletter-popup.js against a small stand-in page. No form is ever sent.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const SOURCE = fs.readFileSync(path.join(__dirname, '../js/newsletter-popup.js'), 'utf8');
const LABEL = 'Get Free Updates';

function loadPopup(fetchStub) {
  const els = {};
  const make = () => ({
    style: {}, hidden: true, textContent: '', listeners: {},
    classList: { add() {}, remove() {} },
    addEventListener(name, fn) { this.listeners[name] = fn; },
    appendChild() {},
  });
  const el = id => (els[id] ??= make());
  const button = Object.assign(make(), { textContent: LABEL, disabled: false });
  let nativeSubmits = 0;
  Object.assign(el('nl-form'), {
    action: 'stub', querySelector: () => button, submit() { nativeSubmits++; },
  });
  const sandbox = vm.createContext({
    document: { createElement: make, getElementById: el, addEventListener() {}, head: make(), body: make() },
    sessionStorage: { getItem: () => null, setItem() {} },
    FormData: class {}, setTimeout() {}, fetch: fetchStub,
  });
  vm.runInContext(SOURCE, sandbox);
  return {
    sandbox, el, button, nativeSubmits: () => nativeSubmits,
    async submit() {
      const form = el('nl-form');
      form.listeners.submit.call(form, { preventDefault() {} });
      const during = { text: button.textContent, disabled: button.disabled };
      await new Promise(setImmediate);
      return during;
    },
  };
}

const answer = (status, body) => async () => ({
  ok: status < 400,
  json: async () => JSON.parse(body),
});

const CASES = [
  ['ok', 200, '{"success":"true"}', true],
  ['ok without a success field', 200, '{}', true],
  ['ok with an answer that is not JSON', 200, '<html>', true],
  ['ok with success false', 200, '{"success":false}', false],
  ['ok with success "false"', 200, '{"success":"false"}', false],
  ['404', 404, '<html>', false],
  ['500', 500, '{"success":true}', false],
];

for (const [name, status, body, worked] of CASES) {
  test(`${name}: ${worked ? 'welcome' : 'error line, form stays'}`, async () => {
    const page = loadPopup(answer(status, body));
    const during = await page.submit();
    assert.deepStrictEqual(during, { text: 'Sending...', disabled: true });
    assert.strictEqual(page.el('nl-success').style.display, worked ? 'block' : undefined);
    assert.strictEqual(page.el('nl-form').style.display, worked ? 'none' : undefined);
    assert.strictEqual(page.el('nl-error').hidden, worked);
    if (!worked) {
      assert.match(page.el('nl-error').textContent, /^That did not go through\./);
      assert.strictEqual(page.button.textContent, LABEL);
      assert.strictEqual(page.button.disabled, false);
    }
    assert.strictEqual(page.nativeSubmits(), 0);
  });
}

test('no connection: the browser sends the form itself, as before', async () => {
  const page = loadPopup(async () => { throw new TypeError('offline'); });
  await page.submit();
  assert.strictEqual(page.nativeSubmits(), 1);
});

test('the decision function', () => {
  const { sandbox } = loadPopup(answer(200, '{}'));
  assert.strictEqual(sandbox.signupWorked(true, null), true);
  assert.strictEqual(sandbox.signupWorked(true, { success: 'false' }), false);
  assert.strictEqual(sandbox.signupWorked(false, { success: true }), false);
});
