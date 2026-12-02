/* Shared placement for floating details. Coordinates are relative to the viewport. */
(function () {
  "use strict";
  function placePopup(exclusions, viewport, wanted) {
    const pad = 8, gap = 12;
    const visible = exclusions.filter(r => r.right > pad && r.left < viewport.width - pad
      && r.bottom > pad && r.top < viewport.height - pad);
    if (!visible.length) return null;
    const avoid = {left: Math.min(...visible.map(r => r.left)), right: Math.max(...visible.map(r => r.right)),
      top: Math.min(...visible.map(r => r.top)), bottom: Math.max(...visible.map(r => r.bottom))};
    const edge = {left: pad, right: viewport.width - pad, top: pad, bottom: viewport.height - pad};
    const strips = [{...edge, left: Math.max(pad, avoid.right + gap), side: "right"},
      {...edge, right: Math.min(edge.right, avoid.left - gap), side: "left"},
      {...edge, bottom: Math.min(edge.bottom, avoid.top - gap), side: "above"},
      {...edge, top: Math.max(pad, avoid.bottom + gap), side: "below"}];
    const clamp = (value, low, high) => Math.max(low, Math.min(value, high));
    const candidates = strips.filter(r => r.right > r.left && r.bottom > r.top).map(r => {
      const width = Math.min(wanted.width, r.right - r.left);
      const height = Math.min(wanted.height, r.bottom - r.top);
      const x = clamp((avoid.left + avoid.right - width) / 2, r.left, r.right - width);
      const y = clamp((avoid.top + avoid.bottom - height) / 2, r.top, r.bottom - height);
      const readability = Math.min(1, width / Math.min(200, wanted.width)) ** 2
        * Math.min(1, height / Math.min(140, wanted.height));
      return {x, y, width, height, side: r.side,
        score: readability * width * height / (wanted.width * wanted.height)};
    });
    return candidates.sort((a, b) => b.score - a.score)[0] || null;
  }
  window.h1bPopupPosition = {placePopup};
})();
