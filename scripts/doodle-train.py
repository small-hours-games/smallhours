"""Step 2 of training Doodle Dash's recogniser (step 1: scripts/doodle-prep.mjs).

    uv venv --python 3.12 .venv-doodle
    uv pip install --python .venv-doodle/bin/python torch numpy --index-url https://download.pytorch.org/whl/cpu
    .venv-doodle/bin/python scripts/doodle-train.py <data-dir> [epochs=6] [drawings=all]

On a busy machine fewer threads are faster: DOODLE_THREADS=2. DOODLE_OUT=<dir> writes
the result somewhere else than the game folder.

Trains a small CNN on the 28x28 pictures, prints how often it is right on held-out
drawings (finished, and half done), and writes games/party-doodle-dash/model-weights.js:
the weights as int8, which games/party-doodle-dash/model.js runs without any library.
"""
import base64
import json
import os
import sys
import time
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F

data = Path(sys.argv[1])
epochs = int(sys.argv[2]) if len(sys.argv) > 2 else 6
out_dir = Path(os.environ.get("DOODLE_OUT") or Path(__file__).resolve().parent.parent / "games/party-doodle-dash")
out_dir.mkdir(parents=True, exist_ok=True)
out_file = out_dir / "model-weights.js"
labels = json.loads((data / "labels.json").read_text())
torch.manual_seed(1)
torch.set_num_threads(int(os.environ.get("DOODLE_THREADS", "4")))


def load(name):
    x = np.fromfile(data / f"{name}.u8", dtype=np.uint8).reshape(-1, 1, 28, 28)
    y = np.fromfile(data / f"{name}.labels", dtype=np.uint8)
    return torch.from_numpy(x), torch.from_numpy(y).long()


class Net(nn.Module):
    # Keep in step with model.js: three 3x3 convolutions (padding 1), each followed
    # by ReLU and a 2x2 max pool, then two dense layers.
    def __init__(self, classes):
        super().__init__()
        self.c1 = nn.Conv2d(1, 16, 3, padding=1)
        self.c2 = nn.Conv2d(16, 32, 3, padding=1)
        self.c3 = nn.Conv2d(32, 64, 3, padding=1)
        self.d1 = nn.Linear(64 * 3 * 3, 128)
        self.d2 = nn.Linear(128, classes)
        self.drop = nn.Dropout(0.25)

    def forward(self, x):
        x = F.max_pool2d(F.relu(self.c1(x)), 2)
        x = F.max_pool2d(F.relu(self.c2(x)), 2)
        x = F.max_pool2d(F.relu(self.c3(x)), 2)
        x = self.drop(x.flatten(1))
        x = self.drop(F.relu(self.d1(x)))
        return self.d2(x)


def shift(x):
    # A drawing in a game is never placed exactly like the training ones.
    dx, dy = np.random.randint(-2, 3, size=2)
    return torch.roll(x, shifts=(int(dy), int(dx)), dims=(2, 3))


def accuracy(net, x, y):
    net.eval()
    right = top3 = 0
    with torch.no_grad():
        for i in range(0, len(x), 2000):
            logits = net(x[i:i + 2000].float() / 255)
            best = logits.topk(3, dim=1).indices
            right += (best[:, 0] == y[i:i + 2000]).sum().item()
            top3 += (best == y[i:i + 2000, None]).any(dim=1).sum().item()
    return right / len(x), top3 / len(x)


def quantize(net):
    # int8 with one scale per tensor; the weights in `net` are replaced by what
    # the game will use, so the accuracy printed afterwards is the game's.
    layers = []
    for name in ["c1", "c2", "c3", "d1", "d2"]:
        layer = getattr(net, name)
        w = layer.weight.data
        scale = w.abs().max().item() / 127
        q = torch.round(w / scale).clamp(-127, 127)
        layer.weight.data = q * scale
        layers.append({
            "name": name,
            "shape": list(w.shape),
            "scale": scale,
            "w": base64.b64encode(q.numpy().astype(np.int8).tobytes()).decode(),
            "b": [round(v, 5) for v in layer.bias.data.tolist()],
        })
    return layers


train_x, train_y = load("train")
if len(sys.argv) > 3:  # a quick model from fewer drawings
    keep = torch.randperm(len(train_x))[:int(sys.argv[3])]
    train_x, train_y = train_x[keep], train_y[keep]
test_x, test_y = load("test")
part_x, part_y = load("partial")
print(f"{len(train_x)} training drawings, {len(test_x)} held out, {len(labels)} words")

net = Net(len(labels))
opt = torch.optim.AdamW(net.parameters(), lr=2e-3, weight_decay=1e-4)
steps = epochs * (len(train_x) // 256)
sched = torch.optim.lr_scheduler.OneCycleLR(opt, max_lr=4e-3, total_steps=steps)
step = 0
began = time.time()
for epoch in range(epochs):
    net.train()
    order = torch.randperm(len(train_x))
    for i in range(0, len(order) - 255, 256):
        idx = order[i:i + 256]
        loss = F.cross_entropy(net(shift(train_x[idx].float() / 255)), train_y[idx], label_smoothing=0.05)
        opt.zero_grad()
        loss.backward()
        opt.step()
        if step < steps:
            sched.step()
            step += 1
        if step % 500 == 0:
            print(f"  step {step}/{steps}, {time.time() - began:.0f} s", flush=True)
    a, a3 = accuracy(net, test_x, test_y)
    print(f"epoch {epoch + 1}: finished drawings {a:.3f} (top 3: {a3:.3f})", flush=True)

layers = quantize(net)
a, a3 = accuracy(net, test_x, test_y)
p, p3 = accuracy(net, part_x, part_y)
print(f"int8: finished {a:.3f} (top 3 {a3:.3f}), half done {p:.3f} (top 3 {p3:.3f})")

# A few held-out pictures with the model's own answers, so the JS can be tested against it.
net.eval()
with torch.no_grad():
    probe = F.softmax(net(test_x[::2500][:20].float() / 255), dim=1)
checks = [{"px": base64.b64encode(test_x[::2500][i].numpy().tobytes()).decode(),
           "label": int(test_y[::2500][i]),
           "top": int(probe[i].argmax()),
           "p": round(float(probe[i].max()), 4)} for i in range(len(probe))]
(out_file.parent / "model-checks.json").write_text(json.dumps(checks))

stats = {"finished": round(a, 4), "finishedTop3": round(a3, 4), "halfDone": round(p, 4), "halfDoneTop3": round(p3, 4)}
out_file.write_text(
    "// Made by scripts/doodle-train.py from the Quick, Draw! dataset (CC BY 4.0). Do not edit.\n"
    f"export const LABELS = {json.dumps(labels)};\n"
    f"export const STATS = {json.dumps(stats)};\n"
    f"export const LAYERS = {json.dumps(layers)};\n"
)
print(f"wrote {out_file} ({out_file.stat().st_size // 1024} KB)")
