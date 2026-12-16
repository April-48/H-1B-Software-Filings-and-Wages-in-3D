"""Read-only, parameterized DuckDB queries. Each request owns its connection."""

import json
from contextlib import contextmanager
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

import duckdb

from h1b_explorer.config import DatasetSpec, Settings
from h1b_explorer.domain import Filters


@dataclass(frozen=True)
class Snapshot:
    path: Path
    manifest: dict

    @property
    def token(self) -> tuple[str, int, int]:
        stat = self.path.stat()
        return str(self.path), stat.st_mtime_ns, stat.st_size


def records(connection, sql: str, parameters: list | None = None) -> list[dict]:
    result = connection.execute(sql, parameters or [])
    names = ["scope" if item[0] == "group_name" else item[0] for item in result.description]
    return [dict(zip(names, row, strict=True)) for row in result.fetchall()]


class Repository:
    def __init__(self, settings: Settings):
        self.settings = settings
        self.snapshots: dict[str, Snapshot] = {}
        for manifest_path in sorted(settings.data_dir.glob("*/manifest.json"), reverse=True):
            if manifest_path.parent.name.startswith("."):
                continue
            manifest = json.loads(manifest_path.read_text())
            DatasetSpec.parse(manifest["dataset_id"])
            if manifest.get("schema_version") != 1:
                raise ValueError(f"Unsupported dataset schema in {manifest_path}")
            path = manifest_path.parent / "cases.parquet"
            if not path.is_file():
                raise FileNotFoundError(f"Missing processed data: {path}")
            self.snapshots[manifest["dataset_id"]] = Snapshot(path, manifest)

    def snapshot(self, dataset_id: str) -> Snapshot:
        try:
            return self.snapshots[dataset_id]
        except KeyError as error:
            raise ValueError(f"Unknown dataset: {dataset_id}") from error

    @contextmanager
    def connection(self, snapshot: Snapshot):
        # Connections are never shared between Dash sessions or threads.
        connection = duckdb.connect(config={"threads": 2, "memory_limit": "512MB"})
        try:
            source = connection.from_parquet(str(snapshot.path))
            if "wage_upper" not in source.columns:
                source = source.project("*, NULL::DOUBLE AS wage_upper")
            source.create_view("cases")
            yield connection
        finally:
            connection.close()

    def options(self, dataset_id: str) -> dict:
        snapshot = self.snapshot(dataset_id)
        return self._options(snapshot.token)

    @lru_cache(maxsize=16)
    def _options(self, token: tuple) -> dict:
        snapshot = Snapshot(Path(token[0]), {})
        with self.connection(snapshot) as con:
            cities = records(con, """SELECT city_id, any_value(city_label) AS "label", count(*) n
                FROM cases WHERE city <> '' AND state <> '' GROUP BY city_id ORDER BY n DESC, city_id""")
            wages = records(con, "SELECT min(wage) low, max(wage) high FROM cases")[0]
            color = records(con, """SELECT quantile_cont(median_wage,.05) low, quantile_cont(median_wage,.95) high FROM
                (SELECT median(wage) median_wage FROM cases WHERE located GROUP BY city_id)""")[0]
            max_cases = records(con, "SELECT max(n) n FROM (SELECT count(*) n FROM cases WHERE located GROUP BY city_id)")[0]["n"]
            max_state_cases = records(con, """SELECT max(n) n FROM
                (SELECT count(*) n FROM cases WHERE located GROUP BY state)""")[0]["n"]
        return {"max_state_cases": max_state_cases, "cities": [{"label": f"{c['label']} ({c['n']:,})", "value": c["city_id"]}
                           for c in cities], "wages": wages, "color": color, "max_cases": max_cases}

    def employers(self, dataset_id: str, search: str | None, selected: str | None) -> list[dict]:
        with self.connection(self.snapshot(dataset_id)) as con:
            rows = records(con, """SELECT employer, count(*) n FROM cases
                WHERE contains(lower(employer), lower(?)) OR employer = ?
                GROUP BY employer ORDER BY employer = ? DESC, n DESC, employer LIMIT 60""",
                [(search or "")[:200], selected or "", selected or ""])
        return [{"label": f"{r['employer']} ({r['n']:,})", "value": r["employer"]} for r in rows]

    def explore(self, dataset_id: str, filters: Filters) -> dict:
        return self._explore(self.snapshot(dataset_id).token, filters)

    @lru_cache(maxsize=32)
    def _explore(self, token: tuple, filters: Filters) -> dict:
        with self.connection(Snapshot(Path(token[0]), {})) as con:
            predicates, params = ["true"], []
            if filters.employer:
                predicates.append("employer = ?")
                params.append(filters.employer)
            if filters.wage_min is not None:
                predicates.append("wage >= ?")
                params.append(filters.wage_min)
            if filters.wage_max is not None:
                predicates.append("wage <= ?")
                params.append(filters.wage_max)
            # A temporary table is group_named to this connection, never shared mutable state.
            con.execute("CREATE TEMP TABLE filtered AS SELECT * FROM cases WHERE "
                        + " AND ".join(predicates), params)
            summary = records(con, """SELECT count(*) cases, median(wage) median_wage,
                count(DISTINCT employer) employers, count(*) FILTER (WHERE located) located,
                count(DISTINCT city_id) FILTER (WHERE city <> '') cities FROM filtered""")[0]
            cities = records(con, """SELECT city_id, any_value(city_label) city_label,
                any_value(latitude) latitude, any_value(longitude) longitude, count(*) cases,
                median(wage) median_wage, count(DISTINCT employer) employers
                FROM filtered WHERE located GROUP BY city_id ORDER BY cases DESC, city_id""")
            # Keep the overview on the same mapped population as city marks.
            # Each filing contributes once to its state's median, including ties.
            states = records(con, """SELECT state, count(*) cases, median(wage) median_wage,
                count(DISTINCT city_id) cities, count(DISTINCT employer) employers
                FROM filtered WHERE located GROUP BY state ORDER BY cases DESC, state""")
            city_catalog = records(con, """SELECT city_id, any_value(city_label) city_label,
                count(*) cases, median(wage) median_wage,
                count(DISTINCT employer) employers, count(*) FILTER (WHERE located) located_cases
                FROM filtered WHERE city <> '' AND state <> ''
                GROUP BY city_id ORDER BY cases DESC, city_id""")
            if filters.cities:
                marks = ",".join("?" for _ in filters.cities)
                con.execute(f"CREATE TEMP TABLE detail AS SELECT *, city_label group_name FROM filtered WHERE city_id IN ({marks})",
                            list(filters.cities))
            else:
                con.execute("CREATE TEMP TABLE detail AS SELECT *, 'United States' group_name FROM filtered")
            detail_cases = records(con, "SELECT count(*) n FROM detail")[0]["n"]
            employers = records(con, """SELECT employer, count(*) n FROM detail GROUP BY employer
                ORDER BY n DESC, employer LIMIT ?""", [self.settings.top_employers])
            # Unlike the shared comparison ranking, these ranks restart for each city.
            concentration = records(con, """WITH counts AS (
                    SELECT group_name, employer, count(*) n FROM detail GROUP BY group_name, employer
                ), ranked AS (
                    SELECT *, row_number() OVER (PARTITION BY group_name
                        ORDER BY n DESC, employer) AS pos FROM counts
                ) SELECT group_name, count(*) employers, sum(n) total,
                    max(n) largest, sum(CASE WHEN pos BETWEEN 2 AND 5 THEN n ELSE 0 END) next_four,
                    sum(CASE WHEN pos BETWEEN 6 AND 10 THEN n ELSE 0 END) next_five,
                    sum(CASE WHEN pos > 10 THEN n ELSE 0 END) remaining
                FROM ranked GROUP BY group_name ORDER BY group_name""")
            ranking = []
            if employers:
                marks = ",".join("?" for _ in employers)
                ranking = records(con, f"""SELECT employer, group_name, count(*) cases,
                    median(wage) median_wage FROM detail WHERE employer IN ({marks})
                    GROUP BY employer, group_name""", [e["employer"] for e in employers])
            boxes = records(con, """WITH q AS (
                    SELECT group_name, count(*) n, min(wage) minimum, max(wage) maximum,
                    quantile_cont(wage, 0.25) q1, median(wage) median,
                    quantile_cont(wage, 0.75) q3 FROM detail GROUP BY group_name)
                SELECT q.*, min(d.wage) FILTER (WHERE d.wage >= q.q1 - 1.5*(q.q3-q.q1)) lower_fence,
                    max(d.wage) FILTER (WHERE d.wage <= q.q3 + 1.5*(q.q3-q.q1)) upper_fence,
                    count(*) FILTER (WHERE d.wage < q.q1-1.5*(q.q3-q.q1)
                        OR d.wage > q.q3+1.5*(q.q3-q.q1)) outlier_count
                FROM q JOIN detail d USING (group_name) GROUP BY ALL ORDER BY group_name""")
            outliers = records(con, """WITH q AS (SELECT group_name, quantile_cont(wage,.25) q1,
                    quantile_cont(wage,.75) q3 FROM detail GROUP BY group_name),
                extremes AS (SELECT d.group_name, d.wage,
                    row_number() OVER (PARTITION BY d.group_name ORDER BY d.wage, d.case_id) lo,
                    row_number() OVER (PARTITION BY d.group_name ORDER BY d.wage DESC, d.case_id) hi
                    FROM detail d JOIN q USING (group_name)
                    WHERE d.wage < q.q1-1.5*(q.q3-q.q1) OR d.wage > q.q3+1.5*(q.q3-q.q1))
                SELECT group_name, wage FROM extremes WHERE lo <= ? OR hi <= ?""",
                [self.settings.outlier_limit // 2, self.settings.outlier_limit // 2])
            heat = records(con, """SELECT group_name, wage_level, count(*) cases,
                100.0 * count(*) / sum(count(*)) OVER (PARTITION BY group_name) AS "percent"
                FROM detail GROUP BY group_name, wage_level ORDER BY group_name, wage_level""")
            sensitivity = records(con, """SELECT group_name, count(*) total,
                count(wage_upper) paired,
                median(wage) FILTER (WHERE wage_upper IS NOT NULL) lower_median,
                median((wage + wage_upper) / 2) midpoint_median,
                median(wage_upper) upper_median
                FROM detail GROUP BY group_name ORDER BY group_name""")
        return {"summary": summary, "states": states, "concentration": concentration,
                "cities": cities, "city_catalog": city_catalog, "detail_cases": detail_cases,
                "employer_order": [e["employer"] for e in employers], "ranking": ranking,
                "boxes": boxes, "outliers": outliers, "heat": heat, "sensitivity": sensitivity}
