'use strict';
'require view';
'require form';
'require qmodem.form-sections as sectionForm';
'require uci';
'require rpc';
'require ui';
'require qmodem.qmodem as qmodem';
'require qmodem.network_service as networkService';
'require dom';
'require poll';

// Load CSS
document.head.appendChild(E('link', {
	'rel': 'stylesheet',
	'type': 'text/css',
	// versioned like the view scripts, so a package upgrade never serves stale CSS
	'href': L.resource('qmodem/qmodem-next.css') + (L.env.resource_version ? '?v=' + L.env.resource_version : '')
}));

return view.extend({
	isModemDisabled: function(section_or_id) {
		if (section_or_id && typeof section_or_id === 'object') {
			if (section_or_id.state === 'disabled')
				return true;
			section_or_id = section_or_id['.name'];
		}
		return section_or_id ? uci.get('qmodem', section_or_id, 'state') === 'disabled' : false;
	},

	load: function() {
		return Promise.all([
			uci.load('qmodem'),
			networkService.status().catch(function() {return null;})
		]).then(L.bind(function(results) {
			this.rcStatusData = results[1];
			
			// Load connection status for available modem devices
			var sections = uci.sections('qmodem', 'modem-device');
			var statusPromises = sections.filter(L.bind(function(section) {
				return !this.isModemDisabled(section);
			}, this)).map(function(section) {
				return qmodem.getConnectStatus(section['.name'])
					.then(function(status) {
						return { section_id: section['.name'], status: status };
					})
					.catch(function(err) {
						return { section_id: section['.name'], status: null };
					});
			});
			
			return Promise.all(statusPromises).then(L.bind(function(statuses) {
				this.connectionStatusData = {};
				statuses.forEach(L.bind(function(item) {
					this.connectionStatusData[item.section_id] = item.status;
				}, this));
				return results;
			}, this));
		}, this));
	},

	render: function() {
		var m, s, o;

		m = new form.Map('qmodem');

		// Global Dial Configuration
		s = m.section(sectionForm.NamedSection, 'main', 'main', _('Global Configuration'));

		var autostartStatus = s.option(form.DummyValue, '_rc_control', _('Boot autostart'));
		autostartStatus.rawhtml = true;
		autostartStatus.cfgvalue = L.bind(function() {
			return E('div', {id:'rc-control-container'}, this.renderRcControls(this.rcStatusData, true));
		}, this);

		o = s.option(form.Flag, 'enable_dial', _('Automatic dialing'));
		o.default = '1';
		o.rmempty = false;

		var serviceStatus = s.option(form.DummyValue, '_rc_status', _('Dialing service'));
		serviceStatus.rawhtml = true;
		serviceStatus.cfgvalue = L.bind(function() {
			return E('div', {id:'rc-status-container'}, this.renderRcControls(this.rcStatusData, false));
		}, this);

	// Dial Configuration Section (Per-Modem)
	s = m.section(sectionForm.GridSection, 'modem-device', _('Dial Configuration'));
	s.cfgsections = function() { return qmodem.getModemDevices(true).map(function(device) { return device['.name']; }); };
	s.anonymous = false;
	s.addremove = false;
	s.modaltitle = L.bind(function(section_id) {
		var name = uci.get('qmodem', section_id, 'name');
		var alias = uci.get('qmodem', section_id, 'alias');
		return _('Dial Configuration') + ': ' + qmodem.formatModemName(name, alias, section_id);
	}, this);

	// Connection Status Indicator
	o = s.option(form.DummyValue, '_status_indicator', _('Status'));
	o.rawhtml = true;
	o.editable = true;
	o.width = '60px';
	o.cfgvalue = L.bind(function(section_id) {
		var color = '#999'; // Gray (default/loading/disabled)
		var title = _('Loading...');
		
		if (this.isModemDisabled(section_id)) {
			title = _('Disabled');
		} else if (this.connectionStatusData && this.connectionStatusData[section_id]) {
			var result = this.connectionStatusData[section_id];
			if (result && result.connection_status !== undefined) {
				var status = result.connection_status.toString().toLowerCase();
				if (status === 'yes' || status === 'connected' || status === '1' || status === 'true' || status === true) {
					color = '#00FF00'; // Green (connected)
					title = _('Connected');
				} else if (status === 'no' || status === 'disconnected' || status === '0' || status === 'false' || status === false) {
					color = '#FF0000'; // Red (disconnected)
					title = _('Disconnected');
				} else {
					color = '#FFA500'; // Yellow (unknown)
					title = _('Unknown');
				}
			}
		}
		
		return E('div', {
			'id': 'status-indicator-' + section_id,
			'class': 'qmodem-connection-status'
		}, [
			E('span', {
				'style': 'display: inline-block; width: 12px; height: 12px; vertical-align: middle; border-radius: 50%; background-color: ' + color + ';',
				'title': title
			})
		]);
	}, this);

	o = s.option(form.Flag, 'enable_dial', _('Enable Dial'));
		o.default = '0';
		o.rmempty = false;
		o.editable = true;

		o = s.option(form.DummyValue, 'name', _('Modem Model'));
		o.cfgvalue = function(section_id) {
			var name = uci.get('qmodem', section_id, 'name') || '';
			return name.toUpperCase();
		};

		o = s.option(form.DummyValue, 'alias', _('Modem Alias'));
		o.cfgvalue = function(section_id) {
			return uci.get('qmodem', section_id, 'alias') || '-';
		};

	o = s.option(form.DummyValue, 'state', _('Device State'));
	o.cfgvalue = function(section_id) {
		var state = uci.get('qmodem', section_id, 'state');
		switch (state) {
		case 'enabled': return _('Enabled');
		case 'disabled': return _('Disabled');
		}
		return state ? _(state.toUpperCase()) : _('Unknown');
	};

	// Dial Log View Button
	o = s.option(form.DummyValue, '_dial_log', _('Dial Log'));
	o.rawhtml = true;
	o.modalonly = false;
	o.editable = true;
	o.cfgvalue = L.bind(function(section_id) {
		var enable_dial = uci.get('qmodem', section_id, 'enable_dial');
		if (enable_dial === '0') {
			return E('span', {}, '-');
		}
		
		return E('button', {
			'class': 'cbi-button cbi-button-action',
			'click': ui.createHandlerFn(this, function(section_id) {
				this.showDialLogDialog(section_id);
			}, section_id)
		}, _('View Log'));
	}, this);

	// Dial Control Buttons
	o = s.option(form.DummyValue, '_dial_controls', _('Dial Control'));
		o.rawhtml = true;
		o.modalonly = false;
		o.editable = true;
		o.cfgvalue = function(section_id) {
			if (uci.get('qmodem', section_id, 'state') === 'disabled') return E('span', {}, _('模组不可用'));
			var enable_dial = uci.get('qmodem', section_id, 'enable_dial');
			if (enable_dial === '0') {
				return E('div', {}, _('Dial disabled for this modem'));
			}
			
			return E('div', { 
				'class': 'cbi-value-field', 
				'style': 'display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 8px;',
				'id': 'dial-controls-' + section_id,
				'data-section': section_id
			}, [
				E('span', {}, _('Loading...'))
			]);
		};

	// ============ Modal Configuration Options ============
	
	// General Settings
	o = s.option(form.Value, 'alias', _('Modem Alias'));
	o.rmempty = true;
	o.modalonly = true;

	o = s.option(form.DynamicList, 'dns_list', _('DNS'));
	o.placeholder = _('If the DNS server is not set, it will use the DNS server leased by the operator.');
	o.rmempty = true;
	o.modalonly = true;

	o = s.option(form.Flag, 'use_ubus', _('Use Ubus'));
	o.default = '1';
	o.rmempty = false;
	o.modalonly = true;

	// Advanced Settings
	o = s.option(form.Flag, 'force_set_apn', _('Force Set APN'));
	o.description = _('If enabled, the APN will be set even if it matches the current configuration.(only works with tom modified version of quectel-cm)');
	o.default = '0';
	o.rmempty = false;
	o.modalonly = true;

	o = s.option(form.Flag, 'en_bridge', _('Bridge Mode'));
	o.description = _('Caution: Only avalible for quectel sdx 5G Modem.');
	o.default = '0';
	o.rmempty = false;
	o.modalonly = true;

	o = s.option(form.Value, 'bridge_port', _('Bridge Port'));
	o.description = _('Device-level bridge port for passthrough. If set, it overrides the slot default bridge port.');
	o.rmempty = true;
	o.modalonly = true;
	if (this.networkInterfaces && this.networkInterfaces.length > 0) {
		this.networkInterfaces.forEach(function(iface) {
			o.value(iface.id, iface.label);
		});
	}

	o = s.option(form.Flag, 'do_not_add_dns', _('Do Not modify resolv.conf'));
	o.description = _('quectel-CM will append the DNS server to the resolv.conf file by default.if you do not want to modify the resolv.conf file, please check this option.');
	o.default = '0';
	o.rmempty = false;
	o.modalonly = true;

	o = s.option(form.Flag, 'donot_nat', _('Do Not NAT(Only for Quectel Modem)'));
	o.description = _('If enabled, will turn off NAT function on quectel modem.');
	o.default = '0';
	o.rmempty = false;
	o.modalonly = true;

	o = s.option(form.Flag, 'ra_master', _('RA Master'));
	o.description = _('Caution: Enabling this option will make it the IPV6 RA Master, and only one interface can be configured as such.');
	o.default = '0';
	o.rmempty = false;
	o.modalonly = true;

	o = s.option(form.Flag, 'extend_prefix', _('Extend Prefix'));
	o.description = _('Once checking, the prefix will be apply to lan zone');
	o.default = '0';
	o.rmempty = false;
	o.modalonly = true;

	o = s.option(form.Flag, 'ipv6_sourcefilter', _('IPv6 source routing'));
	o.description = _('Automatically handle multiple uplink interfaces using source-based policy routing.');
	o.default = '1';
	o.rmempty = false;
	o.modalonly = true;

	o = s.option(form.Value, 'pdp_index', _('PDP Context Index'));
	o.rmempty = true;
	o.modalonly = true;

	o = s.option(form.ListValue, 'pdp_type', _('PDP Type'));
	o.value('ip', _('IPv4'));
	o.value('ipv6', _('IPv6'));
	o.value('ipv4v6', _('IPv4/IPv6'));
	o.value('ethernet', _('Ethernet'));
	o.default = 'ipv4v6';
	o.rmempty = false;
	o.modalonly = true;

	o = s.option(form.Value, 'apn', _('APN'));
	o.placeholder = _('Auto Choose');
	o.rmempty = true;
	o.modalonly = true;
	o.value('', _('Auto Choose'));
	o.value('cmnet', _('China Mobile (CN)'));
	o.value('3gnet', _('China Unicom (CN)'));
	o.value('ctnet', _('China Telecom (CN)'));
	o.value('cbnet', _('China Broadcast (CN)'));
	o.value('5gscuiot', _('Skytone (CN)'));
	// Switzerland (CH)
	o.value('gprs.swisscom.ch', _('Swisscom (CH)'));
	o.value('internet', 'Salt (CH), Sunrise (CH), O2 (DE), 1&1 (DE)');
	// Germany (DE)
	o.value('web.vodafone.de', _('Vodafone (DE)'));
	o.value('internet.telekom', _('Telekom (DE)'));
	o.value('internet.eplus.de', _('E-Plus (DE)'));
	// Austria (AT)
	o.value('A1.net', _('A1 (AT)'));
	o.value('drei.at', _('Drei (AT)'));
	o.value('internet.t-mobile.at', _('Magenta (AT)'));
	// Philippines (PH)
	o.value('http.globe.com.ph', _('Globe Prepaid (PH)'));
	o.value('internet.globe.com.ph', _('Globe Postpaid (PH)'));
	o.value('internet', _('Smart Communications (PH)'));
	o.value('internet.dito.ph', _('Dito Telecomunity (PH)'));
	// Malaysia (MY)
	o.value('celcom3g', _('Celcom (MY)'));
	o.value('diginet', _('DiGi (MY)'));
	o.value('unet', _('Maxis | Hotlink (MY)'));
	o.value('hos', _('Maxis UT (MY)'));
	o.value('yes4g', _('YES (MY)'));
	o.value('my3g', _('UMobile (MY)'));
	o.value('unifi', _('Unifi (MY)'));
	// Russia (RU)
	o.value('internet.beeline.ru', _('Beeline (RU)'));
	o.value('internet.mts.ru', _('MTS (RU)'));
	o.value('internet', _('Megafon (RU)'));
	o.value('internet.tele2.ru', _('Tele2 (RU)'));
	o.value('internet.yota', _('Yota (RU)'));
	o.value('m.tinkoff', _('T-mobile (RU)'));
	o.value('internet.rtk.ru', _('Rostelecom (RU)'));
	o.value('internet.sberbank-tele.com', _('Sber Mobile (RU)'));

	o = s.option(form.ListValue, 'auth', _('Authentication Type'));
	o.value('none', _('NONE'));
	o.value('MsChapV2', _('MsChapV2'));
	o.value('pap', 'PAP');
	o.value('chap', 'CHAP');
	o.default = 'none';
	o.rmempty = false;
	o.modalonly = true;

	o = s.option(form.Value, 'username', _('PAP/CHAP Username'));
	o.rmempty = true;
	o.modalonly = true;
	o.depends('auth', 'both');
	o.depends('auth', 'pap');
	o.depends('auth', 'chap');
	o.depends('auth', 'MsChapV2');

	o = s.option(form.Value, 'password', _('PAP/CHAP Password'));
	o.password = true;
	o.rmempty = true;
	o.modalonly = true;
	o.depends('auth', 'both');
	o.depends('auth', 'pap');
	o.depends('auth', 'chap');
	o.depends('auth', 'MsChapV2');

	o = s.option(form.Value, 'pincode', _('PIN Code'));
	o.description = _('If the PIN code is not set, leave it blank.');
	o.rmempty = true;
	o.modalonly = true;

	// Slot 2 Configuration
	o = s.option(form.Value, 'apn2', _('APN') + ' 2');
	o.description = _('If slot 2 config is not set,will use slot 1 config.');
	o.placeholder = _('Auto Choose');
	o.rmempty = true;
	o.modalonly = true;
	o.value('', _('Auto Choose'));
	o.value('cmnet', _('China Mobile (CN)'));
	o.value('3gnet', _('China Unicom (CN)'));
	o.value('ctnet', _('China Telecom (CN)'));
	o.value('cbnet', _('China Broadcast (CN)'));
	o.value('5gscuiot', _('Skytone (CN)'));
	// Switzerland (CH)
	o.value('gprs.swisscom.ch', _('Swisscom (CH)'));
	o.value('internet', 'Salt (CH), Sunrise (CH), O2 (DE), 1&1 (DE)');
	// Germany (DE)
	o.value('web.vodafone.de', _('Vodafone (DE)'));
	o.value('internet.telekom', _('Telekom (DE)'));
	o.value('internet.eplus.de', _('E-Plus (DE)'));
	// Austria (AT)
	o.value('A1.net', _('A1 (AT)'));
	o.value('drei.at', _('Drei (AT)'));
	o.value('internet.t-mobile.at', _('Magenta (AT)'));
	// Philippines (PH)
	o.value('http.globe.com.ph', _('Globe Prepaid (PH)'));
	o.value('internet.globe.com.ph', _('Globe Postpaid (PH)'));
	o.value('internet', _('Smart Communications (PH)'));
	o.value('internet.dito.ph', _('Dito Telecomunity (PH)'));
	// Malaysia (MY)
	o.value('celcom3g', _('Celcom (MY)'));
	o.value('diginet', _('DiGi (MY)'));
	o.value('unet', _('Maxis | Hotlink (MY)'));
	o.value('hos', _('Maxis UT (MY)'));
	o.value('yes4g', _('YES (MY)'));
	o.value('my3g', _('UMobile (MY)'));
	o.value('unifi', _('Unifi (MY)'));
	// Russia (RU)
	o.value('internet.beeline.ru', _('Beeline (RU)'));
	o.value('internet.mts.ru', _('MTS (RU)'));
	o.value('internet', _('Megafon (RU)'));
	o.value('internet.tele2.ru', _('Tele2 (RU)'));
	o.value('internet.yota', _('Yota (RU)'));
	o.value('m.tinkoff', _('T-mobile (RU)'));
	o.value('internet.rtk.ru', _('Rostelecom (RU)'));
	o.value('internet.sberbank-tele.com', _('Sber Mobile (RU)'));

	o = s.option(form.Value, 'metric', _('Metric'));
	o.description = _('The metric value is used to determine the priority of the route. The smaller the value, the higher the priority. Cannot duplicate.');
	o.default = '10';
	o.rmempty = true;
	o.modalonly = true;

	// Pre Dial Delay
	o = s.option(form.Value, 'pre_dial_delay', _('Pre Dial Delay') + ' ' + _('(beta)'));
	o.description = _('Delay of executing AT command before dialing, in seconds.') + _('(still in beta)');
	o.placeholder = _('Enter delay in seconds');
	o.default = '0';
	o.datatype = 'uinteger';
	o.rmempty = true;
	o.modalonly = true;

	// Post Init Delay
	o = s.option(form.Value, 'post_init_delay', _('Post Init Delay') + ' ' + _('(beta)'));
	o.description = _('Delay of executing AT command after modem initialization, in seconds.') + _('(still in beta)');
	o.placeholder = _('Enter delay in seconds');
	o.default = '0';
	o.datatype = 'uinteger';
	o.rmempty = true;
	o.modalonly = true;

	// Post Init AT Commands
	o = s.option(form.DynamicList, 'post_init_at_cmds', _('Post Init AT Commands') + ' ' + _('(beta)'));
	o.description = _('AT commands to execute after modem initialization.') + _('(still in beta)');
	o.placeholder = _('Enter AT commands');
	o.rmempty = true;
	o.modalonly = true;

	// Pre Dial AT Commands
	o = s.option(form.DynamicList, 'pre_dial_at_cmds', _('Pre Dial AT Commands') + ' ' + _('(beta)'));
	o.description = _('AT commands to execute before dialing.') + _('(still in beta)');
	o.placeholder = _('Enter AT commands');
	o.rmempty = true;
	o.modalonly = true;

	return m.render().then(L.bind(function(rendered) {
			// Update dial controls for all modems
			this.updateAllDialControls();
			// Update connection status indicators
			this.updateAllStatusIndicators();
			// Start polling for dial status
			this.startDialStatusPolling();
			// Start polling for connection status
			this.startStatusIndicatorPolling();
			// Start polling for RC status
			this.startRcStatusPolling();
			return rendered;
		}, this));
	},

	updateDialControls: function(section_id, isRunning) {
		var container = document.getElementById('dial-controls-' + section_id);
		if (!container) return;

		// Clear existing content
		while (container.firstChild) {
			container.removeChild(container.firstChild);
		}

		var buttons = [];
		
		if (isRunning) {
			// Show Hang and ReDial buttons when service is running
			buttons.push(
				E('button', {
					'class': 'cbi-button cbi-button-reset',
					'click': ui.createHandlerFn(this, function(section_id) {
						return qmodem.modemHang(section_id).then(L.bind(function(result) {
							if (result && result.result && result.result.status === '1') {
								ui.addNotification(null, E('p', _('Hang command sent successfully')));
								// Update status after hang
								setTimeout(L.bind(function() {
									this.updateDialControlsForSection(section_id);
								}, this), 1000);
							} else {
								ui.addNotification(null, E('p', _('Failed to send hang command')), 'error');
							}
						}, this)).catch(function(err) {
							ui.addNotification(null, E('p', _('Error: ') + err.message), 'error');
						});
					}, section_id)
				}, _('Hang')),
				E('button', {
					'class': 'cbi-button cbi-button-apply',
					'click': ui.createHandlerFn(this, function(section_id) {
						return qmodem.modemRedial(section_id).then(function(result) {
							if (result && result.result && result.result.status === '1') {
								ui.addNotification(null, E('p', _('Redial command sent successfully')));
							} else {
								ui.addNotification(null, E('p', _('Failed to send redial command')), 'error');
							}
						}).catch(function(err) {
							ui.addNotification(null, E('p', _('Error: ') + err.message), 'error');
						});
					}, section_id)
				}, _('ReDial'))
			);
		} else {
			// Show Dial button when service is not running
			buttons.push(
				E('button', {
					'class': 'cbi-button cbi-button-action',
					'click': ui.createHandlerFn(this, function(section_id) {
						return qmodem.modemDial(section_id).then(L.bind(function(result) {
							if (result && result.result && result.result.status === '1') {
								ui.addNotification(null, E('p', _('Dial command sent successfully')));
								// Update status after dial
								setTimeout(L.bind(function() {
									this.updateDialControlsForSection(section_id);
								}, this), 1000);
							} else {
								ui.addNotification(null, E('p', _('Failed to send dial command')), 'error');
							}
						}, this)).catch(function(err) {
							ui.addNotification(null, E('p', _('Error: ') + err.message), 'error');
						});
					}, section_id)
				}, _('Dial'))
			);
		}

		buttons.forEach(function(btn) {
			container.appendChild(btn);
		});
	},

	updateDialControlsForSection: function(section_id) {
		if (this.isModemDisabled(section_id))
			return Promise.resolve();

		return qmodem.getDialStatus(section_id).then(L.bind(function(result) {
			if (result && result.running !== undefined) {
				var isRunning = (result.running === 'true' || result.running === true);
				this.updateDialControls(section_id, isRunning);
			}
		}, this)).catch(function(err) {
			console.error('Failed to get dial status for ' + section_id + ':', err);
		});
	},

	updateAllDialControls: function() {
		var sections = uci.sections('qmodem', 'modem-device');
		sections.forEach(L.bind(function(section) {
			if (this.isModemDisabled(section))
				return;
			var enable_dial = uci.get('qmodem', section['.name'], 'enable_dial');
			if (enable_dial !== '0') {
				this.updateDialControlsForSection(section['.name']);
			}
		}, this));
	},

	startDialStatusPolling: function() {
		poll.add(L.bind(function() {
			this.updateAllDialControls();
		}, this), 5);
	},

	updateStatusIndicator: function(section_id) {
		var container = document.getElementById('status-indicator-' + section_id);
		if (!container) return;

		if (this.isModemDisabled(section_id)) {
			while (container.firstChild) {
				container.removeChild(container.firstChild);
			}
			container.appendChild(
				E('span', {
					'style': 'display: inline-block; width: 12px; height: 12px; vertical-align: middle; border-radius: 50%; background-color: #999;',
					'title': _('Disabled')
				})
			);
			return Promise.resolve();
		}

		return qmodem.getConnectStatus(section_id).then(L.bind(function(result) {
			// Update cached data
			if (!this.connectionStatusData) {
				this.connectionStatusData = {};
			}
			this.connectionStatusData[section_id] = result;
			
			var color = '#FFA500'; // Yellow (default for error/unknown)
			var title = _('Unknown');

			if (result && result.connection_status !== undefined) {
				var status = result.connection_status;
				status = status.toString().toLowerCase();
				if (status === 'yes' || status === 'connected' || status === '1' || status === 'true' || status === true) {
					color = '#00FF00'; // Green (connected)
					title = _('Connected');
				} else if (status === 'no' || status === 'disconnected' || status === '0' || status === 'false' || status === false) {
					color = '#FF0000'; // Red (disconnected)
					title = _('Disconnected');
				}
			}

			// Update the dot color
			while (container.firstChild) {
				container.removeChild(container.firstChild);
			}
			container.appendChild(
				E('span', {
					'style': 'display: inline-block; width: 12px; height: 12px; vertical-align: middle; border-radius: 50%; background-color: ' + color + ';',
					'title': title
				})
			);
		}, this)).catch(function(err) {
			// On error, show yellow dot
			while (container.firstChild) {
				container.removeChild(container.firstChild);
			}
			container.appendChild(
				E('span', {
					'style': 'display: inline-block; width: 12px; height: 12px; vertical-align: middle; border-radius: 50%; background-color: #FFA500;',
					'title': _('Error: ') + err.message
				})
			);
		});
	},

	updateAllStatusIndicators: function() {
		var sections = uci.sections('qmodem', 'modem-device');
		sections.forEach(L.bind(function(section) {
			if (this.isModemDisabled(section))
				return;
			this.updateStatusIndicator(section['.name']);
		}, this));
	},

	startStatusIndicatorPolling: function() {
		poll.add(L.bind(function() {
			this.updateAllStatusIndicators();
		}, this), 5);
	},

	renderRcControls: function(status, boot) {
		if (!status) return E('span', {}, _('Failed to load status'));
		var disabled = !!this.rcActionPending || !L.hasViewPermission();
		if (boot) return E('input', {
			type:'checkbox', id:'rc-autostart-checkbox', 'aria-label':_('Boot autostart'),
			checked:status.enabled || null, disabled:disabled || null,
			change:L.bind(function(event) {return this.performRcAction(event.currentTarget.checked ? 'enable' : 'disable');}, this)
		});
		var running = status.running;
		var state = running == null ? _('Service status unavailable') : running ? _('Service running') : _('Service stopped');
		var actions = running == null ? [] : running ? [['stop', _('Stop service')], ['restart', _('Restart service')]] : [['start', _('Start service')]];
		return E('div', {style:'display:flex;flex-direction:column;align-items:flex-start;gap:8px;'}, [
			E('span', {role:'status',style:'padding-top:calc(var(--spacing, 0px) * 1);'}, state),
			E('div', {style:'display:flex;flex-wrap:wrap;gap:8px;'}, actions.map(L.bind(function(item) {
				return E('button', {type:'button',class:'cbi-button ' + (item[0] === 'stop' ? 'cbi-button-reset' : 'cbi-button-action'),
					id:'rc-' + item[0] + '-button', disabled:disabled || null,
					click:ui.createHandlerFn(this, function() {return this.performRcAction(item[0]);})}, item[1]);
			}, this)))
		]);
	},

	renderRcStatus: function() {
		[['rc-status-container',false],['rc-control-container',true]].forEach(L.bind(function(item) {
			var container = document.getElementById(item[0]);
			if (container) {
				while(container.firstChild) container.removeChild(container.firstChild);
				container.appendChild(this.renderRcControls(this.rcStatusData,item[1]));
			}
		}, this));
	},

	performRcAction: function(action) {
		if (this.rcActionPending || !L.hasViewPermission()) return Promise.resolve();
		this.rcActionPending = true;
		this.rcStatusRevision = (this.rcStatusRevision || 0) + 1;
		this.renderRcStatus();
		return networkService.action(action).then(L.bind(function() {
			return this.updateRcStatus(true);
		}, this)).then(function(status) {
			if (!status) throw new Error(_('Failed to load status'));
			var matched = action === 'enable' ? status.enabled : action === 'disable' ? !status.enabled : action === 'stop' ? status.running === false : status.running === true;
			if (!matched) throw new Error(_('The command completed, but the requested state was not reached. Check the dialing switches and service logs.'));
			var messages = {start:_('Dialing service started'),stop:_('Dialing service stopped'),restart:_('Dialing service restarted'),enable:_('Boot autostart enabled'),disable:_('Boot autostart disabled')};
			ui.addNotification(null,E('p',messages[action]));
		}).catch(L.bind(function(error) {
			ui.addNotification(null,E('p',_('Service operation failed: ') + error.message),'error');
			return this.updateRcStatus(true).catch(function() {});
		}, this)).finally(L.bind(function() {
			this.rcActionPending = false;
			this.renderRcStatus();
		}, this));
	},

	startRcStatusPolling: function() {
		poll.add(L.bind(function() {return this.updateRcStatus().catch(function() {});}, this), 10);
	},

	updateRcStatus: function(force) {
		if (this.rcActionPending && !force) return Promise.resolve();
		if (!document.getElementById('rc-status-container') || !document.getElementById('rc-control-container')) return Promise.resolve();
		var revision = this.rcStatusRevision = (this.rcStatusRevision || 0) + 1;
		return networkService.status().then(L.bind(function(status) {
			if (revision !== this.rcStatusRevision) return null;
			this.rcStatusData = status;
			this.renderRcStatus();
			return status;
		}, this)).catch(L.bind(function(error) {
			if (revision === this.rcStatusRevision) {this.rcStatusData=null;this.renderRcStatus();}
			throw error;
		}, this));
	},

	showDialLogDialog: function(section_id) {
		var self = this;
		var name = uci.get('qmodem', section_id, 'name');
		var alias = uci.get('qmodem', section_id, 'alias');
		var title = qmodem.formatModemName(name, alias, section_id) + ' - ' + _('Dial Log');
		
		var logContent = E('div', { 'style': 'min-height: 300px;' }, [
			E('div', { 'style': 'text-align: center; padding: 20px;' }, [
				E('span', { 'class': 'spinning' }, _('Loading...'))
			])
		]);

		var dialog = ui.showModal(title, [
			E('style', {}, '\
				.dial-log-content { \
					padding: 10px; \
					border-radius: 3px; \
					max-height: 400px; \
					width: 100%; \
					overflow-y: auto; \
					font-family: monospace; \
					font-size: 12px; \
					white-space: pre-wrap; \
					word-wrap: break-word; \
				} \
				.dial-log-empty { \
					text-align: center; \
					padding: 40px; \
				}'),
			logContent,
			E('div', { 'class': 'right' }, [
				E('button', {
					'class': 'cbi-button cbi-button-action',
					'click': L.bind(function() {
						this.downloadDialLog(section_id);
					}, this)
				}, _('Download')),
				' ',
				E('button', {
					'class': 'cbi-button cbi-button-reset',
					'click': L.bind(function() {
						this.clearDialLogDialog(section_id, logContent);
					}, this)
				}, _('Clear')),
				' ',
				E('button', {
					'class': 'cbi-button cbi-button-neutral',
					'click': ui.hideModal
				}, _('Close'))
			])
		], 'cbi-modal', 'qmodem-dial-log-modal');

		// Scale the populated dialog to 160% width and 130% height.
		var initialLoad = this.loadDialLog(section_id, logContent).then(function() {
			var textarea = logContent.querySelector('.dial-log-content');
			if (!textarea)
				return;
			var bounds = dialog.getBoundingClientRect();
			var logBounds = textarea.getBoundingClientRect();
			var width = Math.min(bounds.width * 1.6, document.documentElement.clientWidth - 32);
			var height = Math.min(logBounds.height + bounds.height * 0.3,
				Math.max(120, document.documentElement.clientHeight - 32 - (bounds.height - logBounds.height)));
			// These rules disappear with this dialog, without resizing other modals.
			dialog.appendChild(E('style', {},
				'.modal.qmodem-dial-log-modal { box-sizing: border-box; width: ' + width + 'px !important; max-width: calc(100vw - 2rem) !important; }' +
				'.qmodem-dial-log-modal .dial-log-content { box-sizing: border-box; height: ' + height + 'px; max-height: none; }'));
			textarea.scrollTop = textarea.scrollHeight;
		});

		// Return the request promise so LuCI never overlaps refresh requests.
		var refresh = function() {
			if (!logContent.isConnected || !logContent.getClientRects().length) {
				poll.remove(refresh);
				return;
			}
			return self.loadDialLog(section_id, logContent);
		};
		initialLoad.then(function() {
			if (logContent.isConnected && logContent.getClientRects().length)
				poll.add(refresh, 2);
		});
	},

	loadDialLog: function(section_id, container) {
		return qmodem.getDialLog(section_id).then(function(result) {
			if (!result || typeof result.log !== 'string')
				throw new Error(_('Failed to load log'));

			var textarea = container.querySelector('.dial-log-content');
			if (textarea) {
				var follow = textarea.scrollHeight - textarea.clientHeight - textarea.scrollTop <= 16;
				var scrollTop = textarea.scrollTop;
				if (textarea.value !== result.log) {
					textarea.value = result.log;
					textarea.scrollTop = follow ? textarea.scrollHeight : scrollTop;
				}
				return;
			}
			while (container.firstChild) {
				container.removeChild(container.firstChild);
			}

			if (result && result.log) {
				if (result.log.trim() === '') {
					container.appendChild(
						E('div', { 'class': 'dial-log-empty' }, _('No log available'))
					);
				} else {
					container.appendChild(
							E('textarea', { 'class': 'dial-log-content','readonly':'readonly','rows':'20' }, result.log)
					);
					textarea = container.querySelector('.dial-log-content');
					textarea.scrollTop = textarea.scrollHeight;
				}
			} else {
				container.appendChild(
					E('div', { 'class': 'dial-log-empty' }, _('暂无拨号日志'))
				);
			}
		}).catch(function(err) {
			// A transient RPC failure must not erase the log being read.
			if (container.querySelector('.dial-log-content'))
				return;
			while (container.firstChild) {
				container.removeChild(container.firstChild);
			}
			container.appendChild(
				E('div', { 'class': 'dial-log-empty' }, _('Error: ') + err.message)
			);
		});
	},

	downloadDialLog: function(section_id) {
		return qmodem.getDialLog(section_id).then(function(result) {
			if (result && result.log) {
				var name = uci.get('qmodem', section_id, 'name') || section_id;
				var alias = qmodem.realAlias(uci.get('qmodem', section_id, 'alias'));
				var filename = 'dial_log_' + (alias || name) + '_' + 
					new Date().toISOString().replace(/[:.]/g, '-').slice(0, -5) + '.txt';
				
				var blob = new Blob([result.log], { type: 'text/plain' });
				var url = window.URL.createObjectURL(blob);
				var a = document.createElement('a');
				a.href = url;
				a.download = filename;
				document.body.appendChild(a);
				a.click();
				window.URL.revokeObjectURL(url);
				document.body.removeChild(a);
				
				ui.addNotification(null, E('p', _('Log downloaded successfully')));
			} else {
				ui.addNotification(null, E('p', _('No log content to download')), 'warning');
			}
		}).catch(function(err) {
			ui.addNotification(null, E('p', _('Failed to download log: ') + err.message), 'error');
		});
	},

	clearDialLogDialog: function(section_id, container) {
		ui.showModal(_('Clear Dial Log'), [
			E('p', {}, _('Are you sure you want to clear the dial log?')),
			E('div', { 'class': 'right' }, [
				E('button', {
					'class': 'cbi-button cbi-button-neutral',
					'click': ui.hideModal
				}, _('Cancel')),
				' ',
				E('button', {
					'class': 'cbi-button cbi-button-negative',
					'click': L.bind(function() {
						qmodem.clearDialLog(section_id).then(L.bind(function(result) {
							if (result && result.result && result.result.status === '1') {
								ui.addNotification(null, E('p', _('Log cleared successfully')));
								ui.hideModal();
								// Reload the main dialog
								setTimeout(L.bind(function() {
									this.showDialLogDialog(section_id);
								}, this), 300);
							} else {
								ui.addNotification(null, E('p', _('Failed to clear log')), 'error');
								ui.hideModal();
							}
						}, this)).catch(function(err) {
							ui.addNotification(null, E('p', _('Error: ') + err.message), 'error');
							ui.hideModal();
						});
					}, this)
				}, _('Confirm'))
			])
		]);
	}
});
