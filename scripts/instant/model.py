"""Isolate NVIDIA's dense PA-front inference modules in a disposable source tree."""

import ast
import sys
import tarfile
from pathlib import Path

from prepare import SOURCE, verify

SKIP = {
    "instant_nurec.datasets.tracks",
    "instant_nurec.utils.sensor",
    "instant_nurec.utils.batch",
    "instant_nurec.utils.motion",
    "instant_nurec.model.supervision",
    "instant_nurec.primitives.kelvin_primitive",
    "instant_nurec.utils.sensors.ray_gen",
}
MODULES = {
    "config_schema/models.py",
    "config_schema/base_schema.py",
    "model/activations.py",
    "model/post_processing.py",
    "model/static_core.py",
    "utils/cubemap.py",
    "utils/geometry.py",
    "utils/nn_extensions.py",
    "utils/misc.py",
}
TILING = """

# Byway change: split only the queries to bound working memory for global attention.
def bounded_attention(q,k,v,**kwargs):
    sdpa=torch.nn.functional.scaled_dot_product_attention
    if q.shape[-2]*k.shape[-2]*q.shape[-3]<33_000_000:
        return sdpa(q,k,v,**kwargs)
    if kwargs.get("attn_mask") is not None or kwargs.get("dropout_p",0) or kwargs.get("is_causal"):
        raise ValueError("Expected dense inference")
    return torch.cat([sdpa(chunk,k,v,**kwargs) for chunk in q.split(512,dim=-2)],dim=-2)
"""


def adapt(source, name, enum):
    # Retain the source text and copyright notices, including third-party headers.
    lines = source.splitlines(keepends=True)
    body = ast.parse(source).body
    for node in body:
        if isinstance(node, ast.ImportFrom) and (
            (node.module or "").startswith("ncore.")
            or node.module in SKIP
            or node.module == "__future__"
        ):
            for i in range(node.lineno - 1, node.end_lineno):
                lines[i] = ""
    changes = "# Modified by Byway for CPU/MPS inference. Deferred annotations and removed optional pipeline imports.\nfrom __future__ import annotations\n"
    if name == "model/backbone/decoders.py":
        changes += (
            "# Byway: reuse the upstream enum without importing the CUDA primitive stack.\nfrom enum import IntEnum\n"
            + enum
            + "\n"
        )
    lines.insert(body[0].lineno - 1, changes)
    text = "".join(lines)
    if name == "model/blocks/attention.py":
        text = (
            text.replace("torch.nn.functional.scaled_dot_product_attention(", "bounded_attention(")
            + TILING
        )
    return text


def build_engine(cache, folder):
    verify(cache / "source.tgz")
    root = f"instant-nurec-{SOURCE}/"
    with tarfile.open(cache / "source.tgz") as archive:

        def read(name):
            return archive.extractfile(root + name).read().decode()

        for name in ("LICENSE.txt", "THIRD_PARTY_LICENSE.txt"):
            (folder / name).write_text(read(name))
        primitive = read("instant_nurec/primitives/kelvin_primitive.py")
        cls = next(
            node
            for node in ast.parse(primitive).body
            if isinstance(node, ast.ClassDef) and node.name == "KelvinSemanticClass"
        )
        enum = "".join(
            primitive.splitlines(keepends=True)[: ast.parse(primitive).body[0].lineno - 1]
        ) + ast.get_source_segment(primitive, cls)
        for entry in archive.getnames():
            if not entry.startswith(root + "instant_nurec/"):
                continue
            name = entry.removeprefix(root + "instant_nurec/")
            path = Path(name)
            if name not in MODULES and not (
                str(path.parent) in {"model/blocks", "model/backbone"}
                and path.suffix == ".py"
                and path.name != "__init__.py"
            ):
                continue
            dest = folder / "instant_nurec" / path
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_text(adapt(read("instant_nurec/" + name), name, enum))
    (folder / "instant_nurec/__init__.py").touch()
    sys.path.insert(0, str(folder))


def load(cache, folder, device):
    import torch

    build_engine(cache, folder)
    from instant_nurec.config_schema.models import KelvinModelConfig
    from instant_nurec.model.static_core import KelvinStaticCore

    verify(cache / "front.pth")
    config = KelvinModelConfig()
    config.decoder.dpt_chunk_size = 1
    model = KelvinStaticCore(config).eval()
    model.load_state_dict(
        torch.load(cache / "front.pth", weights_only=True, map_location="cpu", mmap=True),
        strict=True,
    )
    return config, model.to(device)
