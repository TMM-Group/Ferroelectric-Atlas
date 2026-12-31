"""Train compact grayscale region and wall predictors. All inputs are synthetic."""

import json
import time
from pathlib import Path

import numpy as np
import torch
import torch.nn.functional as F
from scipy.ndimage import gaussian_filter
from torch import nn

HERE = Path(__file__).resolve().parent
OUT = HERE.parents[1] / "models"
SIZE, NUM_TRAIN, NUM_TEST = 48, 2048, 256
EPOCHS, BATCH = 10, 32
SEEDS = {"unet": [31], "reshednet": [71, 79, 83]}
Y, X = np.mgrid[:SIZE, :SIZE]


def sample(rng):
    """Generate one synthetic contrast map and independent binary geometry labels."""
    u, normal = rng.uniform, rng.standard_normal
    shape = X.shape

    def smooth(scale):
        g = gaussian_filter(normal(shape), scale)
        return (g - g.mean()) / max(g.std(), 1e-8)

    kind = rng.integers(4)
    if kind == 0:
        angle = u(0, np.pi)
        plane = np.cos(angle) * X + np.sin(angle) * Y
        phase = (plane + smooth(u(4, 12)) * u(0, 4)) * (2 * np.pi / u(7, 36))
        g = np.sin(phase + u(-np.pi, np.pi))
    elif kind == 1:
        g = smooth(u(2, 9)) + smooth(u(0.8, 1.8)) * u(0, 0.3)
    elif kind == 2:
        g = -np.ones(shape)
        for _ in range(rng.integers(3, 15)):
            dx, dy = X - u(0, SIZE), Y - u(0, SIZE)
            a = u(0, np.pi)
            r1 = (np.cos(a) * dx + np.sin(a) * dy) / u(4, 15)
            r2 = (np.cos(a) * dy - np.sin(a) * dx) / u(2, 7)
            g = np.maximum(g, 1 - r1**2 - r2**2)
    else:
        # Voronoi grains with adjacent grains sometimes sharing one polarity.
        centers = u(-3, SIZE + 3, (rng.integers(5, 22), 2, 1, 1))
        idx = ((Y - centers[:, 0]) ** 2 + (X - centers[:, 1]) ** 2).argmin(0)
        g = u(-1, 1, len(centers))[idx]

    # Include unequal fractions but ensure the tails identify both contrast classes.
    fraction = u(0.10, 0.90)
    mask = g > np.quantile(g, fraction)
    if not 0.07 < mask.mean() < 0.93:
        return sample(rng)
    if rng.random() < 0.5:
        mask = ~mask
    walls = np.zeros_like(mask)
    for axis in (0, 1):
        change = np.diff(mask, axis=axis)
        walls.swapaxes(axis, 0)[1:] |= change.swapaxes(axis, 0)
        walls.swapaxes(axis, 0)[:-1] |= change.swapaxes(axis, 0)

    # Blur and noise only perturb measurements, never the target geometry.
    image = gaussian_filter(mask.astype(float), u(0.2, 1.6))
    image += normal(shape) * u(0.015, 0.24)
    image += normal((SIZE, 1)) * u(0.0, 0.09)
    image += smooth(u(4, 14)) * u(0, 0.14)
    image += np.sin(u(0.2, 1.8) * X + u(-1, 1) * Y) * u(0, 0.10)
    bad = rng.random(shape) < u(0, 0.035)
    image[bad] = u(-0.5, 1.5, bad.sum())
    lo, hi = np.quantile(image, [0.02, 0.98])
    return np.stack([np.clip((image - lo) / (hi - lo), 0, 1), mask, walls])


def dataset(seed, count):
    rng = np.random.default_rng(seed)
    return torch.from_numpy(np.stack([sample(rng) for _ in range(count)]).astype("float32"))


class Net(nn.Module):
    """Explicit DAG shared with browser inference. Layer zero is the input."""

    def __init__(self, kind):
        super().__init__()
        self.graph, self.channels, self.sides = [], [1], []
        self.convs = nn.ModuleDict()
        if kind == "unet":
            a = self.block(0, 4)
            b = self.block(self.op("maxpool", a), 6)
            c = self.block(self.op("maxpool", b), 8)
            d = self.block(self.op("cat", self.op("up", c), b), 6)
            e = self.block(self.op("cat", self.op("up", d), a), 4)
            self.conv(e, 1, k=1, relu=False)
        else:
            x = 0
            for level, ch in enumerate((4, 6, 8)):
                if level:
                    x = self.op("maxpool", x)
                skip = self.conv(x, ch)
                residual = self.conv(self.conv(skip, ch), ch, relu=False)
                x = self.op("add", skip, residual, relu=True)
                side = self.conv(x, 1, k=1, relu=False)
                for _ in range(level):
                    side = self.op("up", side)
                self.sides.append(side)
            fusion = self.conv(self.op("cat", *self.sides), 1, k=1, relu=False)
            nn.init.constant_(self.convs[str(fusion)][0].weight, 1 / 3)
            nn.init.zeros_(self.convs[str(fusion)][0].bias)

    def op(self, name, *src, **meta):
        self.graph.append(dict(op=name, inputs=src, **meta))
        count = sum(self.channels[i] for i in src) if name == "cat" else self.channels[src[0]]
        self.channels.append(meta.get("out", count))
        return len(self.graph)

    def conv(self, src, out, k=3, relu=True):
        idx = self.op("conv", src, out=out, k=k, relu=relu)
        seq = [nn.Conv2d(self.channels[src], out, k, padding=k // 2, bias=k == 1)]
        if k == 3:
            seq.append(nn.BatchNorm2d(out))
        self.convs[str(idx)] = nn.Sequential(*seq)
        return idx

    def block(self, src, out):
        return self.conv(self.conv(src, out), out)

    def forward(self, x):
        values = [x]
        for i, layer in enumerate(self.graph, start=1):
            args = [values[j] for j in layer["inputs"]]
            op = layer["op"]
            if op == "conv":
                x = self.convs[str(i)](args[0])
            elif op == "maxpool":
                x = F.max_pool2d(args[0], 2)
            elif op == "up":
                x = F.interpolate(args[0], scale_factor=2, mode="nearest")
            elif op == "cat":
                x = torch.cat(args, dim=1)
            else:
                x = args[0] + args[1]
            values.append(F.relu(x) if layer.get("relu") else x)
        return values[-1], [values[j] for j in self.sides]

    def export(self, seed):
        layers = []
        for i, layer in enumerate(self.graph, start=1):
            layer = layer.copy()
            if layer["op"] == "conv":
                seq = self.convs[str(i)]
                c = torch.nn.utils.fuse_conv_bn_eval(*seq) if len(seq) == 2 else seq[0]
                layer["w"] = [float(f"{w:.8g}") for w in c.weight.detach().flatten().tolist()]
                layer["b"] = [float(f"{w:.8g}") for w in c.bias.detach().tolist()]
            layers.append(layer)
        return {"seed": seed, "layers": layers}


def loss(logits, target):
    pred = logits.sigmoid()
    dice = 1 - (2 * (pred * target).sum() + 1) / (pred.sum() + target.sum() + 1)
    return F.binary_cross_entropy_with_logits(logits, target) + 0.6 * dice


def train(kind, seed, data):
    torch.manual_seed(seed)
    model = Net(kind).to(memory_format=torch.channels_last)
    optimizer = torch.optim.AdamW(model.parameters(), lr=0.007)
    scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, EPOCHS, eta_min=0.0006)
    target = 1 if kind == "unet" else 2
    start = time.perf_counter()
    for epoch in range(EPOCHS):
        for idx in torch.randperm(len(data)).split(BATCH):
            batch = data[idx]
            y = batch[:, target : target + 1]
            logits, sides = model(batch[:, :1].contiguous(memory_format=torch.channels_last))
            err = loss(logits, y) + sum(0.16 * loss(z, y) for z in sides)
            optimizer.zero_grad()
            err.backward()
            optimizer.step()
        scheduler.step()
        print(
            kind,
            seed,
            epoch + 1,
            f"loss {err.item():.4f}, {time.perf_counter() - start:.1f}s",
            flush=True,
        )
    return model.eval()


@torch.no_grad()
def predict(model, x):
    return torch.cat([model(batch)[0].sigmoid() for batch in x.split(BATCH)])


def main():
    torch.set_num_threads(3)
    OUT.mkdir(parents=True, exist_ok=True)
    data, test = dataset(1000, NUM_TRAIN), dataset(2000, NUM_TEST)
    sample_input = torch.tensor(
        np.random.default_rng(91).random((1, 1, 16, 16)), dtype=torch.float32
    )
    fixture = {"input": sample_input.flatten().tolist()}
    metrics = {
        "train_count": NUM_TRAIN,
        "test_count": NUM_TEST,
        "size": SIZE,
        "synthetic_only": True,
    }
    for kind, seeds in SEEDS.items():
        models = [train(kind, s, data) for s in seeds]
        exports = [m.export(s) for s, m in zip(seeds, models)]
        weights = {
            "format": "atlas-pfm-v1",
            "task": kind,
            "synthetic_only": True,
            "models": exports,
        }
        (OUT / (kind + ".json")).write_text(
            json.dumps(weights, separators=(",", ":"), allow_nan=False) + "\n"
        )
        fixture[kind] = [predict(m, sample_input).flatten().tolist() for m in models]
        y = test[:, 1:2] if kind == "unet" else test[:, 2:3]
        scores = torch.stack([predict(m, test[:, :1]) for m in models]).mean(0)
        p, y = scores >= 0.5, y.bool()
        tp = int((p & y).sum())
        iou = tp / int((p | y).sum())
        dice = 2 * tp / int(p.sum() + y.sum())
        metrics[kind] = {"seeds": seeds, "iou": iou, "dice": dice}
        print(kind, metrics[kind], flush=True)
    (HERE / "fixture.json").write_text(json.dumps(fixture, separators=(",", ":")) + "\n")
    (HERE / "metrics.json").write_text(json.dumps(metrics, indent=2) + "\n")


if __name__ == "__main__":
    main()
