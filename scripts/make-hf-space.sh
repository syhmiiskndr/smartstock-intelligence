#!/bin/sh
# Builds a folder you can push to a Hugging Face Space (Docker). Run from the repo root:
#   sh scripts/make-hf-space.sh /path/to/smartstock-ai-space
# Needs ai/service/models/detector.onnx and freshness_cls.onnx (not in Git).
set -e
OUT="${1:?usage: sh scripts/make-hf-space.sh <output-folder>}"
SRC=ai/service
[ -f "$SRC/models/detector.onnx" ] && [ -f "$SRC/models/freshness_cls.onnx" ] || { echo "put both .onnx files in $SRC/models first"; exit 1; }
mkdir -p "$OUT"
cp -R "$SRC/app.py" "$SRC/requirements.txt" "$SRC/Dockerfile" "$SRC/vision" "$SRC/models" "$OUT/"
find "$OUT" -name __pycache__ -prune -exec rm -rf {} +
cat > "$OUT/README.md" <<'YML'
---
title: SmartStock AI
sdk: docker
app_port: 8080
---
SmartStock AI service: fruit freshness and weight estimate (POST /inspect, GET /health).
YML
# .onnx files are large: Hugging Face needs them in Git LFS
printf '*.onnx filter=lfs diff=lfs merge=lfs -text\n' > "$OUT/.gitattributes"
echo "Ready: $OUT"
