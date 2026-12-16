"""Exact city/state matches with audited aliases; ambiguous names stay unlocated."""

from pathlib import Path
from zipfile import ZipFile

import pandas as pd


def normalize_name(values: pd.Series) -> pd.Series:
    return (values.astype("string").fillna("").str.normalize("NFKC").str.upper()
            .str.replace(r"\s+", " ", regex=True).str.strip())


def normalize_county(values: pd.Series) -> pd.Series:
    return normalize_name(values).str.replace(r" COUNTY$", "", regex=True)


def locate_cases(cases: pd.DataFrame, gazetteer: Path,
                 aliases_path: Path | None = None,
                 place_overrides_path: Path | None = None) -> pd.DataFrame:
    with ZipFile(gazetteer) as archive:
        names = [name for name in archive.namelist() if name.endswith(".txt")]
        if len(names) != 1:
            raise ValueError("Expected one National Places Gazetteer text file.")
        with archive.open(names[0]) as source:
            header = source.readline().decode("utf-8-sig")
            separator = "|" if "|" in header else "\t"
            source.seek(0)
            places = pd.read_csv(source, sep=separator, dtype="string")
    places.columns = places.columns.str.strip()
    places["state"] = normalize_name(places["USPS"])
    places["city"] = normalize_name(places["NAME"]).str.replace(
        r" (CITY|TOWN|VILLAGE|BOROUGH|CDP|MUNICIPALITY|CONSOLIDATED GOVERNMENT|METROPOLITAN GOVERNMENT)$",
        "", regex=True)
    places["latitude"] = pd.to_numeric(places["INTPTLAT"], errors="coerce")
    places["longitude"] = pd.to_numeric(places["INTPTLONG"], errors="coerce")
    reference = places.copy()
    places = places[["city", "state", "latitude", "longitude"]].drop_duplicates()
    # Do not select an arbitrary representative when names collide in a state.
    places = places[~places.duplicated(["city", "state"], keep=False)]
    located = cases.copy()
    if aliases_path is not None and aliases_path.exists():
        aliases = pd.read_csv(aliases_path, dtype="string").fillna("")
        for column in ("state", "city", "canonical_city"):
            aliases[column] = normalize_name(aliases[column])
        if aliases.duplicated(["city", "state"]).any():
            raise ValueError("City aliases must have unique city/state keys.")
        located = located.merge(aliases, on=["city", "state"], how="left", validate="many_to_one")
        located["city"] = located["canonical_city"].fillna(located["city"])
        located = located.drop(columns="canonical_city")
    located = located.merge(places, on=["city", "state"], how="left", validate="many_to_one")
    located["geography_method"] = "unresolved"
    located.loc[located["latitude"].notna() & located["longitude"].notna(), "geography_method"] = "exact city/state"
    if place_overrides_path is not None and place_overrides_path.exists():
        overrides = pd.read_csv(place_overrides_path, dtype="string").fillna("")
        required = {"city", "state", "county", "geoid"}
        if not required.issubset(overrides) or "GEOID" not in reference:
            raise ValueError("County-qualified place overrides require city, state, county and GEOID references.")
        for column in ("city", "state"):
            overrides[column] = normalize_name(overrides[column])
        overrides["worksite_county"] = normalize_county(overrides["county"])
        if overrides.duplicated(["city", "state", "worksite_county"]).any():
            raise ValueError("Place overrides must have unique city/state/county keys.")
        targets = reference.rename(columns={"GEOID": "geoid", "latitude": "_county_lat", "longitude": "_county_lon"})
        qualified = overrides.merge(targets[["city", "state", "geoid", "_county_lat", "_county_lon"]],
                                    on=["city", "state", "geoid"], how="left", validate="many_to_one")
        if not (qualified["_county_lat"].between(-90, 90) & qualified["_county_lon"].between(-180, 180)).fillna(False).all():
            raise ValueError("A place override does not match a valid Census city/state/GEOID.")
        if "worksite_county" in located:
            located["worksite_county"] = normalize_county(located["worksite_county"])
            located = located.merge(qualified[["city", "state", "worksite_county", "_county_lat", "_county_lon"]],
                                    on=["city", "state", "worksite_county"], how="left", validate="many_to_one")
            resolved = (located["latitude"].isna() & located["longitude"].isna()
                        & located["_county_lat"].notna() & located["_county_lon"].notna())
            located.loc[resolved, "latitude"] = located.loc[resolved, "_county_lat"]
            located.loc[resolved, "longitude"] = located.loc[resolved, "_county_lon"]
            located.loc[resolved, "geography_method"] = "reviewed worksite county"
            located = located.drop(columns=["_county_lat", "_county_lon"])
    located["city_id"] = located["state"] + "|" + located["city"]
    located["city_label"] = located["city"].str.title() + ", " + located["state"]
    located["located"] = (located["latitude"].between(-90, 90)
                          & located["longitude"].between(-180, 180)).fillna(False).astype(bool)
    return located
