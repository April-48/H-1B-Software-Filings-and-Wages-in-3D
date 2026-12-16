/* Screen-space grouping and label placement; source coordinates stay unchanged. */
(function () {
  "use strict";

  function groupCities(cities, project, unproject, radius, width, height, zoom) {
    if (!project || !unproject) return {cities, groups: []};
    const distance = zoom < 6 ? 38 : zoom < 10 ? 30 : 20;
    const cells = new Map();
    const groups = [];
    const sorted = [...cities].sort((a, b) => b.cases - a.cases || a.city_id.localeCompare(b.city_id));
    for (const city of sorted) {
      const [x, y] = project([city.longitude, city.latitude]);
      if (!Number.isFinite(x + y) || x < -40 || y < -40 || x > width + 40 || y > height + 40) continue;
      const col = Math.floor(x / distance), row = Math.floor(y / distance);
      let nearest = null, closest = distance;
      for (let i = col - 1; i <= col + 1; i++) for (let j = row - 1; j <= row + 1; j++) {
        for (const group of cells.get(`${i},${j}`) || []) {
          const gap = Math.hypot(x - group.seed[0], y - group.seed[1]);
          if (gap < closest) {closest = gap; nearest = group;}
        }
      }
      if (nearest) nearest.members.push({city, point: [x, y]});
      else {
        const group = {seed: [x, y], members: [{city, point: [x, y]}]};
        const key = `${col},${row}`;
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key).push(group);
        groups.push(group);
      }
    }
    function measure(group) {
      const total = group.members.reduce((sum, member) => sum + member.city.cases, 0);
      group.x = group.members.reduce((sum, member) => sum + member.point[0] * member.city.cases, 0) / total;
      group.y = group.members.reduce((sum, member) => sum + member.point[1] * member.city.cases, 0) / total;
      group.radius = group.members.length === 1 ? radius(group.members[0].city)
        : 19;
    }
    groups.forEach(measure);
    // Merge touching group badges too, including groups across a grid boundary.
    let changed = true;
    while (changed) {
      changed = false;
      for (let i = 0; i < groups.length; i++) for (let j = i + 1; j < groups.length; j++) {
        const a = groups[i], b = groups[j];
        if (Math.hypot(a.x - b.x, a.y - b.y) >= a.radius + b.radius + 5) continue;
        a.members.push(...b.members);
        measure(a);
        groups.splice(j--, 1);
        changed = true;
      }
    }
    const singles = [], clusters = [];
    for (const group of groups) {
      if (group.members.length === 1) {singles.push(group.members[0].city); continue;}
      const members = group.members.map(member => member.city);
      const [longitude, latitude] = unproject([group.x, group.y]);
      clusters.push({cluster: true, members, longitude, latitude, radius: group.radius,
        city_id: `group:${members.map(city => city.city_id).sort().join(";")}`,
        city_label: `${members.length} nearby cities`, cases: members.reduce((sum, city) => sum + city.cases, 0)});
    }
    return {cities: singles, groups: clusters};
  }

  function overlap(a, b) {
    return Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x))
      * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
  }

  function connector(point, box) {
    const x = Math.max(box.x, Math.min(box.x + box.width, point.x));
    const y = Math.max(box.y, Math.min(box.y + box.height, point.y));
    // Reserve the line as well as the label, so a state total cannot cross it.
    return {x, y, bounds: {x: Math.min(x, point.x) - 2, y: Math.min(y, point.y) - 2,
      width: Math.abs(point.x - x) + 4, height: Math.abs(point.y - y) + 4}};
  }

  function placeLabels(points, width, height, {compact = false, obstacles = []} = {}) {
    const labelHeight = compact ? 30 : 48, padding = 10;
    const placed = [];
    const marks = points.map(point => ({x: point.x - point.radius - 6, y: point.y - point.radius - 6,
      width: 2 * point.radius + 12, height: 2 * point.radius + 12}));
    for (const point of points) {
      const edge = compact ? 0 : 20;
      if (point.x < -edge || point.x > width + edge || point.y < -edge || point.y > height + edge) continue;
      const labelWidth = compact
        ? Math.min(width - 2 * padding, 232, Math.max(100, 45 + 6.5 * point.city.city_label.length))
        : Math.min(166, Math.max(112, width * .4));
      const gap = point.radius + 14;
      const positions = [[gap, -labelHeight / 2], [-gap - labelWidth, -labelHeight / 2],
        [-labelWidth / 2, -gap - labelHeight], [-labelWidth / 2, gap],
        [gap, -gap - labelHeight], [-gap - labelWidth, -gap - labelHeight],
        [gap, gap], [-gap - labelWidth, gap]];
      // Extra vertical lanes keep callouts distinct even for identical coordinates.
      for (let lane = 1; lane <= points.length; lane++) {
        positions.push([gap, -labelHeight / 2 + lane * (labelHeight + 8)],
          [-gap - labelWidth, -labelHeight / 2 - lane * (labelHeight + 8)]);
      }
      // At national scale the coast can be too dense for side-by-side labels.
      // Stack names above/below the true positions, leaving state circles free.
      if (compact) {
        for (let lane = 0; lane < 5; lane++) {
          const offset = gap + lane * (labelHeight + 7);
          for (const dx of [-labelWidth / 2, -20, 20 - labelWidth]) {
            positions.push([dx, -offset - labelHeight], [dx, offset]);
          }
        }
      }
      let best = null, score = Infinity;
      for (const [dx, dy] of positions) {
        const raw = {x: point.x + dx, y: point.y + dy};
        const box = {x: Math.max(padding, Math.min(width - labelWidth - padding, raw.x)),
          y: Math.max(padding, Math.min(height - labelHeight - padding, raw.y)),
          width: labelWidth, height: labelHeight};
        const line = connector(point, box);
        const collisions = [...placed, ...marks].reduce((sum, prior) => sum + overlap(box, prior), 0);
        const crossed = compact && placed.some(prior =>
          overlap(line.bounds, prior) || overlap(box, prior.line.bounds));
        const covered = obstacles.reduce((sum, prior) => sum + overlap(box, prior), 0);
        const cost = collisions * 100000 + covered * 1000 + (crossed ? 500 : 0)
          + Math.hypot(raw.x - box.x, raw.y - box.y) * (compact ? .2 : 10)
          + Math.hypot(box.x + labelWidth / 2 - point.x, box.y + labelHeight / 2 - point.y);
        if (cost < score) {score = cost; best = {...box, line};}
      }
      placed.push({...point, ...best});
    }
    return placed;
  }

  function mount(canvas, onZoom, onPreview = () => {}) {
    const host = document.createElement("div");
    host.className = "map-city-labels";
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.classList.add("map-label-leaders");
    svg.setAttribute("aria-hidden", "true");
    host.append(svg);
    canvas.append(host);
    const labels = new Map();
    let pinLabels = [];
    let activePin = null;
    // The SVG must stay click-through. Empty map areas don't reliably produce
    // layer picks, so check the actual diamond footprint on the container.
    function changePin(next) {
      if (next === activePin) return;
      if (activePin) onPreview(activePin, false, canvas);
      activePin = next;
      if (next) onPreview(next, true, canvas);
    }
    function trackPin(event) {
      if (!pinLabels.length || event.pointerType === "touch") return;
      const rect = canvas.getBoundingClientRect();
      const x = event.clientX - rect.left, y = event.clientY - rect.top;
      changePin(pinLabels.find(({point}) => Math.abs(x - point.anchorX) + Math.abs(y - point.anchorY) <= 9) || null);
    }
    function leavePin() {changePin(null);}
    canvas.addEventListener("pointermove", trackPin, true);
    canvas.addEventListener("pointerleave", leavePin);
    return {
      render(points, width, height, options = {}) {
        svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
        const active = new Set();
        const lines = [], pins = [];
        const placed = placeLabels(points, width, height, options);
        pinLabels = [];
        for (const point of placed) {
          const {city} = point;
          active.add(city.city_id);
          let label = labels.get(city.city_id);
          if (!label) {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "map-city-callout";
            button.dataset.cityId = city.city_id;
            button.setAttribute("aria-description", "Zoom to this city");
            button.addEventListener("pointerenter", event => {
              if (event.pointerType !== "touch") onPreview(label, true);
            });
            button.addEventListener("pointerleave", () => onPreview(label, false));
            button.addEventListener("focus", () => onPreview(label, true));
            button.addEventListener("blur", () => onPreview(label, false));
            button.addEventListener("click", event => {event.stopPropagation(); onZoom(label.city);});
            const badge = document.createElement("span");
            badge.className = "map-city-letter";
            const text = document.createElement("span");
            const name = document.createElement("strong");
            const value = document.createElement("span");
            text.append(name, value);
            button.append(badge, text);
            label = {button, badge, name, value};
            labels.set(city.city_id, label);
            host.append(button);
          }
          label.city = city;
          label.point = point;
          label.neighbors = placed.filter(other => other !== point);
          label.button.classList.toggle("map-city-compact", Boolean(options.compact));
          const color = `rgb(${city.comparison_color.join(",")})`;
          label.button.style.left = `${point.x}px`;
          label.button.style.top = `${point.y}px`;
          label.button.style.width = `${point.width}px`;
          label.button.style.setProperty("--city-accent", color);
          label.badge.textContent = String.fromCharCode(65 + city.selection_index);
          label.name.textContent = city.city_label;
          label.value.textContent = options.compact ? "" : `${new Intl.NumberFormat("en-US").format(city.cases)} ${city.unmapped_cases ? "mapped cases" : "cases · zoom in ↗"}`;
          const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
          // When a city belongs to a group, stop at the edge of the badge.
          const dx = point.line.x - point.anchorX, dy = point.line.y - point.anchorY;
          const trim = options.compact && !options.pins ? Math.min(1, point.radius / (Math.hypot(dx, dy) || 1)) : 0;
          line.setAttribute("x1", point.anchorX + trim * dx);
          line.setAttribute("y1", point.anchorY + trim * dy);
          line.setAttribute("x2", point.line.x);
          line.setAttribute("y2", point.line.y);
          line.setAttribute("stroke", color);
          lines.push(line);
          if (options.pins) {
            pinLabels.unshift(label);
            const pin = document.createElementNS("http://www.w3.org/2000/svg", "path");
            pin.setAttribute("d", `M ${point.anchorX} ${point.anchorY - 7} l 7 7 -7 7 -7 -7 Z`);
            pin.setAttribute("fill", color);
            pins.push(pin);
          }
        }
        svg.replaceChildren(...lines, ...pins);
        if (activePin && !pinLabels.includes(activePin)) leavePin();
        for (const [id, label] of labels) if (!active.has(id)) {
          onPreview(label, false);
          label.button.remove();
          labels.delete(id);
        }
        return placed;
      },
      destroy() {
        canvas.removeEventListener("pointermove", trackPin, true);
        canvas.removeEventListener("pointerleave", leavePin);
        host.remove();
      }
    };
  }

  window.h1bMapLayout = {groupCities, placeLabels, mount};
})();
