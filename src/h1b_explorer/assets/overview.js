/* Approximate label anchors for state aggregates, never individual worksites. */
(function () {
  "use strict";
  const anchors = {
    AL:[-86.8,32.8], AK:[-150,64], AZ:[-111.7,34.2], AR:[-92.4,34.9], CA:[-120,36.8],
    CO:[-105.5,39], CT:[-72.8,41.5], DE:[-75.5,38.9], DC:[-77,38.9], FL:[-81.7,27.9],
    GA:[-83.4,32.6], HI:[-157.8,21.3], ID:[-114.4,44.5], IL:[-89.2,40], IN:[-86.1,40],
    IA:[-93.5,42], KS:[-98.4,38.5], KY:[-85.3,37.6], LA:[-92.1,31.2], ME:[-69,45.4],
    MD:[-76.6,39.4], MA:[-71.8,42.4], MI:[-84.8,43.6], MN:[-94.5,46.1], MS:[-89.7,32.7],
    MO:[-92.5,38.4], MT:[-109.6,47], NE:[-99.7,41.6], NV:[-116.6,39.4], NH:[-71.6,43.9],
    NJ:[-74.5,40.1], NM:[-106,34.5], NY:[-75.6,43], NC:[-79,35.6], ND:[-100.5,47.5],
    OH:[-82.8,40.4], OK:[-97,35.5], OR:[-120.5,44], PA:[-77.8,41], RI:[-71.5,41.7],
    SC:[-80.8,33.8], SD:[-100.2,44.4], TN:[-86.3,35.8], TX:[-99.5,31.4], UT:[-111.7,39.3],
    VT:[-72.7,44.3], VA:[-78,37.6], WA:[-120.6,47.4], WV:[-80.6,38.7], WI:[-89.8,44.6],
    WY:[-107.6,43], PR:[-66.4,18.2]
  };
  function stateMarks(states, cities) {
    const members = new Map();
    for (const city of cities) {
      const code = city.city_id.split("|")[0];
      if (!members.has(code)) members.set(code, []);
      members.get(code).push(city);
    }
    return states.map(row => {
      const items = members.get(row.state);
      const [longitude, latitude] = anchors[row.state] || [items[0].longitude, items[0].latitude];
      return {...row, longitude, latitude, city_id: "state:" + row.state,
        city_label: row.state + " · State totals", members: items, overview: true};
    });
  }

  // Screen-space labels give priority to larger totals. Never move the encodings.
  function labels(marks, viewport, radius, width, height, callouts = []) {
    const xy = marks.map(d => viewport.project([d.longitude, d.latitude]));
    const box = [], output = [];
    for (const label of callouts) {
      const line = label.line.bounds;
      box.push({x:label.x-4, y:label.y-4, w:label.width+8, h:label.height+8},
        {x:line.x, y:line.y, w:line.width, h:line.height},
        {x:label.anchorX-10, y:label.anchorY-10, w:20, h:20});
    }
    const intersects = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    const circles = marks.map((d,i) => {
      const r = radius(d) + 2;
      return {x:xy[i][0]-r, y:xy[i][1]-r, w:2*r, h:2*r};
    });
    for (let i=0; i<Math.min(width < 460 ? 5 : 10, marks.length); i++) {
      const d = marks[i], [x,y] = xy[i], r = radius(d);
      const text = d.state + "  " + d.cases.toLocaleString("en-US");
      const w = text.length*7 + 6, h = 18;
      for (const [dx, dy] of [[0,r+12],[0,-r-12],[r+w/2+3,0],[-r-w/2-3,0],
          [w/3,r+12],[-w/3,r+12],[w/3,-r-12],[-w/3,-r-12]]) {
        const rect = {x:x+dx-w/2,y:y+dy-h/2,w,h};
        if (rect.x < 2 || rect.x+w > width-2 || rect.y < 2 || rect.y+h > height-2) continue;
        if ([...box,...circles].some(other=>intersects(other,rect))) continue;
        box.push(rect);
        output.push({...d, text, offset:[dx,dy]});
        break;
      }
    }
    return output;
  }

  function legend(mode, radius, maximum, groupCounts = [], hasLocators = false) {
    const host = document.getElementById("count-key");
    if (!host) return;
    const local = groupCounts.length > 0;
    const defaults = mode === "state" ? [1000,5000,15000] : [100,1000,5000];
    const samples = local && groupCounts.length <= 3 ? groupCounts
      : defaults[2] <= maximum ? defaults : [...new Set([Math.ceil(maximum/16), Math.ceil(maximum/4), maximum])];
    const key = [mode, local, hasLocators, ...samples.map(n => n + "@" + radius({cases:n}).toFixed(2))].join("/");
    if (key === host.dataset.key) return;
    host.dataset.key = key;
    if (mode === "3d") {
      host.textContent = "Height = mapped filings · Equal column widths carry no data.";
      return;
    }
    const title = document.createElement("strong");
    title.textContent = mode === "state" ? "State filings" : local ? "City filings · group scale" : "City filings";
    const items = samples.map(n => {
      const sample = document.createElement("span");
      const symbol = document.createElement("i");
      symbol.style.width = symbol.style.height = 2 * radius({cases:n}) + "px";
      sample.append(symbol, n.toLocaleString("en-US"));
      return sample;
    });
    host.replaceChildren(title,...items);
    if (hasLocators) {
      const hint = document.createElement("span");
      hint.textContent = "Rings locate small dots";
      host.append(hint);
    }
  }
  window.h1bOverview = {stateMarks, labels, legend};
})();
