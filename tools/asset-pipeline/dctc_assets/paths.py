from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
PIPELINE = ROOT / "tools" / "asset-pipeline"
SEED = ROOT / "packages" / "game-config" / "data"
MANIFESTS = ROOT / "assets" / "provenance"
GENERATED = ROOT / "assets-source" / "generated"
LEDGER = MANIFESTS / "cost-ledger.jsonl"
MANIFEST = MANIFESTS / "asset-manifest.json"
LOCK = MANIFESTS / ".pipeline.lock"
