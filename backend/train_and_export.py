"""Offline SUTRA training. Historical reports deliberately undercount sparse-GIS cells."""
import json
import os
from pathlib import Path
from time import perf_counter_ns

os.environ["NNCF_DISABLE_TELEMETRY"] = "1"
os.environ["OPENVINO_TELEMETRY_DISABLED"] = "1"
import numpy as np
import torch
from torch import nn
import openvino as ov
import nncf

ROOT = Path(__file__).resolve().parent
MODELS = ROOT / "models"
DATA = ROOT / "data"
N = 128
Y, X = np.indices((N, N), dtype=np.float32)
TECH = X < 64
CUTOFF = 0.60
CHANNELS = ["rain", "elevation", "gis_density", "road_mask"]


def city():
    rng = np.random.default_rng(2026)

    def field(left, right):
        return np.where(TECH, rng.uniform(*left, TECH.shape),
                        rng.uniform(*right, TECH.shape)).astype(np.float32)

    elevation = field((0.4, 0.85), (0.1, 0.35))
    gis = field((0.75, 1), (0.05, 0.25))
    # Shared east-west crossings connect the two street grids.
    highways = (X % 24 < 4) | (Y % 24 < 4)
    alleys = (X % 5 == 0) | (Y % 6 == 0)
    roads = np.where(TECH, highways, alleys).astype(np.uint8)
    sector = dict(width=N, height=N, seed=2026, zones=[
        dict(name="Tech Corridor", columns=[0, 63]),
        dict(name="Ward 14", columns=[64, 127])],
        input_channels=CHANNELS, elevation=elevation.tolist(),
        gis_density=gis.tolist(), road_mask=roads.tolist())
    (DATA / "city_sector.json").write_text(json.dumps(sector), encoding="utf-8")
    return elevation, gis, roads


def monsoon(seed, sector):
    elevation, gis, roads = sector
    rng = np.random.default_rng(seed)
    rain = rng.uniform(0.04, 0.22, TECH.shape).astype(np.float32)
    for _ in range(6):
        x, y = rng.uniform(0, N, 2)
        radius = rng.uniform(9, 24)
        rain += rng.uniform(0.45, 1.0) * np.exp(
            -((X - x)**2 + (Y - y)**2) / (2 * radius**2))
    rain = rain.clip(0, 1)
    # Flood exposure increases with rainfall, low terrain and paved surfaces.
    true_risk = (rain * (1.12 - 0.48 * elevation + 0.08 * roads)).clip(0, 1)
    target = true_risk * (0.2 + 0.8 * gis)
    return np.stack((rain, elevation, gis, roads)), target[None], true_risk


class SutraRiskNet(nn.Sequential):
    def __init__(self):
        super().__init__(
            nn.Conv2d(4, 16, 3, padding=1), nn.ReLU(),
            nn.Conv2d(16, 16, 1), nn.ReLU(),
            nn.Conv2d(16, 8, 3, padding=1), nn.ReLU(),
            nn.Conv2d(8, 1, 1), nn.Sigmoid())


def train(inputs, labels):
    torch.manual_seed(2026)
    torch.backends.cudnn.deterministic = True
    device = "cuda" if torch.cuda.is_available() else "cpu"
    print("Training on", device, inputs.shape, "with intentional GIS reporting bias")
    net = SutraRiskNet().to(device)
    opt = torch.optim.Adam(net.parameters(), lr=0.006)
    x, y = [torch.from_numpy(a).to(device) for a in (inputs, labels)]
    for epoch in range(20):
        total = 0.
        for ids in torch.randperm(len(x), device=device).split(16):
            opt.zero_grad(set_to_none=True)
            loss = nn.functional.mse_loss(net(x[ids]), y[ids])
            loss.backward()
            opt.step()
            total += loss.item() * len(ids)
        print(f"Epoch {epoch+1:02d} MSE {total / len(x):.6f}")
    return net.cpu().eval()


def benchmark(core, path, device, sample, truth):
    compiled = core.compile_model(str(path), device, {"PERFORMANCE_HINT": "LATENCY"})
    request = compiled.create_infer_request()
    request.set_input_tensor(ov.Tensor(sample))
    for _ in range(10):
        request.infer()
    times = []
    for _ in range(50):
        start = perf_counter_ns()
        request.infer()
        times.append((perf_counter_ns() - start) / 1e6)
    pred = request.get_output_tensor().data[0, 0]
    assert pred.shape == truth.shape and np.isfinite(pred).all()
    print(f"{path.stem} {device} mean {np.mean(times):.4f} ms "
          f"P95 {np.percentile(times, 95):.4f} ms")
    for name, mask in (("Tech Corridor", TECH), ("Ward 14", ~TECH)):
        high = mask & (truth >= CUTOFF)
        hits = np.count_nonzero(high & (pred >= CUTOFF))
        count = np.count_nonzero(high)
        recall = f"{100 * hits / count:.2f}%" if count else "N/A"
        print(f"  {name} high-risk recall {recall} ({hits}/{count})")


def main():
    DATA.mkdir(exist_ok=True)
    MODELS.mkdir(exist_ok=True)
    core = ov.Core()
    devices = core.available_devices
    if not devices:
        raise RuntimeError("No OpenVINO devices available")
    for device in devices:
        print(device, core.get_property(device, "FULL_DEVICE_NAME"))
    sector = city()
    inputs, labels, _ = zip(*(monsoon(i, sector) for i in range(240)))
    inputs = np.stack(inputs)
    net = train(inputs, np.stack(labels))
    fp = MODELS / "sutra_fp32.xml"
    quant = MODELS / "sutra_int8.xml"
    example = torch.from_numpy(inputs[:1])
    model = ov.convert_model(net, example_input=example, input=[list(example.shape)])
    ov.save_model(model, fp, compress_to_fp16=False)
    print("Saved", fp)
    calibration = nncf.Dataset(inputs[:40], lambda x: x[None])
    int8 = nncf.quantize(model, calibration, subset_size=40)
    ov.save_model(int8, quant, compress_to_fp16=False)
    print("Saved", quant)
    sample, _, truth = monsoon(999, sector)
    print(f"Seed 999 | cutoff >= {CUTOFF} | 10 warmup + 50 timed synchronous calls")
    failures = []
    for device in devices:
        for path in (fp, quant):
            try:
                benchmark(core, path, device, sample[None], truth)
            except Exception as exc:
                print(device, path.stem, exc)
                failures.append((device, path.stem))
    if failures:
        raise RuntimeError(f"Incomplete benchmarks: {failures}")


if __name__ == "__main__":
    main()
