"""Application orchestration; the UI depends on this boundary, not SQL."""

from h1b_explorer.data.repository import Repository
from h1b_explorer.domain import Filters


class ExplorerService:
    def __init__(self, repository: Repository):
        self.repository = repository

    def explore(self, dataset_id: str, filters: Filters) -> dict:
        result = self.repository.explore(dataset_id, filters)
        manifest = self.repository.snapshot(dataset_id).manifest
        return {**result, "manifest": manifest,
                "filters": {"employer": filters.employer, "wage_min": filters.wage_min,
                            "wage_max": filters.wage_max},
                "baseline_max_state_cases": self.repository.options(dataset_id)["max_state_cases"],
                "baseline_max_cases": self.repository.options(dataset_id)["max_cases"],
                "color_range": self.repository.options(dataset_id)["color"],
                "scopes": [city.split("|", 1)[1].title() + ", " + city.split("|", 1)[0]
                           for city in filters.cities] if filters.cities else ["United States"]}
