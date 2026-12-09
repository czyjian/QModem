'use strict';
'require view';
'require qmodem.signal-desk as signalDesk';
'require poll';
'require ui';
'require dom';
'require uci';
'require qmodem.qmodem as qmodem';
var traffic=null;

// Load CSS
document.head.appendChild(E('link', {
	'rel': 'stylesheet',
	'type': 'text/css',
	// versioned like the view scripts, so a package upgrade never serves stale CSS
	'href': L.resource('qmodem/qmodem-next.css') + (L.env.resource_version ? '?v=' + L.env.resource_version + '&' : '?') + 'layout=native-panels-14'
}));

// Check if cbi-progressbar class exists
function hasCssClass(className) {
	var styleSheets = document.styleSheets;
	for (var i = 0; i < styleSheets.length; i++) {
		try {
			var rules = styleSheets[i].cssRules || styleSheets[i].rules;
			if (rules) {
				for (var j = 0; j < rules.length; j++) {
					if (rules[j].selectorText && rules[j].selectorText.indexOf(className) !== -1) {
						return true;
					}
				}
			}
		} catch(e) {
			// Cross-origin stylesheet, skip
		}
	}
	return false;
}

var progressbar_className = hasCssClass('.cbi-progressbar') ? 'cbi-progressbar' : 'compat-progressbar';

// Translate a modem field name, preferring the "qmodem" context: generic words
// such as "Band" are translated differently by other catalogs (luci-base)
function trField(name) {
	if (name === 'Cell ID') return _('Serving Cell ID');
	if (name === 'Band') return _('Radio Frequency Band');
	var translated = _(name, 'qmodem');
	return (translated !== name) ? translated : _(name);
}

// LuciTable class for rendering modem info tables
var LuciTable = function() {
	this.rows = [];
	this.tbody = null;
	this.fieldset = null;
	this.initTable();
};

LuciTable.prototype = {
	initTable: function() {
		this.fieldset = E('fieldset', { 'class': 'cbi-section collapsible draggable', 'draggable': 'true' });
		//this.legend = E('legend', {});
		this.title_span = E('legend', { 'class': 'panel-title' });
		var table = E('table', { 'class': 'table' });
		this.tbody = E('tbody', { 'style': 'width: 100%' });
		
		table.appendChild(this.tbody);
		//this.fieldset.appendChild(this.legend);
		this.fieldset.appendChild(this.title_span);
		this.fieldset.appendChild(table);
	},

	setTitle: function(value) {
		// Translate class name
		var translatedValue = _(value);
		//this.legend.textContent = translatedValue;
		this.title_span.textContent = translatedValue;
	},

	newTr: function(data, index) {
		var type = data.type;
		switch(type) {
			case 'plain_text':
				var key = data.key;
				var value = data.value;
				var full_name = data.full_name || key;
				var extra_info = data.extra_info;
				
				// Translate full_name and extra_info
				var translatedName = key === 'ISP' ? _('运营商') : trField(full_name);
				var displayName = extra_info && extra_info !== 'LTE' ? translatedName + ' (' + extra_info + ')' : translatedName;
				
				this.rows[index].left.textContent = displayName;
				this.rows[index].right.textContent = qmodem.displayValue(key,value);

				if (value == null || value == '') {
					this.rows[index].row.style.display = 'none';
				} else {
					this.rows[index].row.style.display = '';
				}
				break;
				
			case 'progress_bar':
				var key = data.key;
				var full_name = data.full_name || key;
				var extra_info = data.extra_info;
				var value = parseFloat(data.value);
				var min = parseFloat(data.min_value);
				var max = parseFloat(data.max_value);
				var unit = data.unit || '';
				var title = '(' + data.value + '/' + data.max_value + unit + ')';
				var percentage = ((value - min) / (max - min)) * 100;
				
				// Clamp percentage between 0 and 100
				percentage = Math.max(0, Math.min(100, percentage));
				
				// Translate full_name and extra_info
				var translatedName = trField(full_name);
				var displayName = extra_info && extra_info !== 'LTE' ? translatedName + ' (' + extra_info + ')' : translatedName;
				
				this.rows[index].left.textContent = displayName;
				
				var progress_bar = E('div', { 
					'class': progressbar_className,
					'title': title
				});
				var progress_bar_bar = E('div', { 'style': 'width:' + percentage + '%' });
				progress_bar.appendChild(progress_bar_bar);
				
				this.rows[index].right.innerHTML = '';
				this.rows[index].right.appendChild(progress_bar);
				
				this.rows[index].row.style.display = '';
				break;
		}
	},

	setData: function(value) {
		if (value == null) return;
		
		if (Array.isArray(value)) {
			this.setArrayData(value);
		} else {
			this.setObjectData(value);
		}
	},

	setArrayData: function(value) {
		var row_length = this.rows.length;
		var value_length = value.length;
		
		// Add missing rows
		if (row_length < value_length) {
			for (var i = row_length; i < value_length; i++) {
				var row = E('tr', { 'class': 'tr' });
				var cell_left = E('td', { 'class': 'td left', 'width': '33%' });
				var cell_right = E('td', { 'class': 'td' });
				row.appendChild(cell_left);
				row.appendChild(cell_right);
				this.tbody.appendChild(row);
				
				this.rows.push({
					row: row,
					left: cell_left,
					right: cell_right
				});
			}
		}
		// Remove extra rows
		else if (row_length > value_length) {
			for (var i = value_length; i < row_length; i++) {
				this.tbody.removeChild(this.rows[i].row);
			}
			this.rows = this.rows.slice(0, value_length);
		}
		
		// Update row content
		for (var i = 0; i < value.length; i++) {
			this.newTr(value[i], i);
		}
	},

	setObjectData: function(value) {
		var row_length = this.rows.length;
		var value_length = Object.keys(value).length;
		
		// Add missing rows
		if (row_length < value_length) {
			for (var i = row_length; i < value_length; i++) {
				var row = E('tr', { 'class': 'tr' });
				var cell_left = E('td', { 'class': 'td left', 'width': '33%' });
				var cell_right = E('td', { 'class': 'td' });
				row.appendChild(cell_left);
				row.appendChild(cell_right);
				this.tbody.appendChild(row);
				
				this.rows.push({
					row: row,
					left: cell_left,
					right: cell_right
				});
			}
		}
		// Remove extra rows
		else if (row_length > value_length) {
			for (var i = value_length; i < row_length; i++) {
				this.tbody.removeChild(this.rows[i].row);
			}
			this.rows = this.rows.slice(0, value_length);
		}
		
		// Update row content
		var index = 0;
		for (var key in value) {
			this.rows[index].left.textContent = key;
			this.rows[index].right.textContent = value[key];
			index++;
		}
	}
};

return view.extend({
	load: function() {
		return Promise.all([
			uci.load('qmodem'),
			uci.load('luci').catch(function() { return null; })
		]).then(function() {
			var media = L.env.media || uci.get('luci', 'main', 'mediaurlbase') || '';
			var shane = uci.get('luci', 'themes', 'Shadcn_Shane') || '/luci-static/shadcn-shane';
			if (String(media).replace(/\/+$/, '') === String(shane).replace(/\/+$/, '')) {
				traffic = null;
				return;
			}
			return L.require('qmodem.traffic').then(function(module) { traffic = module; }).catch(function() { traffic = null; });
		});
	},

	getModemList: function() {
		var modems = [];
		var sections = qmodem.getModemDevices(false);
		
		sections.forEach(function(section) {
			if (section.state !== 'disabled' && section.at_port) {
				var displayName = qmodem.formatModemName(section.name, section.alias, 'Unknown');
				
				modems.push({
					id: section['.name'],
					name: displayName,
					at_port: section.at_port
				});
			}
		});
		
		return modems;
	},

	// Get section order from localStorage
	getSectionOrder: function(modemId) {
		var key = 'qmodem_section_order_' + modemId;
		var order = localStorage.getItem(key);
		return order ? JSON.parse(order) : [];
	},

	// Save section order to localStorage
	saveSectionOrder: function(modemId, order) {
		var key = 'qmodem_section_order_' + modemId;
		localStorage.setItem(key, JSON.stringify(order));
	},

	// Get collapsed state from localStorage
	getCollapsedState: function(modemId, className) {
		var key = 'qmodem_collapsed_' + modemId + '_' + className;
		return localStorage.getItem(key) === 'true';
	},

	// Save collapsed state to localStorage
	saveCollapsedState: function(modemId, className, isCollapsed) {
		var key = 'qmodem_collapsed_' + modemId + '_' + className;
		localStorage.setItem(key, isCollapsed ? 'true' : 'false');
	},

	// Attach collapse and drag handlers to a section
	attachSectionHandlers: function(fieldset, className, modemId, infoContainer) {
		var self = this;
		fieldset.setAttribute('data-section', className);
		fieldset.setAttribute('data-modem-id', modemId);
		if (fieldset._qmodemHandlersAttached) return;
		fieldset._qmodemHandlersAttached = true;
		
		// Collapse/expand handler
		var legend = fieldset.querySelector('legend');
		var title = fieldset.querySelector('.panel-title');
		
		var toggleCollapse = function(e) {
			// Don't toggle if dragging
			if (fieldset.classList.contains('dragging')) {
				return;
			}
			
			fieldset.classList.toggle('collapsed');
			var isCollapsed = fieldset.classList.contains('collapsed');
			self.saveCollapsedState(fieldset.getAttribute('data-modem-id'), className, isCollapsed);
		};
		
		if (legend) legend.addEventListener('click', toggleCollapse);
		if (title && title !== legend) title.addEventListener('click', toggleCollapse);
		
		// Drag and drop handlers
		fieldset.addEventListener('dragstart', function(e) {
			fieldset.classList.add('dragging');
			e.dataTransfer.effectAllowed = 'move';
			e.dataTransfer.setData('text/plain', className);
		});
		
		fieldset.addEventListener('dragend', function(e) {
			fieldset.classList.remove('dragging');
			// Remove all drag-over classes
			var sections = infoContainer.querySelectorAll('.cbi-section.draggable');
			sections.forEach(function(section) {
				section.classList.remove('drag-over');
			});
		});
		
		fieldset.addEventListener('dragover', function(e) {
			e.preventDefault();
			e.dataTransfer.dropEffect = 'move';
			
			var draggingElement = infoContainer.querySelector('.dragging');
			if (draggingElement && draggingElement !== fieldset) {
				fieldset.classList.add('drag-over');
			}
		});
		
		fieldset.addEventListener('dragleave', function(e) {
			fieldset.classList.remove('drag-over');
		});
		
		fieldset.addEventListener('drop', function(e) {
			e.preventDefault();
			fieldset.classList.remove('drag-over');
			
			var draggedClassName = e.dataTransfer.getData('text/plain');
			if (draggedClassName === className) {
				return;
			}
			
			// Get all sections in current order
			var sections = Array.from(infoContainer.querySelectorAll('.cbi-section.draggable'));
			var draggedSection = infoContainer.querySelector('.dragging');
			
			// Reorder in DOM
			if (draggedSection) {
				infoContainer.insertBefore(draggedSection, fieldset);
			}
			
			// Save new order
			var newOrder = Array.from(infoContainer.querySelectorAll('.cbi-section.draggable')).map(function(section) {
				// Extract className from legend or title
				var legend = section.querySelector('legend');
				var title = section.querySelector('.panel-title');
				return section.getAttribute('data-section') || (legend && legend.textContent) || (title && title.textContent) || '';
			}).filter(function(name) {
				return name !== '';
			});
			
			self.saveSectionOrder(fieldset.getAttribute('data-modem-id'), newOrder);
		});
	},

	updateModemInfo: function(modemId, tables_map, infoContainer, updateTimeElement, copyrightElement, loadingElement, trafficSection) {
		var self = this;
		
		// Show loading state
		if (Object.keys(tables_map).length === 0) {
			loadingElement.style.display = '';
		}
		
		// Fetch all modem info
		Promise.all([
			qmodem.getBaseInfo(modemId),
			qmodem.getSimInfo(modemId),
			qmodem.getNetworkInfo(modemId),
			qmodem.getCellInfo(modemId),
			qmodem.getCopyright(modemId)
		]).then(function(results) {
			// Merge all modem_info arrays (exclude copyright)
			var all_info = [];
			for (var i = 0; i < results.length - 1; i++) {
				if (results[i] && results[i].modem_info) {
					all_info = all_info.concat(results[i].modem_info);
				}
			}
			
			// Handle copyright (last result)
			var copyrightData = results[results.length - 1];
			if (copyrightElement && copyrightData && copyrightData.copyright) {
				// Format copyright object into display string
				var copyrightInfo = copyrightData.copyright;
				var copyrightText = [];
				for (var key in copyrightInfo) {
					if (key === 'Maintainer' || key === 'Author')
						continue;
					var value = copyrightInfo[key];
					if (key === 'Vendor' && typeof value === 'string')
						value = value.charAt(0).toUpperCase() + value.slice(1);
					copyrightText.push((key === 'Author' ? '原作者' : _(key)) + ': ' + value);
				}
				copyrightText.push('修改: czyjian <czyjian@gmail.com>');
				copyrightText.push('微信: _zsy888_');
				copyrightElement.textContent = copyrightText.join(' | ');
				copyrightElement.style.display = '';
			} else if (copyrightElement) {
				copyrightElement.style.display = 'none';
			}

			// Group by class
			var grouped = {};
			if (trafficSection) grouped['Traffic Monitoring'] = [];
			all_info.forEach(function(entry) {
				if (entry.type === 'warning_message') {
					// Handle warning messages
					return;
				}
				
				var className = entry['class'] || 'General';
				if (className === 'Cell Information') className = 'Network Information';
				if (!grouped[className]) {
					grouped[className] = [];
				}
				grouped[className].push(entry);
			});

			// Network Mode in merged Cell Information supersedes Network Type.
			if (grouped['Network Information']) {
				var hasNetworkMode = grouped['Network Information'].some(function(entry) {
					return (entry.key === 'network_mode' || entry.key === 'Network Mode' || entry.full_name === 'Network Mode') &&
						entry.value != null && String(entry.value).trim() !== '';
				});
				if (hasNetworkMode) {
					grouped['Network Information'] = grouped['Network Information'].filter(function(entry) {
						return entry.key !== 'Network Type' && entry.full_name !== 'Network Type';
					});
				}
				var qualityKeys = ['CQI UL', 'CQI DL', 'AMBR UL', 'AMBR DL'];
				var qualityEntries = [];
				var networkEntries = grouped['Network Information'].filter(function(entry) {
					if (qualityKeys.indexOf(entry.key) !== -1) {
						qualityEntries.push(entry);
						return false;
					}
					return entry.key !== 'Rx Rate' && entry.key !== 'Tx Rate';
				});
				qualityEntries.sort(function(a, b) {
					return qualityKeys.indexOf(a.key) - qualityKeys.indexOf(b.key);
				});
				var insertAt = networkEntries.findIndex(function(entry) { return entry.key === 'DL Bandwidth'; });
				if (insertAt !== -1) insertAt++;
				else {
					insertAt = networkEntries.findIndex(function(entry) { return entry.key === 'RSRP'; });
					if (insertAt === -1) insertAt = networkEntries.length;
				}
				networkEntries.splice.apply(networkEntries, [insertAt, 0].concat(qualityEntries));
				grouped['Network Information'] = networkEntries;
			}

			// Clear loading animation if present
			loadingElement.style.display = 'none';

			// Remove obsolete tables from DOM and map
			for (var existingClass in tables_map) {
				if (!grouped[existingClass]) {
					if (tables_map[existingClass].fieldset.parentNode) {
						infoContainer.removeChild(tables_map[existingClass].fieldset);
					}
					delete tables_map[existingClass];
				}
			}

			// Get section order from localStorage
			var sectionOrder = self.getSectionOrder(modemId);
			var orderedClasses = [];
			
			// First add classes in saved order
			sectionOrder.forEach(function(className) {
				if (className === 'Cell Information' || className === _('Cell Information')) className = 'Network Information';
				if (className === '流量监控') className = 'Traffic Monitoring';
				if (!grouped[className]) className = Object.keys(grouped).find(function(key) { return _(key) === className; }) || className;
				if (grouped[className] && orderedClasses.indexOf(className) === -1) {
					orderedClasses.push(className);
				}
			});
			
			// Then add any new classes not in saved order
			for (var className in grouped) {
				if (orderedClasses.indexOf(className) === -1) {
					orderedClasses.push(className);
				}
			}
			
			// Update or create tables in order
			orderedClasses.forEach(function(className) {
				if (!tables_map[className]) {
					tables_map[className] = className === 'Traffic Monitoring' ? { fieldset: trafficSection } : new LuciTable();
					self.attachSectionHandlers(tables_map[className].fieldset, className, modemId, infoContainer);
				}
				if (!infoContainer.querySelector('.dragging')) infoContainer.appendChild(tables_map[className].fieldset);
				if (className !== 'Traffic Monitoring') {
					tables_map[className].setTitle(className);
					tables_map[className].setData(grouped[className]);
				}
				
				// Restore collapsed state
				var collapsedState = self.getCollapsedState(modemId, className);
				if (collapsedState) {
					tables_map[className].fieldset.classList.add('collapsed');
				} else {
					tables_map[className].fieldset.classList.remove('collapsed');
				}
			});
			
			// Keep the refresh time inside the merged network section.
			if (updateTimeElement && tables_map['Network Information']) {
				tables_map['Network Information'].fieldset.appendChild(updateTimeElement);
				var timeStr = traffic ? traffic.formatDate(Date.now()/1000) : new Date().toLocaleString();
				updateTimeElement.textContent = _('Last update') + ': ' + timeStr;
			}
		}).catch(function(e) {
			console.error('Error fetching modem info:', e);
			loadingElement.style.display = 'none';
			dom.content(infoContainer, E('div', { 'class': 'alert-message warning' },
				_('Error loading modem information: %s').format(e.message)));
		});
	},

	render: function() {
		var self = this;
		var modems = this.getModemList();
		
		if (modems.length === 0) {
			return signalDesk.placeholder(_('Overview'), _('Inspect the current modem, radio signal and connection.'), 'overview', _('No modems configured or all modems are disabled.'));
		}

		var container = signalDesk.mount(E('div', { 'class': 'cbi-map' }),
			_('Overview'), _('Inspect the current modem, radio signal and connection.'), 'overview');
		
		// Create modem selector section
		var selectorSection = E('fieldset', { 'class': 'cbi-section' });
		var selectorTable = E('table', { 'class': 'table' });
		var selectorBody = E('tbody', {});
		var selectorRow = E('tr', { 'class': 'tr' });
		var labelCell = E('td', { 'class': 'td', 'width': '33%' }, _('Modem Name'));
		var selectCell = E('td', { 'class': 'td' });
		
		// Create select dropdown
		var select = E('select', {
			'class': 'cbi-input-select',
			'id': 'modem_selector'
		});
		
		modems.forEach(function(modem) {
			select.appendChild(E('option', { 'value': modem.id }, modem.name));
		});
		
		selectCell.appendChild(select);
		selectorRow.appendChild(labelCell);
		selectorRow.appendChild(selectCell);
		selectorBody.appendChild(selectorRow);
		selectorTable.appendChild(selectorBody);
		selectorSection.appendChild(selectorTable);
		container.appendChild(selectorSection);
		
		// Create copyright display
		var copyrightDiv = E('div', { 
			'class': 'copyright-section',
			'style': 'display: none;'
		});
		container.appendChild(copyrightDiv);
		
		// Create update time display
		var updateTimeSection = E('fieldset', { 'class': 'cbi-section collapsible draggable', 'draggable': 'true' });
		if (traffic) updateTimeSection.appendChild(E('legend', { 'class': 'panel-title' }, _('流量监控')));
		var loadingDiv = E('div', {
			'class': 'spinning',
			'style': 'display: none; padding: 5px;'
		}, _('Loading modem information...'));
		var updateTimeDiv = E('div', { 
			'style': 'text-align: right; padding: 5px; color: var(--muted-foreground, #888);',
			'id': 'update_time_display'
		}, _('Last update') + ': -');
		var trafficInline = E('div', { 'class': 'qmodem-overview-traffic' });
		var trafficWarning = E('div', { 'class': 'qmodem-overview-warning' });
		container.appendChild(loadingDiv);
		updateTimeSection.appendChild(trafficInline);
		updateTimeSection.appendChild(trafficWarning);
		var trafficRows = [], trafficNumbers = [], trafficModem = null, trafficTable = null;
		function resetTrafficRows() {
			if (trafficTable) trafficTable.remove();
			trafficTable = null; trafficRows = []; trafficNumbers = []; trafficModem = null;
		}
		function updateTraffic() {
            if(!traffic){dom.content(trafficInline,[]);dom.content(trafficWarning,[]);return Promise.resolve();}
			var id = select.value;
			return traffic.current(id).then(function(data) {
				if (select.value !== id) return;
				dom.content(trafficWarning, []);
				if (!data.config || !data.config.enabled) { resetTrafficRows(); dom.content(trafficInline, []); return; }
				if (!data.now || data.stale) {
					resetTrafficRows();
					dom.content(trafficInline, data.stale ? _('Traffic samples are stale. Check the monitoring service.') : _('Waiting for the first traffic sample...'));
					return;
				}
				var today = data.today || {}, todayRx = today.rx || 0, todayTx = today.tx || 0;
				var threshold = data.config.threshold_bytes != null ? Number(data.config.threshold_bytes) : Number(data.config.threshold_gb || 0) * 1e9;
				var remaining = threshold > 0 ? traffic.bytes(Math.max(0, threshold - traffic.cycleTotal(data))) : _('Not set');
				var values = [(data.rx_rate * 8 / 1000000).toFixed(2), (data.tx_rate * 8 / 1000000).toFixed(2), traffic.bytes(todayRx + todayTx), traffic.bytes(todayRx), traffic.bytes(todayTx), remaining];
				if (!trafficRows.length || trafficModem !== id) {
					resetTrafficRows();
					trafficNumbers = values.map(function(value) { return E('span', { 'class': 'qmodem-overview-number' }, value); });
					function row(label, content) {
						return E('tr', { 'class': 'tr' }, [
							E('td', { 'class': 'td left', 'width': '33%' }, label),
							E('td', { 'class': 'td' }, content)
						]);
					}
					trafficRows = [
						row(_('Current download / upload'), [trafficNumbers[0], ' / ', trafficNumbers[1], ' Mbps']),
						row(_('今日已用流量'), [trafficNumbers[2], ' (', _('Download') + ': ', trafficNumbers[3], ' / ', _('Upload') + ': ', trafficNumbers[4], ')']),
						row(_('本周期剩余流量'), [trafficNumbers[5]])
					];
					trafficModem = id;
					dom.content(trafficInline, []);
					trafficTable = E('table', { 'class': 'table qmodem-overview-traffic-table' }, [E('tbody', { 'style': 'width: 100%' }, trafficRows)]);
					updateTimeSection.insertBefore(trafficTable, trafficInline);
				} else {
					trafficNumbers.forEach(function(number, index) { number.textContent = values[index]; });
				}
				if (data.exceeded) dom.content(trafficWarning, E('div', { 'class': 'alert-message warning' }, _('Traffic usage has reached the configured threshold.') + ' ' + traffic.bytes(traffic.cycleTotal(data)) + ' / ' + data.config.threshold_gb + ' GB'));
			}).catch(function() {
				if (select.value === id) { resetTrafficRows(); dom.content(trafficInline, _('Traffic monitoring service is unavailable.')); }
			});
		}
		select.addEventListener('change', updateTraffic);
		updateTraffic();
		poll.add(updateTraffic, 1);
		
		// Create info container
		var infoContainer = E('div', { 'id': 'modem_info_container' });
		container.appendChild(infoContainer);
		
		// Tables map to store LuciTable instances
		var tables_map = {};
		
		// Update function
		var updateInfo = function(clearTables) {
			var selectedModem = select.value;
			
			// Clear tables when switching modem
			if (clearTables) {
				for (var className in tables_map) {
					if (tables_map[className].fieldset.parentNode) {
						infoContainer.removeChild(tables_map[className].fieldset);
					}
				}
				tables_map = {};
			}
			
			self.updateModemInfo(selectedModem, tables_map, infoContainer, updateTimeDiv, copyrightDiv, loadingDiv, traffic ? updateTimeSection : null);
		};
		
		// Selector change handler
		select.addEventListener('change', function() {
			updateInfo(true); // Clear tables when switching
		});
		
		// Initial update
		updateInfo(false);
		
		// Start polling (every 10 seconds)
		poll.add(function() {
			var selectedModem = select.value;
			self.updateModemInfo(selectedModem, tables_map, infoContainer, updateTimeDiv, copyrightDiv, loadingDiv, traffic ? updateTimeSection : null);
		}, 10);
		
		return container;
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
