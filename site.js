(function () {
	var STEP_X = 160, STEP_Y = 80;

	function wideTable() {
		var best = null, bestDistance = Infinity, middle = window.innerHeight / 2;
		document.querySelectorAll(".scroll").forEach(function (box) {
			if (box.scrollWidth <= box.clientWidth) return;
			var r = box.getBoundingClientRect();
			if (r.bottom < 0 || r.top > window.innerHeight) return;
			var d = middle < r.top ? r.top - middle : middle > r.bottom ? middle - r.bottom : 0;
			if (d < bestDistance) { best = box; bestDistance = d; }
		});
		return best;
	}

	document.addEventListener("keydown", function (e) {
		if (e.ctrlKey || e.metaKey || e.altKey) return;
		var t = e.target;
		if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
		var dx = 0, dy = 0;
		switch (e.key) {
			case "h": case "ArrowLeft": dx = -STEP_X; break;
			case "l": case "ArrowRight": dx = STEP_X; break;
			case "j": dy = STEP_Y; break;
			case "k": dy = -STEP_Y; break;
			default: return;
		}
		if (dx) {
			var box = wideTable();
			if (!box) return;
			box.scrollBy({ left: dx, behavior: "smooth" });
		} else {
			window.scrollBy({ top: dy, behavior: "smooth" });
		}
		e.preventDefault();
	});
})();

(function () {

	function number(text) {
		var t = text.replace(/,/g, "");
		var m = t.match(/-?\d+(\.\d+)?/);
		if (!m) return null;
		var extra = t.slice(m.index + m[0].length).match(/\+\s*(\d+)/);
		var official = parseFloat(m[0]);
		return extra ? official + parseInt(extra[1], 10) + official / 1000 : official + official / 1000;
	}

	function leafHeadings(thead) {
		var grid = [], leaves = [];
		Array.prototype.forEach.call(thead.rows, function (row, r) {
			grid[r] = grid[r] || [];
			var c = 0;
			Array.prototype.forEach.call(row.cells, function (cell) {
				while (grid[r][c]) c++;
				var rs = cell.rowSpan || 1, cs = cell.colSpan || 1;
				for (var i = 0; i < rs; i++) for (var j = 0; j < cs; j++) {
					grid[r + i] = grid[r + i] || [];
					grid[r + i][c + j] = cell;
				}
				if (cs === 1 && r + rs === thead.rows.length) leaves.push([cell, c]);
				c += cs;
			});
		});
		return leaves;
	}

	function hiddenRow(table, tr) {
		return tr.classList.contains("flt") || (table.classList.contains("rows-collapsed") && tr.classList.contains("more-row"));
	}
	function renumber(table) {
		var k = 0;
		Array.prototype.forEach.call(table.tBodies[0].rows, function (tr) {
			var n = tr.querySelector("td.rank .n");
			if (!n || tr.classList.contains("total") || hiddenRow(table, tr)) return;
			n.textContent = ++k;
		});
	}

	function sortBy(table, column, cell) {
		var body = table.tBodies[0];
		var rows = Array.prototype.filter.call(body.rows, function (tr) { return !tr.classList.contains("total"); });
		var totals = Array.prototype.filter.call(body.rows, function (tr) { return tr.classList.contains("total"); });
		var values = rows.map(function (tr) {
			var td = tr.cells[column], text = td ? (td.dataset.sort || td.textContent).trim() : "";

			if (td && td.hasAttribute("data-last")) text = "";
			return { tr: tr, text: text, num: number(text) };
		});
		var numeric = values.filter(function (v) { return v.text && v.text !== "–"; }).every(function (v) { return v.num !== null; });
		var previous = cell.getAttribute("aria-sort");
		var order = previous ? (previous === "descending" ? "ascending" : "descending") : (numeric && !cell.hasAttribute("data-asc") ? "descending" : "ascending");
		var sign = order === "ascending" ? 1 : -1;
		values.sort(function (a, b) {
			var ea = !a.text || a.text === "–", eb = !b.text || b.text === "–";
			if (ea !== eb) return ea ? 1 : -1;
			if (numeric) return sign * ((a.num || 0) - (b.num || 0));
			return sign * a.text.localeCompare(b.text);
		});
		table.querySelectorAll("th[aria-sort]").forEach(function (th) { th.removeAttribute("aria-sort"); });
		cell.setAttribute("aria-sort", order);
		values.forEach(function (v) { body.appendChild(v.tr); });
		totals.forEach(function (tr) { body.appendChild(tr); });
		renumber(table);
		podium(table, numeric && !cell.hasAttribute("data-nocup") ? column : null, order === "ascending");
		if (table.paginate) table.paginate(0, false);
	}

	var CUP = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h10v2h3v3a4 4 0 0 1-4 4h-.3A5 5 0 0 1 13 14.9V18h3v2H8v-2h3v-3.1A5 5 0 0 1 8.3 12H8a4 4 0 0 1-4-4V5h3V3zm0 4H6v1a2 2 0 0 0 1 1.7V7zm10 0v2.7A2 2 0 0 0 18 8V7h-1z"/></svg>';
	var PLACES = ["gold", "silver", "bronze"];
	function podium(table, column, ascending) {
		if (!table.classList.contains("podium")) return;
		table.lastPodium = [column, ascending];
		var rows = Array.prototype.filter.call(table.tBodies[0].rows, function (tr) { return !tr.classList.contains("total"); });
		var place = -1, k = -1;
		rows.forEach(function (tr) {
			var slot = tr.querySelector(".cup");
			if (!slot) return;
			if (hiddenRow(table, tr)) { slot.className = "cup"; slot.innerHTML = ""; slot.removeAttribute("title"); return; }
			k += 1;
			var cell = column === undefined || column === null ? null : tr.cells[column];
			var key = column === undefined ? k : !cell || cell.hasAttribute("data-last") ? null : number(cell.textContent);

			var nothing = column !== undefined && key === 0 && !ascending;
			place = key === null && column !== undefined ? 99 : k;
			slot.className = "cup";
			slot.innerHTML = "";
			slot.removeAttribute("title");
			if (place >= 0 && place < 3 && !nothing) {
				slot.classList.add(PLACES[place]);
				slot.innerHTML = CUP;
				slot.title = "#" + (place + 1);
			}
		});
	}

	document.querySelectorAll("table.podium").forEach(function (table) {
		var start = leafHeadings(table.tHead).filter(function (pair) { return pair[0].hasAttribute("data-podium"); })[0];
		podium(table, start ? start[1] : undefined);
	});

	document.querySelectorAll(".period-view").forEach(function (v) {
		var t = document.getElementById(v.dataset.for), bs = v.querySelectorAll("button");
		if (!t) return;
		var h = t.tHead.querySelector("th.period");
		var col = leafHeadings(t.tHead).filter(function (x) { return x[0].hasAttribute("data-podium"); })[0];
		bs.forEach(function (b) {
			b.addEventListener("click", function () {
				var k = b.dataset.p;
				bs.forEach(function (x) { x.setAttribute("aria-pressed", String(x === b)); });
				if (h) h.textContent = b.textContent;
				t.querySelectorAll("td[data-v" + k + "]").forEach(function (td) {
					td.innerHTML = td.getAttribute("data-v" + k);
					if (td.hasAttribute("data-s" + k)) td.setAttribute("data-sort", td.getAttribute("data-s" + k));
				});
				t.querySelectorAll("tr[data-n" + k + "]").forEach(function (tr) { tr.classList.toggle("flt", tr.getAttribute("data-n" + k) === "0"); });
				t.querySelectorAll("th[aria-sort]").forEach(function (th) { th.removeAttribute("aria-sort"); });
				if (col) sortBy(t, col[1], col[0]);
			});
		});
	});

	document.querySelectorAll("table[data-collapsible]").forEach(function (table) {
		var columns = leafHeadings(table.tHead).filter(function (pair) { return pair[0].hasAttribute("data-extra"); })
			.map(function (pair) { return pair[1]; });
		Array.prototype.forEach.call(table.tBodies[0].rows, function (tr) {
			columns.forEach(function (c) { if (tr.cells[c]) tr.cells[c].classList.add("xcol"); });
		});
		var button = (table.id && document.querySelector('button.more-columns[aria-controls="' + table.id + '"]'))
			|| document.querySelector("button.more-columns");
		if (!button) return;

		var show = (columns.length === 1 && button.dataset.showOne ? button.dataset.showOne : button.dataset.show)
			.replace("{n}", columns.length);

		var names = Array.prototype.map.call(table.tHead.rows[0].querySelectorAll("th[data-extra]"), function (th) {
			return th.textContent.replace(/\s+/g, " ").trim();
		}).filter(function (n) { return n; });
		button.textContent = show;
		if (names.length) button.title = button.dataset.names.replace("{names}", names.join(", "));
		button.addEventListener("click", function () {
			var hidden = table.classList.toggle("collapsed");
			button.textContent = hidden ? show : button.dataset.hide;
			button.setAttribute("aria-expanded", hidden ? "false" : "true");
			window.dispatchEvent(new Event("resize"));
		});
	});

	document.querySelectorAll("table[data-rows-collapsible]").forEach(function (table) {
		var button = table.id && document.querySelector('button.more-rows[aria-controls="' + table.id + '"]');
		if (!button) return;
		button.hidden = false;
		button.addEventListener("click", function () {
			var hidden = table.classList.toggle("rows-collapsed");
			button.textContent = hidden ? button.dataset.show : button.dataset.hide;
			button.setAttribute("aria-expanded", hidden ? "false" : "true");
			renumber(table);
			if (table.lastPodium) podium(table, table.lastPodium[0], table.lastPodium[1]);
			window.dispatchEvent(new Event("resize"));
		});
	});

	document.querySelectorAll("table[data-page-size]").forEach(function (table) {
		var size = parseInt(table.dataset.pageSize, 10), body = table.tBodies[0];
		var nav = table.id && document.querySelector('nav.pager[aria-controls="' + table.id + '"]');
		if (!size || !nav) return;
		function rows() { return Array.prototype.filter.call(body.rows, function (tr) { return !tr.classList.contains("total") && !tr.classList.contains("flt"); }); }
		function link(label, page, current, disabled) {
			var b = document.createElement("button");
			b.type = "button";
			b.textContent = label;
			if (current) b.setAttribute("aria-current", "page");
			if (disabled) b.disabled = true;
			b.addEventListener("click", function () { show(page, true, label); });
			return b;
		}
		// Changing page keeps the view where it is (the maintainer's request, 2026-11-27): the pager stays under the
		// pointer even when the new page is shorter, and focus stays on the button of the same label.
		function show(page, keep, label) {
			var before = keep ? nav.getBoundingClientRect().top : 0;
			var all = rows(), pages = Math.max(1, Math.ceil(all.length / size));
			page = Math.max(0, Math.min(page, pages - 1));
			all.forEach(function (tr, k) { tr.classList.toggle("off-page", Math.floor(k / size) !== page); });
			nav.innerHTML = "";
			nav.hidden = pages < 2;
			nav.appendChild(link(nav.dataset.prev, page - 1, false, page === 0));
			for (var p = 0; p < pages; p++) nav.appendChild(link(String(p + 1), p, p === page, false));
			nav.appendChild(link(nav.dataset.next, page + 1, false, page === pages - 1));
			window.dispatchEvent(new Event("resize"));
			if (keep) {
				window.scrollBy(0, nav.getBoundingClientRect().top - before);
				requestAnimationFrame(function () { window.scrollBy(0, nav.getBoundingClientRect().top - before); });
				var again = Array.prototype.find.call(nav.querySelectorAll("button"), function (b) { return b.textContent === label && !b.disabled; })
					|| nav.querySelector('[aria-current="page"]');
				if (again) again.focus({ preventScroll: true });
			}
		}
		table.paginate = show;
		var target = location.hash ? document.getElementById(decodeURIComponent(location.hash.slice(1))) : null;
		var index = target ? rows().indexOf(target) : -1;
		show(index > 0 ? Math.floor(index / size) : 0, false);
		if (index >= 0) target.scrollIntoView({ block: "center" });
	});

	document.querySelectorAll(".aw-view").forEach(function (v) {
		var t = document.getElementById(v.dataset.for);
		var rs = function () { return Array.prototype.slice.call(t.tBodies ? t.tBodies[0].rows : t.children); };
		var bs = Array.prototype.slice.call(v.querySelectorAll("button"));
		bs.forEach(function (b) {
			b.addEventListener("click", function () {
				var a = b.dataset.a === "1";
				bs.forEach(function (x) { x.setAttribute("aria-pressed", String(x === b)); });
				rs().forEach(function (tr) { tr.classList.toggle("flt", a && !tr.hasAttribute("data-aw")); });
				if (t.paginate) t.paginate(0, false);
			});
		});
	});

	document.querySelectorAll(".sort-view").forEach(function (v) {
		var t = document.getElementById(v.dataset.for);
		var bs = Array.prototype.slice.call(v.querySelectorAll("button"));
		bs.forEach(function (b) {
			b.addEventListener("click", function () {
				var k = b.dataset.s === "c" ? "c" : "d";
				bs.forEach(function (x) { x.setAttribute("aria-pressed", String(x === b)); });
				var l = Array.prototype.slice.call(t.children);
				l.forEach(function (e, i) { if (!e.dataset.i) e.dataset.i = i; });
				l.sort(function (x, y) {
					var d = k === "c" ? y.dataset.c - x.dataset.c : 0;
					return d || x.dataset.i - y.dataset.i;
				});
				l.forEach(function (e) { t.appendChild(e); });
			});
		});
	});

	document.querySelectorAll("table").forEach(function (table) {
		if (!table.tHead || !table.tBodies[0] || table.tBodies[0].rows.length < 3) return;
		leafHeadings(table.tHead).forEach(function (pair) {
			var cell = pair[0], column = pair[1];
			if (cell.hasAttribute("data-nosort")) return;
			cell.classList.add("sortable");
			cell.tabIndex = 0;
			cell.title = (cell.title ? cell.title + ". " : "") + "Click to sort";
			cell.addEventListener("click", function () { sortBy(table, column, cell); });
			cell.addEventListener("keydown", function (e) {
				if (e.key === "Enter" || e.key === " ") { e.preventDefault(); sortBy(table, column, cell); }
			});
		});
	});
})();

(function () {
	var links = Array.prototype.slice.call(document.querySelectorAll('.toc nav a[href^="#"]'));
	var items = links.map(function (a) { return { a: a, h: document.getElementById(decodeURIComponent(a.hash.slice(1))) }; })
		.filter(function (i) { return i.h; });
	if (!items.length) return;
	function mark() {
		var line = 100, current = items[0];
		items.forEach(function (i) { if (i.h.getBoundingClientRect().top <= line) current = i; });
		if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2) current = items[items.length - 1];
		items.forEach(function (i) {
			var on = i === current;
			i.a.classList.toggle("current", on);
			if (on) i.a.setAttribute("aria-current", "location"); else i.a.removeAttribute("aria-current");
		});
	}
	window.addEventListener("scroll", mark, { passive: true });
	window.addEventListener("resize", mark);
	mark();
})();

(function () {
	var button = document.querySelector("nav .theme");
	if (!button) return;
	var root = document.documentElement;
	var media = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
	function current() { return root.dataset.theme || (media && media.matches ? "dark" : "light"); }
	function show() { button.textContent = current() === "dark" ? "☀️" : "🌙"; }
	button.addEventListener("click", function () {
		var next = current() === "dark" ? "light" : "dark";
		root.dataset.theme = next;
		try { localStorage.setItem("theme", next); } catch (e) {}
		show();
	});
	if (media && media.addEventListener) media.addEventListener("change", show);
	show();
})();

(function () {
	var legend = document.querySelector(".legend-box"), card = legend && legend.querySelector(".group-card");
	if (card) document.body.appendChild(card);
	document.querySelectorAll("svg.net").forEach(function (svg) {
		var pinned = null, infoEl = document.getElementById("group-info");
		var info = infoEl ? JSON.parse(infoEl.textContent) : {};
		function esc(t) { var d = document.createElement("div"); d.textContent = t; return d.innerHTML; }
		function place(x, y) {
			var w = card.offsetWidth, h = card.offsetHeight, gap = 16;
			var left = x + gap + w > window.innerWidth - 8 ? x - gap - w : x + gap;
			var top = y + gap + h > window.innerHeight - 8 ? y - gap - h : y + gap;
			card.style.left = Math.max(8, left) + "px";
			card.style.top = Math.max(8, top) + "px";
		}
		function placeBy(el) { var r = el.getBoundingClientRect(); place(r.right, r.top + r.height / 2); }
		var flagBase = (document.querySelector("link[rel=icon]") || {}).href ? new URL("img/flags/", document.querySelector("link[rel=icon]").href).href : "img/flags/";
		function showCard(slug, person) {
			if (!card) return;
			var g = info[slug], html = "";
			if (person) {
				var d = person.dataset;
				html += "<p class=\"card-person\">" + esc(d.name) + "</p><p class=\"note\">" + d.papers + " NNV paper" +
					(d.papers === "1" ? "" : "s") + ", " + d.degree + " co-author" + (d.degree === "1" ? "" : "s") + " on the list</p>";
			}
			if (g) {
				html += "<p class=\"card-name\">" + esc(g.name) + "</p>";
				if (g.country) html += "<p class=\"note\"><img class=\"flag\" src=\"" + flagBase + g.country.toLowerCase() + ".svg\" alt=\"\" width=\"16\" height=\"12\"> " +
					esc(g.country_name) + " (where most members are)</p>";
				if (g.description) html += "<p>" + esc(g.description) + "</p>";
				if (g.tools && g.tools.length) html += "<p><span class=\"note\">Tools:</span> " + esc(g.tools.join(", ")) + "</p>";
				html += "<p class=\"note\">" + g.researchers + " researcher" + (g.researchers === 1 ? "" : "s") + " on the list, " +
					g.papers + " NNV paper" + (g.papers === 1 ? "" : "s") + "</p>";
			}
			if (!html) { card.hidden = true; return; }
			card.innerHTML = html;
			card.hidden = false;
		}
		function nodeEl(id) { return svg.querySelector('.node[data-id="' + id + '"]'); }
		function restore() {
			if (off()) return;
			var n = pinned && nodeEl(pinned);
			if (n) { focus(pinned); showCard(n.dataset.group, n); placeBy(n.querySelector(".shape")); }
			else { clear(); if (card) card.hidden = true; }
		}
		window.addEventListener("scroll", function () { if (card && !card.hidden) restore(); }, { passive: true });
		svg.pin = function (id) { pinned = id; restore(); };
		function clear() {
			svg.classList.remove("focus");
			svg.querySelectorAll(".hl").forEach(function (el) { el.classList.remove("hl"); });
			if (legend) {
				legend.classList.remove("focus");
				legend.querySelectorAll(".hl").forEach(function (el) { el.classList.remove("hl"); });
			}
		}

		function lightLegend() {
			if (!legend) return;
			legend.classList.add("focus");
			svg.querySelectorAll(".node.hl").forEach(function (n) {
				legend.querySelectorAll(".graph-legend:not([hidden]) li[data-color]").forEach(function (li) {
					if (li.dataset.color === n.dataset.color) li.classList.add("hl");
				});
			});
		}
		function off() { var f = svg.closest("figure"); return f && f.hidden; }
		function focus(id) {
			if (off()) return;
			clear();
			svg.classList.add("focus");
			svg.querySelectorAll('.node[data-id="' + id + '"]').forEach(function (n) { n.classList.add("hl"); });
			svg.querySelectorAll(".edge, .ew").forEach(function (e) {
				var other = e.dataset.a === id ? e.dataset.b : e.dataset.b === id ? e.dataset.a : null;
				if (other === null) return;
				e.classList.add("hl");
				svg.querySelectorAll('.node[data-id="' + other + '"]').forEach(function (n) { n.classList.add("hl"); });
			});
			lightLegend();
		}
		function focusGroup(color) {
			if (off()) return;
			clear();
			svg.classList.add("focus");
			var ids = {};
			svg.querySelectorAll(".node").forEach(function (n) {
				if (n.dataset.color === color) { ids[n.dataset.id] = true; n.classList.add("hl"); }
			});
			svg.querySelectorAll(".edge, .ew").forEach(function (e) {
				var other = ids[e.dataset.a] ? e.dataset.b : ids[e.dataset.b] ? e.dataset.a : null;
				if (other === null) return;
				e.classList.add("hl");
				svg.querySelectorAll('.node[data-id="' + other + '"]').forEach(function (n) { n.classList.add("hl"); });
			});
			lightLegend();
		}
		svg.querySelectorAll(".node").forEach(function (n) {
			n.addEventListener("mouseenter", function (e) { focus(n.dataset.id); showCard(n.dataset.group, n); place(e.clientX, e.clientY); });
			n.addEventListener("mousemove", function (e) { if (card && !card.hidden) place(e.clientX, e.clientY); });
			n.addEventListener("focus", function () { focus(n.dataset.id); showCard(n.dataset.group, n); placeBy(n.querySelector(".shape")); });
			n.addEventListener("mouseleave", restore);
			n.addEventListener("blur", restore);
		});
		if (legend) {
			legend.querySelectorAll("li[data-color]").forEach(function (li) {
				li.addEventListener("mouseenter", function (e) { focusGroup(li.dataset.color); showCard(li.dataset.group); if (card && !card.hidden) place(e.clientX, e.clientY); });
				li.addEventListener("mousemove", function (e) { if (card && !card.hidden) place(e.clientX, e.clientY); });
				li.addEventListener("focusin", function () { focusGroup(li.dataset.color); showCard(li.dataset.group); if (card && !card.hidden) placeBy(li); });
				li.addEventListener("mouseleave", restore);
				li.addEventListener("focusout", restore);
			});
		}
	});
})();

(function () {
	function measure() {
		document.querySelectorAll(".scroll.pinned").forEach(function (box) {
			box.classList.add("measured");
			var first = box.querySelector("td.pin0, th.pin0");
			box.style.setProperty("--pin0w", (first ? first.getBoundingClientRect().width : 0) + "px");
			var cell = box.querySelector("td.pin1, th.pin1");
			if (cell) box.style.setProperty("--pin1w", cell.getBoundingClientRect().width + "px");
		});
	}
	measure();
	window.addEventListener("resize", measure);
	if (document.fonts && document.fonts.ready) document.fonts.ready.then(measure);
})();

(function () {
	var strip = document.querySelector("nav .links"), current = strip && strip.querySelector("a.current");
	if (strip && current && strip.scrollWidth > strip.clientWidth) {
		strip.scrollLeft = Math.max(0, current.offsetLeft - strip.offsetLeft - 16);
	}
})();

(function () {
	var button = document.querySelector("form.feedback .fb-mail");
	if (!button) return;
	button.addEventListener("click", function () {
		var form = button.form;
		if (!form.reportValidity()) return;
		location.href = "mailto:" + button.dataset.to + "?subject=" + encodeURIComponent(form.elements.title.value) +
			"&body=" + encodeURIComponent(form.elements.body.value + "\n\n" + location.href);
	});
})();

(function () {
	var all = [];
	document.querySelectorAll("svg.net").forEach(function (svg) {
		var host = svg.closest(".toc-body") || svg.parentNode, P = 24, G = 50, S = 0.7, C = 9.3, M = 4;
		var ns = [], es = Array.prototype.slice.call(svg.querySelectorAll(".edge, .ew")), up = {}, cl = {}, cs = [], by = {};
		function root(a) { while (up[a] !== a) a = up[a] = up[up[a]]; return a; }
		function num(el, k) { return +el.getAttribute(k); }
		svg.querySelectorAll(".node").forEach(function (el) { up[el.dataset.id] = el.dataset.id; });
		es.forEach(function (e) { if (up[e.dataset.a] && up[e.dataset.b]) up[root(e.dataset.a)] = root(e.dataset.b); });
		svg.querySelectorAll(".node").forEach(function (el) {
			var s = el.querySelector(".shape"), t = el.querySelector("text:not(.deg)"), b;
			if (s.tagName === "circle") { var x = num(s, "cx"), y = num(s, "cy"), r = num(s, "r") * 1.2; b = [x - r, y - r, x + r, y + r]; }
			else if (s.tagName === "rect") { var x0 = num(s, "x"), y0 = num(s, "y"), d = num(s, "width"); b = [x0 - d * 0.1, y0 - d * 0.1, x0 + d * 1.1, y0 + d * 1.1]; }
			else {
				var p = s.getAttribute("points").trim().split(/[\s,]+/).map(Number);
				b = [Infinity, Infinity, -Infinity, -Infinity];
				for (var i = 0; i + 1 < p.length; i += 2) { b[0] = Math.min(b[0], p[i]); b[2] = Math.max(b[2], p[i]); b[1] = Math.min(b[1], p[i + 1]); b[3] = Math.max(b[3], p[i + 1]); }
			}
			var n = { el: el, x: (b[0] + b[2]) / 2, y: (b[1] + b[3]) / 2, k: root(el.dataset.id) };
			if (t) {
				var lx = num(t, "x"), ly = num(t, "y");
				b = [Math.min(b[0], lx), Math.min(b[1], ly - 14), Math.max(b[2], lx + t.textContent.length * C), Math.max(b[3], ly + 4)];
			}
			n.b = b;
			ns.push(n);
			by[el.dataset.id] = n;
			var c = cl[n.k];
			if (!c) { c = cl[n.k] = { ns: [], o: cs.length }; cs.push(c); }
			c.ns.push(n);
		});
		es.forEach(function (e) {
			e.o = e.tagName === "line" ? [num(e, "x1"), num(e, "y1"), num(e, "x2"), num(e, "y2")] : [num(e, "x"), num(e, "y")];
		});
		function box(c, f) {
			return c.ns.map(function (n) {
				var ox = (f - 1) * (n.x - c.cx), oy = (f - 1) * (n.y - c.cy);
				return [n.b[0] + ox, n.b[1] + oy, n.b[2] + ox, n.b[3] + oy];
			});
		}
		function clash(bs) {
			var k = 0;
			for (var i = 0; i < bs.length; i++) for (var j = i + 1; j < bs.length; j++) {
				var a = bs[i], b = bs[j];
				if (a[0] < b[2] + M && b[0] < a[2] + M && a[1] < b[3] + M && b[1] < a[3] + M) k++;
			}
			return k;
		}
		cs.forEach(function (c) {
			var x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
			c.ns.forEach(function (n) { x0 = Math.min(x0, n.x); x1 = Math.max(x1, n.x); y0 = Math.min(y0, n.y); y1 = Math.max(y1, n.y); });
			c.cx = (x0 + x1) / 2;
			c.cy = (y0 + y1) / 2;
			c.f = 1;
			var k0 = clash(box(c, 1));
			for (var f = 0.95; f >= 0.5; f -= 0.05) { if (clash(box(c, f)) > k0) break; c.f = f; }
			c.b = [Infinity, Infinity, -Infinity, -Infinity];
			box(c, c.f).forEach(function (b) { c.b = [Math.min(c.b[0], b[0]), Math.min(c.b[1], b[1]), Math.max(c.b[2], b[2]), Math.max(c.b[3], b[3])]; });
		});
		cs.sort(function (a, b) { return b.ns.length - a.ns.length || a.o - b.o; });
		var last = 0;
		function pack() {
			var px = host.clientWidth - 42;
			if (!cs.length || px <= 0 || Math.abs(px - last) < 1) return;
			last = px;
			var w = Math.max(px / S, Math.max.apply(null, cs.map(function (c) { return c.b[2] - c.b[0]; })) + 2 * P);
			var sk = [{ x: P, w: w - 2 * P + G, y: P }], R = P, B = P;
			cs.forEach(function (c) {
				var cw = c.b[2] - c.b[0], ch = c.b[3] - c.b[1], at = null;
				sk.forEach(function (s, i) {
					if (s.x + cw > w - P + 0.5) return;
					var y = 0;
					for (var j = i; j < sk.length && sk[j].x < s.x + cw + G; j++) y = Math.max(y, sk[j].y);
					if (!at || y < at.y - 0.5) at = { x: s.x, y: y };
				});
				c.dx = at.x - c.b[0];
				c.dy = at.y - c.b[1];
				R = Math.max(R, at.x + cw);
				B = Math.max(B, at.y + ch);
				var e = at.x + cw + G, n = [];
				sk.forEach(function (s) {
					var se = s.x + s.w;
					if (se <= at.x || s.x >= e) { n.push(s); return; }
					if (s.x < at.x) n.push({ x: s.x, w: at.x - s.x, y: s.y });
					if (se > e) n.push({ x: e, w: se - e, y: s.y });
				});
				n.push({ x: at.x, w: cw + G, y: at.y + ch + G });
				n.sort(function (a, b) { return a.x - b.x; });
				sk = n.filter(function (s, i) {
					var p = n[i - 1];
					if (p && Math.abs(p.y - s.y) < 0.5 && Math.abs(p.x + p.w - s.x) < 0.5) { p.w += s.w; n[i] = p; return false; }
					return true;
				});
			});
			function at(c, x, y) { return [c.cx + c.f * (x - c.cx) + c.dx, c.cy + c.f * (y - c.cy) + c.dy]; }
			function tr(el, x, y, p) { el.setAttribute("transform", "translate(" + (p[0] - x).toFixed(1) + " " + (p[1] - y).toFixed(1) + ")"); }
			ns.forEach(function (n) { tr(n.el, n.x, n.y, at(cl[n.k], n.x, n.y)); });
			es.forEach(function (e) {
				var c = cl[root(e.dataset.a)];
				if (!c) return;
				if (e.o.length === 2) { tr(e, e.o[0], e.o[1], at(c, e.o[0], e.o[1])); return; }
				var a = at(c, e.o[0], e.o[1]), b = at(c, e.o[2], e.o[3]);
				e.setAttribute("x1", a[0].toFixed(1)); e.setAttribute("y1", a[1].toFixed(1));
				e.setAttribute("x2", b[0].toFixed(1)); e.setAttribute("y2", b[1].toFixed(1));
			});
			svg.setAttribute("viewBox", "0 0 " + (R + P).toFixed(1) + " " + (B + P).toFixed(1));
			if (svg.zoomInit) svg.zoomInit();
		}
		pack();
		all.push(pack);
	});
	var q = 0;
	window.addEventListener("resize", function () {
		cancelAnimationFrame(q);
		q = requestAnimationFrame(function () { all.forEach(function (f) { f(); }); });
	});
})();

(function () {
	document.querySelectorAll("svg.net").forEach(function (svg) {
		var X0, Y0, W, H, v, MAX = 6;
		function init() {
			var b = svg.viewBox.baseVal;
			X0 = b.x; Y0 = b.y; W = b.width; H = b.height;
			v = { x: X0, y: Y0, w: W, h: H };
			svg.classList.remove("zoomed");
		}
		init();
		svg.zoomInit = init;
		function zoomed() { return v.w < W - 0.5; }
		function apply() {
			svg.setAttribute("viewBox", v.x + " " + v.y + " " + v.w + " " + v.h);
			svg.classList.toggle("zoomed", zoomed());
		}
		function clamp() {
			v.w = Math.min(W, Math.max(W / MAX, v.w));
			v.h = v.w * H / W;
			v.x = Math.min(X0 + W - v.w, Math.max(X0, v.x));
			v.y = Math.min(Y0 + H - v.h, Math.max(Y0, v.y));
		}
		function toSvg(cx, cy) {
			var p = svg.createSVGPoint();
			p.x = cx; p.y = cy;
			return p.matrixTransform(svg.getScreenCTM().inverse());
		}
		function zoom(factor, cx, cy) {
			var c = cx === undefined ? { x: v.x + v.w / 2, y: v.y + v.h / 2 } : toSvg(cx, cy);
			var w = Math.min(W, Math.max(W / MAX, v.w / factor)), k = w / v.w;
			v.x = c.x - (c.x - v.x) * k;
			v.y = c.y - (c.y - v.y) * k;
			v.w = w;
			clamp();
			apply();
		}
		function reset() { v = { x: X0, y: Y0, w: W, h: H }; apply(); }
		svg.zoomReset = reset;

		svg.addEventListener("wheel", function (e) {
			if (!(e.ctrlKey || e.metaKey)) return;
			e.preventDefault();
			zoom(Math.exp(-e.deltaY * 0.0025), e.clientX, e.clientY);
		}, { passive: false });

		var start = null, moved = false;
		svg.addEventListener("pointerdown", function (e) {
			if (e.button !== 0) return;
			start = { x: e.clientX, y: e.clientY, vx: v.x, vy: v.y, id: e.pointerId };
			moved = false;
		});
		svg.addEventListener("pointermove", function (e) {
			if (!start) return;
			var dx = e.clientX - start.x, dy = e.clientY - start.y;
			if (!moved) {
				if (!zoomed() || Math.sqrt(dx * dx + dy * dy) < 4) return;
				moved = true;
				svg.setPointerCapture(start.id);
				svg.classList.add("panning");
			}
			var s = v.w / svg.getBoundingClientRect().width;
			v.x = start.vx - dx * s;
			v.y = start.vy - dy * s;
			clamp();
			apply();
		});
		function end() {
			if (start && moved && svg.hasPointerCapture(start.id)) svg.releasePointerCapture(start.id);
			start = null;
			svg.classList.remove("panning");
		}
		svg.addEventListener("pointerup", end);
		svg.addEventListener("pointercancel", end);
		svg.addEventListener("click", function (e) {
			if (moved) { e.preventDefault(); e.stopPropagation(); moved = false; }
		}, true);
		svg.addEventListener("dragstart", function (e) { e.preventDefault(); });

		var tools = svg.closest(".toc-body") && svg.closest(".toc-body").querySelector(".zoom-tools");
		if (!tools) return;
		tools.hidden = false;
		function on() { return !svg.closest("figure").hidden; }
		tools.querySelector("[data-zoom=in]").addEventListener("click", function () { if (on()) zoom(1.5); });
		tools.querySelector("[data-zoom=out]").addEventListener("click", function () { if (on()) zoom(1 / 1.5); });
		tools.querySelector("[data-zoom=reset]").addEventListener("click", function () { if (on()) reset(); });
	});
})();

(function () {
	var input = document.querySelector(".graph-search input"), svgs = document.querySelectorAll("svg.net");
	if (!input || !svgs.length || !svgs[0].pin) return;
	var svg = document.querySelector("figure.graph:not([hidden]) svg.net") || svgs[0];
	var views = document.querySelectorAll(".graph-view button");
	views.forEach(function (b) {
		b.addEventListener("click", function () {
			document.querySelectorAll("figure.graph[data-view], .graph-legend[data-view]").forEach(function (f) { f.hidden = f.dataset.view !== b.dataset.view; });
			views.forEach(function (x) { x.setAttribute("aria-pressed", String(x === b)); });
			svg.pin(null);
			svg = document.querySelector('figure.graph[data-view="' + b.dataset.view + '"] svg.net');
			nodes = list();
			if (input.value) go();
		});
	});
	var box = input.closest(".graph-search"), status = box.querySelector(".search-status");
	box.hidden = false;
	function fold(t) { return t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim(); }
	function list() { return Array.prototype.map.call(svg.querySelectorAll(".node"), function (n) { return { el: n, key: fold(n.dataset.name || "") }; }); }
	var nodes = list();
	function find(q) {
		var k = fold(q);
		if (!k) return null;
		var exact = nodes.filter(function (n) { return n.key === k; })[0];
		return exact || nodes.filter(function (n) { return n.key.indexOf(k) >= 0; })[0] || null;
	}
	function go() {
		var q = input.value;
		if (!fold(q)) { svg.pin(null); status.textContent = ""; return; }
		var hit = find(q);
		if (!hit) { svg.pin(null); status.textContent = "No researcher on the graph matches \u201c" + q + "\u201d."; return; }
		if (svg.zoomReset) svg.zoomReset();
		svg.pin(hit.el.dataset.id);
		status.textContent = hit.el.dataset.name;
		var r = hit.el.querySelector(".shape").getBoundingClientRect(), fig = svg.closest("figure");
		window.scrollTo({ top: window.scrollY + r.top + r.height / 2 - window.innerHeight / 2, behavior: "smooth" });
		if (fig && fig.scrollWidth > fig.clientWidth) fig.scrollLeft += r.left + r.width / 2 - window.innerWidth / 2;
	}
	input.addEventListener("change", go);
	input.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); go(); } });
	input.addEventListener("input", function () { if (!input.value) go(); });
})();

(function () {
	document.querySelectorAll("svg.chart.lines").forEach(function (svg) {
		var groups = svg.querySelectorAll(".series");
		function off() { svg.classList.remove("focus"); groups.forEach(function (g) { g.classList.remove("hl"); }); }
		function on(g) { off(); svg.classList.add("focus"); g.classList.add("hl"); g.parentNode.appendChild(g); }
		groups.forEach(function (g) {
			g.addEventListener("mouseenter", function () { on(g); });
			g.addEventListener("focus", function () { on(g); });
			g.addEventListener("mouseleave", off);
			g.addEventListener("blur", off);
		});
		document.querySelectorAll("tr[data-area]").forEach(function (tr) {
			var g = svg.querySelector('.series[data-key="' + tr.dataset.area + '"]');
			if (!g) return;
			tr.addEventListener("mouseenter", function () { on(g); tr.classList.add("row-hl"); });
			tr.addEventListener("mouseleave", function () { off(); tr.classList.remove("row-hl"); });
		});
	});
})();

// Legend keys of stacked charts (charts._legend): hovering or focusing a field's key highlights its bars and dims
// the other fields, like the area pie on the front page.
(function () {
	document.querySelectorAll("svg.chart .key[data-series]").forEach(function (key) {
		var svg = key.closest("svg"), cls = key.getAttribute("data-series");
		function on() {
			svg.classList.add("series-hl");
			svg.querySelectorAll(".seg." + cls.split(" ")[0]).forEach(function (el) { el.classList.add("hl"); });
			key.classList.add("hl");
		}
		function off() {
			svg.classList.remove("series-hl");
			svg.querySelectorAll(".seg.hl, .key.hl").forEach(function (el) { el.classList.remove("hl"); });
		}
		key.addEventListener("mouseenter", on); key.addEventListener("focus", on);
		key.addEventListener("mouseleave", off); key.addEventListener("blur", off);
	});
})();

(function () {
	var t = document.getElementById("conf-table");
	if (!t || !t.dataset.src) return;
	function mg() {
		var pv = null;
		Array.prototype.forEach.call(t.tBodies[0].rows, function (tr) { var c = tr.cells[0], x = c.textContent.trim(); c.classList.toggle("rep", x === pv); pv = x; });
	}
	mg();
	new MutationObserver(mg).observe(t.tBodies[0], { childList: true });
	var fl = t.dataset.flags.split(" "), im = t.dataset.img;
	var ST = "AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC".split(" ");
	function kv(s) { var o = {}; s.split(",").forEach(function (x) { var p = x.split(":"); o[p[0]] = p[1]; }); return o; }
	var SN = kv("alabama:AL,alaska:AK,arizona:AZ,arkansas:AR,california:CA,colorado:CO,connecticut:CT,delaware:DE,florida:FL,georgia:GA,hawaii:HI,idaho:ID,illinois:IL,indiana:IN,iowa:IA,kansas:KS,kentucky:KY,louisiana:LA,maine:ME,maryland:MD,massachusetts:MA,michigan:MI,minnesota:MN,mississippi:MS,missouri:MO,montana:MT,nebraska:NE,nevada:NV,new hampshire:NH,new jersey:NJ,new mexico:NM,new york:NY,north carolina:NC,north dakota:ND,ohio:OH,oklahoma:OK,oregon:OR,pennsylvania:PA,rhode island:RI,south carolina:SC,south dakota:SD,tennessee:TN,texas:TX,utah:UT,vermont:VT,virginia:VA,washington:WA,west virginia:WV,wisconsin:WI,wyoming:WY,district of columbia:DC,washington dc:DC,washington d.c.:DC");
	var CC = kv("canada:ca,italy:it,germany:de,uk:gb,united kingdom:gb,england:gb,scotland:gb,wales:gb,northern ireland:gb,france:fr,china:cn,hong kong:hk,australia:au,spain:es,portugal:pt,netherlands:nl,the netherlands:nl,japan:jp,greece:gr,austria:at,singapore:sg,south korea:kr,korea:kr,republic of korea:kr,india:in,sweden:se,brazil:br,denmark:dk,taiwan:tw,ireland:ie,czech republic:cz,czechia:cz,israel:il,switzerland:ch,finland:fi,new zealand:nz,mexico:mx,turkey:tr,poland:pl,luxembourg:lu,chile:cl,belgium:be,thailand:th,norway:no,malaysia:my,cyprus:cy,croatia:hr,argentina:ar,vietnam:vn,uae:ae,united arab emirates:ae,morocco:ma,slovenia:si,iceland:is,hungary:hu,estonia:ee,south africa:za,malta:mt,curaçao:cw,curacao:cw,barbados:bb,ukraine:ua,tunisia:tn,rwanda:rw,peru:pe,latvia:lv,dominican republic:do,costa rica:cr,puerto rico:pr,serbia:rs");
	var US = ["usa", "us", "united states", "united states of america"];
	var VK = /\b(hotel|resort|spa|marina|convention cent(?:er|re)|cent(?:er|re)|campus|university|college|hall|inn|lodge|palace)\b/i;
	var MO = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
	var F = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
	function el(n, c, x) { var e = document.createElement(n); if (c) e.className = c; if (x != null) e.textContent = x; return e; }
	function pp(s) {
		var g = s.replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").split(",").map(function (x) { return x.trim(); }).filter(Boolean);
		if (g.length > 1 && VK.test(g[0])) g.shift();
		if (!g.length) return null;
		var c = g.length > 1 ? g[0] : "", r = g.slice(c ? 1 : 0), l = r[r.length - 1], st = null;
		r.forEach(function (x) { var u = SN[x.toLowerCase()] || (ST.indexOf(x.toUpperCase()) >= 0 ? x.toUpperCase() : null); if (u) st = u; });
		if (US.indexOf(l.toLowerCase()) >= 0 || st) return { t: [c, st, "US"].filter(Boolean).join(", "), c: "us", n: "United States" };
		return { t: c ? c + ", " + l : l, c: CC[l.toLowerCase()] || null, n: l };
	}
	function pd(v) { var m = /^(\d{4})-(\d\d)-(\d\d)/.exec(v || ""); return m ? [+m[1], +m[2], +m[3]] : null; }
	function aoe(p) { return Date.UTC(p[0], p[1] - 1, p[2] + 1, 11, 59, 59, 999); }
	function fd(p) { return F.format(new Date(Date.UTC(p[0], p[1] - 1, p[2]))); }
	function st(c) {
		var s = c.date || "", p = pd(s), m = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s*(\d{1,2})?/i.exec(s), y = /\b(20\d\d)\b/.exec(s);
		if (p) return Date.UTC(p[0], p[1] - 1, p[2]);
		return m ? Date.UTC(y ? +y[1] : c.year, MO.indexOf(m[1].toLowerCase()), +(m[2] || 1)) : Date.UTC(c.year, 11, 31);
	}
	function p2(n) { return (n < 10 ? "0" : "") + n; }
	function cd(ms) {
		var m = Math.floor(ms / 6e4), d = Math.floor(m / 1440);
		m %= 1440;
		return d + "d " + p2(Math.floor(m / 60)) + "h " + p2(m % 60) + "m";
	}
	function ok(u) { return /^https?:\/\//.test(u || "") ? u : null; }
	function pick(cs, now) {
		var f = cs.filter(function (c) { var p = pd(c.deadline); return p && aoe(p) >= now; })
			.sort(function (a, b) { return aoe(pd(a.deadline)) - aoe(pd(b.deadline)); });
		if (f.length) return f[0];
		var u = cs.filter(function (c) { return st(c) > now; }).sort(function (a, b) { return !pd(b.deadline) - !pd(a.deadline) || st(a) - st(b) || (pd(b.deadline) ? aoe(pd(b.deadline)) : 0) - (pd(a.deadline) ? aoe(pd(a.deadline)) : 0); });
		return u[0] || null;
	}
	function fill(d) {
		var now = Date.now(), by = {}, tk = [];
		d.forEach(function (c) { (c.venueKeys || []).forEach(function (k) { (by[k] = by[k] || []).push(c); }); });
		Array.prototype.forEach.call(t.tBodies[0].rows, function (tr) {
			var n = tr.cells.length, ce = tr.cells[n - 3], cl = tr.cells[n - 2], cd0 = tr.cells[n - 1];
			var cs = by[tr.dataset.k] || [], c = pick(cs, now), nm = tr.cells[1].textContent.trim();
			cd0.textContent = "";
			cd0.dataset.sort = "–";
			cd0.classList.remove("note");
			if (!c) {
				var lt = cs.slice().sort(function (a, b) { return b.year - a.year; })[0], h = lt && ok(lt.seriesLink || lt.link);
				ce.appendChild(h ? Object.assign(el("a", "", "not announced"), { href: h }) : el("span", "note", "not announced"));
				cd0.appendChild(el("span", "note", "–"));
				return;
			}
			var h = ok(c.link) || ok(c.seriesLink), x = nm + " " + c.year;
			ce.appendChild(h ? Object.assign(el("a", "", x), { href: h }) : document.createTextNode(x));
			var r = /^(Round|Cycle) \d+\/\d+/.exec(c.note || "");
			if (r) ce.appendChild(el("span", "note", " " + r[0].toLowerCase()));
			if (c.estimated) { var e = el("span", "tag est", "estimate"); e.title = "Projected from an earlier edition; no call for papers yet"; ce.append(" ", e); }
			if (c.place) {
				c.place.split(";").forEach(function (s, k) {
					var q = pp(s);
					if (!q) return;
					if (k) cl.append("; ");
					if (q.c && fl.indexOf(q.c) >= 0) {
						var i = el("img", "flag");
						i.src = im + q.c + ".svg"; i.alt = q.n; i.title = q.n; i.width = 16; i.height = 12;
						cl.append(i, " ");
					}
					cl.append(q.t);
				});
			} else cl.appendChild(el("span", "note", "TBA"));
			var p = pd(c.deadline);
			if (!p) { cd0.appendChild(el("span", "note", "TBA")); return; }
			var a = aoe(p), w = el("span", "cd");
			if (a >= now) cd0.dataset.sort = String(a);
			cd0.title = "Closes " + new Date(a).toLocaleString() + " your time";
			cd0.append(el("span", "cd", fd(p) + " AoE"), " · ", w);
			var ab = pd(c.abstractDeadline);
			if (ab && aoe(ab) >= now) cd0.append(el("br"), el("span", "note", "abstract " + fd(ab)));
			tk.push([w, a]);
		});
		function tick() {
			var now = Date.now();
			tk.forEach(function (z) {
				var l = z[1] - now;
				z[0].textContent = l > 0 ? cd(l) : "closed";
				z[0].classList.toggle("soon", l > 0 && l < 7 * 864e5);
				z[0].classList.toggle("note", l <= 0);
			});
		}
		tick();
		setInterval(tick, 15000);
	}
	fetch(t.dataset.src).then(function (r) { if (!r.ok) throw r.status; return r.json(); }).then(fill).catch(function () {
		Array.prototype.forEach.call(t.tBodies[0].rows, function (tr) { tr.cells[tr.cells.length - 1].textContent = "–"; });
		document.getElementById("dl-err").hidden = false;
	});
})();

(function () {
	var r = document.querySelector(".areas-row");
	if (!r) return;
	var s = r.querySelector(".areas-side"), t = r.querySelector(".areas-table"), g = s && s.querySelector("svg.chart");
	if (!t || !g || !g.viewBox.baseVal || !g.viewBox.baseVal.height) return;
	var k = g.viewBox.baseVal.width / g.viewBox.baseVal.height;
	function fit() {
		g.style.maxWidth = "";
		if (getComputedStyle(r).gridTemplateColumns.split(" ").length < 2) return;
		var h = t.offsetHeight - (s.offsetHeight - g.getBoundingClientRect().height);
		g.style.maxWidth = Math.max(h, 240) * k + "px";
	}
	fit();
	window.addEventListener("load", fit);
	window.addEventListener("resize", fit);
})();

document.addEventListener("click", function (e) {
	var b = e.target.closest && e.target.closest("button.more");
	if (!b) return;
	var x = b.previousElementSibling;
	if (!b.dataset.t) b.dataset.t = b.textContent;
	x.hidden = !x.hidden;
	b.textContent = x.hidden ? b.dataset.t : "less";
});

(function () {
	function open(h) {
		var el = h ? document.getElementById(decodeURIComponent(h.slice(1))) : null;
		var d = el && el.closest("details");
		if (d) d.open = true;
		var det = el && el.querySelector("details.digest-detail");
		if (det) det.open = true;
		if (el) el.scrollIntoView({ block: "center" });
	}
	open(location.hash);
	window.addEventListener("hashchange", function () { open(location.hash); });
	document.addEventListener("click", function (e) {
		var a = e.target.closest && e.target.closest("a.scale-item, .digest-groups a[href^='#']");
		if (a) open(a.getAttribute("href"));
	});
	document.querySelectorAll(".digest-charts").forEach(function (box) {
		var p = box.querySelector(".chart.pie"), s = box.querySelector(".chart.scale");
		if (!p || !s) return;
		var key = function (el) { return Array.prototype.find.call(el.classList, function (c) { return c.indexOf("pie-") === 0 && c !== "pie-item"; }); };
		var clr = function () { box.querySelectorAll(".hl").forEach(function (x) { x.classList.remove("hl"); }); };
		var link = function (src, dst, sel) {
			src.querySelectorAll(sel).forEach(function (el) {
				var k = key(el);
				if (!k) return;
				var on = function () {
					clr();
					dst.querySelectorAll("." + k).forEach(function (x) { x.classList.add("hl"); });
				};
				el.addEventListener("mouseenter", on);
				el.addEventListener("focus", on);
				el.addEventListener("mouseleave", clr);
				el.addEventListener("blur", clr);
			});
		};
		link(p, s, ".pie-item");
		link(s, p, ".scale-item");
	});
})();
