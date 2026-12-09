'use strict';
'require view';
'require qmodem.signal-desk as signalDesk';
'require ui';
'require dom';
'require qmodem.qmodem as qmodem';

// Load CSS
document.head.appendChild(E('link', {
	'rel': 'stylesheet',
	'type': 'text/css',
	// versioned like the view scripts, so a package upgrade never serves stale CSS
	'href': L.resource('qmodem/qmodem-next.css') + (L.env.resource_version ? '?v=' + L.env.resource_version : '')
}));

return view.extend({
	load: function() {
		return qmodem.getModemSections();
	},

	render: function(modems) {
		if (!modems || modems.length === 0) {
			return signalDesk.placeholder(_('AT Debug'), _('Select a modem and inspect its command response.'), 'at', _('No modem configured.'));
		}

		var container = signalDesk.mount(E('div', { 'class': 'cbi-map' }),
			_('AT Debug'), _('Select a modem and inspect its command response.'), 'at');

		// Create modem selector section (similar to overview)
		var selectorSection = E('fieldset', { 'class': 'cbi-section' });
		var selectorTable = E('table', { 'class': 'table' });
		var selectorBody = E('tbody', {});
		var selectorRow = E('tr', { 'class': 'tr' });
		var labelCell = E('td', { 'class': 'td left', 'width': '33%' }, _('Modem Name'));
		var selectCell = E('td', { 'class': 'td' });
		
		// Create select dropdown
		var select = E('select', {
			'class': 'cbi-input-select',
			'id': 'modem_selector'
		});
		
		modems.forEach(function(modem) {
			if (modem.enabled) {
				select.appendChild(E('option', { 'value': modem.id }, modem.name));
			}
		});
		
		selectCell.appendChild(select);
		selectorRow.appendChild(labelCell);
		selectorRow.appendChild(selectCell);
		selectorBody.appendChild(selectorRow);
		selectorTable.appendChild(selectorBody);
		selectorSection.appendChild(selectorTable);
		container.appendChild(selectorSection);

		// Create AT interface container
		var interfaceContainer = E('div', { 'id': 'at_interface_container' });
		container.appendChild(interfaceContainer);

		var self = this;
		
		// Update function to show selected modem's interface
		var updateInterface = function() {
			var selectedId = select.value;
			var selectedModem = modems.find(function(m) { return m.id === selectedId; });
			
			if (selectedModem) {
				dom.content(interfaceContainer, E('fieldset', { 'class': 'cbi-section' }, [
					self.createAtInterface(selectedModem)
				]));
			}
		};

		// Selector change handler
		select.addEventListener('change', updateInterface);

		// Initial display
		updateInterface();

		return container;
	},

	createAtInterface: function(modem) {
		var self = this;
		var tableBody = E('tbody', {});
		var container = E('table', { 'class': 'table' }, tableBody);

		// AT Port Configuration
		var portSection = E('tr', { 'class': 'tr' });
		portSection.appendChild(E('td', { 'class': 'td left', 'width': '33%' }, _('Available AT Ports')));
		var portInfo = E('td', { 'class': 'td' });
		portInfo.appendChild(E('div', { 'class': 'spinning' }, _('Loading...')));
		portSection.appendChild(portInfo);
		tableBody.appendChild(portSection);

		// Load AT configuration
		qmodem.getAtCfg(modem.id).then(function(cfg) {
			if (!cfg || !cfg.at_cfg) {
				dom.content(portInfo, _('Failed to load AT configuration'));
				return;
			}

			var info = [];
			info.push(E('div', {}, [
				E('strong', {}, _('Current Port') + ': '),
				E('span', {}, cfg.at_cfg.using_port || 'N/A')
			]));

			if (cfg.at_cfg.ports && cfg.at_cfg.ports.length > 0) {
				info.push(E('div', {}, [
					E('strong', {}, _('Configured Ports') + ': '),
					E('span', {}, cfg.at_cfg.ports.join(', '))
				]));
			}

			if (cfg.at_cfg.other_ttys && cfg.at_cfg.other_ttys.length > 0) {
				info.push(E('div', {}, [
					E('strong', {}, _('Detected Ports') + ': '),
					E('span', {}, cfg.at_cfg.other_ttys.join(', '))
				]));
			}

			dom.content(portInfo, info);

			// Port selection dropdown
			var ports = [];
			if (cfg.at_cfg.ports) ports = ports.concat(cfg.at_cfg.ports);
			if (cfg.at_cfg.other_ttys) ports = ports.concat(cfg.at_cfg.other_ttys);

			var portSelectSection = E('tr', { 'class': 'tr' });
			portSelectSection.appendChild(E('td', { 'class': 'td left', 'width': '33%' }, _('Select AT Port')));
			var portSelectField = E('td', { 'class': 'td' });
			
			var select = new ui.Dropdown(cfg.at_cfg.using_port || (ports.length > 0 ? ports[0] : ''),
				ports.reduce(function(obj, port) {
					obj[port] = port;
					return obj;
				}, {}), {
					id: 'at_port_' + modem.id,
					sort: false
				});
			
			portSelectField.appendChild(select.render());
			portSelectSection.appendChild(portSelectField);
			tableBody.appendChild(portSelectSection);

			// Use Ubus flag option
			var ubusSection = E('tr', { 'class': 'tr' });
			ubusSection.appendChild(E('td', { 'class': 'td left', 'width': '33%' }, _('Use Ubus AT Daemon')));
			var ubusField = E('td', { 'class': 'td' });
			
			var ubusCheckbox = E('input', {
				'type': 'checkbox',
				'id': 'use_ubus_' + modem.id,
				'checked': modem.use_ubus !== '0'
			});
			
			ubusCheckbox.style.margin = '0';
			ubusCheckbox.style.flexShrink = '0';
			ubusField.appendChild(E('label', {
				'for': ubusCheckbox.id,
				style: 'display:inline-flex;align-items:center;gap:8px;margin:0;padding:0;'
			}, [ubusCheckbox, E('span', {}, _('Enable to use Ubus AT daemon instead of direct serial port access'))]));
			ubusSection.appendChild(ubusField);
			tableBody.appendChild(ubusSection);

			// AT Command input
			var cmdSection = E('tr', { 'class': 'tr' });
			cmdSection.appendChild(E('td', { 'class': 'td left', 'width': '33%' }, _('AT Command')));
			var cmdField = E('td', { 'class': 'td' });
			var cmdInput = E('input', {
				'type': 'text',
				'class': 'cbi-input-text',
				'id': 'at_command_' + modem.id,
				'placeholder': 'AT+CIMI'
			});
			cmdInput.style.width = '100%';
			var cmdControls = E('div', { style: 'display:flex;flex-direction:column;align-items:flex-start;gap:8px;' }, cmdInput);
			cmdField.appendChild(cmdControls);
			cmdSection.appendChild(cmdField);

			// Quick commands: per-modem list from the backend, picked from a
			// dropdown that only pre-fills the AT command input above
			var quickCmds = (cfg.at_cfg.cmds || []).filter(function(cmd) {
				return cmd && cmd.name && cmd.value;
			});
			var quickSelect = null;

			if (quickCmds.length > 0) {
				var quickSection = E('tr', { 'class': 'tr' });
				quickSection.appendChild(E('td', { 'class': 'td left', 'width': '33%' }, _('Quick Commands')));
				var quickField = E('td', { 'class': 'td' });

				quickSelect = E('select', {
					'class': 'cbi-input-select',
					'id': 'at_quick_' + modem.id,
					'change': function() {
						if (this.value === '')
							return;
						cmdInput.value = quickCmds[+this.value].value;
						cmdInput.focus();
					}
				}, [ E('option', { 'value': '' }, '-- ' + _('Select a quick command') + ' --') ]);

				quickCmds.forEach(function(cmd, idx) {
					quickSelect.appendChild(E('option', { 'value': String(idx) }, cmd.name));
				});

				quickField.appendChild(quickSelect);
				quickSection.appendChild(quickField);
				tableBody.appendChild(quickSection);
			}

			// Typing by hand detaches the input from the picked quick command
			cmdInput.addEventListener('input', function() {
				if (quickSelect && quickSelect.value !== '' &&
				    quickCmds[+quickSelect.value].value !== cmdInput.value)
					quickSelect.value = '';
			});

			tableBody.appendChild(cmdSection);

			// Response area
			var responseSection = E('tr', { 'class': 'tr' });
			responseSection.appendChild(E('td', { 'class': 'td left', 'width': '33%' }, _('Response')));
			var responseField = E('td', { 'class': 'td' });
			
			var responseDiv = E('textarea', {
				'id': 'at_response_' + modem.id,
				'class': 'qmodem-at-output',
				'rows': 20,
				'readonly': 'readonly',
			}, _('Click "Send AT Command" to execute'));

			var sendBtn = E('button', {
				'class': 'btn cbi-button-action',
				'click': function() {
					var port = document.getElementById('at_port_' + modem.id).value;
					var cmd = document.getElementById('at_command_' + modem.id).value.trim();
					var useUbus = document.getElementById('use_ubus_' + modem.id).checked ? '1' : '0';

					if (!cmd) {
						responseDiv.textContent = _('Error: Please enter AT command');
						return;
					}

					responseDiv.textContent = _('Sending command...');

					// Use the use_ubus flag when sending AT command
					qmodem.sendAt(modem.id, port, cmd, useUbus).then(function(result) {
						if (result && result.at_cfg) {
							var text = '';
							text += 'Status: ' + (result.at_cfg.status === '1' ? 'Success' : 'Failed') + '\n';
							text += 'Command: ' + (result.at_cfg.cmd || '') + '\n';
							text += 'Response:\n' + (result.at_cfg.res || 'No response');
							responseDiv.textContent = text;
						} else {
							responseDiv.textContent = _('No response received');
						}
					}).catch(function(e) {
						responseDiv.textContent = _('Error: %s').format(e.message);
					});
				}
			}, _('Send AT Command'));

			cmdInput.addEventListener('keydown', function(ev) {
				if (ev.key === 'Enter') {
					ev.preventDefault();
					sendBtn.click();
				}
			});

			sendBtn.style.flexShrink = '0';
			cmdControls.appendChild(sendBtn);
			responseField.appendChild(responseDiv);
			responseSection.appendChild(responseField);
			tableBody.appendChild(responseSection);

		}).catch(function(e) {
			dom.content(portInfo, _('Error loading AT configuration: %s').format(e.message));
		});

		return container;
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
