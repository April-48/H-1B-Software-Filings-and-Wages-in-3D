"""Small, immutable contracts shared by queries and UI; no Dash dependency."""

import math
from dataclasses import dataclass

WAGE_LEVELS = ("I", "II", "III", "IV", "N/A")


@dataclass(frozen=True)
class Filters:
    employer: str | None = None
    wage_min: float | None = None
    wage_max: float | None = None
    cities: tuple[str, ...] = ()

    def __post_init__(self) -> None:
        if len(self.cities) > 4 or len(set(self.cities)) != len(self.cities):
            raise ValueError("Choose at most four different cities.")
        for value in (self.wage_min, self.wage_max):
            if value is not None and (not math.isfinite(value) or value < 0):
                raise ValueError("Wages must be finite, nonnegative numbers.")
        if self.wage_min is not None and self.wage_max is not None:
            if self.wage_min > self.wage_max:
                raise ValueError("Minimum wage cannot exceed maximum wage.")


def toggle_city(selected: list[str] | None, city_id: str) -> tuple[list[str], str]:
    current = list(dict.fromkeys(selected or []))[:4]
    if city_id in current:
        return [city for city in current if city != city_id], ""
    if len(current) == 4:
        return current, "Four cities are selected. Remove one before adding another."
    return current + [city_id], ""
