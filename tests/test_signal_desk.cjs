const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const origin = 'luci/luci-app-qmodem-next/htdocs/luci-static/resources';
const root = path.resolve(__dirname, '..', origin);
const links = [];
const E = (tag, attrs, content) => ({
	tag, attrs, content, classList: { values: new Set(), add(...xs) { xs.forEach(x => this.values.add(x)); }, has(x) { return this.values.has(x); } },
	prepend(node) { this.header = node; }
});
const document = {
	head: { appendChild: node => links.push(node) },
	querySelector: selector => selector === 'link[data-qmodem-signal-desk]' ? links[0] : null
};
const code = readFileSync(path.join(root,'qmodem/signal-desk.js'),'utf8');
const desk = new Function('baseclass','E','L','_','document',code)(
	{ extend: x => x }, E, { resource: x => x, env: { resource_version: 'test/1' } }, x => x, document
);
const content = E('div', { id: 'existing-form' }, { currentForm: true });
assert.equal(desk.mount(content, 'Title', 'Description', 'dial'), content);
assert.equal(content.attrs.id, 'existing-form');
assert.equal(content.content.currentForm, true);
assert(content.classList.has('qmodem-desk--dial'));
assert.equal(content.header.content[1].content, 'Title');
const sms = desk.mount(E('div', {}, []), null, null, 'conversation');
assert(!sms.header);
const none = desk.placeholder('Traffic', 'Description', 'traffic', 'No modem');
assert.equal(none.content.content, 'No modem');
assert.equal(links.length, 1);
assert.match(links[0].attrs.href, /test%2F1$/);
console.log('PASS: original view retained, accessible heading, empty-state shell, shared CSS loaded once');
