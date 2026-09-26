"""Stage the built site as two claude.ai Artifacts for private sharing.

    python work/build_artifacts.py <out_dir> <vendor_dir> [playground_url]

Artifacts cap a file at 15 MB and a version at 64 MB, serve every file next
to the page (relative paths only), wrap the page in their own html/head/body
skeleton, and block runtime fetches from CDNs. So the site ships as:

  playground/  the interactive demo as its own page, with MuJoCo and ONNX
               Runtime Web bundled (their WASM cannot be fetched from a CDN
               there) and the policy split into two parts.
  page/        the project page with the robot clips at 720p; its demo
               section links to the playground instead of embedding it.

Artifacts serve only web types (no raw binary data), so the playground's
skill tables, meshes and policy travel as base64 text: data/pack.json for the
tables and meshes, and the policy in three .b64.txt parts. A shim wrapped
around demo.js's fetch helper decodes them; everything else loads unchanged.

Publish the playground first, then rerun with its URL to fill the link.
vendor_dir holds the pinned runtime files (fetched from jsDelivr / cdnjs):
mujoco.js, mujoco.wasm, ort.wasm.min.mjs, ort-wasm-simd-threaded.{mjs,wasm},
tufte.min.css and et-book/*.woff.
"""
import base64, json, re, shutil, subprocess, sys
from pathlib import Path

SITE = Path("_site")
out, vendor = Path(sys.argv[1]), Path(sys.argv[2])
playground_url = sys.argv[3] if len(sys.argv) > 3 else "#playground-link"
MB = 1e6


def strip_skeleton(html, keep_head):
    """Return the body content, preceded by the head tags worth keeping; the host supplies the skeleton."""
    head = re.search(r"<head>(.*?)</head>", html, re.S).group(1)
    body = re.search(r"<body[^>]*>(.*)</body>", html, re.S).group(1)
    kept = [m.group(0) for m in re.finditer(r"<title>.*?</title>|<link rel=\"stylesheet\"[^>]*>|<script\b[^>]*>.*?</script>", head, re.S) if keep_head(m.group(0))]
    return "\n".join(kept) + "\n" + body


def ffmpeg(*args):
    subprocess.run(["ffmpeg", "-v", "error", "-y", *args], check=True)


# ---------------------------------------------------------------- playground
pg = out / "playground"
if pg.exists(): shutil.rmtree(pg)
(pg / "vendor").mkdir(parents=True); (pg / "data" / "skills").mkdir(parents=True); (pg / "model").mkdir()
demo = SITE / "assets" / "demo"
html = (demo / "index.html").read_text()
html = html.replace("<title>Interactive skill composition</title>", "<title>Spectral Skills Playground</title>")
html = strip_skeleton(html, lambda t: True)
html = "<!-- Bundles MuJoCo (Apache-2.0) and ONNX Runtime Web (MIT); three.js (MIT) loads from jsDelivr. -->\n" + html
(pg / "index.html").write_text(html)
shutil.copy(demo / "demo.css", pg / "demo.css")
js = (demo / "demo.js").read_text()
for old, new in (
    ("const MUJOCO_URL = 'https://cdn.jsdelivr.net/npm/@mujoco/mujoco@3.13.0/mujoco.js';", "const MUJOCO_URL = './vendor/mujoco.js';"),
    ("const ORT_URL = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.30.0/dist/ort.wasm.min.mjs';", "const ORT_URL = './vendor/ort.wasm.min.mjs';"),
    ("const ORT_WASM_DIR = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.30.0/dist/';", "const ORT_WASM_DIR = new URL('./vendor/', import.meta.url).href;"),
):
    assert js.count(old) == 1, old
    js = js.replace(old, new)
# binary files come from the pack (or a .b64.txt part) instead of the network
old_fetch = "async function fetchWithProgress(url, onBytes) {"
assert js.count(old_fetch) == 1
js = js.replace(old_fetch, "async function fetchWithProgressRaw(url, onBytes) {")
js = js.replace("// ---------------------------------------------------------------- utilities", """// ---------------------------------------------------------------- utilities
// Artifact build: the host serves no raw binary data, so tables, meshes and the
// policy ship base64-encoded (data/pack.json and data/*.b64.txt).
const PACK_ROOT = new URL('./', import.meta.url).pathname;
const PACK = fetch(new URL('./data/pack.json', import.meta.url)).then((r) => r.json());
function fromBase64(text) {
  const bin = atob(text);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
async function fetchWithProgress(url, onBytes) {
  const key = new URL(url, location.href).pathname.slice(PACK_ROOT.length);
  const pack = await PACK;
  let bytes = null;
  if (key in pack) bytes = fromBase64(pack[key]);
  else if (key.endsWith('.b64.txt')) bytes = fromBase64(new TextDecoder().decode(await fetchWithProgressRaw(url)));
  if (!bytes) return fetchWithProgressRaw(url, onBytes);
  if (onBytes) onBytes(bytes.length);
  return bytes;
}""", 1)
assert "fetchWithProgressRaw(url, onBytes)" in js and "const PACK =" in js
(pg / "demo.js").write_text(js)
for f in ("mujoco.js", "mujoco.wasm", "ort.wasm.min.mjs", "ort-wasm-simd-threaded.mjs", "ort-wasm-simd-threaded.wasm"):
    shutil.copy(vendor / f, pg / "vendor" / f)

data = demo / "data"
bundle = json.loads((data / "bundle.json").read_text())
policy = (data / bundle["policy"]["file"]).read_bytes()
step = (len(policy) + 2) // 3
bundle["policy"]["parts"] = [f"policy.part{i}.b64.txt" for i in range(3)]
for i in range(3):
    (pg / "data" / f"policy.part{i}.b64.txt").write_text(base64.b64encode(policy[i * step:(i + 1) * step]).decode())
(pg / "data" / "bundle.json").write_text(json.dumps(bundle))
rows = json.loads((data / "rows.json").read_text())
used = {r["base"] for r in rows["rows"]}
rows["bases"] = {k: v for k, v in rows["bases"].items() if k in used}   # the loader fetches every base listed
(pg / "data" / "rows.json").write_text(json.dumps(rows))
for f in ("knobs.json", "skills.json"): shutil.copy(data / f, pg / "data" / f)
pack = {}
for spec in list(rows["bases"].values()) + list(json.loads((data / "skills.json").read_text())["skills"].values()):
    pack["data/" + spec["code"]] = base64.b64encode((data / spec["code"]).read_bytes()).decode()
for f in sorted((demo / "model" / "meshes").glob("*")):
    pack["model/meshes/" + f.name] = base64.b64encode(f.read_bytes()).decode()
(pg / "data" / "pack.json").write_text(json.dumps(pack))
shutil.copy(demo / "model" / "g1_29dof.xml", pg / "model" / "g1_29dof.xml")

# ---------------------------------------------------------------- page
pageout = out / "page"
if pageout.exists(): shutil.rmtree(pageout)
A = pageout / "assets"
for d in ("vendor/et-book", "icons", "figures", "videos/hardware/thumbs", "videos/showcase"): (A / d).mkdir(parents=True, exist_ok=True)
html = (SITE / "index.html").read_text()
drop = ("theme-toggle.js", "marginnote-toggle.js", "demo-embed.js")   # the viewer owns the theme; no iframe embed
html = strip_skeleton(html, lambda t: not any(d in t for d in drop))
html = html.replace("https://cdnjs.cloudflare.com/ajax/libs/tufte-css/1.8.0/tufte.min.css", "assets/vendor/tufte.min.css")
html = re.sub(r"<script src=\"/assets/(theme-toggle|marginnote-toggle|demo-embed)\.js[^\"]*\"></script>", "", html)
# the demo cover links to the playground Artifact instead of loading an iframe
launch = re.search(r"<button class=\"paper-btn demo-launch\"[^>]*>.*?</button>", html, re.S).group(0)
html = html.replace(launch, f'<a class="paper-btn demo-launch" href="{playground_url}" target="_blank" rel="noopener"><span class="proj-icon icon-video"></span> Open the playground</a>')
html = re.sub(r"<a class=\"paper-btn is-secondary\" href=\"/assets/demo/index.html\"[^>]*>.*?</a>", "", html, flags=re.S)
html = html.replace("About 45 MB on launch.", "Opens in a new tab; about 50 MB on first load.")
html = html.replace(' data-src="/assets/demo/index.html"', "")
html = html.replace('="/assets/', '="assets/').replace("url('/assets/", "url('assets/")
assert not re.search(r"[\"'(]/assets/", html), "absolute asset path left"
(pageout / "index.html").write_text(html)

for f in ("tufted.css", "theme.css", "project.css", "code-blocks.js", "format-headings.js", "media-lazy.js", "clip-picker.js", "lightbox.js"):
    shutil.copy(SITE / "assets" / f, A / f)
css = (SITE / "assets" / "custom.css").read_text().replace("url('/assets/icons/", "url('icons/")
assert "/assets/" not in css
(A / "custom.css").write_text(css)
tufte = (vendor / "tufte.min.css").read_text()
# keep only the woff source of each face (the other formats are not shipped)
tufte = re.sub(r"src:url\([^)]*\.eot\);src:[^;]*?url\((et-book/[^)]*\.woff)\) format\(\"woff\"\)[^;]*;", r'src:url(\1) format("woff");', tufte)
tufte = re.sub(r"url\(et-book/[^/]+/([^)]+\.woff)\)", r"url(et-book/\1)", tufte)
assert tufte.count('.woff) format("woff")') == 4 and ".eot" not in tufte and ".ttf" not in tufte and "\\" not in tufte, "font rewrite"
(A / "vendor" / "tufte.min.css").write_text(tufte)
for f in (vendor / "et-book").glob("*.woff"): shutil.copy(f, A / "vendor" / "et-book" / f.name)
for f in (SITE / "assets" / "icons").glob("*.svg"): shutil.copy(f, A / "icons" / f.name)
for f in ("banner.png", "tsne_scatter.png", "cluster_00.jpg", "cluster_05.jpg", "cluster_14.jpg"):
    shutil.copy(SITE / "assets" / "figures" / f, A / "figures" / f)
for f in ("demo-cover.mp4", "demo-cover-poster.jpg"): shutil.copy(SITE / "assets" / "videos" / f, A / "videos" / f)

# robot clips and showcase clips at 720p; everything else the page references as-is
man = json.loads((SITE / "assets" / "videos" / "hardware" / "manifest.json").read_text())
for c in man["tracking"]:
    src = SITE / "assets" / "videos" / "hardware" / c["file"]
    ffmpeg("-i", str(src), "-an", "-vf", "scale=1280:-2", "-c:v", "libx264", "-preset", "slow", "-crf", "27", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(A / "videos" / "hardware" / c["file"]))
    ffmpeg("-i", str(SITE / "assets" / "videos" / "hardware" / c["poster"]), "-vf", "scale=1280:-2", "-q:v", "5", str(A / "videos" / "hardware" / c["poster"]))
    shutil.copy(SITE / "assets" / "videos" / "hardware" / c["thumb"], A / "videos" / "hardware" / c["thumb"])
for src in sorted((SITE / "assets" / "videos" / "showcase").glob("*.mp4")):
    ffmpeg("-i", str(src), "-an", "-vf", "scale=1280:-2", "-c:v", "libx264", "-preset", "slow", "-crf", "26", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(A / "videos" / "showcase" / src.name))
for src in (SITE / "assets" / "videos" / "showcase").glob("*-poster.jpg"):
    ffmpeg("-i", str(src), "-vf", "scale=1280:-2", "-q:v", "5", str(A / "videos" / "showcase" / src.name))

# every relative reference in the page must exist in the bundle
refs = set(re.findall(r"(?:src|href|data-src|data-poster|poster)=\"(assets/[^\"?#]+)", html))
missing = [r for r in sorted(refs) if not (pageout / r).exists()]
assert not missing, missing

for name, root in (("playground", pg), ("page", pageout)):
    files = [p for p in root.rglob("*") if p.is_file()]
    big = [(str(p.relative_to(root)), round(p.stat().st_size / MB, 2)) for p in files if p.stat().st_size > 15 * MB]
    served = {".html", ".css", ".js", ".mjs", ".wasm", ".json", ".txt", ".xml", ".svg", ".png", ".jpg", ".woff", ".mp4"}
    odd = sorted({p.suffix for p in files} - served)
    assert not odd, f"unserved types in {name}: {odd}"
    print(f"{name}: {len(files)} files, {sum(p.stat().st_size for p in files) / MB:.1f} MB, over 15 MB: {big or 'none'}")
