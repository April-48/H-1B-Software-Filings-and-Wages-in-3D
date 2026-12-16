"""Optional browser smoke check for the included reviewed snapshot.

Requires Playwright, Chrome and a server on localhost:8051.
The test uses the default offline map and never requests public tiles.
"""
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def expect_charts_to_fit(page, selector):
    """Wait for the visible Plotly canvases to fit their containers after a tab change."""
    page.wait_for_function(
        """selector => {
            const charts = [...document.querySelectorAll(selector + ' .dash-graph')];
            return charts.length && charts.every(chart => {
                const svg = chart.querySelector('svg.main-svg');
                return svg && chart.clientWidth > 0 &&
                       Math.abs(svg.getBoundingClientRect().width - chart.clientWidth) <= 2 &&
                       Math.abs(svg.getBoundingClientRect().height - chart.clientHeight) <= 2;
            });
        }""",
        arg=selector,
    )


def run():
    (ROOT / "artifacts").mkdir(exist_ok=True)
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome", headless=True,
                                    args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
        page = browser.new_page(viewport={"width": 1500, "height": 1100})
        errors, remote = [], []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("request", lambda request: remote.append(request.url)
                if not request.url.startswith(("http://127.0.0.1:8051", "data:", "blob:")) else None)
        page.goto("http://127.0.0.1:8051/?basemap=offline", wait_until="networkidle")
        expect(page.locator("#metrics")).to_contain_text("111,508")
        expect(page.locator("#map-basemap-status")).to_have_text("Offline state map")
        expect(page.locator("#map-overlay-top-down")).to_have_attribute("aria-pressed", "true")
        assert page.locator(".map-error").count() == 0

        expect(page.locator("#count-key")).to_contain_text("State filings")
        expect(page.locator("#scatter-note")).to_contain_text("154 cities")
        expect(page.get_by_role("tab", selected=True)).to_have_text("Cities")
        expect(page.get_by_role("tabpanel")).to_have_count(1)
        expect(page.locator("#advanced-analysis > summary")).to_be_visible()
        expect(page.locator("#sensitivity-chart")).to_be_hidden()
        page.locator("#demo-bay").click()
        expect(page.locator("#map-overlay-tilt")).to_have_attribute("aria-pressed", "true")
        expect(page.locator("#map-inspector")).to_contain_text("Mountain View")
        page.locator("#demo-nearby").click()
        expect(page.locator("#comparison-label")).to_contain_text("9,266 cases")
        page.wait_for_function("parseFloat(document.getElementById('map-overlay-view').textContent.split(' ')[1]) > 8")
        page.locator("#map-fullscreen").click()
        expect(page.locator("#map-fullscreen")).to_have_attribute("aria-expanded", "true")
        expect(page.locator(".city-count-chart")).to_be_visible()
        page.locator("#toggle-counts").click()
        expect(page.locator(".city-count-chart")).to_be_hidden()
        page.locator("#toggle-counts").click()
        expect(page.locator(".city-count-chart")).to_be_visible()
        page.locator("#map-overlay-tilt").click()
        expect(page.locator("#map-overlay-tilt")).to_have_attribute("aria-pressed", "true")
        page.locator("#map-overlay-top-down").click()
        expect(page.locator("#map-overlay-top-down")).to_have_attribute("aria-pressed", "true")
        page.keyboard.press("Escape")
        expect(page.locator("#map-fullscreen")).to_have_attribute("aria-expanded", "false")

        page.locator("#demo-national").click()
        expect(page.locator("#comparison-label")).to_contain_text("18,115 cases")
        expect(page.locator("#city-detail")).to_contain_text("Austin")
        expect(page.locator("#map-inspector")).to_contain_text("D · San Francisco")
        expect(page.locator(".map-city-callout")).to_have_count(4)
        expect(page.locator("#map-overlay-context")).to_have_attribute("aria-pressed", "false")
        labels = page.locator(".map-city-callout").evaluate_all("nodes => nodes.map(node => {const r=node.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}})")
        for index, a in enumerate(labels):
            for b in labels[index+1:]:
                assert a["x"]+a["w"] <= b["x"] or b["x"]+b["w"] <= a["x"] or a["y"]+a["h"] <= b["y"] or b["y"]+b["h"] <= a["y"]
        page.get_by_role("tab", name="Employers").click()
        expect(page.locator("#employer-chart")).to_be_visible()
        expect(page.locator("#concentration-chart")).to_be_visible()
        expect_charts_to_fit(page, "#view-employers")
        expect(page.locator(".entity-scope-note")).to_contain_text("legal names")
        page.locator("#tab-employers").press("ArrowRight")
        expect(page.locator("#wage-chart")).to_be_visible()
        expect_charts_to_fit(page, "#view-pay")
        page.locator("#tab-pay").press("End")
        expect(page.locator("#level-chart")).to_be_visible()
        expect_charts_to_fit(page, "#view-levels")
        expect(page.get_by_role("tabpanel")).to_have_count(1)
        expect(page.locator("#comparison-label")).to_contain_text("18,115 cases")
        expect(page.locator("#level-quality")).to_contain_text("1,379/6,378 (21.6%)")
        page.get_by_role("radio", name="Known levels only", exact=True).check()
        expect(page.locator("#level-quality")).to_contain_text("Percentages use known cases only")
        page.locator("#advanced-analysis > summary").click()
        expect(page.locator("#sensitivity-chart")).to_be_visible()
        expect_charts_to_fit(page, "#advanced-analysis")
        expect(page.locator("#sensitivity-note")).to_contain_text("1,308 of 5,087")
        expect(page.locator("#sensitivity-note")).to_contain_text("$160,805")
        csv_link = page.get_by_role("link", name="Download selected city counts and median pay as CSV")
        assert "Paired%20range%20cases" in csv_link.get_attribute("href")
        page.screenshot(path=str(ROOT / "artifacts/review-four-city.png"), full_page=True)

        page.locator("#demo-cities").click()
        expect(page.locator("#tab-levels")).to_have_attribute("aria-selected", "true")
        page.get_by_role("tab", name="Employers").click()
        expect(page.locator("#concentration-note")).to_contain_text("80.3%")
        expect(page.locator("#concentration-note")).to_contain_text("35.0%")
        expect(page.locator("#sensitivity-title")).to_contain_text("switch places")
        page.locator("#explorer-filters > summary").click()
        page.locator("#reset").click()
        expect(page.locator("#comparison-label")).to_contain_text("United States")
        expect(page.locator("#tab-cities")).to_have_attribute("aria-selected", "true")
        expect(page.locator("#sensitivity-chart")).to_be_hidden()
        expect(page.locator("#map-overlay-wheel")).to_have_attribute("aria-pressed", "false")
        page.locator("#wage-max").fill("1")
        page.locator("#wage-max").press("Tab")
        expect(page.locator("#coverage-note")).to_contain_text("no cases")
        page.locator("#wage-min").fill("2")
        page.locator("#wage-min").press("Tab")
        expect(page.locator("#query-error")).to_contain_text("Minimum wage cannot exceed maximum wage")
        page.locator("#reset").click()
        expect(page.locator("#metrics")).to_contain_text("111,508")
        chooser = page.locator("#city-browser")
        expect(chooser).to_be_visible()
        search = chooser.get_by_role("searchbox", name="Search cities", exact=True)
        search.fill("New York")
        chooser.get_by_role("button", name="Add New York, NY to comparison", exact=True).click()
        expect(page.locator("#comparison-label")).to_contain_text("New York, NY")
        expect(page.locator("#count-key")).to_contain_text("State filings")
        expect(page.locator(".map-city-compact strong")).to_have_text("New York, NY")
        page.locator("#map-clear-cities").click()
        expect(page.locator("#comparison-label")).to_contain_text("United States")
        expect(page.locator(".map-city-callout")).to_have_count(0)
        search.fill("Seattle")
        chooser.get_by_role("button", name="Add Seattle, WA to comparison", exact=True).click()
        expect(chooser.get_by_role("button", name="Remove Seattle, WA from comparison", exact=True)).to_be_visible()
        search.fill("Bellevue")
        chooser.get_by_role("button", name="Add Bellevue, WA to comparison", exact=True).click()
        expect(page.locator("#comparison-label")).to_contain_text("9,266 cases")
        expect(page.locator(".map-city-compact")).to_have_count(2)
        expect(chooser).to_be_visible()
        expect(page.locator("#count-key")).to_contain_text("State filings")
        expect(page.locator("#map-overlay-context")).to_be_hidden()
        search.fill("Seattle")
        chooser.get_by_role("button", name="Remove Seattle, WA from comparison", exact=True).click()
        expect(chooser.get_by_role("button", name="Add Seattle, WA to comparison", exact=True)).to_be_enabled()
        search.fill("")
        expect(chooser).to_be_visible()
        expect(chooser.get_by_role("button", name="Remove selected Bellevue, WA", exact=True)).to_be_visible()
        page.locator("#map-clear-cities").click()
        for city in ("Seattle, WA", "Sunnyvale, CA", "San Francisco, CA", "Mountain View, CA"):
            chooser.get_by_role("button", name=f"Add {city} to comparison", exact=True).click()
            expect(chooser.get_by_role("button", name=f"Remove selected {city}", exact=True)).to_be_visible()
        expect(page.locator("#count-key")).to_contain_text("State filings")
        expect(page.locator(".map-city-compact")).to_have_count(4)
        page.locator("#map-fit-cities").click()
        expect(page.locator(".map-city-callout")).to_have_count(4)
        expect(page.locator(".map-city-callout[data-city-id='CA|MOUNTAIN VIEW']")).to_contain_text("2,599 mapped cases")
        expect(page.locator("#map-location-status")).to_contain_text("D · Mountain View, CA: 2,599 of 2,603")
        expect(chooser.get_by_role("button", name="Locate Mountain View, CA on map", exact=True)).to_be_enabled()
        page.set_viewport_size({"width": 390, "height": 900})
        for view in ("employers", "pay", "levels", "cities"):
            page.locator("#tab-" + view).click()
            expect(page.locator("#view-" + view)).to_be_visible()
            expect_charts_to_fit(page, "#view-" + view)
            page.wait_for_function("document.documentElement.scrollWidth <= innerWidth + 1")
        page.screenshot(path=str(ROOT / "artifacts/review-mobile.png"), full_page=True)
        assert not errors, errors
        assert not remote, remote
        print("Passed: 2D default, opt-in 3D, close-city fit, fullscreen, four-city comparison, direct city chooser, consecutive selection/removal, N/A denominator, endpoint sensitivity, CSV scope, empty/error states and mobile overflow.")
        browser.close()


if __name__ == "__main__":
    run()
