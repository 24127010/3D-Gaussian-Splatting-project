"""Verify a trained 3DGS output (PLY, cameras, metrics) and export a 32-byte .splat file.

Requires the reference INRIA gaussian-splatting repo cloned under
``reference/gaussian-splatting`` for ``ssim``, ``psnr``, and ``LPIPS``.
"""

import json
import os
import sys
from pathlib import Path

import numpy as np
import torch
import torchvision.transforms.functional as tf
from PIL import Image
from plyfile import PlyData

REPO_ROOT = Path(__file__).resolve().parent.parent
REF_GS_DIR = REPO_ROOT / "reference" / "gaussian-splatting"
sys.path.insert(0, str(REF_GS_DIR))

from utils.loss_utils import ssim  # noqa: E402
from utils.image_utils import psnr  # noqa: E402
from lpipsPyTorch.modules.lpips import LPIPS  # noqa: E402


SH_C0 = 0.28209479177387814  # Zeroth-order spherical harmonic basis constant: 1 / (2 * sqrt(pi))


def inspect_ply(ply_path: Path) -> tuple[dict, PlyData]:
    """Read a 3DGS .ply file and summarize bounds, activated opacity, and scales."""
    plydata = PlyData.read(str(ply_path))
    v = plydata["vertex"]
    count = len(v)
    props = [p.name for p in v.properties]

    xyz = np.stack([np.asarray(v["x"]), np.asarray(v["y"]), np.asarray(v["z"])], axis=1).astype(np.float64)
    bbox_min = xyz.min(axis=0).tolist()
    bbox_max = xyz.max(axis=0).tolist()
    centroid = xyz.mean(axis=0).tolist()
    extent = (xyz.max(axis=0) - xyz.min(axis=0)).tolist()

    opacity_raw = np.asarray(v["opacity"], dtype=np.float64)
    opacity_act = 1.0 / (1.0 + np.exp(-opacity_raw))

    scales_raw = np.stack(
        [np.asarray(v["scale_0"]), np.asarray(v["scale_1"]), np.asarray(v["scale_2"])], axis=1
    ).astype(np.float64)
    scales_act = np.exp(scales_raw)

    info = {
        "path": str(ply_path.relative_to(REPO_ROOT)).replace("\\", "/"),
        "splat_count": int(count),
        "property_count": len(props),
        "properties": props,
        "bbox_min": [round(x, 6) for x in bbox_min],
        "bbox_max": [round(x, 6) for x in bbox_max],
        "bbox_extent": [round(x, 6) for x in extent],
        "centroid": [round(x, 6) for x in centroid],
        "opacity_mean": round(float(opacity_act.mean()), 6),
        "opacity_median": round(float(np.median(opacity_act)), 6),
        "scale_mean": [round(float(x), 6) for x in scales_act.mean(axis=0)],
        "scale_median": [round(float(x), 6) for x in np.median(scales_act, axis=0)],
    }
    return info, plydata


def inspect_cameras(cam_path: Path) -> dict:
    """Summarize camera count, image resolutions, focal-length range, and positions."""
    with open(cam_path, "r", encoding="utf-8") as f:
        cams = json.load(f)

    widths = sorted({int(c["width"]) for c in cams})
    heights = sorted({int(c["height"]) for c in cams})
    fxs = [float(c["fx"]) for c in cams]
    fys = [float(c["fy"]) for c in cams]
    positions = np.array([c["position"] for c in cams], dtype=np.float64)

    return {
        "path": str(cam_path.relative_to(REPO_ROOT)).replace("\\", "/"),
        "camera_count": len(cams),
        "widths": widths,
        "heights": heights,
        "fx_min": round(min(fxs), 6),
        "fx_max": round(max(fxs), 6),
        "fy_min": round(min(fys), 6),
        "fy_max": round(max(fys), 6),
        "position_centroid": [round(float(x), 6) for x in positions.mean(axis=0)],
        "position_bbox_min": [round(float(x), 6) for x in positions.min(axis=0)],
        "position_bbox_max": [round(float(x), 6) for x in positions.max(axis=0)],
    }


def compute_metrics(renders_dir: Path, gt_dir: Path) -> dict:
    """Compute per-view and aggregate SSIM, PSNR, and (when available) LPIPS."""
    device = torch.device("cuda:0" if torch.cuda.is_available() else "cpu")
    render_files = sorted(f for f in os.listdir(renders_dir) if f.lower().endswith(".png"))
    gt_files = sorted(f for f in os.listdir(gt_dir) if f.lower().endswith(".png"))
    common = [f for f in render_files if f in set(gt_files)]

    ssims = []
    psnrs = []
    lpipss = []
    per_view = {}

    lpips_fn = None
    lpips_status = "ok"
    try:
        lpips_fn = LPIPS(net_type="vgg", version="0.1").to(device)
        lpips_fn.eval()
    except Exception as exc:
        lpips_status = f"unavailable ({type(exc).__name__}: {exc})"
        print(f"   Warning: LPIPS unavailable: {lpips_status}")

    with torch.no_grad():
        for fname in common:
            r_img = Image.open(renders_dir / fname).convert("RGB")
            g_img = Image.open(gt_dir / fname).convert("RGB")
            r_t = tf.to_tensor(r_img).unsqueeze(0).to(device)
            g_t = tf.to_tensor(g_img).unsqueeze(0).to(device)

            s_val = float(ssim(r_t, g_t).item())
            p_val = float(psnr(r_t, g_t).item())
            ssims.append(s_val)
            psnrs.append(p_val)

            entry = {
                "SSIM": round(s_val, 6),
                "PSNR": round(p_val, 6),
            }
            if lpips_fn is not None:
                l_val = float(lpips_fn(r_t, g_t).item())
                lpipss.append(l_val)
                entry["LPIPS"] = round(l_val, 6)

            per_view[fname] = entry

    return {
        "split": "train/ours_7000",
        "device": str(device),
        "num_views": len(common),
        "SSIM_mean": round(float(np.mean(ssims)), 6),
        "SSIM_std": round(float(np.std(ssims)), 6),
        "PSNR_mean": round(float(np.mean(psnrs)), 6),
        "PSNR_std": round(float(np.std(psnrs)), 6),
        "LPIPS_mean": round(float(np.mean(lpipss)), 6) if lpipss else None,
        "LPIPS_std": round(float(np.std(lpipss)), 6) if lpipss else None,
        "lpips_status": lpips_status,
        "per_view": per_view,
    }


def export_splat(plydata: PlyData, out_path: Path) -> dict:
    """Pack PLY Gaussians into the 32-byte web .splat format sorted by alpha * volume."""
    v = plydata["vertex"]
    n = len(v)

    x = np.asarray(v["x"], dtype=np.float32)
    y = np.asarray(v["y"], dtype=np.float32)
    z = np.asarray(v["z"], dtype=np.float32)

    s0 = np.exp(np.asarray(v["scale_0"], dtype=np.float32))
    s1 = np.exp(np.asarray(v["scale_1"], dtype=np.float32))
    s2 = np.exp(np.asarray(v["scale_2"], dtype=np.float32))

    op_raw = np.asarray(v["opacity"], dtype=np.float32)
    alpha = 1.0 / (1.0 + np.exp(-op_raw))

    # Sort by importance: alpha * volume (s0 * s1 * s2) descending
    importance = alpha * s0 * s1 * s2
    order = np.argsort(-importance)

    f0 = np.asarray(v["f_dc_0"], dtype=np.float32)
    f1 = np.asarray(v["f_dc_1"], dtype=np.float32)
    f2 = np.asarray(v["f_dc_2"], dtype=np.float32)

    r_u8 = np.clip(np.round((0.5 + SH_C0 * f0) * 255.0), 0, 255).astype(np.uint8)
    g_u8 = np.clip(np.round((0.5 + SH_C0 * f1) * 255.0), 0, 255).astype(np.uint8)
    b_u8 = np.clip(np.round((0.5 + SH_C0 * f2) * 255.0), 0, 255).astype(np.uint8)
    a_u8 = np.clip(np.round(alpha * 255.0), 0, 255).astype(np.uint8)

    rot = np.stack(
        [
            np.asarray(v["rot_0"], dtype=np.float32),
            np.asarray(v["rot_1"], dtype=np.float32),
            np.asarray(v["rot_2"], dtype=np.float32),
            np.asarray(v["rot_3"], dtype=np.float32),
        ],
        axis=1,
    )
    rot_norm = np.linalg.norm(rot, axis=1, keepdims=True)
    rot_norm = np.maximum(rot_norm, 1e-8)
    rot = rot / rot_norm
    rot_u8 = np.clip(np.round(rot * 128.0 + 128.0), 0, 255).astype(np.uint8)

    # Structured array matching standard 32-byte .splat layout
    dtype = np.dtype(
        [
            ("pos", np.float32, (3,)),
            ("scale", np.float32, (3,)),
            ("color", np.uint8, (4,)),
            ("rot", np.uint8, (4,)),
        ]
    )
    buf = np.empty(n, dtype=dtype)
    buf["pos"][:, 0] = x[order]
    buf["pos"][:, 1] = y[order]
    buf["pos"][:, 2] = z[order]
    buf["scale"][:, 0] = s0[order]
    buf["scale"][:, 1] = s1[order]
    buf["scale"][:, 2] = s2[order]
    buf["color"][:, 0] = r_u8[order]
    buf["color"][:, 1] = g_u8[order]
    buf["color"][:, 2] = b_u8[order]
    buf["color"][:, 3] = a_u8[order]
    buf["rot"] = rot_u8[order]

    out_path.parent.mkdir(parents=True, exist_ok=True)
    with open(out_path, "wb") as f:
        f.write(buf.tobytes())

    size_bytes = out_path.stat().st_size
    return {
        "path": str(out_path.relative_to(REPO_ROOT)).replace("\\", "/"),
        "splat_count": int(n),
        "bytes_per_splat": 32,
        "total_bytes": int(size_bytes),
        "size_mb": round(size_bytes / (1024 * 1024), 3),
    }


def main():
    model_dir = REPO_ROOT / "outputs" / "mouse_video_train7000"
    ply_path = model_dir / "point_cloud" / "iteration_7000" / "point_cloud.ply"
    cam_path = model_dir / "cameras.json"
    renders_dir = model_dir / "train" / "ours_7000" / "renders"
    gt_dir = model_dir / "train" / "ours_7000" / "gt"

    print("1. Inspecting point_cloud.ply...")
    ply_info, plydata = inspect_ply(ply_path)
    print(f"   Splat count: {ply_info['splat_count']}, Centroid: {ply_info['centroid']}")

    print("2. Inspecting cameras.json...")
    cam_info = inspect_cameras(cam_path)
    print(f"   Camera count: {cam_info['camera_count']}, Size: {cam_info['widths']}x{cam_info['heights']}")

    print("3. Computing SSIM / PSNR / LPIPS across train/ours_7000...")
    metrics = compute_metrics(renders_dir, gt_dir)
    lpips_str = f"{metrics['LPIPS_mean']:.4f}" if metrics["LPIPS_mean"] is not None else "N/A"
    print(
        f"   Views: {metrics['num_views']} | PSNR: {metrics['PSNR_mean']:.4f} | "
        f"SSIM: {metrics['SSIM_mean']:.4f} | LPIPS: {lpips_str}"
    )

    print("4. Exporting 32-byte .splat binary...")
    splat_out = REPO_ROOT / "web" / "assets" / "mouse_7000.splat"
    splat_info = export_splat(plydata, splat_out)
    print(f"   Wrote {splat_info['path']} ({splat_info['total_bytes']} bytes / {splat_info['size_mb']} MB)")

    report = {
        "model_dir": "outputs/mouse_video_train7000",
        "point_cloud": ply_info,
        "cameras": cam_info,
        "metrics": metrics,
        "splat_export": splat_info,
    }

    report_path = model_dir / "verification_report.json"
    with open(report_path, "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2)
    print(f"5. Saved verification report to {report_path}")

    # Copy cameras.json and a compact verification_report.json to web/assets/
    web_assets = REPO_ROOT / "web" / "assets"
    web_assets.mkdir(parents=True, exist_ok=True)
    with open(cam_path, "r", encoding="utf-8") as src, open(web_assets / "cameras.json", "w", encoding="utf-8") as dst:
        dst.write(src.read())

    # Save web/assets/verification_report.json (keep summary + per_view)
    with open(web_assets / "verification_report.json", "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2)
    print("6. Copied cameras.json and verification_report.json to web/assets/")


if __name__ == "__main__":
    main()
