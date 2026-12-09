'use strict';
'require baseclass';

function loadStyles() {
	if (document.querySelector('link[data-qmodem-signal-desk]')) return;
	document.head.appendChild(E('link', {
		rel: 'stylesheet',
		'data-qmodem-signal-desk': '',
		href: L.resource('qmodem/signal-desk.css') + '?layout=1' +
			(L.env.resource_version ? '&v=' + encodeURIComponent(L.env.resource_version) : '')
	}));
}

return baseclass.extend({
	mount: function(content, title, description, kind) {
		loadStyles();
		content.classList.add('qmodem-desk', 'qmodem-desk--' + kind);
		if (title) content.prepend(E('header', { 'class': 'qmodem-desk-heading' }, [
			E('span', { 'class': 'qmodem-desk-kicker' }, _('Cellular')),
			E('h2', {}, title),
			description ? E('p', {}, description) : null
		]));
		return content;
	},

	placeholder: function(title, description, kind, text) {
		return this.mount(E('div', { 'class': 'cbi-map' },
			E('p', { 'class': 'alert-message warning' }, text)),
		title, description, kind);
	}
});
