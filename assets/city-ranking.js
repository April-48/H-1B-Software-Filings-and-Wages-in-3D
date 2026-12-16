/* Native table buttons use the same explicit city-selection boundary as the map. */
(function () {
  "use strict";
  document.addEventListener("click", event => {
    const button = event.target.closest?.(".city-rank-action");
    if (!button || button.disabled || !window.dash_clientside) return;
    window.dash_clientside.set_props("rank-pick", {data: {
      city_id: button.dataset.cityId, event_id: Date.now()
    }});
  });
})();
