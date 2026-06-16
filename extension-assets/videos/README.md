# Cat Video Assets

Place your calico cat video files here:

- `calico-cat.webm` — primary transparent asset
- `calico-cat.mov`  — transparent fallback for players that support QuickTime/ProRes

## Where to find free calico cat videos

1. **Pexels** — search "calico cat" under Videos tab (CC0 license)
2. **Pixabay** — free cat videos with commercial use license
3. **Coverr.co** — free video backgrounds

## Tips for the Shinjuku 3D LED effect

- Shoot or find video with the cat **on a black background**
- The overlay background is dark, so the cat appears to "float"
- Ideally 1080p or higher, loopable (seamless loop)
- Encode as WebM (VP9) for best size: `ffmpeg -i cat.mov -c:v libvpx-vp9 -b:v 0 -crf 35 calico-cat.webm`
