"""Optional real-browser smoke check. Needs Chrome, playwright and a running app.

Run: pip install playwright; python scripts/check_browser.py
Screenshots go to the ignored artifacts/ directory. No synthetic data is served.
"""

from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def run():
    (ROOT / "artifacts").mkdir(exist_ok=True)
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome", headless=True,
                                    args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
        page = browser.new_page(viewport={"width": 1500, "height": 1100}, device_scale_factor=1)
        errors, console_errors, remote_requests = [], [], []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("console", lambda message: console_errors.append(message.text) if message.type == "error" else None)
        page.on("request", lambda request: remote_requests.append(request.url)
                if not request.url.startswith(("http://127.0.0.1:8051", "data:", "blob:")) else None)
        # Keep automated browser checks off public map-tile services.
        # Live street detail is checked manually in the visible preview.
        page.goto("http://127.0.0.1:8051/?basemap=offline", wait_until="networkidle")
        expect(page.locator("#metrics")).to_contain_text("111,508")
        page.wait_for_selector("#city-map canvas")
        page.wait_for_selector("#employer-chart .barlayer .point")
        expect(page.locator("#view-insights")).to_contain_text("Seattle, WA leads mapped filings")
        expect(page.locator("#view-insights")).to_contain_text("24.6%")
        page.locator("#map-settings > summary").click()
        page.locator("#explorer-filters > summary").click()
        assert page.locator(".map-error").count() == 0
        expect(page.locator("#map-basemap-status")).to_have_text("Offline state map")
        expect(page.locator("#map-mode-pan")).to_have_attribute("aria-pressed", "true")
        expect(page.locator("#map-overlay-pan")).to_have_attribute("aria-pressed", "true")
        expect(page.locator("#map-pitch")).to_have_value("60")
        # Searchable city comparison is visible without opening the filter drawer.
        expect(page.locator("#city-a")).to_contain_text("Search first city")
        expect(page.locator("#city-b")).to_be_disabled()
        page.locator("#city-a").click()
        page.get_by_role("searchbox").fill("New York")
        page.get_by_role("option", name="New York, NY (5,087)", exact=True).click()
        page.locator("#street-city-a").click()
        expect(page.locator("#map-pitch")).to_have_value("55")
        expect(page.locator("#map-zoom-value")).to_have_text("Zoom 14.0")
        expect(page.locator("#metrics")).to_contain_text("111,508")
        page.locator("#map-zoom-in").click()
        page.locator("#map-zoom-in").click()
        expect(page.locator("#map-zoom-value")).to_have_text("Zoom 16.0")

        # Fullscreen retains the renderer, controls and filters, including in embeds.
        page.locator("#map-fullscreen").click()
        expect(page.locator("#map-fullscreen")).to_have_attribute("aria-expanded", "true")
        page.wait_for_function("document.getElementById('map-stage').clientHeight >= innerHeight - 1")
        assert page.locator("#map-overlay-controls").bounding_box()["y"] < page.locator("#city-map").bounding_box()["y"]
        before_zoom = float(page.locator("#map-zoom-value").inner_text().split()[1])
        page.locator("#map-overlay-zoom-out").click()
        expect(page.locator("#map-zoom-value")).to_have_text(f"Zoom {before_zoom - 1:.1f}")
        page.locator("#map-overlay-zoom-in").click()
        expect(page.locator("#map-zoom-value")).to_have_text(f"Zoom {before_zoom:.1f}")
        expect(page.locator("#metrics")).to_contain_text("111,508")
        page.locator("#map-fullscreen").press("Escape")
        expect(page.locator("#map-fullscreen")).to_have_attribute("aria-expanded", "false")
        page.locator("#clear-cities").click()
        expect(page.locator("#city-a")).to_contain_text("Search first city")
        expect(page.locator("#comparison-label")).to_contain_text("United States")
        page.locator("#map-reset-view").click()

        # Native sliders expose the complete rotation and tilt ranges to the keyboard.
        page.locator("#map-bearing").focus()
        page.locator("#map-bearing").press("Home")
        expect(page.locator("#map-bearing")).to_have_value("0")
        page.locator("#map-bearing").press("End")
        expect(page.locator("#map-bearing")).to_have_value("360")
        page.locator("#map-pitch").focus()
        page.locator("#map-pitch").press("End")
        expect(page.locator("#map-pitch")).to_have_value("80")
        page.locator("#map-reset-view").click()
        expect(page.locator("#map-pitch")).to_have_value("60")

        # Dragging pans by default. Rotate mode still supports a plain left-button drag.
        page.locator("#map-mode-rotate").click()
        page.locator("#city-map").scroll_into_view_if_needed()
        bounds = page.locator("#city-map").bounding_box()
        x, y = bounds["x"] + bounds["width"]*.6, bounds["y"] + bounds["height"]*.65
        before = page.locator("#map-bearing").input_value()
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x + 130, y - 25, steps=12)
        page.mouse.up()
        expect(page.locator("#map-bearing")).not_to_have_value(before)
        page.locator("#map-mode-pan").click()
        expect(page.locator("#map-mode-pan")).to_have_attribute("aria-pressed", "true")
        page.locator("#map-reset-view").click()
        expect(page.locator("#map-mode-pan")).to_have_attribute("aria-pressed", "true")
        page.screenshot(path=str(ROOT / "artifacts/overview.png"), full_page=True)

        def select_city(name, slot):
            page.locator(f"#city-{slot}").click()
            page.get_by_role("searchbox").fill(name)
            page.get_by_role("option", name=name, exact=False).first.click()
            page.keyboard.press("Escape")

        select_city("New York, NY", "a")
        select_city("Seattle, WA", "b")
        expect(page.locator("#comparison-label")).to_contain_text("11,465 cases")
        expect(page.locator("#city-detail")).to_contain_text("5,087 cases")
        expect(page.locator("#city-detail")).to_contain_text("6,378 cases")
        expect(page.locator("#view-insights")).to_contain_text("Difference in city medians")
        expect(page.locator("#view-insights")).to_contain_text("$10,786")
        expect(page.locator("#metrics")).to_contain_text("111,508")
        page.screenshot(path=str(ROOT / "artifacts/compare-new-york-seattle.png"), full_page=True)
        select_city("Austin, TX", "b")
        expect(page.locator("#comparison-label")).to_contain_text("8,466 cases")
        expect(page.locator("#city-b")).to_contain_text("Austin, TX")
        select_city("Seattle, WA", "b")
        expect(page.locator("#comparison-label")).to_contain_text("11,465 cases")

        page.locator("#wage-range").get_by_text("Full range with extremes", exact=True).click()
        page.wait_for_function("document.querySelector('#wage-chart .js-plotly-plot')._fullLayout.yaxis.range[1] > 600000")
        page.locator("#reset").click()
        expect(page.locator("#comparison-label")).to_contain_text("United States")

        # Click the actual rendered top of Seattle's column using the public viewport API.
        page.locator("#city-map").scroll_into_view_if_needed()
        point = page.locator("#city-map").evaluate("""element => {
            const r=element.getBoundingClientRect();
            const v=new deck.WebMercatorViewport({width:r.width,height:r.height,
                longitude:-97,latitude:38,zoom:3.35+Math.log2(r.width/900),
                pitch:Number(document.getElementById('map-pitch').value),
                bearing:Number(document.getElementById('map-bearing').value)});
            const p=v.project([-122.351538,47.619335,1000000]);
            return {x:r.x+p[0],y:r.y+p[1]};
        }""")
        page.mouse.move(point["x"], point["y"])
        expect(page.locator("#map-hover-popup")).to_be_visible()
        expect(page.locator("#map-hover-popup")).to_contain_text("Seattle, WA")
        page.mouse.click(point["x"], point["y"])
        expect(page.locator("#comparison-label")).to_contain_text("Seattle, WA")
        page.locator("#reset").click()
        expect(page.locator("#comparison-label")).to_contain_text("United States")

        # Pinning preserves context; only the separate explicit action filters cases.
        bar = page.locator("#employer-chart .barlayer .point path").first
        bar.scroll_into_view_if_needed()
        bounds = bar.bounding_box()
        page.mouse.click(bounds["x"] + bounds["width"] / 2, bounds["y"] + bounds["height"] / 2)
        expect(page.locator("#employer-chart-detail")).to_have_attribute("data-pinned", "true")
        expect(page.locator("#employer")).to_contain_text("All employers")
        page.get_by_role("button", name="Filter this employer", exact=True).click()
        expect(page.locator("#employer")).not_to_contain_text("All employers")
        expect(page.locator("#metrics")).not_to_contain_text("111,508")
        page.locator("#reset").click()
        expect(page.locator("#metrics")).to_contain_text("111,508")
        page.locator("#wage-max").fill("1")
        page.locator("#wage-max").press("Tab")
        expect(page.locator("#employer-chart")).to_contain_text("No employers match")
        expect(page.locator("#wage-chart")).to_contain_text("No wage records")
        page.locator("#wage-min").fill("2")
        page.locator("#wage-min").press("Tab")
        expect(page.locator("#query-error")).to_contain_text("Minimum wage cannot exceed maximum wage")
        page.locator("#reset").click()
        expect(page.locator("#metrics")).to_contain_text("111,508")
        expect(page.locator("#query-error")).to_be_empty()

        page.set_viewport_size({"width": 390, "height": 900})
        page.wait_for_function("document.documentElement.scrollWidth <= innerWidth + 1")
        page.screenshot(path=str(ROOT / "artifacts/mobile.png"), full_page=True)
        assert not errors, errors
        assert not console_errors, console_errors
        assert not remote_requests, remote_requests
        print("Passed: 360-degree rotation, tilt, actual drag rotation, pan mode, camera reset, real map picking, double-city selection, selection limit, pay range, employer bar filter, reset, empty/error states, mobile width and local-only assets.")
        browser.close()


if __name__ == "__main__":
    run()
