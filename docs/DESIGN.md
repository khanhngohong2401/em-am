# Em Ấm — Tài liệu thiết kế (bản v8: logo thêu ngay khi mở trang)

## 1. Ý tưởng tổng — một thế giới thêu tay

Bản v4 làm lại toàn bộ phần nhìn theo brief "Interactive 3D Embroidery World". Lý do: nền bóng bay / kẹo ở bản v3 trông "giả".

Mọi thứ trên trang đều là **vải, chỉ và nỉ**:
- **Bầu trời:** vải dệt.
- **Mây:** len cừu.
- **Mặt đất:** chăn patchwork.
- **Logo:** thêu satin nổi trong khung thêu gỗ.
- **Nút:** nỉ.
- **Thẻ:** vải lanh, có đường may thật.

Nhân vật lấy cảm hứng từ hai video tham khảo người dùng gửi: một chó Bichon trắng và một mèo mướp cam 3D. Hai video **chỉ dùng để tham khảo dáng vẻ**: không nhúng, không tải về, không lấy hình ảnh nào từ video.

Website vẫn kể đúng câu chuyện cũ. Nội dung và số liệu giữ nguyên theo báo cáo, chỉ đổi phần nhìn và tương tác.

## 1a00. Bản v8: đổi gì so với v7

Theo yêu cầu của nhóm:
- **Bỏ phần Journey** (dòng thời gian 10 tuần): đã xoá section `#journey`, link "Journey" trên menu và ở cuối trang, cùng CSS/JS của nó. Số "10 weeks of work" ở phần Impact vẫn giữ.
- Nút đầu trang đổi chữ từ "Start the journey" thành "Start the story" (nút vẫn dẫn tới `#story`), để không còn nhắc tới phần đã bỏ.
- **Logo "Em Ấm" bắt đầu thêu ngay khi trang hiện ra**, không phải chờ 3D tải xong (trước đây phải chờ khoảng 5–10 giây).

Cách làm:
- **Logo thêu 2D nằm sẵn trong trang** (`<svg class="hero-stitch">` trong `index.html`). Nó chỉ cần HTML, CSS và font Coiny, không cần JavaScript 3D.
  - Kim đi từ trái sang phải. Mũi chỉ chạy viền đi trước, lớp satin màu phủ theo sau. Bốn chữ dùng đúng bốn màu của logo 3D. Thời gian thêu khoảng 2,4 giây.
  - Logo bắt đầu thêu khi trang đã thật sự hiện lên màn hình (sự kiện `first-contentful-paint`) và font đã sẵn sàng (chờ tối đa 1,5 giây). Vì vậy máy chậm cũng không bỏ lỡ đoạn đầu.
  - Thêu xong thì có class `logo-sewn`. Khi thế giới 3D sẵn sàng, logo 3D hiện ra **đã thêu xong** (`StitchWord.finish()`), đúng chỗ và đúng cỡ. Logo 2D mờ dần trong 0,7 giây, sau đó Bông và Len đi vào như cũ.
- **Luồng chính được để rảnh trong lúc thêu:**
  - Tranh nền thêu 2D của từng phần được vẽ trong **Web Worker** (`js/backdrop-worker.js`, OffscreenCanvas). Mã vẽ được tách sang `js/stitchart.js` (không dùng DOM) để chạy được cả trên trang lẫn trong worker. Trước đây mỗi bức tranh chặn trang khoảng 1,4 giây. Trong lúc chờ, nền là gradient màu của phần đó; tranh xong thì hiện dần. Trình duyệt không có OffscreenCanvas vẫn vẽ trên trang như cũ, mỗi lần một bức khi trình duyệt rảnh.
  - Bỏ bước "thử tạo WebGL" trong `boot.js` (tốn khoảng 0,7 giây). Nếu WebGL không chạy được, `World` báo lỗi và trang chuyển sang giao diện 2D như trước.
  - Thế giới 3D bắt đầu dựng **sau khi logo 2D thêu xong** (hoặc ngay khi người xem cuộn, tối đa 3,8 giây), để kim thêu không bị giật.
- Camera 3D đặt đúng chỗ ngay ở khung hình đầu tiên, không còn trượt từ vị trí mặc định. Trên điện thoại, cú trượt này làm logo 3D lệch khi vừa hiện.
- Khi giảm chuyển động: logo 2D hiện đủ ngay, không có kim chạy.

## 1a0. Bản v7 "Every stitch tells a story": đổi gì so với v6

Brief v7 yêu cầu một "phim hoạt hình thêu tay có thể bước vào". Bản này tập trung vào những chỗ v6 còn thiếu: mở màn, đoạn kết, sợi chỉ xuyên suốt và phản ứng của nhân vật.

- **Mở màn (Act 1).** Khi trang mở ở đầu:
  - nền thêu bắt đầu nhạt như vải lanh trơn, rồi đầy màu trong khoảng 2,6 giây (`initWake` trong `ui.js` cùng lớp `is-waking`/`is-awake`);
  - logo "EM ẤM" được thêu từng chữ trong khung;
  - Bông đi vào từ bên trái, ngửi đệm rồi nhảy lên ngồi; Len đi vào từ bên phải, thấy cuộn len, khều cho nó lăn, đuổi theo rồi trèo về chồng vải (`wakeIntro()` trong `world.js`);
  - dưới câu khẩu hiệu có một sợi chỉ hồng tự may thành đường lượn sóng.

  Nút và link dùng được ngay, không phải chờ. Nếu giảm chuyển động, hoặc trang mở giữa chừng, cảnh hiện sẵn ở trạng thái cuối.
- **Sợi chỉ yêu thương (Thread of Love).** Màu hồng kẹo (#F278A0) là "chữ ký" của cả trang:
  - **2D (SVG):** đường lượn dưới khẩu hiệu, và sợi chỉ chạy dọc trang. Qua các cảnh 3D, sợi chỉ là đường may lượn sóng (trước đây là một đường thẳng trông như vết lạc). Đầu chỉ là một cây kim thép có lỗ, quay theo hướng may. Sợi chỉ kết thành trái tim ở phần "Say hi".
  - **3D:** sợi chỉ nối giỏ vải với chú chó dưới mưa, và trái tim cuối phim. Chúng dùng vật liệu chỉ thêu xoắn (`flossMat()`: các sợi chéo sáng/tối lặp theo chiều dài, nên độ xoắn không đổi dù sợi dài hay ngắn).
- **Đoạn kết là một phim ngắn (Act 6).** Khi tới đoạn kết:
  - Bông đi vào, ngửi đệm, đi một vòng quanh đệm, nhảy lên, quay người, nằm, ngáp rồi ngủ;
  - Len đi tới từ phía kia, vươn vai, nhảy lên đệm, liếm chân rồi cuộn tròn ngủ;
  - khi cả hai đã ngủ, sợi chỉ thêu một trái tim 3D phía trên, có kim thép dẫn chỉ, và tim "đập" chậm;
  - camera kéo lùi theo cuộn để thấy cả tấm chăn thêu.

  Lời kết hiện bằng tiếng Việt (do nhóm cung cấp), kèm câu tiếng Anh nhỏ bên dưới. Ngay trong cảnh có nút tới fanpage, link quay lại từng phần, nút chia sẻ và nút hướng dẫn. Cuộn ra xa thì phim phát lại lần sau. Khi giảm chuyển động: hai bạn đã ngủ sẵn và tim đã thêu xong.
  - Sửa lỗi cũ: một chú thích code nuốt mất dòng `dog.setState('sleep')`, khiến Bông ở đoạn kết đứng chứ không ngủ.
- **Mini-game:** khi đệm xong, Bông ngửi, đi vòng rồi nằm ngủ trên đệm; Len cũng đi tới, vươn vai và cuộn tròn cạnh đệm. Dòng "pretend bed, not a real donation" vẫn giữ.
- **Mưa:** vệt mưa 3D giờ thon đầu, mảnh hơn, và ẩn khi ở quá gần camera (lúc trước những vệt sát ống kính trông như tấm ván trắng).

**Không làm theo brief, và lý do:**
- *React/TypeScript, GSAP:* trang là ES module tĩnh chạy thẳng trên GitHub Pages, không cần bước build. Đổi framework sẽ phải viết lại toàn bộ mà không làm trang đẹp hơn.
- *Model GLB có xương chuyên nghiệp:* trong dự án không có, và brief cấm tải về khi chưa xin phép. Bông và Len vẫn là nhân vật dựng bằng code (xem mục 10).
- *Danh bạ trạm cứu hộ, tìm kiếm, lọc khu vực, mã số sinh viên:* nhóm đã yêu cầu bỏ ở các lượt trước, và brief cũng nói "không đưa lại nội dung đã bỏ".
- *Quy trình IPO:* không có trong trang hiện tại, nên không bịa ra.

## 1a. Bản v6 "Sewn Pictures": đổi gì so với v5

- **Nền 2D thêu tay, nhân vật 3D.** `js/backdrop.js` vẽ cho mỗi phần một bức tranh thêu trên canvas, bằng một bộ "kim chỉ" nhỏ:
  - mũi satin có đệm phồng và viền;
  - mũi chạy, mũi chữ thập, nút thêu;
  - nền vải lanh thật nhân lên trên.

  Tranh được vẽ một lần, giữ dạng JPEG nhẹ, và nằm sau một canvas WebGL trong suốt. Trong 3D chỉ còn Bông, Len, các đệm và đồ vật chúng dùng (bàn, giỏ, chậu, máy may, hàng rào, tủ áo). Bỏ hết mây 3D, đảo, nhà, cây và mây bay giữa các cảnh, nên trang nhẹ hơn nhiều. Mặt đất là **thảm thêu phẳng** (vẽ bằng cùng bộ kim chỉ, không đổ bóng sáng), có lớp nhận bóng để nhân vật vẫn "đứng" trên thảm.
- **Màu chủ đạo theo từng phần.** Mỗi phần có một màu: trang đầu xanh dương, story xanh chàm bão, xưởng may hồng mâm xôi, sân sau xanh lá, impact cam vàng, fabric guide tím, team đỏ san hô, contact xanh denim, game mận, ending tím hoàng hôn. Khi cuộn sang phần mới, hai bức tranh nền **hoà dần vào nhau** (gradient), và nhãn, tiêu đề, đường viền thẻ, nút nav đổi theo màu đó.
- **Tiêu đề nổi hơn:** to hơn, thêu bằng màu đậm của phần, có đường chỉ chạy bên dưới, nhãn dải satin lớn hơn. Thẻ tiêu đề trồi lên khi phần đó xuất hiện.
- **Mưa rõ hơn và có sấm chớp.** Mưa có hai lớp:
  - vệt mưa 3D quanh Bông (760 vệt, 300 trên điện thoại);
  - lớp mưa 2D thêu phủ cả màn hình.

  Lâu lâu có một tia chớp thêu zíc zắc, màn hình loé sáng và nhân vật được chiếu sáng theo. Mỗi tia cách nhau ít nhất 2,6 giây (an toàn cho mắt nhạy cảm). Khi giảm chuyển động: không có chớp. Không có âm thanh sấm, vì trang không tự phát tiếng.
- **Xưởng may:**
  - một **đèn sân khấu** (spotlight + luồng sáng) trượt tới trạm của bước đang đọc, phần còn lại của phòng tối đi;
  - thẻ của bước đang đọc phát sáng.
- **Bước 3 "Wash & dry" rõ ràng:**
  - ba miếng vải rơi vào **chậu nước chữ nhật** và xoay trong bọt xà phòng;
  - từng miếng bay lên dây phơi, có kẹp, rồi nhỏ nước;
  - camera ở bước này nhìn thẳng vào chậu và dây phơi.
- **Mọi thứ tròn thành chữ nhật:** giỏ thành thùng chữ nhật, chậu thành chậu chữ nhật, mặt sàn tròn thành thảm chữ nhật, vòng sáng thành khung chữ nhật, bàn game thành bàn chữ nhật. Cuộn chỉ, cuộn len và khung thêu logo vẫn giữ dáng thật.
- **Logo:** thân chữ "EM ẤM" nằm giữa khung thêu; khung cao thêm để dấu của "Ấ" vẫn nằm trong khung. Nhãn nhỏ phía trên mờ dần khi cuộn, không còn đè lên logo.
- **Bỏ mục Rescue shelters** (theo yêu cầu): bỏ cả link trên nav và nút "Find a rescue shelter" ở đoạn kết.

## 1b. Bản v5 "Clear Stitches": đổi gì so với v4

Theo góp ý: chữ chưa nổi trên nền, lỗi font, đệm tròn sai thực tế, mưa mờ, animation trông giả, trang giật.

- **Chữ và nền tách bạch.** Mỗi khối chữ (tiêu đề mục, chữ từng cảnh, thẻ Impact) nằm trên **một miếng vải lanh kem có đường may thật**. Chữ dùng màu mực đậm `--ink #2E2440`; tiêu đề thêu satin bằng chỉ màu đậm (xanh `#24487C`, mâm xôi `#B0325F`, lá `#2D6A3F`). Nền trời 3D vẫn sáng, nhưng chữ không còn đặt trực tiếp lên trời.
- **Font.** Tiêu đề chuyển từ Coiny sang **Baloo 2 ExtraBold**: Coiny thiếu nhiều dấu tiếng Việt nên bị vỡ chữ. Coiny chỉ còn dùng cho chữ thêu 3D (logo, số 9). Hiệu ứng chữ hiện **theo từng từ** (không tách từng chữ cái), để dấu tiếng Việt không bị tách khỏi chữ.
- **Đệm hình chữ nhật nhỏ** giống đệm thật: `cushion()` trong `props.js` là một khối chữ nhật phồng ở giữa, mặt ghép nhiều mảnh vải (`patchworkFabric`), có viền ống và nút chần. Dùng ở trang đầu, xưởng may, cảnh ghép đệm, tháp 9 đệm, đoạn kết và mini-game.
- **Mưa rõ hơn:** 520 vệt mưa (220 trên điện thoại) nghiêng theo gió, 60 vòng nước bắn trên sàn, trời và ánh sáng tối dần sang xanh xám khi mưa.
- **Chuyển động tự nhiên hơn:** camera dùng giảm tốc mũ (`1 - e^(-4.2·dt)`) thay vì nảy; ở xưởng may camera **dừng ở từng trạm** trong 1/3 đầu mỗi bước rồi mới lướt sang trạm sau.
- **Xưởng may từng bước rõ ràng:** thẻ bên trái liệt kê đủ 6 bước, ghi "Step N of 6" kèm thanh tiến độ. Bước đang xem mở ra (nền trắng, số hồng, có mô tả); bước đã qua có dấu tích xanh. Trên điện thoại chỉ hiện bước đang xem.
- **Mượt hơn:**
  - bỏ toàn bộ `backdrop-filter` (kính mờ bị tính lại mỗi khung trên canvas 3D, là nguyên nhân giật chính);
  - độ phân giải tự điều chỉnh (`adaptQuality`): tối đa 1,5× (điện thoại 1,25×), giảm khi một khung quá 21 ms, tăng lại khi dưới 13,5 ms;
  - bóng đổ vẽ lại cách một khung; lông shell 10 lớp (điện thoại 5); shadow map 1024.
- **Đã bỏ:** phim mở màn, thẻ "Safety check", ghi chú nguồn của hướng dẫn vải, mục "The little moments" (ảnh polaroid và video recap), dòng chú thích dưới phần trích dẫn.
- **Trạm cứu hộ:** (đã bỏ ở v6, theo yêu cầu.)
- **Trích dẫn thành viên:** lấy **nguyên văn** câu trong phần "Lessons learned" của báo cáo.

## 2. Design system

| Token | Giá trị | Dùng cho |
|---|---|---|
| Cotton Cream | #F8F1E5 | nền thẻ (vải lanh) |
| Natural Linen | #E4D6BF | mép vải, độ dày thẻ |
| Sky Thread Blue | #56B7E8 | chỉ khâu mặc định, nhãn |
| Baby Blue | #BCE4F5 | nền trời cotton (khi không có 3D) |
| Soft White | #FFFDF6 | nav, ô nhập, nhãn nhỏ |
| Candy Pink / Marigold / Leaf Green / Lavender / Coral / Denim Blue | #F278A0 / #F6C34D / #81BE88 / #A89ADA / #E97850 / #407BBD | điểm nhấn: chữ thêu, nút, icon, đường chỉ |
| Thread Brown | #594437 | chữ thân bài |

Xanh, kem và trắng là màu chủ đạo. Nâu và be **không** chiếm ưu thế.

**Font** (chỉ 3 font, tải từ Google Fonts):
- **Coiny:** chỉ dùng cho chữ thêu 3D (logo "EM ẤM", số "9").
- **Baloo 2 Bold/ExtraBold:** tiêu đề `.puffy`, nút, nav (đủ dấu tiếng Việt).
- **Nunito:** thân bài.

**Vật liệu giao diện** (khối `v4 · STITCHED WORLD` cuối `css/style.css`):
- **Texture vải thật:** `images/tex/*.webp` (lanh, cotton xanh, cotton trắng, denim, nỉ, satin). Ảnh 256 px, lặp liền mạch.
  - Ảnh được **dựng bằng code**: `tools/make_textures.py` vẽ từng sợi dọc, sợi ngang, độ tròn sợi và xơ vải. Không tải ảnh có bản quyền.
- **Nút nỉ:** màu nhân với texture nỉ.
  - Khi bấm, nút **lún xuống và bè ra** (`scale(1.03, .9)`, bóng đổ co lại).
  - Không còn vệt bóng kiểu bóng bay.
- **Đường may thật:** `stitchify()` trong `js/ui.js` vẽ một SVG bên trong mép mỗi thẻ, nút, ô vá và ảnh. **Không dùng `border: dashed`.** Mỗi mũi chỉ có 4 lớp:
  1. lỗ kim nhỏ ở hai đầu mũi;
  2. bóng của sợi chỉ;
  3. sợi chỉ dày 3 px;
  4. vệt sáng xoắn 2 sợi.

  SVG tự vẽ lại khi phần tử đổi kích thước (`ResizeObserver`). Rê chuột thì sợi chỉ trượt như đang được kéo qua vải; tính năng này tắt khi giảm chuyển động.
- **Chữ thêu `.puffy`:** (v5) chữ Baloo 2 lấy texture satin nhân màu chỉ đậm (`background-clip: text`), đặt trên thẻ vải lanh.
- **Nhãn dệt** (`.scene-tag`, `.kicker`): dải satin cắt đuôi nhạn.
- **Icon thêu:** SVG sprite đầu `index.html` gồm bàn chân, mèo, tim, chữ thập, kim chỉ. Mỗi icon có 2 lớp: lớp màu `currentColor` bên dưới, lớp satin bên trên. Cách này cho phép mỗi icon mang một màu chỉ riêng.
- **Footer:** vải denim, viền satin vàng.

## 3. Trang đầu

Không còn phim mở màn (v5). Trang hiện ngay; logo tự thêu nhanh trong khung (khoảng 1,5 giây), Bông ngồi trên đệm chữ nhật, Len ngồi trên chồng gối vải. Khi giảm chuyển động, logo hiện đủ ngay.

**Logo "EM ẤM":** mỗi chữ là một mảng thêu riêng (`stitchword.js`, dùng `stitchArt` trong `textile.js`):
- Glyph Coiny được raster hóa, rồi biến thành hàng nghìn sợi chỉ satin/tatami có đệm phồng và viền.
- Khung thêu (vòng gỗ, vít đồng, vải căng) **tự co giãn theo phần mực thật của chữ**, kể cả dấu chồng như "Ấ" (mũ + sắc).
- Chạm vào một chữ thì chữ đó phồng lên; cả khung nghiêng theo chuột.

**Khẩu hiệu:** "Gom chút cũ, may thành chút thương." (tiếng Việt, đúng nguyên văn), kèm dòng tiếng Anh "Gather a little old, sew a little love."

## 4. Tám cảnh khi cuộn

| # | Section | Cảnh 3D (vải) |
|---|---|---|
| 1 | `#home` | Bệ đệm chần bông trên mây len: Bông ngồi trên đệm 4 mảnh, Len ngồi trên chồng gối vải; cuộn chỉ, cuộn len, sao nỉ, tim nỉ, quả bông len, ruy băng satin |
| 2 | `#story` | Tủ áo, sàn patchwork; trời chuyển mưa, Bông nằm một mình trên nền lạnh |
| 3 | `#workshop` | Xưởng may: phân loại, giặt phơi, đo cắt, may, nhồi bông |
| 4 | `#bed` | Sân sau: 4 mảnh vải bay vào ghép thành đệm chữ nhật, bông nhồi làm đệm phồng lên, Bông đánh hơi rồi nằm |
| 5 | `#impact` | **Số "9" thêu trong khung**, treo bằng sợi chỉ (v5: nhỏ hơn, lùi ra sau để không che ảnh); tháp 9 đệm chữ nhật; ảnh thật tuần 10 |
| 6 | `#fabric-guide` → `#play` | Tranh nền 2D đổi màu theo từng phần; hướng dẫn vải, nhóm, liên hệ, game (phần Journey 10 tuần đã bỏ ở v8) |
| 7 | `#contact` | Thẻ "Say hi" và **trái tim cuối của Thread of Love** |
| 8 | `#ending` | Hoàng hôn: Bông và Len ngủ trên 2 đệm |

**Thread of Love** (`initLoveThread` trong `ui.js`):
- Một sợi chỉ hồng xoắn, có bóng đổ, chạy suốt trang và **tự may dần theo cuộn**.
- Ở các cảnh 3D, sợi chỉ đi dọc mép trái để không cắt ngang hình.
- Giữa các mục nội dung, sợi chỉ đánh võng trái và phải phía sau thẻ.
- Tới mục Contact, sợi chỉ **thắt thành một trái tim**.

## 5. Nhân vật

Bông và Len được dựng **thủ tục** (không dùng file GLB) theo các bước:
1. Ghép các khối SDF bằng smooth-min.
2. Dựng lưới bằng Marching Cubes.
3. Gán trọng số da cho bộ xương (hông, thân thở, cổ, đầu, 4 chân 2 khớp, đuôi nhiều đốt), thành `SkinnedMesh`.
4. Thêm **lông dạng shell** chạy cùng bộ xương:
   - Bông: lông xoăn trắng.
   - Len: mướp cam, có sọc, vòng chân và yếm trắng.
5. Mắt có giác mạc, mí mắt chớp. Hàm mở được, có lưỡi.

**Trạng thái:** `idle`, `walk`, `run`, `sit`, `lie`, `sleep`, `play`, `happy`, `curious`, cùng các hành động một lần: `jump`, `sniff`, `bat`, `stretch`, `groom`, `spin`…

**Hành động mới ở v4:**
- **Bông ngậm vải:** bấm "Say hi to Bông" lần thứ 2, 4, 6… thì Bông:
  1. nhảy khỏi đệm, chạy tới mảnh vải caro trên sàn và đánh hơi;
  2. **ngậm mảnh vải** (gắn vào hàm);
  3. mang về, nhảy lên đệm, ngồi;
  4. đặt mảnh vải xuống làm chăn nhỏ.
- **Len nhảy lên gối:** khi Len đang dưới đất (ví dụ sau khi vờn len), bấm "Pet Len" thì Len đi tới chồng gối vải, **nhảy lên** và ngồi lại.

Bông và Len là nhân vật hoạt hình. Trang ghi rõ đệm thật chỉ trao cho **chó** cứu hộ.

## 6. Mini-game "May một chút thương" (Sew a little love)

Các bước:
1. Chọn vải cho 4 mảnh đệm (4 góc của một đệm chữ nhật).
2. Giữ nút để may.
3. Thêm 3 cục bông.
4. Bấm "Sew the heart & call Bông":
   - một **trái tim thêu satin tự may lên mặt đệm**, từng mũi một;
   - Bông chạy vào, đánh hơi, nhảy lên, **nằm lên trái tim** rồi ngủ.

Bỏ nút "Give it to Len", để mèo không bị hiểu là đối tượng nhận đệm.

Game ghi rõ: "This is a pretend bed… It is not a real donation, and our numbers do not change." Không có form, không thanh toán, không kêu gọi gửi đồ.

## 7. Nội dung và chức năng giữ lại

- Logo, khẩu hiệu, ảnh thật, 5 thành viên, thành tích (9 đệm, 3 kg bông, 10 tuần, 5 thành viên, 8 bài, 100+ người theo dõi, 3000+ lượt tiếp cận). (Dòng thời gian 10 tuần "Journey" đã bỏ ở v8 theo yêu cầu của nhóm.)
- Hướng dẫn vải Cotton / Jeans / Áo khoác vải dù, kèm video YouTube (chỉ tải khi bấm, dùng youtube-nocookie).
- (Danh bạ trạm cứu hộ đã bỏ ở v6.)
  - **ô tìm kiếm** không phân biệt dấu ("meo" tìm được "Mèo");
  - **lọc theo khu vực**, đếm kết quả bằng `aria-live`, có thông báo khi không có kết quả, có nút Reset.
- **Mục Contact mới:** chỉ có link fanpage. Ghi rõ dự án 10 tuần đã kết thúc và **hiện không nhận vải hay tiền**.
- Menu điện thoại; nút bật/tắt chuyển động; trình xem vải 360°.

Về ngôn ngữ:
- Giao diện dùng tiếng Anh dễ hiểu, giọng dễ thương.
- Tiếng Việt chỉ xuất hiện ở tên riêng, **khẩu hiệu chính thức** và **tên game**. Mỗi chỗ đều có dòng tiếng Anh đi kèm.
- Không có "Saigon Time" hay "Sài Gòn Time".

## 8. Hiệu năng, khả năng truy cập, dự phòng

- Mỗi mũi chỉ thêu chỉ tốn 60 tam giác (40 trên máy yếu). Các sợi chỉ không đổ bóng; lớp đệm phía sau đổ bóng thay. Nhờ vậy tổng số tam giác ở trang đầu giảm từ 2,86 triệu xuống 2,19 triệu.
- **Mở trang không đứng hình (sửa sau v7).** Trước đây trang dựng cả 7 cảnh 3D và biên dịch shader trong một lần chạy liền, làm trang đơ khoảng 7,8 giây (đo trên Chrome headless, GPU Intel). Bây giờ:
  - chỉ dựng cảnh đầu tiên, chia thành nhiều bước nhỏ (`init()` / `buildWelcome()` nghỉ giữa các bước);
  - shader của cảnh đầu được biên dịch song song (`prepare()` dùng `compileAsync`) trước khung hình đầu tiên;
  - các cảnh còn lại dựng dần khi trình duyệt rảnh (`idleBuild()`), bắt đầu sau 8,5 giây hoặc ngay khi người xem cuộn; nếu cuộn nhanh tới một cảnh chưa dựng thì `ensure()` dựng ngay cảnh đó;
  - `index.html` có `modulepreload` để tải three.js và các file 3D song song;
  - đo lại: tác vụ dài nhất còn khoảng 0,5–0,7 giây (trước là 7,8 giây). Có mốc thời gian `emam:build/built/compiled/first-frame` trong DevTools → Performance.
- Viewer 360° và game chỉ tải khi cuộn tới gần. Vòng lặp dừng khi tab ẩn.
- **Chuyển động luôn bật.** Đã bỏ nút "Motion: on/off" theo yêu cầu của nhóm. Chỉ khi thiết bị của người xem bật cài đặt trợ năng "giảm chuyển động" (`prefers-reduced-motion`) thì trang mới chạy bản tĩnh, và đổi theo ngay khi cài đặt đó thay đổi:
  - logo hiện đủ ngay, không hiệu ứng chỉ trượt, chữ không trượt lên;
  - Thread of Love hiện đủ ngay;
  - camera cắt cảnh, nhân vật đứng yên.
- **Accessibility:**
  - SVG trang trí có `aria-hidden`;
  - ô tìm kiếm và ô lọc có nhãn;
  - kết quả lọc đọc bằng `aria-live`;
  - game chơi được hoàn toàn bằng nút HTML;
  - focus nhìn thấy được; có link "Skip".
- **Không có WebGL:** dùng nền vải cotton xanh. Logo thành chữ satin CSS. Mọi nội dung vẫn đọc được.

## 9. Kiểm thử

Công cụ:
- Chrome headless điều khiển qua CDP, **GPU thật** (Intel UHD, ANGLE D3D11). Profile mới mỗi lần chạy.
- Mỗi cảnh được chạy từng khung với dt = 1/60 s rồi chụp. Công cụ nghỉ sau mỗi 8 khung, vì dựng 150 khung liền một lúc làm Chrome mất WebGL context (lỗi của công cụ, không phải của trang).

### ✅ Đã kiểm thử thực tế (bản v7)

| Tiêu chí | Kết quả |
|---|---|
| Mở màn: nền nhạt → đầy màu; logo thêu dần; Bông đi vào và nhảy lên đệm; Len đi vào, khều len, đuổi, trèo về chồng vải | ✅ chụp 5 thời điểm trong 12 giây đầu, 1440×900 |
| Đường chỉ dưới khẩu hiệu tự may | ✅ |
| Đoạn kết: Bông và Len vào, nằm ngủ; tim 3D bằng chỉ xoắn được thêu xong; camera kéo lùi | ✅ máy tính và điện thoại (390×844) |
| Đoạn kết khi giảm chuyển động: hai bạn ngủ sẵn, tim đã thêu | ✅ |
| Lời kết tiếng Việt + tiếng Anh, nút fanpage, link quay lại các phần | ✅ |
| Game: Bông nằm ngủ trên đệm, Len ngủ cạnh đệm; dòng "pretend bed" vẫn có | ✅ |
| Mưa mảnh, không còn "tấm ván" sát camera | ✅ chụp cảnh mưa |
| Cả trang: máy tính + điện thoại, không tràn ngang, console không lỗi | ✅ |
| Sau khi sửa lỗi đứng hình lúc mở: mở màn, cả trang (máy tính + điện thoại), game, giảm chuyển động vẫn chạy đúng; console không lỗi | ✅ chạy lại toàn bộ |

### ✅ Đã kiểm thử thực tế (bản v6)

| Tiêu chí | Kết quả |
|---|---|
| Nền tranh thêu 2D ở cả 11 phần; nhân vật, đệm và đồ vật vẫn 3D | ✅ chụp từng phần, 1440×900 và 390×844 |
| Màu chủ đạo đổi theo phần; chuyển từ impact sang journey là gradient (chụp giữa hai phần, bản v6; Journey đã bỏ ở v8) | ✅ |
| Logo: thân chữ giữa khung, dấu "Ấ" trong khung; nhãn trên logo mờ dần khi cuộn | ✅ |
| Sấm chớp: tia chớp thêu + loé sáng + nhân vật sáng lên; không có khi giảm chuyển động | ✅ |
| Xưởng may: đèn sân khấu theo bước; bước 3 có chậu nước, vải xoay, bay lên dây phơi, nhỏ nước | ✅ |
| Mục Rescue shelters và link nav đã bỏ | ✅ |
| Không còn phim mở màn; trang đầu hiện ngay | ✅ |
| Đệm hình chữ nhật nhỏ ghép mảnh ở trang đầu, xưởng may, cảnh ghép đệm, tháp 9 đệm, đoạn kết, game | ✅ chụp từng cảnh |
| Mưa: vệt mưa, vòng nước, trời tối dần | ✅ |
| Chữ đọc rõ: tiêu đề, chữ từng cảnh, thẻ Impact đều trên vải lanh, chữ mực đậm | ✅ 1440×900 và 390×844 |
| Tiếng Việt không vỡ dấu (Baloo 2, tách theo từ) | ✅ tên thành viên, khẩu hiệu, tên game |
| Xưởng may: "Step N of 6", bước đang xem mở ra, bước đã qua có dấu tích; camera dừng đúng trạm | ✅ chụp nhiều bước, máy tính và điện thoại |
| Số "9" không còn che ảnh tuần 10 | ✅ |
| Game trên bàn chữ nhật: Surprise me → may (10 lần chạm) → 3 bông → tim thêu → Bông nằm trên đệm; dòng "pretend bed, not a real donation" vẫn hiện | ✅ |
| Điện thoại 390×844: không tràn ngang (`scrollWidth` = 390); chữ từng cảnh ở đáy màn hình; xưởng may chỉ hiện bước đang xem; đoạn kết có nền tối mờ sau chữ trắng | ✅ |
| Giảm chuyển động (`prefers-reduced-motion`): lớp `reduce-motion` bật, 3D ở chế độ `calm`, nền không trôi, không có chớp | ✅ |
| Console | ✅ không lỗi ở mọi lượt chạy |

### ⚠️ Chưa thể xác minh

- **Độ mượt khi cuộn thật trên máy của bạn.** Headless chỉ chạy từng khung, nên không đo được cảm giác cuộn. Phần tự giảm độ phân giải (`adaptQuality`) đã chạy không lỗi, nhưng chưa đo FPS trên máy thật sau bản v6 (v6 bỏ phần lớn lưới 3D nặng như mây, đảo, nhà, cây, nên kỳ vọng mượt hơn, nhưng chưa đo).
- Lần đầu cuộn vào một cảnh vẫn có thể khựng ngắn, do shader biên dịch chậm trên ANGLE/D3D11 (`warmUp()` giảm bớt nhưng chưa xoá hẳn).
- Thiết bị cảm ứng thật (iOS Safari, Android Chrome); điện thoại tầm thấp.
- Firefox, Safari. Trình đọc màn hình thật (NVDA, VoiceOver).
- Website sau khi deploy lên GitHub Pages, và tình huống CDN bị chặn trên mạng thật.
- Hiệu ứng luồng sáng spotlight và tia chớp mới chỉ xem qua ảnh chụp tĩnh, chưa xem khi đang chạy trên màn hình thật.
- Phim mở màn và phim đoạn kết dùng hẹn giờ thật (`setTimeout`), còn công cụ kiểm thử chạy khung hình nhanh hơn thời gian thật. Vì vậy nhịp đi, đứng, nằm trên màn hình thật có thể khác ảnh chụp một chút. Nên xem lại trên máy.
- Chưa đánh giá theo tiêu chí giải thưởng (Awwwards…). Trang đẹp hơn và có câu chuyện rõ hơn, nhưng không thể tự nhận là "đạt chuẩn quốc tế".

## 10. Giới hạn thật thà

- **Không có model GLB có xương.** Brief v7 yêu cầu nhân vật "như phim stop-motion chuyên nghiệp"; điều đó cần model len chọc có rig do họa sĩ làm, mà dự án không có. Nếu nhóm có model hợp lệ (tự làm hoặc có giấy phép), có thể thay vào lớp `Dog`/`Cat`. Chó và mèo là lưới thủ tục (SDF → Marching Cubes) có xương và lông shell. Chúng gần với thú nhồi bông / len chọc hơn là thú thật hoàn toàn.
- Tranh nền 2D là hình vẽ bằng code (mũi satin là các nét song song), không phải ảnh scan tranh thêu thật.
- Chỉ thêu là hàng nghìn sợi 3D thật cho logo, số 9 và trái tim trong game. Các đường may trên giao diện HTML là SVG.
- Texture vải được dựng bằng code, không phải ảnh scan.
- Phụ thuộc CDN three.js và Google Fonts khi chưa tự lưu trữ (xem README).
- Đệm 3D là mô hình đơn giản hoá của đệm thật (khối chữ nhật phồng), không dựng từ ảnh đo.
