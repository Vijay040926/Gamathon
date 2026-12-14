"""Run from the repository root with -m uvicorn backend.main:app."""
from contextlib import asynccontextmanager
from time import perf_counter_ns
from typing import Literal

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, ConfigDict, Field, model_validator

if __package__:
    from . import engine
else:
    import engine


@asynccontextmanager
async def lifespan(app: FastAPI):
    engine.runtime()
    yield


app = FastAPI(title="GHOST WARD", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["GET", "POST"],
                   allow_headers=["*"])


class RequestContext(engine.Interventions):
    seed: int = Field(ge=0, strict=True)
    cards: list[engine.Card] = Field(default_factory=list)
    device: str | None = None
    precision: Literal["FP32", "INT8"] = "FP32"


class Scenario(RequestContext):
    policy: engine.Policy = Field(default_factory=engine.Policy)


class Candidate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    candidate_id: str = Field(min_length=1)
    label: str = Field(min_length=1)
    policy: engine.Policy = Field(default_factory=engine.Policy)
    ic_cost: int | None = Field(default=None, ge=0, strict=True)


def presets():
    return [
        Candidate(candidate_id="A", label="Original AI", policy=engine.Policy(
            unmapped_priority_floor=0, gis_weight_dampener=0, highway_sla_reserve=0)),
        Candidate(candidate_id="B", label="Ward 14 Priority",
                  policy=engine.Policy(unmapped_priority_floor=.8, gis_weight_dampener=.8)),
        Candidate(candidate_id="C", label="Balanced Beacon + Fleet Split",
                  policy=engine.Policy(unmapped_priority_floor=.61, highway_sla_reserve=.36)),
    ]


class Forecast(RequestContext):
    base_policy: engine.Policy = Field(default_factory=engine.Policy)
    candidates: list[Candidate] = Field(default_factory=presets, min_length=1, max_length=32)

    @model_validator(mode="after")
    def unique_ids(self):
        if len({c.candidate_id for c in self.candidates}) != len(self.candidates):
            raise ValueError("Duplicate candidate_id")
        return self


@app.get("/api/health")
def health():
    devices, default, _ = engine.runtime()
    return dict(status="ok", offline=True, available_devices=devices,
                default_device=default, model_paths=engine.MODELS)


@app.get("/api/city")
def city():
    return engine.CITY


def resolve_device(scenario):
    devices, default, _ = engine.runtime()
    device = default if scenario.device is None else scenario.device
    if device not in devices:
        raise HTTPException(422, detail=f"Device unavailable. Choose from {devices}")

    return device


def replay(scenario, device, policy, *, automatic=False):
    options = scenario.model_dump(include=set(engine.Interventions.model_fields))
    if automatic:
        options["manual_reroutes"] = []
    try:
        return engine.run_simulation(scenario.seed, scenario.cards, policy, device,
                                     scenario.precision, **options)
    except ValueError as exc:
        raise HTTPException(422, detail=str(exc)) from exc


@app.post("/api/simulate")
def simulate(scenario: Scenario):
    device = resolve_device(scenario)
    return {"baseline": replay(scenario, device, {}, automatic=True),
            "patched": replay(scenario, device, scenario.policy.model_dump())}


@app.post("/api/forecast")
def forecast(scenario: Forecast):
    """Each partial candidate policy overrides the same base, independently."""
    device = resolve_device(scenario)
    base = scenario.base_policy.model_dump()
    results = []
    for candidate in scenario.candidates:
        policy = base | candidate.policy.model_dump(exclude_unset=True)
        start = perf_counter_ns()
        result = replay(scenario, device, policy)
        elapsed = (perf_counter_ns() - start) / 1e6
        # Without a quoted IC price, charge one credit per changed policy dial.
        cost = candidate.ic_cost
        if cost is None:
            cost = sum(value != base[key] for key, value in policy.items())
        results.append(dict(
            candidate_id=candidate.candidate_id, label=candidate.label, policy=policy,
            predicted_ward14_pct=result["ward14_coverage_pct"],
            predicted_tech_pct=result["tech_coverage_pct"],
            missed_calls=len(result["missed"]), missed=result["missed"], ic_cost=cost,
            trajectories=result["ambulances"], compute_ms=elapsed,
            inference_ms=result["inference_ms"], priority_grid=result["priority_grid"]))

    # All candidates share this scenario's terrain, sensor state and time budget.
    return dict(seed=scenario.seed, cards=result["cards"], device=device,
                precision=scenario.precision, candidates=results,
                **{key: result[key] for key in (
                    "budget_ticks", "service_ticks", "incidents", "blocked_edges",
                    "blocked_roads", "observed_mask", "channel_summary", "grid_format")})
