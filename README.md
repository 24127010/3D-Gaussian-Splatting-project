# Bảo tàng Số 3D — 3D Gaussian Splatting trên WebGL2

Dự án kết xuất thời gian thực phòng trưng bày hiện vật bảo tàng ảo bằng **3D Gaussian Splatting (3DGS)** trên nền tảng **WebGL2** thuần (không phụ thuộc CDN ngoài).

## Cấu trúc thư mục

```text
3DGS/
├── *.pdf                       # 7 bài báo tham khảo nền tảng (xem mục Tài liệu tham khảo)
├── scripts/
│   ├── requirements.txt        # Các thư viện Python dùng cho scripts/
│   ├── extract_object_splat.py # Tách vật thể khỏi mặt phẳng nền, cân trục & căn tâm cho Web
│   └── verify_3dgs.py          # Kiểm nghiệm PLY/cameras, tính PSNR/SSIM/LPIPS & xuất .splat
└── web/                        # Ứng dụng WebGL2 Bảo tàng Số 3D
    ├── index.html
    ├── styles.css
    ├── main.js
    ├── i18n.js                 # Song ngữ Tiếng Việt / English
    ├── renderer.js             # Shader WebGL2 3DGS + Environment Dome + Bệ trưng bày ảo
    ├── ply-loader.js           # Parser đọc .splat (32 bytes/splat) & .ply nhị phân
    ├── splat-worker.js         # Web Worker 16-bit counting sort
    └── assets/
        ├── artifacts.json      # Hồ sơ & cấu hình các hiện vật trưng bày (VI/EN)
        ├── cameras.json        # Tham số camera đã căn theo vật thể
        ├── mouse_7000.splat    # Mẫu demo đã tách nền (32,353 splats, ~0.99 MB)
        ├── verification_report.json
        ├── thumbs/             # Ảnh thumbnail trên Dashboard
        └── gt/                 # Ảnh chụp gốc đối chiếu (Ground Truth)
```

> **Các thư mục cục bộ (nằm trong `.gitignore`, không đẩy lên repo):** `.venv/`, `downloads/`, `datasets/`, `outputs/`, `viewers/`, `reference/`, `web/diff/`, `.vscode/`. Nếu muốn chạy lại pipeline huấn luyện hoặc `scripts/verify_3dgs.py`, hãy clone mã nguồn gốc vào `reference/` và cài thư viện từ `scripts/requirements.txt`.

## Cài đặt môi trường cho `scripts/`

```bash
pip install -r scripts/requirements.txt
# Chỉ cần nếu chạy scripts/verify_3dgs.py hoặc train/render lại từ đầu:
git clone https://github.com/graphdeco-inria/gaussian-splatting.git reference/gaussian-splatting
```

## Quy trình số hóa hiện vật (COLMAP → 3DGS → WebGL)

1. **Ước lượng camera bằng COLMAP:**
   Dùng `reference/gaussian-splatting/convert.py` để chạy SfM (COLMAP) và undistort ảnh đầu vào.
2. **Huấn luyện 3DGS:**
   ```bash
   python reference/gaussian-splatting/train.py -s <duong_dan_scene> -m <thu_muc_output> --iterations 7000
   ```
   *(Với hiện vật bảo tàng, nên tách nền ảnh đầu vào trước và huấn luyện kèm `--white_background` để mô hình gọn nhẹ và sạch nền hơn.)*
3. **Đánh giá & xuất `.splat`:**
   Chạy `reference/gaussian-splatting/render.py` và `metrics.py` để kiểm nghiệm chất lượng render. File [scripts/verify_3dgs.py](scripts/verify_3dgs.py) là script mẫu kiểm nghiệm và xuất `.splat` 32-byte (hiện trỏ mặc định tới `outputs/mouse_video_train7000` — chỉnh đường dẫn bên trong khi dùng cho mẫu khác).
4. **Tách riêng vật thể & cân trục cho Web:**
   ```bash
   python scripts/extract_object_splat.py \
     --in-splat <scene.splat> \
     --in-cams <cameras.json> \
     --out-splat web/assets/<id>.splat \
     --out-cams web/assets/<id>_cameras.json
   ```
   Script sẽ dò mặt phẳng nền (RANSAC + SVD), cắt bỏ mặt bàn/nền xa, dựng thẳng trục đứng (`-Y` OpenCV) để đáy vật nằm phẳng tại `y = 0`, căn tâm về `(0, 0)` và biến đổi đồng bộ `cameras.json`.

## Chương trình thực thi & Chạy WebGL2 Viewer cục bộ

> Trình duyệt không chạy ES Modules / `fetch` / Web Worker khi mở trực tiếp bằng `file://`. Cần chạy qua HTTP server:

```bash
python -m http.server 8000 --directory web
```

Sau đó mở `http://127.0.0.1:8000/` trên trình duyệt hỗ trợ **WebGL2**.

*(Chương trình xem desktop `SIBR_gaussianViewer_app.exe` thuộc gói Windows viewers của repo gốc Inria không đẩy vào Git do dung lượng ~156 MB; có thể tải từ trang dự án 3DGS bên dưới hoặc đính kèm qua GitHub Releases nếu cần.)*

## Tính năng chính của Web Viewer

- **Dashboard Bảo tàng Số:** Giới thiệu tổng quan, thanh tìm kiếm, lọc theo chuyên mục và khung thông tin kính mờ đọc từ `web/assets/artifacts.json`.
- **Hướng dẫn điều khiển trực quan:** Overlay 6 giây kèm minh họa SVG thao tác chuột trái, chuột phải, con lăn chuột (có ô *"Không hiện lại"* lưu vào `localStorage`).
- **Không gian trưng bày 3DGS:**
  - Xoay kiểu turntable 360° khóa theo tâm vật thể (`orbitTarget`), hỗ trợ cả cảm ứng di động (1 ngón xoay, 2 ngón pinch/pan).
  - **4 chủ đề nền WebGL2 (Procedural Environment Dome):** *Phòng tối Spotlight*, *Sảnh ấm Cổ vật*, *Studio Sáng*, *Không gian Đêm*.
  - **Bệ trưng bày ảo** (có bóng tiếp xúc dịu), **3D Hotspots**, **Tham quan dẫn chuyện tự động** (Web Speech API), **Thước đo tỉ lệ động**.
  - **Song ngữ VI / EN**, **Cache API + prefetch ngầm**, chụp ảnh PNG, chia sẻ deep-link (`?artifact=...&cam=...`) và đối chiếu ảnh gốc.
  - **Bảng điều khiển thân thiện:** Thu gọn toàn bộ thông số kỹ thuật (`Splats`, `FPS`, `Sort Time`, `PSNR`, `SSIM`, `LPIPS`, `cameras.json`, `Splat Scale`, kéo-thả `.splat`/`.ply`) vào mục **Chế độ Kỹ thuật (3DGS)**.

## Thêm hiện vật mới

1. Đặt tệp `.splat`, `cameras.json`, `verification_report.json` (tùy chọn), ảnh thumbnail và ảnh GT vào `web/assets/`.
2. Thêm một phần tử mới vào mảng `"artifacts"` trong [web/assets/artifacts.json](web/assets/artifacts.json) với các trường: `id`, `name`, `category`, `era`, `origin`, `material`, `dimensions`, `realWidthCm`, `worldWidth`, `orbitTarget`, `pedestal`, `splatUrl`, `camerasUrl`, `reportUrl`, `thumbnailUrl`, `gtUrl`, `description`, `curatorNote`, `curatedViews`, `hotspots`, và object `en` nếu cần song ngữ.

## Tài liệu & Mã nguồn tham khảo

### Bài báo (PDF có sẵn trong thư mục gốc)
- [Original3DGS.pdf](Original3DGS.pdf) — *3D Gaussian Splatting for Real-Time Radiance Field Rendering* (Kerbl et al., 2023) · [arXiv:2308.04079](https://arxiv.org/abs/2308.04079) · [Trang dự án INRIA](https://repo-sam.inria.fr/fungraph/3d-gaussian-splatting/)
- [NeRF_basic.pdf](NeRF_basic.pdf) — *NeRF: Representing Scenes as Neural Radiance Fields for View Synthesis* (Mildenhall et al., 2020) · [arXiv:2003.08934](https://arxiv.org/abs/2003.08934)
- [SurfaceSplatting-SIG01.pdf](SurfaceSplatting-SIG01.pdf) — *Surface Splatting* (Zwicker et al., SIGGRAPH 2001) · [DOI:10.1145/383259.383300](https://doi.org/10.1145/383259.383300)
- [Structure-From-Motion_Revisited_CVPR_2016.pdf](Structure-From-Motion_Revisited_CVPR_2016.pdf) — *Structure-from-Motion Revisited* (Schönberger & Frahm, CVPR 2016) · [COLMAP](https://github.com/colmap/colmap)
- [3DGS_for_CulturalArtifacts.pdf](3DGS_for_CulturalArtifacts.pdf) — Tài liệu ứng dụng 3DGS cho hiện vật văn hóa
- [Evolution_MVSNeRF_to_3DGS.pdf](Evolution_MVSNeRF_to_3DGS.pdf) — Tổng quan tiến hóa từ MVS/NeRF đến 3DGS
- [RecentAdvances.pdf](RecentAdvances.pdf) — Các tiến bộ gần đây về 3D Gaussian Splatting

### Mã nguồn mở & công cụ tham khảo
- **3D Gaussian Splatting (INRIA):** https://github.com/graphdeco-inria/gaussian-splatting (commit tham chiếu cục bộ: `54c035f`)
- **gsplat (Nerfstudio):** https://github.com/nerfstudio-project/gsplat (commit tham chiếu cục bộ: `512d366`)
- **COLMAP (SfM / MVS):** https://github.com/colmap/colmap

## Lưu ý về tệp `.splat` trên GitHub

[web/.gitignore](web/.gitignore) hiện đang bỏ qua `assets/*.splat` và `assets/*.ply` để tránh đẩy file nhị phân lớn lên Git thường.
- Nếu muốn deploy web chạy sẵn mẫu demo `mouse_7000.splat` (`~0.99 MB`): xóa dòng `assets/*.splat` trong `web/.gitignore` hoặc dùng `git add -f web/assets/mouse_7000.splat`.
- Khi bổ sung nhiều mẫu vật lớn hơn: khuyến nghị dùng **Git LFS** hoặc host file `.splat` trên CDN / GitHub Releases và cập nhật `splatUrl` trong `artifacts.json`.
