#!/usr/bin/env python3

from __future__ import annotations

import argparse
import shutil
import subprocess
from pathlib import Path

import cv2
import numpy as np


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Remove a nearly-black border-connected background and encode a transparent WebM."
    )
    parser.add_argument("input", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--threshold", type=int, default=10)
    parser.add_argument("--blur-sigma", type=float, default=1.0)
    parser.add_argument("--close-kernel", type=int, default=7)
    parser.add_argument("--workdir", type=Path, default=Path(".tmp/remove-black-bg"))
    parser.add_argument("--keep-frames", action="store_true")
    return parser.parse_args()


def ensure_parent(path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)


def build_alpha(
    rgb: np.ndarray, threshold: int, blur_sigma: float, close_kernel: int
) -> np.ndarray:
    maxc = rgb.max(axis=2)
    dark = (maxc <= threshold).astype(np.uint8)
    flood = dark.copy()
    height, width = flood.shape

    for x in range(width):
        if flood[0, x] == 1:
            cv2.floodFill(flood, None, (x, 0), 2)
        if flood[height - 1, x] == 1:
            cv2.floodFill(flood, None, (x, height - 1), 2)

    for y in range(height):
        if flood[y, 0] == 1:
            cv2.floodFill(flood, None, (0, y), 2)
        if flood[y, width - 1] == 1:
            cv2.floodFill(flood, None, (width - 1, y), 2)

    alpha = np.where(flood == 2, 0, 255).astype(np.uint8)
    if close_kernel > 1:
        kernel = cv2.getStructuringElement(
            cv2.MORPH_ELLIPSE, (close_kernel, close_kernel)
        )
        alpha = cv2.morphologyEx(alpha, cv2.MORPH_CLOSE, kernel)
    if blur_sigma > 0:
        alpha = cv2.GaussianBlur(alpha, (0, 0), blur_sigma)
    return alpha


def render_frames(
    input_path: Path,
    frames_dir: Path,
    threshold: int,
    blur_sigma: float,
    close_kernel: int,
) -> float:
    capture = cv2.VideoCapture(str(input_path))
    if not capture.isOpened():
        raise RuntimeError(f"Could not open video: {input_path}")

    fps = capture.get(cv2.CAP_PROP_FPS) or 25.0
    frame_idx = 0

    while True:
        ok, frame = capture.read()
        if not ok:
            break

        rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
        alpha = build_alpha(
            rgb,
            threshold=threshold,
            blur_sigma=blur_sigma,
            close_kernel=close_kernel,
        )
        rgba = np.dstack([rgb, alpha])
        bgra = cv2.cvtColor(rgba, cv2.COLOR_RGBA2BGRA)

        frame_path = frames_dir / f"frame_{frame_idx:05d}.png"
        cv2.imwrite(str(frame_path), bgra)

        frame_idx += 1
        if frame_idx % 50 == 0:
            print(f"processed {frame_idx} frames")

    capture.release()

    if frame_idx == 0:
        raise RuntimeError("Video had no frames.")

    print(f"processed {frame_idx} frames total")
    return fps


def encode_webm(frames_dir: Path, fps: float, output_path: Path) -> None:
    ensure_parent(output_path)
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-framerate",
            f"{fps:.6f}",
            "-i",
            str(frames_dir / "frame_%05d.png"),
            "-c:v",
            "libvpx-vp9",
            "-pix_fmt",
            "yuva420p",
            "-auto-alt-ref",
            "0",
            "-b:v",
            "0",
            "-crf",
            "28",
            str(output_path),
        ],
        check=True,
    )


def encode_mp4_alpha(frames_dir: Path, fps: float, output_path: Path) -> None:
    ensure_parent(output_path)
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-framerate",
            f"{fps:.6f}",
            "-i",
            str(frames_dir / "frame_%05d.png"),
            "-c:v",
            "hevc_videotoolbox",
            "-allow_sw",
            "1",
            "-alpha_quality",
            "0.75",
            "-tag:v",
            "hvc1",
            str(output_path),
        ],
        check=True,
    )


def main() -> None:
    args = parse_args()
    ensure_parent(args.output)
    args.workdir.mkdir(parents=True, exist_ok=True)
    frames_dir = args.workdir / "frames"
    if frames_dir.exists():
        shutil.rmtree(frames_dir)
    frames_dir.mkdir(parents=True)

    try:
        fps = render_frames(
            args.input,
            frames_dir,
            threshold=args.threshold,
            blur_sigma=args.blur_sigma,
            close_kernel=args.close_kernel,
        )
        if args.output.suffix.lower() == ".webm":
            encode_webm(frames_dir, fps=fps, output_path=args.output)
        elif args.output.suffix.lower() == ".mp4":
            encode_mp4_alpha(frames_dir, fps=fps, output_path=args.output)
        else:
            raise RuntimeError(f"Unsupported output format: {args.output.suffix}")
    finally:
        if not args.keep_frames and frames_dir.exists():
            shutil.rmtree(frames_dir)


if __name__ == "__main__":
    main()
