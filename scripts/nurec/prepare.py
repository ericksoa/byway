"""Generate Python bindings from NVIDIA NuRec 26.12's complete wire definitions."""

import argparse
import hashlib
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.request import urlopen

from grpc_tools import protoc

REVISION = "fc341905d9906262fccafb13cceac09ac37e8d74"
STUBS = Path(__file__).resolve().parents[2] / ".cache" / "nurec" / REVISION
DIGESTS = {
    "common": "d535e83295c69dd059e36b865c65aef69f32167e9f049aff95a7dc9231f12e4d",
    "ipc": "362b2a0d04c699cfc40aa22dd1faf0f284be889d2bf45678c70226c4dd90af04",
    "rdma": "4d3594277c8c0edfae2545b3a638df5535a5259b61859458058ede36ed731447",
    "sensorsim": "8cbd65b8e03ba70bb2913b74655890ef294383be7d267bdacf3f14925fa2adf7",
}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, help="Local NVIDIA NuRec repository root")
    args = parser.parse_args()
    with TemporaryDirectory() as temp:
        files = []
        for name, digest in DIGESTS.items():
            path = f"nurec/grpc/protos/{name}.proto"
            if args.source:
                data = (args.source / path).read_bytes()
            else:
                url = f"https://raw.githubusercontent.com/NVIDIA/NuRec/{REVISION}/{path}"
                with urlopen(url, timeout=30) as response:
                    data = response.read()
            if hashlib.sha256(data).hexdigest() != digest:
                raise SystemExit(
                    f"Unexpected contents for {path}, expected NVIDIA revision {REVISION}"
                )
            target = Path(temp) / path
            target.parent.mkdir(exist_ok=True, parents=True)
            target.write_bytes(data)
            files.append(str(target))
        STUBS.mkdir(parents=True, exist_ok=True)
        if protoc.main(
            ["protoc", f"-I{temp}", f"--python_out={STUBS}", f"--grpc_python_out={STUBS}", *files]
        ):
            raise SystemExit("NuRec protocol compilation failed.")
        print(f"NuRec 26.12 bindings ready in {STUBS}")


if __name__ == "__main__":
    main()
