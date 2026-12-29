#!/usr/bin/env python3
"""
Main HTTP Server & REST API for Scopus Scientific Productivity & Visualization Studio.
Runs with Python 3.10+ standard library (ThreadingHTTPServer).
"""

import json
import mimetypes
import os
import re
import sys
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(BASE_DIR))

from database import (
    APP_VERSION,
    find_institution,
    format_afids,
    format_months_label_es,
    format_years_label,
    get_connection,
    init_db,
    normalize_afids,
    normalize_ror_id,
    parse_months_spec,
    parse_years_spec,
    upsert_institution,
)
from scopus_client import (
    JOBS,
    JOBS_LOCK,
    build_scopus_query,
    combine_comparison_runs,
    compute_word_frequencies,
    generate_csv_bytes,
    generate_xlsx_bytes,
    get_settings,
    resolve_entity_metadata,
    scopus_api_request,
    start_afid_sync_job,
    start_comparison_job,
    start_harvest_job,
)

STATIC_DIR = BASE_DIR / "static"


class ScopusStudioHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def _is_authenticated(self) -> bool:
        """Check HTTP Basic Auth if APP_PASSWORD environment variable is set."""
        app_pwd = os.environ.get("APP_PASSWORD", "").strip()
        if not app_pwd:
            return True

        app_user = os.environ.get("APP_USERNAME", "admin").strip()
        auth_header = self.headers.get("Authorization", "")
        if not auth_header.startswith("Basic "):
            return False

        import base64
        import hmac
        try:
            decoded = base64.b64decode(auth_header[6:]).decode("utf-8")
            user, pwd = decoded.split(":", 1)
            return hmac.compare_digest(user, app_user) and hmac.compare_digest(pwd, app_pwd)
        except Exception:
            return False

    def _send_auth_required(self):
        self.send_response(401)
        self.send_header('WWW-Authenticate', 'Basic realm="Scopus Scientometrics Studio - Restricted Access"')
        self.send_header("Content-Type", "text/html; charset=utf-8")
        body = (
            "<!DOCTYPE html><html><body style='font-family:sans-serif;text-align:center;padding:50px;'>"
            "<h2>401 Unauthorized</h2>"
            "<p>Acceso restringido. Por favor ingrese el usuario y contraseña del sistema.</p>"
            "</body></html>"
        ).encode("utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, fmt, *args):
        sys.stderr.write(f"[ScopusStudio] {self.address_string()} - {fmt % args}\n")

    def _send_json(self, data: dict, status: int = 200) -> None:
        raw = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(raw)

    def _send_bytes(self, raw: bytes, content_type: str, filename: str = "") -> None:
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(raw)))
        if filename:
            self.send_header("Content-Disposition", f'attachment; filename="{filename}"')
        self.end_headers()
        self.wfile.write(raw)

    def _read_json_body(self) -> dict:
        length = int(self.headers.get("Content-Length", 0) or 0)
        if length <= 0:
            return {}
        raw = self.rfile.read(length).decode("utf-8", errors="replace")
        try:
            return json.loads(raw)
        except Exception:
            return {}

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        query_params = urllib.parse.parse_qs(parsed.query)

        if path in ("/health", "/api/health"):
            self.send_response(200)
            self.send_header("Content-Type", "text/plain")
            self.end_headers()
            self.wfile.write(b"OK")
            return

        if not self._is_authenticated():
            return self._send_auth_required()

        if path == "/api/bootstrap":
            return self._handle_bootstrap()

        if path.startswith("/api/comparisons/"):
            run_id_str = path.split("/")[-1]
            if run_id_str.isdigit():
                return self._handle_get_comparison(int(run_id_str))

        if path.startswith("/api/datasets/"):
            parts = [p for p in path.split("/") if p]
            if len(parts) == 3 and parts[2].isdigit():
                return self._handle_get_dataset(int(parts[2]))

        if path.startswith("/api/jobs/"):
            job_id = path.split("/")[-1]
            with JOBS_LOCK:
                job = JOBS.get(job_id)
                if not job:
                    return self._send_json({"error": "Job not found"}, 404)
                return self._send_json(dict(job))

        if path.startswith("/api/export/comparison/"):
            run_id_str = path.split("/")[-1]
            fmt = query_params.get("format", ["csv"])[0].lower()
            layout = query_params.get("layout", ["matrix"])[0].lower()
            if run_id_str.isdigit():
                return self._handle_export_comparison(int(run_id_str), fmt, layout)

        if path.startswith("/api/export/dataset/"):
            ds_id_str = path.split("/")[-1]
            fmt = query_params.get("format", ["csv"])[0].lower()
            if ds_id_str.isdigit():
                return self._handle_export_dataset(int(ds_id_str), fmt)

        return self._serve_static(path)

    def do_POST(self):
        if not self._is_authenticated():
            return self._send_auth_required()

        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        body = self._read_json_body()

        if path == "/api/settings":
            return self._handle_save_settings(body)

        if path == "/api/test-key":
            return self._handle_test_key(body)

        if path == "/api/preview-query":
            return self._handle_preview_query(body)

        if path == "/api/institutions/resolve":
            return self._handle_resolve_institution(body)

        if path == "/api/institutions":
            return self._handle_add_institution(body)

        if path == "/api/jobs/sync-afids":
            job_id = start_afid_sync_job(body)
            return self._send_json({"job_id": job_id})

        if path == "/api/jobs/comparison":
            job_id = start_comparison_job(body)
            return self._send_json({"job_id": job_id})

        if path == "/api/jobs/harvest":
            job_id = start_harvest_job(body)
            return self._send_json({"job_id": job_id})

        if path.startswith("/api/jobs/") and path.endswith("/cancel"):
            job_id = path.split("/")[-2]
            with JOBS_LOCK:
                if job_id in JOBS:
                    JOBS[job_id]["cancelled"] = True
                    return self._send_json({"ok": True})
            return self._send_json({"error": "Job not found"}, 404)

        if path.startswith("/api/datasets/") and path.endswith("/wordcloud"):
            ds_id_str = path.split("/")[-2]
            if ds_id_str.isdigit():
                return self._handle_dataset_wordcloud(int(ds_id_str), body)

        if path == "/api/comparisons/update-item":
            return self._handle_update_comparison_item(body)

        if path == "/api/comparisons/combine":
            return self._handle_combine_comparisons(body)

        return self._send_json({"error": "Not found"}, 404)

    def do_DELETE(self):
        if not self._is_authenticated():
            return self._send_auth_required()

        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        if path.startswith("/api/comparisons/"):
            run_id_str = path.split("/")[-1]
            if run_id_str.isdigit():
                conn = get_connection()
                conn.execute("DELETE FROM comparison_yearly_items WHERE run_id = ?", (int(run_id_str),))
                conn.execute("DELETE FROM comparison_items WHERE run_id = ?", (int(run_id_str),))
                conn.execute("DELETE FROM comparison_runs WHERE id = ?", (int(run_id_str),))
                conn.commit()
                conn.close()
                return self._send_json({"ok": True})

        if path.startswith("/api/datasets/"):
            ds_id_str = path.split("/")[-1]
            if ds_id_str.isdigit():
                conn = get_connection()
                conn.execute("DELETE FROM publications WHERE dataset_id = ?", (int(ds_id_str),))
                conn.execute("DELETE FROM harvest_datasets WHERE id = ?", (int(ds_id_str),))
                conn.commit()
                conn.close()
                return self._send_json({"ok": True})

        if path.startswith("/api/institutions/"):
            inst_id_str = path.split("/")[-1]
            if inst_id_str.isdigit():
                conn = get_connection()
                conn.execute("DELETE FROM institutions WHERE id = ?", (int(inst_id_str),))
                conn.commit()
                conn.close()
                return self._send_json({"ok": True})

        return self._send_json({"error": "Not found"}, 404)

    def _handle_bootstrap(self):
        settings = get_settings()
        raw_key = settings.get("api_key", "")
        masked_key = (raw_key[:6] + "••••••••••••••••••••" + raw_key[-4:]) if len(raw_key) >= 12 else ""

        conn = get_connection()
        subject_areas = [
            dict(r) for r in conn.execute("SELECT code, name_en, name_es FROM subject_areas").fetchall()
        ]
        institutions = [
            dict(r)
            for r in conn.execute(
                """
                SELECT id, entity_uid, ror_id, afid, afid_status, acronym, name,
                       category, inst_type, city, country, aliases
                FROM institutions
                WHERE active = 1
                ORDER BY category DESC, name ASC
                """
            ).fetchall()
        ]
        comparison_runs = [
            dict(r)
            for r in conn.execute(
                """
                SELECT r.*, COUNT(i.id) as institution_count, COALESCE(SUM(i.total_results), 0) as sum_publications
                FROM comparison_runs r
                LEFT JOIN comparison_items i ON i.run_id = r.id
                GROUP BY r.id
                ORDER BY r.id DESC
                """
            ).fetchall()
        ]
        harvest_datasets = [
            dict(r)
            for r in conn.execute(
                "SELECT * FROM harvest_datasets ORDER BY id DESC"
            ).fetchall()
        ]
        conn.close()

        return self._send_json(
            {
                "app_version": APP_VERSION,
                "settings": {
                    "has_api_key": bool(raw_key),
                    "masked_api_key": masked_key,
                    "inst_token": settings.get("inst_token", ""),
                    "sleep_time": settings.get("sleep_time", "1.0"),
                    "default_view": settings.get("default_view", "STANDARD"),
                },
                "subject_areas": subject_areas,
                "institutions": institutions,
                "comparison_runs": comparison_runs,
                "harvest_datasets": harvest_datasets,
            }
        )

    def _handle_preview_query(self, body: dict):
        entity_ref = (
            body.get("entity_ref")
            or body.get("afid")
            or body.get("ror_id")
            or body.get("institution_name")
            or "60104441"
        )
        conn = get_connection()
        entity = find_institution(conn, entity_ref)
        conn.close()

        raw_year = body.get("years") if body.get("years") else body.get("year", "2025")
        parsed_years = parse_years_spec(raw_year)
        enable_months = bool(body.get("enable_months", False))
        parsed_months = parse_months_spec(body.get("months") or "1-12") if enable_months else []
        if enable_months and not parsed_months:
            parsed_months = list(range(1, 13))

        periods = (
            [f"{y:04d}-{m:02d}" for y in parsed_years for m in parsed_months]
            if (enable_months and parsed_years)
            else [str(y) for y in parsed_years]
        )
        timeline_breakdown = bool(body.get("timeline_breakdown", len(periods) > 1))
        is_time_series = len(periods) > 1 and timeline_breakdown
        year_arg = parsed_years if parsed_years else raw_year

        q = build_scopus_query(
            entity_ref=entity or entity_ref,
            year=year_arg,
            subj_area=body.get("subj_area", "ALL"),
            open_access_only=bool(body.get("open_access_only", False)),
            afid=body.get("afid", ""),
            ror_id=body.get("ror_id", ""),
            extra_filter=body.get("extra_filter", ""),
            months=parsed_months if (enable_months and len(parsed_months) < 12) else None,
            include_month_clause=bool(enable_months and len(parsed_months) < 12),
        )
        sample_single_year_q = ""
        if len(parsed_years) > 1 and timeline_breakdown:
            sample_single_year_q = build_scopus_query(
                entity_ref=entity or entity_ref,
                year=str(parsed_years[-1]),
                subj_area=body.get("subj_area", "ALL"),
                open_access_only=bool(body.get("open_access_only", False)),
                afid=body.get("afid", ""),
                ror_id=body.get("ror_id", ""),
                extra_filter=body.get("extra_filter", ""),
            )

        months_label = format_months_label_es(parsed_months) if enable_months else ""
        base_years_label = format_years_label(parsed_years) if parsed_years else str(raw_year)
        full_period_label = f"{base_years_label} ({months_label})" if months_label else base_years_label

        return self._send_json(
            {
                "query": q,
                "sample_year_query": sample_single_year_q,
                "parsed_years": parsed_years,
                "parsed_months": parsed_months,
                "months_label": months_label,
                "period_count": len(periods),
                "granularity": "month" if (enable_months and is_time_series) else "year",
                "years_label": full_period_label,
                "is_multi_year": is_time_series,
                "entity_uid": entity["entity_uid"] if entity else "",
                "ror_id": entity["ror_id"] if entity else normalize_ror_id(entity_ref),
                "afid": entity["afid"] if entity else format_afids(entity_ref),
            }
        )

    def _handle_get_comparison(self, run_id: int):
        conn = get_connection()
        run = conn.execute("SELECT * FROM comparison_runs WHERE id = ?", (run_id,)).fetchone()
        if not run:
            conn.close()
            return self._send_json({"error": "Comparison run not found"}, 404)
        items = [
            dict(r)
            for r in conn.execute(
                "SELECT * FROM comparison_items WHERE run_id = ? ORDER BY total_results DESC, institution_name ASC",
                (run_id,),
            ).fetchall()
        ]
        yearly_items = [
            dict(r)
            for r in conn.execute(
                "SELECT * FROM comparison_yearly_items WHERE run_id = ? ORDER BY year ASC, month ASC, total_results DESC",
                (run_id,),
            ).fetchall()
        ]
        conn.close()

        run_dict = dict(run)
        if yearly_items:
            years = sorted({int(y["year"]) for y in yearly_items})
        elif run_dict.get("years_json"):
            try:
                years = sorted({int(y) for y in json.loads(run_dict["years_json"])})
            except Exception:
                years = parse_years_spec(run_dict.get("year", ""))
        else:
            years = parse_years_spec(run_dict.get("year", ""))

        has_monthly_rows = any(int(yi.get("month") or 0) > 0 for yi in yearly_items)
        granularity = "month" if (run_dict.get("granularity") == "month" or has_monthly_rows) else "year"

        if yearly_items:
            if has_monthly_rows:
                periods = sorted(
                    {
                        yi.get("period_key") or f"{int(yi['year']):04d}-{int(yi.get('month') or 1):02d}"
                        for yi in yearly_items
                    }
                )
            else:
                periods = [str(y) for y in years]
        elif run_dict.get("periods_json"):
            try:
                periods = [str(p) for p in json.loads(run_dict["periods_json"]) if p]
            except Exception:
                periods = [str(y) for y in years]
        else:
            periods = [str(y) for y in years]

        # Attach per-entity period_counts & yearly_counts maps for frontend timeline & pivot rendering
        by_uid_period: dict[str, dict[str, int]] = {}
        by_uid_year: dict[str, dict[str, int]] = {}
        for yi in yearly_items:
            key = yi.get("entity_uid") or yi.get("institution_name") or ""
            yr_s = str(yi["year"])
            m_i = int(yi.get("month") or 0)
            pkey = yi.get("period_key") or (f"{int(yi['year']):04d}-{m_i:02d}" if m_i > 0 else yr_s)
            val = int(yi.get("total_results", 0) or 0)
            by_uid_period.setdefault(key, {})[pkey] = val
            by_uid_year.setdefault(key, {})[yr_s] = by_uid_year.get(key, {}).get(yr_s, 0) + val

        for it in items:
            key = it.get("entity_uid") or it.get("institution_name") or ""
            if key in by_uid_period:
                it["period_counts"] = {p: by_uid_period[key].get(p, 0) for p in periods}
                it["yearly_counts"] = {str(y): by_uid_year.get(key, {}).get(str(y), 0) for y in years}
            elif len(periods) == 1:
                tot = int(it.get("total_results", 0) or 0)
                it["period_counts"] = {periods[0]: tot}
                it["yearly_counts"] = {str(years[0]): tot} if len(years) == 1 else {}
            else:
                it["period_counts"] = {}
                it["yearly_counts"] = {}

        is_series = bool(run_dict.get("is_multi_year")) or len(periods) > 1
        run_dict["is_multi_year"] = 1 if is_series else 0
        run_dict["granularity"] = granularity if is_series else "year"
        return self._send_json(
            {
                "run": run_dict,
                "items": items,
                "years": years,
                "periods": periods,
                "granularity": run_dict["granularity"],
                "yearly_items": yearly_items,
            }
        )

    def _handle_get_dataset(self, ds_id: int):
        conn = get_connection()
        ds = conn.execute("SELECT * FROM harvest_datasets WHERE id = ?", (ds_id,)).fetchone()
        if not ds:
            conn.close()
            return self._send_json({"error": "Dataset not found"}, 404)
        pubs = [
            dict(r)
            for r in conn.execute(
                "SELECT * FROM publications WHERE dataset_id = ? ORDER BY date_publication DESC, id ASC",
                (ds_id,),
            ).fetchall()
        ]
        conn.close()
        return self._send_json({"dataset": dict(ds), "publications": pubs})

    def _handle_dataset_wordcloud(self, ds_id: int, body: dict):
        conn = get_connection()
        pubs = [
            dict(r)
            for r in conn.execute("SELECT * FROM publications WHERE dataset_id = ?", (ds_id,)).fetchall()
        ]
        conn.close()
        source_field = body.get("source_field", "article_name")
        max_words = int(body.get("max_words", 100) or 100)
        min_freq = int(body.get("min_freq", 1) or 1)
        extra_stopwords = body.get("extra_stopwords", "")
        split_mode = body.get("split_mode", "words")

        freqs = compute_word_frequencies(
            records=pubs,
            source_field=source_field,
            max_words=max_words,
            min_freq=min_freq,
            extra_stopwords=extra_stopwords,
            split_mode=split_mode,
        )
        return self._send_json({"words": freqs, "total_documents": len(pubs)})

    def _handle_save_settings(self, body: dict):
        conn = get_connection()
        cur = conn.cursor()
        for key in ("api_key", "inst_token", "sleep_time", "default_view"):
            if key in body and body[key] is not None:
                val = str(body[key]).strip()
                if key == "api_key" and ("•" in val or val == ""):
                    if val == "":
                        cur.execute("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)", (key, ""))
                    continue
                cur.execute("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)", (key, val))
        conn.commit()
        conn.close()
        return self._handle_bootstrap()

    def _handle_test_key(self, body: dict):
        settings = get_settings()
        api_key = body.get("api_key", "").strip()
        if not api_key or "•" in api_key:
            api_key = settings.get("api_key", "")
        inst_token = body.get("inst_token", settings.get("inst_token", ""))

        try:
            resp = scopus_api_request(
                query="AF-ID(60104441) AND PUBYEAR = 2025",
                api_key=api_key,
                inst_token=inst_token,
                view="STANDARD",
                count=1,
            )
            total = resp.get("search-results", {}).get("opensearch:totalResults", "0")
            return self._send_json(
                {
                    "ok": True,
                    "message": f"Conexión exitosa con Scopus API (Prueba AF-ID(60104441) · ROR:0198j4566 · 2025: {total} resultados).",
                }
            )
        except Exception as exc:
            return self._send_json({"ok": False, "message": str(exc)}, 200)

    def _handle_resolve_institution(self, body: dict):
        settings = get_settings()
        ror_id = str(body.get("ror_id", "")).strip()
        afid = str(body.get("afid", "")).strip()
        try:
            meta = resolve_entity_metadata(
                ror_id=ror_id,
                afid=afid,
                api_key=settings.get("api_key", ""),
                inst_token=settings.get("inst_token", ""),
            )
            return self._send_json({"ok": True, "entity": meta})
        except Exception as exc:
            return self._send_json({"ok": False, "error": str(exc)}, 400)

    def _handle_add_institution(self, body: dict):
        inst_id = body.get("id")
        ror_id = normalize_ror_id(body.get("ror_id", ""))
        afid = format_afids(body.get("afid", ""))

        if not ror_id and not afid and not inst_id:
            return self._send_json(
                {
                    "error": "Debes definir la entidad mediante su número Scopus AF-ID (ej. 60104441) o su código ROR (ej. 0198j4566)."
                },
                400,
            )

        name = str(body.get("name", "")).strip()
        acronym = str(body.get("acronym", "")).strip()
        category = str(body.get("category", "")).strip()
        inst_type = str(body.get("inst_type", "")).strip()
        city = str(body.get("city", "")).strip()
        aliases = str(body.get("aliases", "")).strip()

        # Auto-resolve canonical metadata from ROR / Scopus API when label or city is omitted
        if (not name or not city) and (ror_id or afid):
            settings = get_settings()
            try:
                resolved = resolve_entity_metadata(
                    ror_id=ror_id,
                    afid=afid,
                    api_key=settings.get("api_key", ""),
                    inst_token=settings.get("inst_token", ""),
                )
                name = name or resolved.get("name", "")
                acronym = acronym or resolved.get("acronym", "")
                city = city or resolved.get("city", "")
                category = category or resolved.get("category", "University")
                inst_type = inst_type or resolved.get("inst_type", "Public")
                aliases = aliases or resolved.get("aliases", "")
                if not afid and resolved.get("afid"):
                    afid = resolved["afid"]
            except Exception:
                pass

        conn = get_connection()
        try:
            upsert_institution(
                conn,
                {
                    "id": inst_id,
                    "ror_id": ror_id,
                    "afid": afid,
                    "acronym": acronym,
                    "name": name,
                    "category": category or "University",
                    "inst_type": inst_type or "Public",
                    "city": city,
                    "aliases": aliases if aliases else None,
                },
                allow_provisional=bool(inst_id),
            )
        except ValueError as exc:
            conn.close()
            return self._send_json({"error": str(exc)}, 400)
        conn.close()
        return self._handle_bootstrap()

    def _handle_update_comparison_item(self, body: dict):
        run_id = int(body.get("run_id", 0) or 0)
        reference_line = body.get("reference_line")
        title = body.get("title")
        subtitle = body.get("subtitle")
        conn = get_connection()
        if reference_line is not None:
            conn.execute("UPDATE comparison_runs SET reference_line = ? WHERE id = ?", (float(reference_line), run_id))
        if title:
            conn.execute("UPDATE comparison_runs SET title = ? WHERE id = ?", (str(title).strip(), run_id))
        if subtitle is not None:
            conn.execute("UPDATE comparison_runs SET subtitle = ? WHERE id = ?", (str(subtitle).strip(), run_id))
        conn.commit()
        conn.close()
        return self._handle_get_comparison(run_id)

    def _handle_combine_comparisons(self, body: dict):
        run_ids = body.get("run_ids") or []
        title = str(body.get("title", "")).strip()
        subtitle = str(body.get("subtitle", "")).strip()
        try:
            res = combine_comparison_runs(run_ids=run_ids, title=title, subtitle=subtitle)
            return self._send_json({"ok": True, **res})
        except Exception as exc:
            return self._send_json({"ok": False, "error": str(exc)}, 400)

    def _handle_export_comparison(self, run_id: int, fmt: str, layout: str = "matrix"):
        conn = get_connection()
        run = conn.execute("SELECT * FROM comparison_runs WHERE id = ?", (run_id,)).fetchone()
        if not run:
            conn.close()
            return self._send_json({"error": "Not found"}, 404)
        items = conn.execute(
            "SELECT * FROM comparison_items WHERE run_id = ? ORDER BY total_results DESC, institution_name ASC",
            (run_id,),
        ).fetchall()
        yearly_items = conn.execute(
            "SELECT * FROM comparison_yearly_items WHERE run_id = ? ORDER BY year ASC, month ASC, total_results DESC",
            (run_id,),
        ).fetchall()
        conn.close()

        has_monthly = any(int(y["month"] or 0) > 0 for y in yearly_items) if yearly_items else False
        if yearly_items:
            if has_monthly:
                distinct_periods = sorted(
                    {
                        y["period_key"] or f"{int(y['year']):04d}-{int(y['month'] or 1):02d}"
                        for y in yearly_items
                    }
                )
            else:
                distinct_periods = [str(yr) for yr in sorted({int(y["year"]) for y in yearly_items})]
        else:
            distinct_periods = []

        is_multi = bool(run["is_multi_year"]) or len(distinct_periods) > 1

        if is_multi and distinct_periods:
            if layout == "long":
                if has_monthly:
                    headers = [
                        "Entity_UID",
                        "Scopus_AFID",
                        "ROR_ID",
                        "Acronym",
                        "Institution_Label",
                        "Category",
                        "Type",
                        "City",
                        "Period",
                        "Year",
                        "Month",
                        "Subject_Area",
                        "Publications",
                        "Scopus_Query",
                    ]
                    rows = [
                        [
                            yr["entity_uid"],
                            yr["afid"],
                            f"https://ror.org/{yr['ror_id']}" if yr["ror_id"] else "",
                            yr["acronym"],
                            yr["institution_name"],
                            yr["category"],
                            yr["inst_type"],
                            yr["city"],
                            yr["period_key"] or f"{int(yr['year']):04d}-{int(yr['month'] or 1):02d}",
                            yr["year"],
                            yr["month"],
                            run["subj_area"],
                            yr["total_results"],
                            yr["query_used"],
                        ]
                        for yr in yearly_items
                    ]
                else:
                    headers = [
                        "Entity_UID",
                        "Scopus_AFID",
                        "ROR_ID",
                        "Acronym",
                        "Institution_Label",
                        "Category",
                        "Type",
                        "City",
                        "Year",
                        "Subject_Area",
                        "Publications",
                        "Scopus_Query",
                    ]
                    rows = [
                        [
                            yr["entity_uid"],
                            yr["afid"],
                            f"https://ror.org/{yr['ror_id']}" if yr["ror_id"] else "",
                            yr["acronym"],
                            yr["institution_name"],
                            yr["category"],
                            yr["inst_type"],
                            yr["city"],
                            yr["year"],
                            run["subj_area"],
                            yr["total_results"],
                            yr["query_used"],
                        ]
                        for yr in yearly_items
                    ]
                safe_name = re.sub(
                    r"[^a-zA-Z0-9_-]+", "_", f"Scopus_Timeline_Long_{run['year']}_{run['subj_area']}"
                )
            else:
                period_map: dict[str, dict[str, int]] = {}
                for yr in yearly_items:
                    k = yr["entity_uid"] or yr["institution_name"]
                    m_i = int(yr["month"] or 0)
                    pkey = yr["period_key"] or (f"{int(yr['year']):04d}-{m_i:02d}" if m_i > 0 else str(yr["year"]))
                    period_map.setdefault(k, {})[pkey] = int(yr["total_results"] or 0)

                headers = (
                    [
                        "Rank",
                        "Entity_UID",
                        "Scopus_AFID",
                        "ROR_ID",
                        "Acronym",
                        "Institution_Label",
                        "Category",
                        "Type",
                        "City",
                        "Subject_Area",
                    ]
                    + list(distinct_periods)
                    + ["Total_Period", "Delta_First_Last", "Growth_Pct"]
                )
                rows = []
                p_first, p_last = distinct_periods[0], distinct_periods[-1]
                for idx, r in enumerate(items, start=1):
                    k = r["entity_uid"] or r["institution_name"]
                    ent_pm = period_map.get(k, {})
                    p_vals = [ent_pm.get(p, 0) for p in distinct_periods]
                    v_first = ent_pm.get(p_first, 0)
                    v_last = ent_pm.get(p_last, 0)
                    delta = v_last - v_first
                    growth_str = f"{((delta / v_first) * 100):.1f}%" if v_first > 0 else ""
                    rows.append(
                        [
                            idx,
                            r["entity_uid"],
                            r["afid"],
                            f"https://ror.org/{r['ror_id']}" if r["ror_id"] else "",
                            r["acronym"],
                            r["institution_name"],
                            r["category"],
                            r["inst_type"],
                            r["city"],
                            run["subj_area"],
                            *p_vals,
                            sum(p_vals),
                            delta,
                            growth_str,
                        ]
                    )
                safe_name = re.sub(
                    r"[^a-zA-Z0-9_-]+", "_", f"Scopus_Timeline_Matrix_{run['year']}_{run['subj_area']}"
                )
        else:
            headers = [
                "Rank",
                "Entity_UID",
                "Scopus_AFID",
                "ROR_ID",
                "Acronym",
                "Institution_Label",
                "Category",
                "Type",
                "City",
                "Year",
                "Subject_Area",
                "Total_Results",
                "Scopus_Query",
            ]
            rows = [
                [
                    idx,
                    r["entity_uid"],
                    r["afid"],
                    f"https://ror.org/{r['ror_id']}" if r["ror_id"] else "",
                    r["acronym"],
                    r["institution_name"],
                    r["category"],
                    r["inst_type"],
                    r["city"],
                    run["year"],
                    run["subj_area"],
                    r["total_results"],
                    r["query_used"],
                ]
                for idx, r in enumerate(items, start=1)
            ]
            safe_name = re.sub(r"[^a-zA-Z0-9_-]+", "_", f"Scopus_Comparison_{run['year']}_{run['subj_area']}")

        if fmt == "xlsx":
            raw = generate_xlsx_bytes("Scopus_Timeline" if is_multi else "Scopus_Comparison", headers, rows)
            return self._send_bytes(
                raw,
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                f"{safe_name}.xlsx",
            )
        raw = generate_csv_bytes(headers, rows)
        return self._send_bytes(raw, "text/csv; charset=utf-8", f"{safe_name}.csv")

    def _handle_export_dataset(self, ds_id: int, fmt: str):
        conn = get_connection()
        ds = conn.execute("SELECT * FROM harvest_datasets WHERE id = ?", (ds_id,)).fetchone()
        if not ds:
            conn.close()
            return self._send_json({"error": "Not found"}, 404)
        pubs = conn.execute(
            "SELECT * FROM publications WHERE dataset_id = ? ORDER BY date_publication DESC, id ASC",
            (ds_id,),
        ).fetchall()
        conn.close()

        headers = [
            "Entity_UID",
            "Scopus_AFID",
            "ROR_ID",
            "Acronym",
            "Article_Name",
            "Journal_Name",
            "Date_Publication",
            "ISSN_ISBN",
            "Main_Knowledge_Area",
            "Specific_Areas",
            "Target_Entity_Authors",
            "Authors_List",
            "Affiliations",
            "DOI",
            "Cited_By",
        ]
        ror_url = f"https://ror.org/{ds['ror_id']}" if ds["ror_id"] else ""
        rows = [
            [
                ds["entity_uid"],
                ds["afid"],
                ror_url,
                ds["acronym"],
                p["article_name"],
                p["journal_name"],
                p["date_publication"],
                p["issn_isbn"],
                p["main_knowledge_area"],
                p["specific_areas"],
                p["target_authors"],
                p["authors_list"],
                p["affiliations"],
                p["doi"],
                p["cited_by"],
            ]
            for p in pubs
        ]

        entity_tag = ds["acronym"] or ds["ror_id"] or ds["afid"] or ds["institution_name"][:20]
        safe_name = re.sub(r"[^a-zA-Z0-9_-]+", "_", f"Publications_{entity_tag}_{ds['year']}")
        if fmt == "xlsx":
            raw = generate_xlsx_bytes("Publications", headers, rows)
            return self._send_bytes(
                raw,
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                f"{safe_name}.xlsx",
            )
        raw = generate_csv_bytes(headers, rows)
        return self._send_bytes(raw, "text/csv; charset=utf-8", f"{safe_name}.csv")

    def _serve_static(self, req_path: str):
        if req_path in ("", "/"):
            req_path = "/index.html"
        target = (STATIC_DIR / req_path.lstrip("/")).resolve()
        if not str(target).startswith(str(STATIC_DIR.resolve())) or not target.is_file():
            self.send_response(404)
            self.end_headers()
            return

        ctype, _ = mimetypes.guess_type(str(target))
        ctype = ctype or "application/octet-stream"
        if ctype.startswith("text/") or ctype in ("application/javascript", "image/svg+xml"):
            ctype += "; charset=utf-8"
        raw = target.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        self.wfile.write(raw)


def main():
    init_db()
    port = int(os.environ.get("PORT", "7860" if os.environ.get("SPACE_ID") else "8080"))
    server = ThreadingHTTPServer(("0.0.0.0", port), ScopusStudioHandler)
    print("============================================================")
    print(" Scopus Scientific Productivity & Visualization Studio")
    print(f" Server listening at: http://localhost:{port}")
    print("============================================================")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down server...")
        server.server_close()


if __name__ == "__main__":
    main()
