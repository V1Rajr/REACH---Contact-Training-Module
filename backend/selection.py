"""Deterministic 4-Stage Automated Selection Engine (REACH DPR Section 5.4.3.3.2).

Stages:
1. Probability List Generation: Rank all valid approved/nominated candidates
   by entrance score descending, tie-breaker service length (years) descending.
   Missing entrance tests are treated as score 0.
2. Cooling-Off Period Filter: Candidates who completed any contact training
   within the preceding `cooling_off_months` move to the Supplementary List.
3. Main List Population with District/Commissionerate Quota: Iterate primary
   pool in rank order; admit candidate if their district count < `district_quota`.
   Otherwise place into `quota_skipped`.
4. Systematic Two-Step Backfilling: Fill remaining vacant seats first from
   `quota_skipped` in original rank order, then from `supplementary_list` in
   original rank order.
"""

from __future__ import annotations

from collections import defaultdict
from datetime import datetime, timedelta
from typing import Any


def parse_iso_date(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        clean = value.replace("Z", "+00:00")
        return datetime.fromisoformat(clean).replace(tzinfo=None)
    except ValueError:
        try:
            return datetime.strptime(value[:10], "%Y-%m-%d")
        except ValueError:
            return None


def run_four_stage_selection(
    candidates: list[dict[str, Any]],
    recent_training_by_pen: dict[str, str],
    schedule_start_date: str,
    seats: int,
    cooling_off_months: int,
    district_quota: int,
) -> dict[str, Any]:
    ref_date = parse_iso_date(schedule_start_date) or datetime.utcnow()
    # Use 30 days per month as deterministic policy window
    cooling_cutoff = ref_date - timedelta(days=cooling_off_months * 30)

    # Stage 1: Master Probability List (Score DESC, Service Years DESC, PEN ASC for determinism)
    probability_raw: list[dict[str, Any]] = []
    for item in candidates:
        score = float(item.get("entrance_score") if item.get("entrance_score") is not None else 0.0)
        service_years = float(item.get("service_years") or 0.0)
        probability_raw.append(
            {
                **item,
                "entrance_score": round(score, 2),
                "service_years": round(service_years, 2),
                "missed_test": bool(item.get("entrance_score") is None or item.get("auto_submitted")),
            }
        )

    probability_raw.sort(
        key=lambda c: (-c["entrance_score"], -c["service_years"], str(c["employee_pen"]))
    )

    probability_list: list[dict[str, Any]] = []
    for idx, cand in enumerate(probability_raw, start=1):
        probability_list.append({**cand, "rank": idx})

    # Stage 2: Cooling-Off Period Rule
    primary_pool: list[dict[str, Any]] = []
    supplementary_list: list[dict[str, Any]] = []

    for cand in probability_list:
        pen = cand["employee_pen"]
        last_completed_iso = recent_training_by_pen.get(pen)
        last_completed_dt = parse_iso_date(last_completed_iso)
        if last_completed_dt is not None and last_completed_dt >= cooling_cutoff:
            supplementary_list.append(
                {
                    **cand,
                    "cooling_off_last_date": last_completed_iso[:10] if last_completed_iso else None,
                    "stage_note": f"Attended within last {cooling_off_months} months",
                }
            )
        else:
            primary_pool.append(cand)

    # Stage 3: Main List Population with District/Commissionerate Quota
    district_counts: dict[str, int] = defaultdict(int)
    main_selected: list[dict[str, Any]] = []
    quota_skipped: list[dict[str, Any]] = []

    for cand in primary_pool:
        district = cand["district"]
        if len(main_selected) < seats and district_counts[district] < district_quota:
            district_counts[district] += 1
            main_selected.append(
                {
                    **cand,
                    "outcome": "main_selected",
                    "selection_reason": f"Selected in main pass ({district} {district_counts[district]}/{district_quota})",
                }
            )
        else:
            if len(main_selected) >= seats:
                quota_skipped.append(
                    {
                        **cand,
                        "skip_cause": "seats_full",
                        "stage_note": "Batch seat capacity reached",
                    }
                )
            else:
                quota_skipped.append(
                    {
                        **cand,
                        "skip_cause": "district_quota",
                        "stage_note": f"District quota ({district_quota}) reached for {district}",
                    }
                )

    # Stage 4: Systematic Two-Step Backfilling
    backfill_from_quota: list[dict[str, Any]] = []
    backfill_from_supplementary: list[dict[str, Any]] = []
    final_selected: list[dict[str, Any]] = list(main_selected)

    # Step 4a: Quota-skipped candidates (strict original rank order)
    remaining_quota_skipped: list[dict[str, Any]] = []
    for cand in quota_skipped:
        if len(final_selected) < seats and cand.get("skip_cause") == "district_quota":
            entry = {
                **cand,
                "outcome": "backfill_quota",
                "selection_reason": "Backfilled from quota-skipped pool (vacant seat)",
            }
            backfill_from_quota.append(entry)
            final_selected.append(entry)
        else:
            remaining_quota_skipped.append(cand)

    # Step 4b: Supplementary (cooling-off) candidates if seats remain
    remaining_supplementary: list[dict[str, Any]] = []
    for cand in supplementary_list:
        if len(final_selected) < seats:
            entry = {
                **cand,
                "outcome": "backfill_cooling_off",
                "selection_reason": "Backfilled from cooling-off supplementary list (vacant seat)",
            }
            backfill_from_supplementary.append(entry)
            final_selected.append(entry)
        else:
            remaining_supplementary.append(cand)

    # Sort final selected list by original rank
    final_selected.sort(key=lambda c: c["rank"])

    # Compute final outcome map for every candidate
    outcome_map: dict[str, dict[str, Any]] = {}
    for entry in final_selected:
        outcome_map[entry["employee_pen"]] = {
            "outcome": entry["outcome"],
            "rank": entry["rank"],
            "reason": entry["selection_reason"],
        }
    for entry in remaining_quota_skipped:
        outcome = "skipped_quota" if entry.get("skip_cause") == "district_quota" else "not_selected"
        outcome_map[entry["employee_pen"]] = {
            "outcome": outcome,
            "rank": entry["rank"],
            "reason": entry["stage_note"],
        }
    for entry in remaining_supplementary:
        outcome_map[entry["employee_pen"]] = {
            "outcome": "cooling_off_waitlist",
            "rank": entry["rank"],
            "reason": entry["stage_note"],
        }

    # Cost of Equity Analytics (DPR Section 5.4.3.3.2)
    final_pens = {c["employee_pen"] for c in final_selected}
    pure_merit_pens = {c["employee_pen"] for c in probability_list[:seats]}
    displaced_by_policy = [
        c for c in probability_list[:seats] if c["employee_pen"] not in final_pens
    ]
    admitted_by_equity = [
        c for c in final_selected if c["employee_pen"] not in pure_merit_pens
    ]

    pure_merit_avg = (
        round(sum(c["entrance_score"] for c in probability_list[:seats]) / len(probability_list[:seats]), 2)
        if probability_list[:seats]
        else 0.0
    )
    selected_avg = (
        round(sum(c["entrance_score"] for c in final_selected) / len(final_selected), 2)
        if final_selected
        else 0.0
    )
    final_district_counts: dict[str, int] = defaultdict(int)
    for c in final_selected:
        final_district_counts[c["district"]] += 1

    return {
        "parameters": {
            "seats": seats,
            "cooling_off_months": cooling_off_months,
            "district_quota": district_quota,
            "cooling_cutoff_date": cooling_cutoff.strftime("%Y-%m-%d"),
        },
        "counts": {
            "total_candidates": len(probability_list),
            "primary_pool": len(primary_pool),
            "supplementary_cooling_off": len(supplementary_list),
            "main_pass_selected": len(main_selected),
            "backfill_quota": len(backfill_from_quota),
            "backfill_cooling_off": len(backfill_from_supplementary),
            "final_selected": len(final_selected),
            "skipped_due_to_quota": sum(
                1 for c in remaining_quota_skipped if c.get("skip_cause") == "district_quota"
            ),
            "vacant_seats": max(0, seats - len(final_selected)),
        },
        "stages": {
            "probability_list": probability_list,
            "supplementary_list": supplementary_list,
            "main_selected": main_selected,
            "quota_skipped": quota_skipped,
            "backfill_from_quota": backfill_from_quota,
            "backfill_from_supplementary": backfill_from_supplementary,
            "final_selected": final_selected,
            "not_selected_quota": remaining_quota_skipped,
            "not_selected_cooling_off": remaining_supplementary,
        },
        "district_distribution": dict(sorted(final_district_counts.items())),
        "equity_analytics": {
            "pure_merit_avg_score": pure_merit_avg,
            "selected_avg_score": selected_avg,
            "score_delta": round(selected_avg - pure_merit_avg, 2),
            "districts_represented": len(final_district_counts),
            "high_scorers_displaced_count": len(displaced_by_policy),
            "displaced_candidates": [
                {
                    "employee_pen": c["employee_pen"],
                    "name": c["name"],
                    "district": c["district"],
                    "entrance_score": c["entrance_score"],
                    "rank": c["rank"],
                    "cause": (
                        "cooling_off"
                        if any(s["employee_pen"] == c["employee_pen"] for s in supplementary_list)
                        else "district_quota"
                    ),
                }
                for c in displaced_by_policy
            ],
            "admitted_via_equity_count": len(admitted_by_equity),
        },
        "outcome_map": outcome_map,
    }
