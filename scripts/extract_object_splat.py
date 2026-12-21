"""Extract and level a 3D object from a scene-level .splat file.

Removes the planar support surface (table/desk) and distant background splats,
levels the plane normal to OpenCV up (-Y), centers the object base at (0, 0, 0),
and applies the exact same rigid transform to cameras.json.
"""

from __future__ import annotations

import argparse
import json
import math
from pathlib import Path

import numpy as np


def quat_from_matrix(R: np.ndarray) -> np.ndarray:
    """Convert 3x3 rotation matrix to unit quaternion [w, x, y, z]."""
    tr = float(np.trace(R))
    if tr > 0.0:
        s = math.sqrt(tr + 1.0) * 2.0
        w = 0.25 * s
        x = (R[2, 1] - R[1, 2]) / s
        y = (R[0, 2] - R[2, 0]) / s
        z = (R[1, 0] - R[0, 1]) / s
    elif R[0, 0] > R[1, 1] and R[0, 0] > R[2, 2]:
        s = math.sqrt(1.0 + R[0, 0] - R[1, 1] - R[2, 2]) * 2.0
        w = (R[2, 1] - R[1, 2]) / s
        x = 0.25 * s
        y = (R[0, 1] + R[1, 0]) / s
        z = (R[0, 2] + R[2, 0]) / s
    elif R[1, 1] > R[2, 2]:
        s = math.sqrt(1.0 + R[1, 1] - R[0, 0] - R[2, 2]) * 2.0
        w = (R[0, 2] - R[2, 0]) / s
        x = (R[0, 1] + R[1, 0]) / s
        y = 0.25 * s
        z = (R[1, 2] + R[2, 1]) / s
    else:
        s = math.sqrt(1.0 + R[2, 2] - R[0, 0] - R[1, 1]) * 2.0
        w = (R[1, 0] - R[0, 1]) / s
        x = (R[0, 2] + R[2, 0]) / s
        y = (R[1, 2] + R[2, 1]) / s
        z = 0.25 * s
    q = np.array([w, x, y, z], dtype=np.float64)
    return q / np.linalg.norm(q)


def quat_mul(q1: np.ndarray, q2: np.ndarray) -> np.ndarray:
    """Multiply unit quaternion q1 [4] by batch q2 [N, 4] in [w, x, y, z] order."""
    w1, x1, y1, z1 = q1
    w2, x2, y2, z2 = q2[:, 0], q2[:, 1], q2[:, 2], q2[:, 3]
    return np.stack([
        w1 * w2 - x1 * x2 - y1 * y2 - z1 * z2,
        w1 * x2 + x1 * w2 + y1 * z2 - z1 * y2,
        w1 * y2 - x1 * z2 + y1 * w2 + z1 * x2,
        w1 * z2 + x1 * y2 - y1 * x2 + z1 * w2,
    ], axis=1)


def camera_ray_center(cams: list[dict]) -> np.ndarray:
    A = np.zeros((3, 3), dtype=np.float64)
    b = np.zeros(3, dtype=np.float64)
    for c in cams:
        o = np.asarray(c["position"], dtype=np.float64)
        R = np.asarray(c["rotation"], dtype=np.float64)
        d = R[:, 2]
        d = d / np.linalg.norm(d)
        P = np.eye(3) - np.outer(d, d)
        A += P
        b += P @ o
    return np.linalg.solve(A, b)


def fit_support_plane(
    pos: np.ndarray,
    alpha: np.ndarray,
    lum: np.ndarray,
    center: np.ndarray,
    cam_mean: np.ndarray,
    seed: int = 42,
) -> tuple[np.ndarray, np.ndarray, int]:
    d_center = np.linalg.norm(pos - center, axis=1)
    # Support surface is assumed darker than a bright foreground specimen
    table_mask = (d_center < 3.5) & (d_center > 0.4) & (alpha > 0.4) & (lum < 0.28)
    tp = pos[table_mask]
    if len(tp) < 30:
        raise RuntimeError(f"Not enough planar background splats found ({len(tp)}).")

    rng = np.random.default_rng(seed)
    best_inl = None
    for _ in range(500):
        p0, p1, p2 = tp[rng.choice(len(tp), 3, replace=False)]
        nrm = np.cross(p1 - p0, p2 - p0)
        ln = np.linalg.norm(nrm)
        if ln < 1e-6:
            continue
        nrm /= ln
        inl = np.abs((tp - p0) @ nrm) < 0.06
        if best_inl is None or inl.sum() > best_inl.sum():
            best_inl = inl

    pts_inl = tp[best_inl]
    p0 = pts_inl.mean(axis=0)
    _, _, vt = np.linalg.svd(pts_inl - p0)
    nrm = vt[-1]
    if np.dot(cam_mean - p0, nrm) < 0:
        nrm = -nrm
    return p0, nrm, int(best_inl.sum())


def rotation_aligning_normal_to_neg_y(nrm_up: np.ndarray, fwd_hint: np.ndarray) -> np.ndarray:
    """Right-handed rotation R mapping nrm_up -> [0, -1, 0] (OpenCV up)."""
    y_axis = -nrm_up / np.linalg.norm(nrm_up)  # OpenCV +Y down
    x_axis = np.cross(y_axis, fwd_hint)
    if np.linalg.norm(x_axis) < 1e-6:
        x_axis = np.cross(y_axis, np.array([0.0, 0.0, 1.0]))
    x_axis /= np.linalg.norm(x_axis)
    z_axis = np.cross(x_axis, y_axis)
    z_axis /= np.linalg.norm(z_axis)
    # Rows are new basis axes expressed in old world coordinates
    return np.vstack([x_axis, y_axis, z_axis])


def extract_object(
    in_splat: Path,
    in_cams: Path,
    out_splat: Path,
    out_cams: Path,
    min_height: float,
    max_height: float,
    min_alpha: float,
    pad_xz: float,
) -> dict:
    raw = in_splat.read_bytes()
    if len(raw) < 32 or len(raw) % 32 != 0:
        raise ValueError(f"Invalid .splat size: {len(raw)} bytes")

    n = len(raw) // 32
    f32 = np.frombuffer(raw, dtype=np.float32).reshape(n, 8).copy()
    u8 = np.frombuffer(raw, dtype=np.uint8).reshape(n, 32).copy()
    pos = f32[:, :3].astype(np.float64)
    rgb = u8[:, 24:27].astype(np.float32) / 255.0
    alpha = u8[:, 27].astype(np.float32) / 255.0
    lum = 0.299 * rgb[:, 0] + 0.587 * rgb[:, 1] + 0.114 * rgb[:, 2]
    sat = rgb.max(axis=1) - rgb.min(axis=1)

    cams = json.loads(in_cams.read_text(encoding="utf-8"))
    cam_positions = np.array([c["position"] for c in cams], dtype=np.float64)
    cam_mean = cam_positions.mean(axis=0)
    ray_center = camera_ray_center(cams)

    p0, nrm_up, inliers = fit_support_plane(pos, alpha, lum, ray_center, cam_mean)

    # Align so table normal points to OpenCV up (0, -1, 0)
    cam0_fwd = np.asarray(cams[0]["rotation"], dtype=np.float64)[:, 2]
    R_align = rotation_aligning_normal_to_neg_y(nrm_up, cam0_fwd)
    pos_lvl = (pos - p0) @ R_align.T
    # In leveled OpenCV coords, height above table is -y
    hh = -pos_lvl[:, 1]

    # Locate bright neutral foreground object core
    d_center = np.linalg.norm(pos - ray_center, axis=1)
    core = (
        (d_center < 2.2)
        & (alpha > 0.25)
        & (lum > 0.40)
        & (sat < 0.22)
        & (hh > min_height)
        & (hh < max_height)
    )
    if core.sum() < 100:
        raise RuntimeError(f"Foreground object core too small ({core.sum()} splats).")

    # Bounding box around core in leveled XZ plane with small padding
    cx_min, cx_max = np.percentile(pos_lvl[core, 0], [1, 99])
    cz_min, cz_max = np.percentile(pos_lvl[core, 2], [1, 99])
    keep_box = (
        (pos_lvl[:, 0] >= cx_min - pad_xz)
        & (pos_lvl[:, 0] <= cx_max + pad_xz)
        & (pos_lvl[:, 2] >= cz_min - pad_xz)
        & (pos_lvl[:, 2] <= cz_max + pad_xz)
        & (hh >= min_height)
        & (hh <= max_height)
        & (alpha >= min_alpha)
    )

    # Drop isolated floating speckles outside the main bright silhouette using a soft radial gate
    kept_idx = np.flatnonzero(keep_box)
    ox = 0.5 * (cx_min + cx_max)
    oz = 0.5 * (cz_min + cz_max)
    half_x = 0.5 * (cx_max - cx_min) + pad_xz
    half_z = 0.5 * (cz_max - cz_min) + pad_xz
    norm_r = np.hypot((pos_lvl[kept_idx, 0] - ox) / max(half_x, 1e-6), (pos_lvl[kept_idx, 2] - oz) / max(half_z, 1e-6))
    # Remove dark table/shadow rim splats near the outer edge
    edge_dark = (norm_r > 0.82) & (lum[kept_idx] < 0.25)
    # Remove low-opacity haze far from the tight core
    low_edge_haze = (hh[kept_idx] < min_height + 0.03) & (lum[kept_idx] < 0.30)
    kept_idx = kept_idx[~(edge_dark | low_edge_haze)]

    # Shift base center (ox, 0, oz) -> (0, 0, 0) so base sits flat on y = 0
    shift = np.array([ox, 0.0, oz], dtype=np.float64)
    out_pos = (pos_lvl[kept_idx] - shift).astype(np.float32)
    out_scales = f32[kept_idx, 3:6]

    q_align = quat_from_matrix(R_align)
    q_old = (u8[kept_idx, 28:32].astype(np.float64) - 128.0) / 128.0
    q_norm = np.linalg.norm(q_old, axis=1, keepdims=True)
    q_old = np.where(q_norm > 1e-6, q_old / np.maximum(q_norm, 1e-6), np.array([1.0, 0.0, 0.0, 0.0]))
    q_new = quat_mul(q_align, q_old)
    q_new /= np.maximum(np.linalg.norm(q_new, axis=1, keepdims=True), 1e-8)
    q_u8 = np.clip(np.round(q_new * 128.0 + 128.0), 0, 255).astype(np.uint8)

    out_buf = np.empty((len(kept_idx), 32), dtype=np.uint8)
    out_f32 = out_buf.view(np.float32).reshape(len(kept_idx), 8)
    out_f32[:, 0:3] = out_pos
    out_f32[:, 3:6] = out_scales
    out_buf[:, 24:28] = u8[kept_idx, 24:28]
    out_buf[:, 28:32] = q_u8

    out_splat.parent.mkdir(parents=True, exist_ok=True)
    out_splat.write_bytes(out_buf.tobytes())

    # Transform cameras.json by the exact same rigid transform
    new_cams = []
    for c in cams:
        cp = np.asarray(c["position"], dtype=np.float64)
        cR = np.asarray(c["rotation"], dtype=np.float64)
        new_cp = (R_align @ (cp - p0)) - shift
        new_cR = R_align @ cR
        nc = dict(c)
        nc["position"] = [round(float(v), 6) for v in new_cp]
        nc["rotation"] = [[round(float(v), 8) for v in row] for row in new_cR]
        new_cams.append(nc)
    out_cams.parent.mkdir(parents=True, exist_ok=True)
    out_cams.write_text(json.dumps(new_cams, indent=2), encoding="utf-8")

    # Compute final object stats
    bmin = np.percentile(out_pos, 1, axis=0)
    bmax = np.percentile(out_pos, 99, axis=0)
    extent = bmax - bmin
    obj_center = 0.5 * (bmin + bmax)
    return {
        "input_splats": int(n),
        "output_splats": int(len(kept_idx)),
        "output_bytes": int(out_splat.stat().st_size),
        "plane_inliers": inliers,
        "core_splats": int(core.sum()),
        "bbox_p1": [round(float(v), 4) for v in bmin],
        "bbox_p99": [round(float(v), 4) for v in bmax],
        "extent": [round(float(v), 4) for v in extent],
        "object_center": [round(float(v), 4) for v in obj_center],
        "world_width": round(float(max(extent[0], extent[2])), 4),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Extract and level a 3D object from a scene .splat")
    parser.add_argument("--in-splat", type=Path, required=True)
    parser.add_argument("--in-cams", type=Path, required=True)
    parser.add_argument("--out-splat", type=Path, required=True)
    parser.add_argument("--out-cams", type=Path, required=True)
    parser.add_argument("--min-height", type=float, default=0.025)
    parser.add_argument("--max-height", type=float, default=0.90)
    parser.add_argument("--min-alpha", type=float, default=0.05)
    parser.add_argument("--pad-xz", type=float, default=0.14)
    args = parser.parse_args()

    stats = extract_object(
        in_splat=args.in_splat,
        in_cams=args.in_cams,
        out_splat=args.out_splat,
        out_cams=args.out_cams,
        min_height=args.min_height,
        max_height=args.max_height,
        min_alpha=args.min_alpha,
        pad_xz=args.pad_xz,
    )
    print(json.dumps(stats, indent=2))


if __name__ == "__main__":
    main()
