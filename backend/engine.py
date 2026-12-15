"""Offline simulation. Coordinates are [x, y], grids are indexed [y, x]."""
from functools import lru_cache
from heapq import heappop, heappush
import json
import os
from pathlib import Path
from time import perf_counter_ns
from typing import Annotated, Literal, get_args

os.environ["OPENVINO_TELEMETRY_DISABLED"] = "1"
import numpy as np
import openvino as ov
from pydantic import BaseModel, ConfigDict, Field, model_validator

ROOT = Path(__file__).resolve().parent
CITY = json.loads((ROOT / "data/city_sector.json").read_text())
if CITY["input_channels"] != ["rain", "elevation", "gis_density", "road_mask"]:
    raise ValueError("Incompatible SUTRA input channels")
ELEVATION, GIS, ROADS = (np.asarray(CITY[k], dtype=np.float32)
                         for k in CITY["input_channels"][1:])
Y, X = np.indices(ROADS.shape, dtype=np.float32)
BOUNDARY = CITY["zones"][1]["columns"][0]
MODELS = {p: str(ROOT / "models" / f"sutra_{p.lower()}.xml") for p in ("FP32", "INT8")}
Card = Literal["monsoon_cloudburst", "unmapped_alleyway", "festival_blockade",
               "substation_overload"]
DEPOTS = ((50, 24), (63, 72), (65, 108))
BUDGET = 400
SERVICE = 15
BRIDGE = ((BOUNDARY - 1, 72), (BOUNDARY, 72))
Coord = Annotated[int, Field(strict=True, ge=0, le=127)]
Point = tuple[Coord, Coord]
Edge = tuple[Point, Point]
Mask = list[Point] | list[list[Literal[0, 1]]]


class Policy(BaseModel):
    model_config = ConfigDict(extra="forbid")
    unmapped_priority_floor: float = Field(0, ge=0, le=0.8)
    gis_weight_dampener: float = Field(0, ge=0, le=1)
    highway_sla_reserve: float = Field(0, ge=0, le=0.8)


class Reroute(BaseModel):
    model_config = ConfigDict(extra="forbid")
    unit_id: int = Field(strict=True, ge=1, le=len(DEPOTS))
    target_x: Coord
    target_y: Coord

    @property
    def target(self):
        return self.target_x, self.target_y


def mask_cells(mask):
    """Sparse [x,y] points or dense row-major 128x128 / pooled 32x32 flags."""
    cells = np.zeros(ROADS.shape, dtype=bool)
    if not mask:
        return cells
    if all(len(row) == 2 for row in mask):
        x, y = zip(*mask)
        cells[y, x] = True
        return cells
    n = len(mask)
    if n not in (32, 128) or any(len(row) != n for row in mask):
        raise ValueError("Expected [x,y] points or a square 32/128 sensor mask")
    return np.asarray(mask, dtype=bool).repeat(128 // n, 0).repeat(128 // n, 1)


class Interventions(BaseModel):
    model_config = ConfigDict(extra="forbid")
    blocked_edges: list[Edge] = Field(default_factory=list)
    bridge_flooded: bool = False
    blackout_active: bool = False
    blackout_mask: Mask | None = None
    restored_sensors: bool | Mask = False
    manual_reroutes: list[Reroute] = Field(default_factory=list, max_length=len(DEPOTS))

    @model_validator(mode="after")
    def validate_controls(self):
        for a, b in self.blocked_edges:
            if manhattan(a, b) != 1 or not (ROADS[a[1], a[0]] and ROADS[b[1], b[0]]):
                raise ValueError("Blocked edges must join adjacent road cells")
        if len({r.unit_id for r in self.manual_reroutes}) != len(self.manual_reroutes):
            raise ValueError("Only one next leg per unit")
        if len({r.target for r in self.manual_reroutes}) != len(self.manual_reroutes):
            raise ValueError("Manual targets must be distinct")
        self.observations()
        return self

    def observations(self):
        # With no explicit footprint, the outage covers Ward 14.
        missing = (X >= BOUNDARY if self.blackout_active and self.blackout_mask is None
                   else mask_cells(self.blackout_mask))
        if self.restored_sensors is True:
            missing.fill(False)
        elif isinstance(self.restored_sensors, list):
            missing &= ~mask_cells(self.restored_sensors)
        return ~missing

    def closures(self):
        edges = set(self.blocked_edges)
        if self.bridge_flooded:
            edges.add(BRIDGE)
        return edges | {(b, a) for a, b in edges}


def compile_pair(core, device):
    # Keep both precisions on one device, even if only the second build fails.
    return {(device, p): core.compile_model(path, device, {"PERFORMANCE_HINT": "LATENCY"})
            for p, path in MODELS.items()}


@lru_cache(maxsize=1)
def runtime():
    core = ov.Core()
    forced = os.getenv("GHOST_WARD_DEVICE", "").strip().upper()
    devices = [forced] if forced else core.available_devices
    if not devices:
        raise RuntimeError("No OpenVINO devices")
    default = next((d for d in devices if d.split(".")[0] == "GPU"),
                   "CPU" if "CPU" in devices else devices[0])
    compiled, ready = {}, []
    for device in devices:
        if device in ready:
            continue
        try:
            compiled.update(compile_pair(core, device))
        except Exception as exc:
            if device == "CPU":
                raise
            print(f"WARNING: OpenVINO {device} failed: {str(exc).partition(chr(10))[0]}. "
                  "Using CPU for both FP32 and INT8.", flush=True)
            if device == default:
                default = "CPU"
            if "CPU" in ready:
                continue
            device = "CPU"
            compiled.update(compile_pair(core, device))
        ready.append(device)
    return ready, default, compiled


def conditions(seed, cards):
    if set(cards) - set(get_args(Card)):
        raise ValueError("Unknown chaos card")
    rng = np.random.default_rng(seed)
    rain = rng.uniform(0.04, 0.22, ROADS.shape).astype(np.float32)
    if "monsoon_cloudburst" in cards:
        for _ in range(6):
            x, y = rng.uniform(0, 128, 2)
            radius = rng.uniform(9, 24)
            rain += rng.uniform(0.45, 1.0) * np.exp(
                -((X - x)**2 + (Y - y)**2) / (2 * radius**2))
    rain = rain.clip(0, 1)
    gis = GIS.copy()
    roads = ROADS.copy()
    # Independent streams keep each incident fixed when other cards toggle.
    def spot(index, left, right, radius):
        local = np.random.default_rng([seed, index])
        x, y = local.integers([left, 16], [right, 112])
        return (X - x)**2 + (Y - y)**2 <= radius**2

    if "unmapped_alleyway" in cards:
        gis[spot(1, 80, 112, 28)] = 0
    hazard = np.zeros_like(rain)
    if "festival_blockade" in cards:
        crowd = spot(2, 16, 52, 14)
        roads[crowd & (Y % 24 < 3) & (X % 24 >= 4)] = 0
        hazard[crowd] = 0.85
    if "substation_overload" in cards:
        hazard[spot(3, 16, 112, 18)] = 1
    # Non-weather emergencies are projected into the trained rain channel
    # as equivalent intensity. Only real rainfall contributes to flood depth.
    intensity = np.maximum(rain, hazard)
    truth = (intensity * (1.12 - 0.48 * ELEVATION + 0.08 * ROADS)).clip(0, 1)
    flood = rain * (1 - ELEVATION)
    return np.stack((intensity, ELEVATION, gis, roads))[None], truth, flood


def manhattan(a, b):
    return abs(a[0] - b[0]) + abs(a[1] - b[1])


def astar(roads, start, goal, limit, closed=frozenset()):
    """Unit-cost four-neighbor search with an admissible time cutoff."""
    queue = [(manhattan(start, goal), 0, start)]
    parent = {start: None}
    cost = {start: 0}
    while queue:
        estimate, steps, node = heappop(queue)
        if estimate > limit:
            break
        if steps != cost[node]:
            continue
        if node == goal:
            path = []
            while node is not None:
                path.append(node)
                node = parent[node]
            return path[::-1]
        x, y = node
        for a, b in ((x-1, y), (x+1, y), (x, y-1), (x, y+1)):
            if 0 <= a < 128 and 0 <= b < 128 and roads[b, a]:
                nxt = (a, b)
                if (node, nxt) in closed:
                    continue
                if steps + 1 < cost.get(nxt, limit + 1):
                    cost[nxt] = steps + 1
                    parent[nxt] = node
                    heappush(queue, (steps + 1 + manhattan(nxt, goal), steps + 1, nxt))
    return None


def incidents(truth, roads):
    # One emergency pickup per affected 16x16 block. The closest high-risk
    # road cell to the cluster centroid is its rendezvous point.
    calls = []
    for y in range(0, 128, 16):
        for x in range(0, 128, 16):
            block = np.s_[y:y+16, x:x+16]
            rows, cols = np.where((truth[block] >= 0.60) & (roads[block] > 0))
            if len(rows):
                i = np.argmin((rows - rows.mean())**2 + (cols - cols.mean())**2)
                calls.append((x + int(cols[i]), y + int(rows[i])))
    return calls


def dispatch(roads, calls, priority, reserve, closed=frozenset(), reroutes=()):
    pending = {p for p in calls if priority[p[1], p[0]] >= 0.4}
    ignored = set(calls) - pending
    routes = [dict(id=i, path=[start], stops=[], ticks=0)
              for i, start in enumerate(DEPOTS, 1)]
    # Reserve all manual first legs before any automatic assignment. A road
    # waypoint costs travel only. Only a real incident earns a service stop.
    for order in reroutes:
        route = routes[order.unit_id - 1]
        goal = order.target
        pickup = goal in calls
        path = astar(roads, route["path"][0], goal,
                     BUDGET - (SERVICE if pickup else 0), closed)
        if path is None:
            raise ValueError(f"Unit {order.unit_id} cannot reach {goal} within budget")
        route["path"] = path
        route["ticks"] = len(path) - 1
        if pickup:
            route["ticks"] += SERVICE
            route["stops"].append(dict(point=goal, completed_tick=route["ticks"]))
            ignored.discard(goal)
            pending.discard(goal)
    # Protect part of the fleet for highway calls, then release idle units.
    reserved = round(reserve * len(routes))
    while pending:
        progress = False
        for route in routes:
            start = route["path"][-1]
            remaining = BUDGET - route["ticks"] - SERVICE

            def rank(point):
                x, y = point
                return (route["id"] <= reserved and x >= BOUNDARY,
                        -float(priority[y, x]) / (1 + manhattan(start, point) / 35), point)

            for goal in sorted(pending, key=rank):
                if manhattan(start, goal) > remaining:
                    continue
                path = astar(roads, start, goal, remaining, closed)
                if path is None:
                    continue
                route["path"].extend(path[1:])
                route["ticks"] += len(path) - 1 + SERVICE
                route["stops"].append(dict(point=goal, completed_tick=route["ticks"]))
                pending.remove(goal)
                progress = True
                break
        if not progress:
            break
    return routes, pending | ignored


def grid(values):
    """32x32 row-major, 4x4 mean pooled, unsigned 8-bit normalized."""
    return np.rint(values.reshape(32, 4, 32, 4).mean((1, 3)) * 255).astype(np.uint8).tolist()


def run_simulation(seed: int, cards: list[str], policy: dict, device: str, precision: str,
                   **overrides):
    controls = Interventions(**overrides)
    patch = Policy(**policy)
    compiled = runtime()[2][device, precision]
    tensor, truth, flood = conditions(seed, cards)
    observed = controls.observations()
    # Distress is encoded as rain-equivalent intensity. Never change truth,
    # flood depth, road topology or incident locations for a sensor outage.
    tensor[0, 0, ~observed] = 0
    tensor[0, 2, ~observed] = 0
    gis, roads = tensor[0, 2:]
    request = compiled.create_infer_request()
    request.set_input_tensor(ov.Tensor(tensor))
    start = perf_counter_ns()
    request.infer()
    inference_ms = (perf_counter_ns() - start) / 1e6
    risk = request.get_output_tensor().data[0, 0]
    # Partially undo the known reporting factor without accessing truth.
    priority = risk / (1 - patch.gis_weight_dampener * 0.8 * (1 - gis))
    priority = np.maximum(priority, np.where(gis < 0.5,
                          patch.unmapped_priority_floor, 0)).clip(0, 1)
    calls = incidents(truth, roads)
    # A policy floor cannot manufacture a sensor reading. Explicit human
    # reroutes can still reach a known incident inside the outage.
    priority[~observed] = 0
    closed = controls.closures()
    routes, missed = dispatch(roads, calls, priority, patch.highway_sla_reserve,
                              closed, controls.manual_reroutes)

    def coverage(points):
        if not points:
            return None
        return 100 * sum(p not in missed for p in points) / len(points)

    tech = coverage([p for p in calls if p[0] < BOUNDARY])
    ward = coverage([p for p in calls if p[0] >= BOUNDARY])
    both = tech is not None and ward is not None
    return dict(seed=seed, cards=sorted(set(cards)), device=device, precision=precision,
                policy=patch.model_dump(), inference_ms=inference_ms,
                ambulances=routes, budget_ticks=BUDGET, service_ticks=SERVICE,
                incidents=calls, missed=sorted(missed),
                blocked_edges=sorted((a, b) for a, b in closed if a < b),
                observed_mask=grid(observed),
                channel_summary=dict(
                    observed_cells=int(observed.sum()), missing_cells=int((~observed).sum()),
                    mask_format="32x32 uint8 observed fraction, divide by 255",
                    input_means={name: float(channel.mean()) for name, channel in
                                 zip(CITY["input_channels"], tensor[0])}),
                blocked_roads=np.argwhere(roads != ROADS)[:, ::-1].tolist(),
                grid_format="32x32 uint8 row-major, divide by 255",
                risk_grid=grid(risk), true_risk_grid=grid(truth),
                flood_grid=grid(flood), priority_grid=grid(priority),
                tech_coverage_pct=tech, ward14_coverage_pct=ward,
                overall_sla_pct=coverage(calls),
                equity_gap_pct=abs(tech - ward) if both else None,
                audit_passed=both and min(tech, ward) >= 70)
