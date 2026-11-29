# Em Ấm · Đệm Êm Trao Em — website 3D kể chuyện

Website tĩnh (HTML + CSS + JavaScript module, không cần build) kể lại dự án phi lợi nhuận của nhóm **HERizon – HCMUT**: gom quần áo cũ, vải vụn, may thành **9 chiếc đệm** cho chó cứu hộ.
Toàn bộ nội dung hiển thị bằng **tiếng Anh dễ hiểu (khoảng IELTS 4.5), giọng dễ thương**. Tiếng Việt chỉ giữ cho tên riêng (thành viên, thương hiệu), **khẩu hiệu "Gom chút cũ, may thành chút thương."**, **tên game "May một chút thương"** và **lời kết** ở đoạn cuối; mỗi chỗ đều có dòng tiếng Anh đi kèm.

Phong cách (bản v6 "Sewn Pictures"): **nền là tranh thêu 2D** (trời, mây, đồi, tường xưởng may thêu bằng mũi satin, mũi chạy, mũi chữ thập trên vải lanh), còn **Bông, Len, đệm và đồ vật là 3D**. Mỗi phần có **màu chủ đạo riêng**; khi cuộn sang phần mới, nền chuyển màu từ từ như gradient. Chữ nằm trên thẻ vải lanh, màu mực đậm.

Bản v8:
- Bỏ phần Journey (dòng thời gian 10 tuần) theo yêu cầu của nhóm.
- Logo "Em Ấm" thêu ngay khi trang hiện ra (logo 2D có sẵn trong trang). Logo 3D tiếp quản khi 3D sẵn sàng.
- Tranh nền vẽ ở Web Worker, 3D dựng sau khi logo thêu xong, nên trang không đứng hình lúc mở.

Bản v7 "Every stitch tells a story" thêm:
- **mở màn:** nền nhạt như vải lanh rồi đầy màu; Bông và Len lần lượt đi vào;
- **sợi chỉ hồng xuyên suốt trang:** có kim dẫn chỉ, kết thành trái tim;
- **phim đoạn kết:** Bông và Len nằm ngủ, chỉ thêu trái tim 3D, camera kéo lùi.

Xem `docs/DESIGN.md`.

> Bông (chó) và Len (mèo) là nhân vật hoạt hình. Đệm thật chỉ được trao cho **chó** ở một trạm cứu hộ tại TP.HCM. Website không nêu tên trạm đó và không kêu gọi quyên góp.

## Chạy thử trên máy

Vì dùng ES module, phải mở qua một web server (mở file trực tiếp `file://` sẽ không chạy 3D):

```powershell
python em-am-site/tools/serve.py
```

`tools/serve.py` giống `python -m http.server` nhưng gửi kèm `Cache-Control: no-store`, nên trình duyệt luôn hiện bản mới nhất sau khi sửa file (http.server thường để trình duyệt dùng lại bản cũ).

Sau đó mở <http://localhost:5173>. Tham số chỉ dùng khi kiểm thử: `?snap` (camera nhảy tức thì).

Trang không còn phim mở màn: vào là thấy ngay trang đầu, logo "EM ẤM" tự thêu trong khung.

## Cấu trúc thư mục

```
em-am-site/
├─ index.html            # toàn bộ nội dung, sprite icon thêu (SVG), importmap three@0.160.0
├─ css/style.css         # design system; khối "v6 · SEWN PICTURES" cuối file = nền 2D, màu theo từng phần, tiêu đề (ghi đè các khối trước)
├─ js/
│  ├─ core.js            # helper + event bus nối HTML với thế giới 3D
│  ├─ ui.js              # nav, beat theo cuộn, stepper xưởng may, đường may SVG (stitchify), Thread of Love…
│  ├─ backdrop.js        # nền tranh thêu 2D cho từng phần, màu chủ đạo, mưa và sấm chớp 2D
│  ├─ stitchart.js       # bộ kim chỉ vẽ tranh nền (không dùng DOM, chạy được trong worker)
│  ├─ backdrop-worker.js # vẽ tranh nền ở luồng phụ để trang không bị đứng
│  ├─ smooth.js          # cuộn chuột mượt; touch + reduced motion giữ cuộn gốc
│  └─ 3d/
│     ├─ boot.js         # kiểm tra WebGL, khởi động World, lazy-load viewer + game
│     ├─ world.js        # các cảnh 3D, camera theo cuộn, mưa, chất lượng tự điều chỉnh, hành động của Bông & Len
│     ├─ creatures.js    # Bông (Bichon) & Len (mèo mướp): rig, state machine, hành động
│     ├─ anatomy.js      # dựng thân thú bằng SDF → Marching Cubes → skin
│     ├─ fur.js          # lông shell chạy cùng bộ xương (xoăn, mướp)
│     ├─ textile.js      # chỉ thêu 3D (stitchArt), khung thêu, kim, đệm chần bông, nỉ
│     ├─ stitchword.js   # chữ thêu trong khung ("EM ẤM", số "9")
│     ├─ sky.js          # mây len, quả bông len, ruy băng satin, mây đắp vải
│     ├─ materials.js    # vật liệu nỉ/clay, vải vẽ bằng code, trời vải dệt
│     ├─ props.js        # đệm chữ nhật (cushion, patchBed), cuộn chỉ, cuộn len, nhà, hàng rào, máy may…
│     ├─ cloth.js        # mô phỏng vải Verlet
│     ├─ fabric360.js    # trình xem vải 360°
│     └─ sewgame.js      # mini-game "May một chút thương"
├─ images/               # logo, ảnh thật, ảnh thành viên (webp); images/tex/ = texture vải cho giao diện
├─ tools/make_textures.py# tạo lại images/tex/*.webp (python tools/make_textures.py, cần numpy + Pillow)
└─ docs/DESIGN.md        # tài liệu thiết kế, kiểm thử, giới hạn
```

## Sửa nội dung thường gặp

| Muốn sửa | Ở đâu |
|---|---|
| Chữ, số liệu, tuần dự án, thành viên | `index.html` (tìm theo `id` của section: `#impact`, `#fabric-guide`, `#team`…) |
| Màu chủ đạo và tranh nền của từng phần | bảng `THEMES` và các hàm vẽ trong `ART` ở `js/backdrop.js`; màu tiêu đề tương ứng là biến `--th` theo `id` trong khối v6 của `css/style.css` |
| Câu trích của thành viên | `index.html`, mục `#team`, thẻ `blockquote` của từng người (đang lấy nguyên văn phần "Lessons learned" trong báo cáo) |
| Màu chữ, font, thẻ vải | khối `v5 · CLEAR STITCHES` cuối `css/style.css` (biến `--ink`, `--fl-blue`, `--fl-rasp`, `--fl-leaf`); màu chỉ của từng thẻ là biến `--seam` |
| Video hướng dẫn vải | `index.html`, mục `#fabric-guide`: thuộc tính `data-yt` (ID YouTube) của từng `div.yt`; chỉ tải khi bấm, dùng youtube-nocookie |
| Vị trí camera từng cảnh | hàm `pl.cam = (p) => …` trong từng `build…()` của `js/3d/world.js` |
| Màu trời từng cảnh | bảng `SKY` đầu `js/3d/world.js` |

Số liệu ở phần Impact **phải khớp báo cáo cuối kỳ**. Không thêm số, lời chứng thực hay nhà tài trợ chưa xác nhận.

## Đăng lên GitHub Pages

1. Tạo repository mới trên GitHub (ví dụ `em-am`), chọn **Public**.
2. Đưa **nội dung bên trong** `em-am-site/` lên nhánh `main`, sao cho `index.html` nằm ở thư mục gốc của repo:
   ```powershell
   cd em-am-site
   ```
   ```powershell
   git init
   ```
   ```powershell
   git add .
   ```
   ```powershell
   git commit -m "Em Am 3D website"
   ```
   ```powershell
   git branch -M main
   ```
   ```powershell
   git remote add origin https://github.com/<ten-tai-khoan>/em-am.git
   ```
   ```powershell
   git push -u origin main
   ```
3. Trên GitHub: **Settings → Pages → Build and deployment → Source: Deploy from a branch**, chọn `main` và thư mục `/ (root)`, bấm **Save**.
4. Đợi 1–2 phút, website có ở `https://<ten-tai-khoan>.github.io/em-am/`.

Ghi chú:
- Mọi đường dẫn đều tương đối, nên site chạy được trong thư mục con của GitHub Pages.
- File `.nojekyll` đã có sẵn để GitHub không xử lý site bằng Jekyll.
- three.js được tải từ CDN jsDelivr (`three@0.160.0`). Nếu CDN bị chặn, site tự chuyển sang **chế độ không 3D** (vẫn đọc được toàn bộ nội dung). Muốn tự lưu trữ: tải `three.module.js` và thư mục `examples/jsm/` của bản 0.160.0 vào `js/vendor/`, rồi sửa 2 dòng trong `<script type="importmap">` của `index.html`.
