'use strict';
'require qmodem.tips as tips';
'require view';
'require qmodem.signal-desk as signalDesk';
'require poll';
'require ui';
'require dom';
'require qmodem.sms as smsService';
'require qmodem.sms-health as smsHealth';
'require qmodem.sms-counter as smsCounter';
'require qmodem.sms-address as smsAddress';
'require qmodem.qmodem as qmodem';

// Load CSS
document.head.appendChild(E('link', {
	'rel': 'stylesheet',
	'type': 'text/css',
	// versioned like the view scripts, so a package upgrade never serves stale CSS
	'href': L.resource('qmodem/qmodem-next.css') + (L.env.resource_version ? '?v=' + L.env.resource_version : '')
}));

return qmodem.withSmsTabs(view.extend({
	// Timezone offset setting utilities
	getUtcOffsetSetting: function(type) {
		// type: 'received' or 'sent'
		var key = 'qmodem_sms_utc_offset_' + type;
		var setting = localStorage.getItem(key);
		return setting === 'true';
	},

	setUtcOffsetSetting: function(type, enabled) {
		// type: 'received' or 'sent'
		var key = 'qmodem_sms_utc_offset_' + type;
		localStorage.setItem(key, enabled ? 'true' : 'false');
	},

	adjustTimestampForUtcOffset: function(timestamp, type, isUtc) {
		// If UTC offset is enabled for this message type, adjust the timestamp
		// PDU time is in local time (UTC+8), but parsed as UTC+0
		// So we need to subtract 8 hours to get the correct UTC time
		if (!isUtc && this.getUtcOffsetSetting(type)) {
			// Subtract 8 hours (28800 seconds)
			return timestamp - 28800;
		}
		return timestamp;
	},

	load: function() {
		return smsService.getModems();
	},

	render: function(modems) {
		var self = this;
		var container = signalDesk.mount(E('div', { 'class': 'cbi-map' }),
			_('SMS Messages'), _('Read and manage messages on the selected modem.'), 'sms');
		var checkboxLine = tips.checkboxLine, helpField = tips.helpField;


		// Filter enabled modems
		modems = modems.filter(function(m) { return m.enabled; });

		if (modems.length === 0) {
			container.appendChild(E('div', { 'class': 'alert-message warning' }, 
				_('No modems configured or all modems are disabled.')));
			return container;
		}

		// Modem selector
		var selectorSection = E('fieldset', { 'class': 'cbi-section' });
		var selectorTable = E('table', { 'class': 'table' });
		var selectorBody = E('tbody', {});
		var selectorRow = E('tr', { 'class': 'tr' });
		var labelCell = E('td', { 'class': 'td', 'width': '33%' }, _('Modem Name'));
		var selectCell = E('td', { 'class': 'td' });
		
		var select = E('select', {
			'class': 'cbi-input-select',
			'id': 'sms_modem_selector'
		});
		
		modems.forEach(function(modem) {
			select.appendChild(E('option', { 'value': modem.id }, modem.name));
		});
		
		selectCell.appendChild(select);
		selectorRow.appendChild(labelCell);
		selectorRow.appendChild(selectCell);
		selectorBody.appendChild(selectorRow);
		var simNumber = E('td', { 'class': 'td' }, _('未获取'));
		selectorBody.appendChild(E('tr', { 'class': 'tr' }, [
			E('td', { 'class': 'td', 'width': '33%' }, _('当前SIM卡号码')), simNumber
		]));
		var numberRequest = 0, numberModem = '';
		function updateSimNumber() {
			var id = select.value, request = ++numberRequest;
			if (numberModem !== id) simNumber.textContent = _('未获取');
			numberModem = id;
			return qmodem.getSimInfo(id).then(function(result) {
				if (request !== numberRequest || select.value !== id) return;
				var entry = ((result || {}).modem_info || []).find(function(item) { return item.key === 'SIM Number'; });
				simNumber.textContent = entry && String(entry.value || '').trim() || _('未获取');
			}).catch(function() {
				if (request === numberRequest && select.value === id) simNumber.textContent = _('未获取');
			});
		}
		updateSimNumber();

		var settingsBody = E('tbody', {});
		var settingsSection = E('fieldset', { 'class': 'cbi-section' },
			E('table', { 'class': 'table' }, settingsBody));

		// Timezone offset setting for received messages
		var timezoneReceivedRow = E('tr', { 'class': 'tr' });
		var timezoneReceivedLabel = E('td', { 'class': 'td', 'width': '33%' }, 
			_('Parse received SMS time as UTC+0'));
		var timezoneReceivedCell = E('td', { 'class': 'td' });
		
		var timezoneReceivedCheckbox = E('input', {
			'type': 'checkbox',
			'id': 'sms_utc_offset_received_checkbox'
		});
		if (self.getUtcOffsetSetting('received')) {
			timezoneReceivedCheckbox.checked = true;
		}
		
		timezoneReceivedCell.appendChild(checkboxLine(timezoneReceivedCheckbox, _('Adjust received messages for local timezone (UTC+8)')));
		timezoneReceivedRow.appendChild(timezoneReceivedLabel);
		timezoneReceivedRow.appendChild(timezoneReceivedCell);
		settingsBody.appendChild(timezoneReceivedRow);

		// Timezone offset setting for sent messages
		var timezoneSentRow = E('tr', { 'class': 'tr' });
		var timezoneSentLabel = E('td', { 'class': 'td', 'width': '33%' }, 
			_('Parse sent SMS time as UTC+0'));
		var timezoneSentCell = E('td', { 'class': 'td' });
		
		var timezoneSentCheckbox = E('input', {
			'type': 'checkbox',
			'id': 'sms_utc_offset_sent_checkbox'
		});
		if (self.getUtcOffsetSetting('sent')) {
			timezoneSentCheckbox.checked = true;
		}
		
		timezoneSentCell.appendChild(helpField(
			checkboxLine(timezoneSentCheckbox, _('Adjust sent messages for local timezone (UTC+8)')),
			_('Enable if SMS timestamps appear 8 hours ahead (e.g., UTC+8 local time parsed as UTC+0)')
		));
		timezoneSentRow.appendChild(timezoneSentLabel);
		timezoneSentRow.appendChild(timezoneSentCell);
		settingsBody.appendChild(timezoneSentRow);

	var smsCountrySelect = E('select', { 'class': 'cbi-input-select', 'id': 'sms_default_country' }, [
		E('option', { 'value': '' }, _('Automatic (SIM home country)'))
	]);
	var countryNames = typeof Intl !== 'undefined' && Intl.DisplayNames ?
		new Intl.DisplayNames([document.documentElement.lang || 'en'], { type: 'region' }) : null;
	smsService.getCountries().forEach(function(country) {
		smsCountrySelect.appendChild(E('option', { 'value': country },
			(countryNames ? countryNames.of(country) : country) + ' (+' + smsService.getCountryCallingCode(country) + ')'));
	});
	settingsBody.appendChild(E('tr', { 'class': 'tr' }, [
		E('td', { 'class': 'td', 'width': '33%' }, _('Default country for SMS numbers')),
		E('td', { 'class': 'td' }, helpField(smsCountrySelect, _('Used for local phone numbers. For other countries, enter +country code.')))
	]));

	var smsModeRow = E('tr', { 'class': 'tr' });
	var smsModeLabel = E('td', { 'class': 'td', 'width': '33%' }, _('SMS Mode'));
	var smsModeCell = E('td', { 'class': 'td' });
	var smsModeSelect = E('select', { 'class': 'cbi-input-select', 'id': 'sms_mode_select' }, [
		E('option', { 'value': 'direct' }, _('Direct modem access')),
		E('option', { 'value': 'database_poll' }, _('Database with polling')),
		E('option', { 'value': 'database_urc' }, _('Database with URC'))
	]);
	smsModeCell.appendChild(smsModeSelect);
	smsModeRow.appendChild(smsModeLabel);
	smsModeRow.appendChild(smsModeCell);
	settingsBody.appendChild(smsModeRow);

	var pollIntervalRow = E('tr', { 'class': 'tr' });
	var pollIntervalLabel = E('td', { 'class': 'td', 'width': '33%' }, _('Poll Interval (seconds)'));
	var pollIntervalCell = E('td', { 'class': 'td' });
	var pollIntervalInput = E('input', {
		'type': 'number', 'class': 'cbi-input-text', 'min': '60', 'max': '3600',
		'id': 'sms_poll_interval_input'
	});
	pollIntervalCell.appendChild(pollIntervalInput);
	pollIntervalRow.appendChild(pollIntervalLabel);
	pollIntervalRow.appendChild(pollIntervalCell);
	settingsBody.appendChild(pollIntervalRow);

	// SMS auto delete from SIM setting
	var smsAutoDeleteRow = E('tr', { 'class': 'tr' });
	var smsAutoDeleteLabel = E('td', { 'class': 'td', 'width': '33%' }, 
		_('Auto Delete from SIM'));
	var smsAutoDeleteCell = E('td', { 'class': 'td' });
	
	var smsAutoDeleteCheckbox = E('input', {
		'type': 'checkbox',
		'id': 'sms_auto_delete_checkbox'
	});
	
	smsAutoDeleteCell.appendChild(checkboxLine(smsAutoDeleteCheckbox, _('Automatically delete SMS from SIM card after reading')));
	smsAutoDeleteRow.appendChild(smsAutoDeleteLabel);
	smsAutoDeleteRow.appendChild(smsAutoDeleteCell);
	settingsBody.appendChild(smsAutoDeleteRow);

	selectorTable.appendChild(selectorBody);
	selectorSection.appendChild(selectorTable);
	container.appendChild(selectorSection);

	// SMS Storage Section
	var storageSection = E('fieldset', { 'class': 'cbi-section' });
	var storageLegend = E('legend', {}, _('SMS Storage'));
	storageSection.appendChild(storageLegend);
	
	var storageTable = E('table', { 'class': 'table' });
	var storageBody = E('tbody', {});
	
	// Reading Storage
	var readingRow = E('tr', { 'class': 'tr' });
	var readingLabel = E('td', { 'class': 'td', 'width': '33%' }, _('Reading Storage'));
	var readingCell = E('td', { 'class': 'td' });
	var readingSelect = E('select', {
		'class': 'cbi-input-select',
		'id': 'sms_reading_storage'
	}, [
		E('option', { 'value': 'ME' }, _('Mobile Equipment (ME)')),
		E('option', { 'value': 'SM' }, _('SIM Card (SM)')),
		E('option', { 'value': 'Loading', 'selected': 'selected' }, _('Loading...'))
	]);
	readingCell.appendChild(readingSelect);
	readingRow.appendChild(readingLabel);
	readingRow.appendChild(readingCell);
	storageBody.appendChild(readingRow);
	
	// Writing Storage
	var writingRow = E('tr', { 'class': 'tr' });
	var writingLabel = E('td', { 'class': 'td', 'width': '33%' }, _('Writing Storage'));
	var writingCell = E('td', { 'class': 'td' });
	var writingSelect = E('select', {
		'class': 'cbi-input-select',
		'id': 'sms_writing_storage'
	}, [
		E('option', { 'value': 'ME' }, _('Mobile Equipment (ME)')),
		E('option', { 'value': 'SM' }, _('SIM Card (SM)')),
		E('option', { 'value': 'Loading', 'selected': 'selected' }, _('Loading...'))
	]);
	writingCell.appendChild(writingSelect);
	writingRow.appendChild(writingLabel);
	writingRow.appendChild(writingCell);
	storageBody.appendChild(writingRow);
	
	// ETC Storage
	var etcRow = E('tr', { 'class': 'tr' });
	var etcLabel = E('td', { 'class': 'td', 'width': '33%' }, _('Other Storage'));
	var etcCell = E('td', { 'class': 'td' });
	var etcSelect = E('select', {
		'class': 'cbi-input-select',
		'id': 'sms_etc_storage'
	}, [
		E('option', { 'value': 'ME' }, _('Mobile Equipment (ME)')),
		E('option', { 'value': 'SM' }, _('SIM Card (SM)')),
		E('option', { 'value': 'Loading', 'selected': 'selected' }, _('Loading...'))
	]);
	etcCell.appendChild(etcSelect);
	etcRow.appendChild(etcLabel);
	etcRow.appendChild(etcCell);
	storageBody.appendChild(etcRow);
	
	// Set Storage Button
	var setStorageRow = E('tr', { 'class': 'tr' });
	var setStorageLabel = E('td', { 'class': 'td', 'width': '33%' }, '');
	var setStorageCell = E('td', { 'class': 'td' });
	var setStorageBtn = E('button', {
		'class': 'cbi-button cbi-button-apply',
		'id': 'sms_set_storage_btn',
		'click': function(ev) {
			ev.preventDefault();
			self.setSmsStorage(select.value, readingSelect, writingSelect, etcSelect);
		}
	}, _('Apply Storage Settings'));
	setStorageCell.appendChild(setStorageBtn);
	setStorageRow.appendChild(setStorageLabel);
	setStorageRow.appendChild(setStorageCell);
	storageBody.appendChild(setStorageRow);
	
	storageTable.appendChild(storageBody);
	storageSection.appendChild(storageTable);

	// Group existing controls without replacing them or changing their handlers.
	settingsSection.classList.add('qmodem-settings-card');
	settingsSection.insertBefore(E('div', { 'class': 'qmodem-settings-heading' },
		E('h5', {}, _('时间与号码'))), settingsSection.firstChild);
	var syncBody = E('tbody', {});
	Array.prototype.slice.call(settingsBody.children, 3).forEach(function(row) { syncBody.appendChild(row); });
	var syncSection = E('fieldset', { 'class': 'cbi-section qmodem-settings-card' }, [
		E('div', { 'class': 'qmodem-settings-heading' }, E('h5', {}, _('接收与同步'))),
		E('table', { 'class': 'table' }, syncBody)
	]);
	storageLegend.remove();
	storageSection.classList.add('qmodem-settings-card', 'qmodem-settings-storage');
	storageSection.insertBefore(E('div', { 'class': 'qmodem-settings-heading' },
		E('h5', {}, _('SMS Storage'))), storageSection.firstChild);
	setStorageRow.classList.add('qmodem-settings-storage-action');
	self.showConversationSettings = function() {
		var dialog = ui.showModal(_('Conversation Settings'), [
			E('div', { 'class': 'qmodem-conversation-settings-body' }, [settingsSection, syncSection, storageSection]),
			E('div', { 'class': 'right' }, E('button', {
				'type': 'button', 'class': 'cbi-button cbi-button-neutral',
				'click': function() { ui.hideModal(); }
			}, _('Close')))
		], 'cbi-modal', 'qmodem-conversation-settings-modal');
		if (dialog && typeof dialog.getBoundingClientRect === 'function') {
			var bounds = dialog.getBoundingClientRect();
			if (bounds.width > 0) {
				var width = Math.min(bounds.width * 1.5, document.documentElement.clientWidth - 32);
				dialog.appendChild(E('style', {}, '.modal.qmodem-conversation-settings-modal { box-sizing: border-box; width: ' + width + 'px !important; max-width: calc(100vw - 2rem) !important; }'));
			}
		}
	};
	
		// Main content area
		var contentArea = E('div', { 'id': 'sms-list-content' });
		container.appendChild(contentArea);

		// Loading indicator
		var loadingDiv = E('div', { 'class': 'spinning' }, _('Loading...'));
		contentArea.appendChild(loadingDiv);

	// Load SMS list with selected modem
	var selectedModem = select.value;
	
	// Load UCI config for selected modem
	this.loadBackendConfig(selectedModem, smsModeSelect, pollIntervalInput, smsAutoDeleteCheckbox, smsCountrySelect);
		// Load SMS storage info
	this.loadSmsStorage(selectedModem, readingSelect, writingSelect, etcSelect);
		this.loadSmsList(contentArea, loadingDiv, selectedModem);

	// Selector change handler
	select.addEventListener('change', function() {
		updateSimNumber();
		// Load UCI config for selected modem
		self.loadBackendConfig(select.value, smsModeSelect, pollIntervalInput, smsAutoDeleteCheckbox, smsCountrySelect);
		
		// Load SMS storage info
		self.loadSmsStorage(select.value, readingSelect, writingSelect, etcSelect);
		
		var loading = E('div', { 'class': 'spinning' }, _('Loading...'));
		dom.content(contentArea, loading);
		self.loadSmsList(contentArea, loading, select.value);
	});

		// Timezone checkbox change handler for received messages
		timezoneReceivedCheckbox.addEventListener('change', function() {
			self.setUtcOffsetSetting('received', timezoneReceivedCheckbox.checked);
			var loading = E('div', { 'class': 'spinning' }, _('Loading...'));
			dom.content(contentArea, loading);
			self.loadSmsList(contentArea, loading, select.value);
		});

	// Timezone checkbox change handler for sent messages
	timezoneSentCheckbox.addEventListener('change', function() {
		self.setUtcOffsetSetting('sent', timezoneSentCheckbox.checked);
		var loading = E('div', { 'class': 'spinning' }, _('Loading...'));
		dom.content(contentArea, loading);
		self.loadSmsList(contentArea, loading, select.value);
	});

	function saveBackendConfig() {
		var interval = +pollIntervalInput.value;
		return smsService.configure(select.value, smsModeSelect.value, interval, null,
			smsAutoDeleteCheckbox.checked, smsCountrySelect.value).then(function() {
			ui.addNotification(null, E('p', _('Configuration saved')), 'info');
			var loading = E('div', { 'class': 'spinning' }, _('Loading...'));
			dom.content(contentArea, loading);
			return self.loadSmsList(contentArea, loading, select.value);
		}).catch(function(err) {
			ui.addNotification(null, E('p', _('Failed to save configuration: ') + err.message), 'error');
		});
	}
	smsModeSelect.addEventListener('change', saveBackendConfig);
	pollIntervalInput.addEventListener('change', saveBackendConfig);
	smsAutoDeleteCheckbox.addEventListener('change', saveBackendConfig);
	smsCountrySelect.addEventListener('change', saveBackendConfig);

	// Start polling for new messages
	poll.add(function() {
		updateSimNumber();
		self.pollSmsList(contentArea, select.value);
	}, 10);		return container;
	},

	loadSmsList: function(contentArea, loadingDiv, configSection) {
		var self = this;

		return smsService.listSms(configSection).then(function(result) {
			// Adjust timestamps if UTC offset is enabled (based on message type)
			if (result.conversations && result.conversations.length > 0) {
				result.conversations.forEach(function(conv) {
					if (conv.messages && conv.messages.length > 0) {
						conv.messages.forEach(function(msg) {
							if (msg.timestamp && msg.type) {
								msg.timestamp = self.adjustTimestampForUtcOffset(msg.timestamp, msg.type, msg.timestamp_is_utc);
							}
						});
						// Re-sort messages by timestamp
						conv.messages.sort(function(a, b) {
							return a.timestamp - b.timestamp;
						});
					}
				});
			}

			// Remove loading indicator
			if (loadingDiv && loadingDiv.parentNode) {
				dom.content(contentArea, null);
			}

			if (result.error) {
				contentArea.appendChild(E('div', { 'class': 'alert-message error' }, 
					_('Error loading SMS: ') + result.error));
				return;
			}

			// Render conversations list
			self.renderConversationsList(contentArea, result.conversations || [], configSection);
		}).catch(function(err) {
			if (loadingDiv && loadingDiv.parentNode) {
				dom.content(contentArea, null);
			}
			contentArea.appendChild(E('div', { 'class': 'alert-message error' }, 
				_('Failed to load SMS: ') + err.message));
		});
	},

	pollSmsList: function(contentArea, configSection) {
		var self = this;
		
		smsService.listSms(configSection).then(function(result) {
			if (!result.error && result.conversations) {
				// Adjust timestamps if UTC offset is enabled (based on message type)
				if (result.conversations.length > 0) {
					result.conversations.forEach(function(conv) {
						if (conv.messages && conv.messages.length > 0) {
							conv.messages.forEach(function(msg) {
								if (msg.timestamp && msg.type) {
									msg.timestamp = self.adjustTimestampForUtcOffset(msg.timestamp, msg.type, msg.timestamp_is_utc);
								}
							});
							// Re-sort messages by timestamp
							conv.messages.sort(function(a, b) {
								return a.timestamp - b.timestamp;
							});
						}
					});
				}
				self.renderConversationsList(contentArea, result.conversations, configSection);
			}
		}).catch(function(err) {
			console.error('Poll error:', err);
		});
	},

	renderConversationsList: function(contentArea, conversations, configSection) {
		var self = this;

		// Clear content
		dom.content(contentArea, null);

		// Create conversations container
		var conversationsDiv = E('div', { 'class': 'sms-conversations' });

		if (!conversations || conversations.length === 0) {
			conversationsDiv.appendChild(E('div', { 'class': 'alert-message info' }, 
				_('No messages found')));
		} else {
			// Create conversations list
			var listFieldset = E('fieldset', { 'class': 'cbi-section' });
			var listLegend = E('legend', {}, _('Conversations'));
		
		listFieldset.appendChild(listLegend);

		// Create table
		var table = E('table', { 'class': 'table cbi-section-table' });
		var thead = E('thead', {}, [
			E('tr', { 'class': 'tr cbi-section-table-titles' }, [
				E('th', { 'class': 'th', 'style': 'width: 30%' }, _('Contact')),
				E('th', { 'class': 'th', 'style': 'width: 50%' }, _('Last Message')),
				E('th', { 'class': 'th', 'style': 'width: 15%' }, _('Time')),
				E('th', { 'class': 'th', 'style': 'width: 5%' }, _('Count'))
			])
		]);
		table.appendChild(thead);

		var tbody = E('tbody', {});

		// Add conversation rows
		for (var i = 0; i < conversations.length; i++) {
			var conv = conversations[i];
			var lastMsg = conv.messages && conv.messages.length > 0 ? 
			              conv.messages[conv.messages.length - 1] : null;
			
			var contact = smsService.formatPhoneNumber(conv.contact);
			var preview = lastMsg ? smsService.truncateMessage(lastMsg.content, 40) : '';
			var time = lastMsg ? smsService.formatTimestamp(lastMsg.timestamp) : '';
			var count = conv.messages ? conv.messages.length : 0;
			
			// Use unread_count from backend
			var unreadCount = conv.unread_count || 0;

			var row = E('tr', { 
				'class': 'tr cbi-section-table-row' + (unreadCount > 0 ? ' sms-unread-conversation' : ''),
				'style': 'cursor: pointer;' + (unreadCount > 0 ? ' font-weight: bold;' : ''),
				'data-contact': conv.contact
			}, [
				E('td', { 'class': 'td' }, [
					contact,
					unreadCount > 0 ? E('span', { 
						'class': 'sms-unread-badge',
						'style': 'background: #e74c3c; color: white; border-radius: 10px; padding: 2px 6px; margin-left: 8px; font-size: 11px;'
					}, String(unreadCount)) : ''
				]),
				E('td', { 'class': 'td' }, preview),
				E('td', { 'class': 'td' }, time),
				E('td', { 'class': 'td', 'style': 'text-align: center' }, String(count))
			]);

			// Add click handler
			row.addEventListener('click', L.bind(function(contact) {
				window.location.href = L.url('admin/modem/sms/conversation', encodeURIComponent(contact));
			}, this, conv.contact));

			tbody.appendChild(row);
		}

		table.appendChild(tbody);
		listFieldset.appendChild(table);
		conversationsDiv.appendChild(listFieldset);
		}

		// Add action buttons - always show these regardless of whether there are conversations
		var buttonDiv = E('div', { 'class': 'cbi-page-actions' });
		
		var newConversationBtn = E('button', {
			'class': 'cbi-button cbi-button-add',
			'click': L.bind(function(ev) {
				ev.preventDefault();
				this.showNewConversationDialog(configSection);
			}, this)
		}, _('New Conversation'));
		
		var refreshBtn = E('button', {
			'class': 'cbi-button cbi-button-action',
			'click': L.bind(function(ev) {
				ev.preventDefault();
				var loading = E('div', { 'class': 'spinning' }, _('Loading...'));
				dom.content(contentArea, loading);
				this.loadSmsList(contentArea, loading, configSection);
			}, this)
		}, _('Refresh'));
		
		buttonDiv.appendChild(newConversationBtn);
		buttonDiv.appendChild(refreshBtn);
		buttonDiv.appendChild(E('button', { type: 'button', 'class': 'cbi-button cbi-button-action', click: function() { smsHealth.show(configSection); } }, _('短信健康检查')));
		buttonDiv.appendChild(E('button', {
			'type': 'button', 'class': 'cbi-button cbi-button-action',
			'click': function(ev) {
				ev.preventDefault();
				self.showConversationSettings();
			}
		}, _('Conversation Settings')));
		conversationsDiv.appendChild(buttonDiv);

		contentArea.appendChild(conversationsDiv);
	},

	showNewConversationDialog: function(configSection) {
		var self = this;
		var phoneField = E('input', { 'type': 'text', 'id': 'new-conversation-phone',
			'class': 'cbi-input-text', 'placeholder': _('Enter phone number') });
		var address = smsAddress.create(function() { return phoneField.value; }, function() { return configSection; });
		phoneField.addEventListener('input', address.update);
		
		var modalContent = E('div', { 'class': 'cbi-section' }, [
			E('div', { 'class': 'cbi-value' }, [
				E('label', { 'class': 'cbi-value-title' }, _('Phone Number')),
				E('div', { 'class': 'cbi-value-field' }, [
					phoneField
				])
			]),
			address.node,
			E('div', { 'class': 'cbi-value' }, [
				E('label', { 'class': 'cbi-value-title' }, _('Message')),
				E('div', { 'class': 'cbi-value-field' }, [
					E('textarea', {
						'id': 'new-conversation-message',
						'class': 'cbi-input-textarea',
						'rows': '4',
						'placeholder': _('Enter your message here...')
					})
				])
			]),
			E('div', { 'class': 'cbi-value' }, [
				E('label', { 'class': 'cbi-value-title' }, _('Encoding')),
				E('div', { 'class': 'cbi-value-field' }, [
					E('select', {
						'id': 'new-conversation-encoding',
						'class': 'cbi-input-select'
					}, [

						E('option', { 'value': '16bit', 'selected': 'selected' }, _('16-bit (Unicode)'))
					])
				])
			]),
			E('div', { 
				'class': 'cbi-value',
				'style': 'font-size: 12px; color: #666;'
			}, [
				E('label', { 'class': 'cbi-value-title' }, _('Length')),
				E('div', { 'class': 'cbi-value-field' }, [
					E('span', { 'id': 'new-conversation-counter' }, '')
				])
			])
		]);

		// Show modal first
		var dialog = ui.showModal(_('New Conversation'), [
			modalContent,
			E('div', { 'class': 'right' }, [
				E('button', {
					'class': 'cbi-button cbi-button-neutral',
					'click': function() {
						ui.hideModal();
					}
				}, _('Cancel')),
				' ',
				E('button', {
					'class': 'cbi-button cbi-button-save',
					'id': 'new-conversation-send-btn',
					'click': function() {
						var phoneInput = document.getElementById('new-conversation-phone');
						var messageInput = document.getElementById('new-conversation-message');
						var encodingInput = document.getElementById('new-conversation-encoding');
						
						var phone = phoneInput.value.trim();
						var message = messageInput.value.trim();
						var encoding = encodingInput.value;

						if (!phone) {
							ui.addNotification(null, E('p', _('Please enter a phone number')), 'error');
							return;
						}

						if (!message) {
							ui.addNotification(null, E('p', _('Please enter a message')), 'error');
							return;
						}

						try { phone = address.recipient(); }
						catch (err) {
							ui.addNotification(null, E('p', _(err.message)), 'error');
							return;
						}
						// Close modal and send message
						ui.hideModal();
						
						ui.showModal(_('Sending...'), E('div', { 'class': 'spinning' }, _('Sending message...')));

						smsService.sendSms(configSection, phone, message, encoding).then(function(result) {
							ui.hideModal();
							
							if (result.error) {
								ui.addNotification(null, E('p', _('Failed to send SMS: ') + result.error), 'error');
								return;
							}

							if (result.success) {
								ui.addNotification(null, E('p', _('Message sent successfully')), 'info');
								// Navigate to the conversation
								setTimeout(function() {
									window.location.href = L.url('admin/modem/sms/conversation', encodeURIComponent(phone));
								}, 500);
							}
						}).catch(function(err) {
							ui.hideModal();
							ui.addNotification(null, E('p', _('Failed to send SMS: ') + err.message), 'error');
						});
					}
				}, _('Send'))
			])
		], 'cbi-modal', 'qmodem-new-conversation-modal');

		if (dialog && typeof dialog.getBoundingClientRect === 'function') {
			var bounds = dialog.getBoundingClientRect();
			if (bounds && bounds.width > 0) {
				var width = Math.min(bounds.width * 1.6, document.documentElement.clientWidth - 32);
				dialog.appendChild(E('style', {},
					'.modal.qmodem-new-conversation-modal { box-sizing: border-box; width: ' + width + 'px !important; max-width: calc(100vw - 2rem) !important; }'));
			}
		}

		// Add character counter
		var textarea = document.getElementById('new-conversation-message');
		var encodingSelect = document.getElementById('new-conversation-encoding');
		var counter = document.getElementById('new-conversation-counter');

		var updateCounter = function() { smsCounter.update(counter, textarea.value); };

	textarea.addEventListener('input', updateCounter);
	encodingSelect.addEventListener('change', updateCounter);
	updateCounter();
},

loadBackendConfig: function(configSection, smsModeSelect, pollIntervalInput, smsAutoDeleteCheckbox, smsCountrySelect) {
	return smsService.getConfig(configSection).then(function(config) {
		smsModeSelect.value = config.mode || 'database_poll';
		pollIntervalInput.value = config.poll_interval || 300;
		smsAutoDeleteCheckbox.checked = !!config.auto_delete;
		if (smsCountrySelect) smsCountrySelect.value = config.default_country || '';
	});
},

loadSmsStorage: function(configSection, readingSelect, writingSelect, etcSelect) {
	var self = this;
	
	// Reset to Loading state
	readingSelect.value = 'Loading';
	writingSelect.value = 'Loading';
	etcSelect.value = 'Loading';
	
	return smsService.getSmsStorage(configSection).then(function(result) {
		if (result.error) {
			console.error('Failed to get SMS storage:', result.error);
			ui.addNotification(null, E('p', _('Failed to get SMS storage: ') + result.error), 'error');
			return;
		}
		
		if (!result.storage) {
			console.error('No storage info returned');
			return;
		}
		
		var storage = result.storage;

		// The loading entry is only a temporary placeholder, not a storage type.
		[readingSelect, writingSelect, etcSelect].forEach(function(select) {
			var loadingOption = select.querySelector('option[value="Loading"]');
			if (loadingOption)
				loadingOption.remove();
		});
		
		// Update select values with current storage
		if (storage.mem1) {
			readingSelect.value = storage.mem1;
		}
		if (storage.mem2) {
			writingSelect.value = storage.mem2;
		}
		if (storage.mem3) {
			etcSelect.value = storage.mem3;
		}
		
		// Update option labels with usage info
		var meText = _('Mobile Equipment (ME)');
		var smText = _('SIM Card (SM)');
		
		if (storage.ME && storage.ME.total > 0) {
			meText += ' (' + storage.ME.used + '/' + storage.ME.total + ')';
		}
		
		if (storage.SM && storage.SM.total > 0) {
			smText += ' (' + storage.SM.used + '/' + storage.SM.total + ')';
		}
		
		// Update all selects
		[readingSelect, writingSelect, etcSelect].forEach(function(select) {
			var meOption = select.querySelector('option[value="ME"]');
			var smOption = select.querySelector('option[value="SM"]');
			
			if (meOption) meOption.textContent = meText;
			if (smOption) smOption.textContent = smText;
		});
		
	}).catch(function(err) {
		console.error('Error loading SMS storage:', err);
		ui.addNotification(null, E('p', _('Error loading SMS storage: ') + err.message), 'error');
	});
},

setSmsStorage: function(configSection, readingSelect, writingSelect, etcSelect) {
	var self = this;
	
	var mem1 = readingSelect.value;
	var mem2 = writingSelect.value;
	var mem3 = etcSelect.value;
	
	if (mem1 === 'Loading' || mem2 === 'Loading') {
		ui.addNotification(null, E('p', _('Please wait for storage info to load')), 'warning');
		return;
	}
	
	ui.showModal(_('Setting SMS Storage'), E('div', { 'class': 'spinning' }, _('Applying settings...')));
	
	return smsService.setSmsStorage(configSection, mem1, mem2, mem3).then(function(result) {
		ui.hideModal();
		
		if (result.error) {
			ui.addNotification(null, E('p', _('Failed to set SMS storage: ') + result.error), 'error');
			return;
		}
		
		if (result.success) {
			ui.addNotification(null, E('p', _('SMS storage settings applied successfully')), 'info');
			// Reload storage info to verify
			self.loadSmsStorage(configSection, readingSelect, writingSelect, etcSelect);
		} else {
			ui.addNotification(null, E('p', _('Failed to set SMS storage')), 'error');
		}
	}).catch(function(err) {
		ui.hideModal();
		ui.addNotification(null, E('p', _('Error setting SMS storage: ') + err.message), 'error');
	});
},

handleSaveApply: null,
handleSave: null,
handleReset: null
}));
