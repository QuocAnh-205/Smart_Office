# Thiết kế ca kiểm thử: Smart Office

## 1. Phạm vi và môi trường

| Mục | Nội dung |
|---|---|
| Đối tượng kiểm thử | App di động Smart Office (Expo/React Native), firmware ESP32 trên Wokwi, kênh MQTT |
| Thiết bị | Điện thoại Android/iOS chạy Expo Go; máy tính chạy `npx expo start` |
| Mạch | Project Wokwi `Smart_Office` (ESP32 + LED, servo, DHT22, biến trở gas/CO₂, PIR, nút RFID, công tắc cửa tủ, LCD) |
| Broker | `wss://broker.hivemq.com:8884/mqtt`, topic `smartoffice/so-8f3k2q` |
| Tài khoản (mật khẩu `123456`) | `admin@office.vn` (Quản trị viên), `nhanvien@office.vn` (Nhân viên), `khach@office.vn` (Khách) |
| Mã PIN cửa | `1234` |
| Kỹ thuật thiết kế | Phân vùng tương đương, giá trị biên, bảng quyết định (phân quyền), kiểm thử chuyển trạng thái (kết nối, khóa PIN) |

Quy ước trạng thái: **Đạt**, **Không đạt**, **Chưa chạy**. Cột "Kết quả thực tế" điền khi chạy kiểm thử.

---

## 2. Xác thực tài khoản (AUTH)

| Mã | Chức năng | Tiền điều kiện | Các bước | Dữ liệu | Kết quả mong đợi | Kết quả thực tế | Trạng thái |
|---|---|---|---|---|---|---|---|
| AUTH-01 | Đăng nhập đúng | Ở màn hình Đăng nhập | Nhập email, mật khẩu → Đăng nhập | `admin@office.vn` / `123456` | Vào Trang chủ, hiển thị tên "Quản trị viên" | | Chưa chạy |
| AUTH-02 | Sai mật khẩu | Như trên | Nhập email đúng, mật khẩu sai | `admin@office.vn` / `654321` | Báo "Mật khẩu không đúng", không vào app | | Chưa chạy |
| AUTH-03 | Email chưa đăng ký | Như trên | Nhập email lạ | `abc@office.vn` / `123456` | Báo "Email chưa được đăng ký" | | Chưa chạy |
| AUTH-04 | Mật khẩu dưới 6 ký tự (biên) | Như trên | Nhập mật khẩu 5 ký tự | `admin@office.vn` / `12345` | Báo "Mật khẩu tối thiểu 6 ký tự" | | Chưa chạy |
| AUTH-05 | Đăng ký mới hợp lệ | Màn hình Đăng ký | Nhập họ tên, email mới, mật khẩu ≥ 6 ký tự → Đăng ký | `Nguyễn Văn A`, `a@office.vn`, `abcdef` | Tạo tài khoản, đăng nhập được bằng tài khoản mới | | Chưa chạy |
| AUTH-06 | Đăng ký trùng email | Màn hình Đăng ký | Nhập email đã có | `nhanvien@office.vn` | Báo "Email này đã được sử dụng" | | Chưa chạy |
| AUTH-07 | Quên mật khẩu: email sai định dạng | Màn hình Quên mật khẩu | Nhập email sai định dạng | `admin@` | Báo "Email không hợp lệ" | | Chưa chạy |
| AUTH-08 | Quên mật khẩu: OTP sai | Đã gửi yêu cầu cho `admin@office.vn` | Nhập 6 số khác mã demo | `000000` | Báo "Mã xác thực không đúng" | | Chưa chạy |
| AUTH-09 | Quên mật khẩu: luồng đầy đủ | Như trên | Nhập đúng OTP demo → đặt mật khẩu mới → đăng nhập lại | Mật khẩu mới `111111` | Đăng nhập được bằng mật khẩu mới, mật khẩu cũ bị từ chối | | Chưa chạy |
| AUTH-10 | Đổi mật khẩu sai mật khẩu cũ | Đã đăng nhập, vào Đổi mật khẩu | Nhập sai mật khẩu hiện tại | `999999` | Báo "Mật khẩu hiện tại không đúng" | | Chưa chạy |
| AUTH-11 | Bật vân tay sau khi đăng nhập | Điện thoại đã đăng ký vân tay, chưa bật trong app | Đăng nhập bằng mật khẩu → chọn "Bật" → quét vân tay đã đăng ký | `nhanvien@office.vn` / `123456` | Vào Trang chủ; Cài đặt → Bảo mật hiện "Đang bật cho nhanvien@office.vn" | | Chưa chạy |
| AUTH-12 | Đăng nhập bằng vân tay đúng | Đã làm AUTH-11, đã Đăng xuất | Bấm nút "Vân tay" → quét ngón đã đăng ký | Ngón đã đăng ký | Vào Trang chủ đúng tài khoản `nhanvien@office.vn` | | Chưa chạy |
| AUTH-13 | Vân tay lạ | Như AUTH-12 | Bấm "Vân tay" → quét ngón chưa đăng ký trên máy | Ngón khác | Hộp thoại báo không khớp, không vào app; sai nhiều lần thì báo cảm biến tạm khóa | | Chưa chạy |
| AUTH-14 | Hủy quét vân tay | Như AUTH-12 | Bấm "Vân tay" → bấm "Dùng mật khẩu" | — | Đóng hộp thoại, ở lại màn hình Đăng nhập, không báo lỗi | | Chưa chạy |
| AUTH-15 | Mật khẩu bị đặt lại thì vân tay hết hiệu lực | Như AUTH-12 | Quên mật khẩu → đặt lại mật khẩu `nhanvien@office.vn` → bấm "Vân tay" → quét đúng ngón | Mật khẩu mới `222222` | Báo "Mật khẩu tài khoản đã thay đổi nên vân tay hết hiệu lực", không vào app | | Chưa chạy |
| AUTH-16 | Chưa bật vân tay | App mới cài, chưa bật | Bấm nút "Vân tay" | — | Báo "Chưa bật đăng nhập bằng vân tay trên máy này..." | | Chưa chạy |
| AUTH-17 | Máy không có / chưa đăng ký vân tay | Trình duyệt web hoặc máy chưa đăng ký vân tay | Bấm nút "Vân tay" | — | Báo lý do (web không hỗ trợ / chưa đăng ký vân tay trong Cài đặt điện thoại) | | Chưa chạy |

## 3. Phân quyền theo vai trò (ROLE)

| Mã | Chức năng | Tài khoản | Các bước | Kết quả mong đợi | Kết quả thực tế | Trạng thái |
|---|---|---|---|---|---|---|
| ROLE-01 | Khách điều khiển thiết bị | Khách | Bấm bật/tắt Đèn bàn | Bị từ chối: "Tài khoản Khách chỉ được xem trạng thái thiết bị." Thiết bị không đổi | | Chưa chạy |
| ROLE-02 | Nhân viên điều khiển thiết bị | Nhân viên | Bật Đèn bàn | Đèn bật trong app và trên mạch | | Chưa chạy |
| ROLE-03 | Nhân viên thêm thiết bị | Nhân viên | Vào Thêm thiết bị → Lưu | Bị từ chối: "Chỉ Quản trị viên được thêm, sửa hoặc xóa thiết bị." | | Chưa chạy |
| ROLE-04 | Nhân viên sửa quy tắc tự động | Nhân viên | Tạo quy tắc NẾU/THÌ | Bị từ chối (chỉ Quản trị viên) | | Chưa chạy |
| ROLE-05 | Khách đặt phòng họp | Khách | Đặt phòng họp | Bị từ chối: "Tài khoản Khách không được đặt phòng họp." | | Chưa chạy |
| ROLE-06 | Khách mở cửa chung trong giờ | Khách, giờ máy 10:00 | Mở Cửa chính, nhập PIN `1234` | Cửa mở | | Chưa chạy |
| ROLE-07 | Khách mở cửa ngoài giờ (biên 18:00) | Khách, giờ máy 18:00 | Mở Cửa chính | Bị từ chối (chỉ được 08:00–17:59) | | Chưa chạy |
| ROLE-08 | Nhân viên mở khu vực hạn chế | Nhân viên | Mở Cửa phòng giám đốc | Bị từ chối: "Phòng giám đốc là khu vực hạn chế, chỉ Quản trị viên được mở." | | Chưa chạy |
| ROLE-09 | Xóa Quản trị viên cuối cùng | Quản trị viên | Thành viên → hạ vai trò/xóa admin duy nhất | Báo "Hệ thống phải còn ít nhất một Quản trị viên" | | Chưa chạy |
| ROLE-10 | Tự xóa tài khoản đang đăng nhập | Quản trị viên | Thành viên → xóa chính mình | Báo "Không thể xóa tài khoản đang đăng nhập" | | Chưa chạy |

## 4. Điều khiển thiết bị qua app (DEV), kênh MQTT + Wokwi

Tiền điều kiện chung: mạch Wokwi đang chạy, Serial in `MQTT da ket noi`, app tắt Mô phỏng và chọn MQTT, chấm kết nối màu xanh, đăng nhập Quản trị viên.

| Mã | Chức năng | Các bước | Dữ liệu | Kết quả mong đợi | Kết quả thực tế | Trạng thái |
|---|---|---|---|---|---|---|
| DEV-01 | Bật/tắt đèn | Bật Đèn bàn (d2) rồi tắt | | LED "Den ban" sáng/tắt; Serial `[CMD] d2 (Den ban) -> BAT/TAT` | Điều khiển từ điện thoại, LED đổi theo | Đạt |
| DEV-02 | Chỉnh độ sáng (PWM) | Đèn trần (d1) kéo độ sáng | 30%, 100%, 0% (biên) | LED d1 sáng mờ/sáng tối đa/tắt; Serial `-> 30%` | Gửi `{"brightness":30}`: LED sáng mờ, Serial `d1 -> 30%` | Đạt |
| DEV-03 | Đổi số quạt | Quạt trần (d5) chọn số 1, 2, 3 | 1, 3 (biên) | LED d5 sáng theo 3 mức; Serial `-> So 3` | Gửi `{"speed":3}`: Serial `d5 -> So 3` | Đạt |
| DEV-04 | Rèm cửa (servo) | Rèm phòng họp (d12) kéo vị trí | 0, 60, 100 | Servo rèm quay 0°/108°/180° | Gửi `{"position":100}`: servo quay | Đạt |
| DEV-05 | Khóa/mở cửa chính (servo) | Mở Cửa chính (d10), nhập PIN | `1234` | Servo cửa quay 90°; Serial `d10 -> MO` | Gửi `{"locked":false}`: servo quay, Serial `-> MO` | Đạt |
| DEV-06 | Điều hòa | Bật Điều hòa phòng họp (d7) | | LED "DH hop" sáng | | Chưa chạy |
| DEV-07 | Servo và PWM chạy đồng thời | Đặt d1 = 30%, d5 số 3, d6 số 1, đồng thời đổi d10 và d12 | | Servo quay đúng, các LED PWM vẫn giữ đúng độ sáng (không xung đột timer) | Cả 5 kênh đúng sau 12 lệnh liên tiếp | Đạt |
| DEV-08 | Khách xem trạng thái | Đăng nhập Khách, mở Đèn trần | | Thấy trạng thái thật, nút điều khiển bị khóa | | Chưa chạy |
| DEV-09 | Chỉnh độ sáng đèn d2–d4 | Gửi `cmd/d2` `{"on":true,"brightness":100}` rồi `{"brightness":5}` (đúng gói app gửi khi kéo thanh độ sáng Đèn bàn) | 100% → 5% | LED "Den ban" sáng mạnh rồi mờ đi; Serial in `d2 (Den ban) -> 100%` / `-> 5%` | Đúng như mong đợi. Wokwi báo độ sáng LED: d2 5% = 34, d4 70% = 88, d1 80% = 92, d3 100% = 100 (10/12/2026) | Đạt |

## 5. Khóa cửa và mã PIN (PIN)

| Mã | Chức năng | Các bước | Dữ liệu | Kết quả mong đợi | Kết quả thực tế | Trạng thái |
|---|---|---|---|---|---|---|
| PIN-01 | PIN đúng | Mở Cửa chính → nhập PIN | `1234` | Cửa mở | | Chưa chạy |
| PIN-02 | PIN sai 1 lần | Nhập PIN sai | `0000` | Báo "Mã PIN không đúng", cửa vẫn khóa | | Chưa chạy |
| PIN-03 | Sai 3 lần liên tiếp (biên) | Nhập sai 3 lần | `0000` ×3 | Báo "Sai quá nhiều lần", bàn phím khóa 30 giây, đếm ngược | | Chưa chạy |
| PIN-04 | Hết thời gian khóa | Sau PIN-03, chờ 30 giây, nhập PIN đúng | `1234` | Bàn phím mở lại, cửa mở | | Chưa chạy |
| PIN-05 | Đổi mã PIN | Quản trị viên: Cài đặt → Bảo mật → đổi PIN | `5678` | Báo "Đã đổi mã PIN"; PIN cũ `1234` bị từ chối, `5678` mở được | | Chưa chạy |

## 6. Cảm biến và tự động hóa (AUTO)

| Mã | Chức năng | Các bước | Dữ liệu | Kết quả mong đợi | Kết quả thực tế | Trạng thái |
|---|---|---|---|---|---|---|
| AUTO-01 | Hiển thị cảm biến | Mở màn Cảm biến; trên Wokwi đổi nhiệt độ DHT22 | 28.5 → 35 °C | App cập nhật nhiệt độ trong vòng vài giây | Broker nhận `{"temperature":28.5,"humidity":65,...}` mỗi 2 giây | Đạt |
| AUTO-02 | Báo động gas tại chỗ | Trên Wokwi vặn biến trở Gas MQ-2 | gas > 400 | Còi kêu liên tục dù không có app; app báo cảnh báo gas | | Chưa chạy |
| AUTO-03 | Gas dưới ngưỡng (biên) | Vặn biến trở về | gas = 400 | Còi không kêu | | Chưa chạy |
| AUTO-04 | Quy tắc NẾU/THÌ | Tạo quy tắc "Nhiệt độ > 30 → bật Quạt trần"; trên Wokwi đặt DHT22 = 32 °C | | Quạt trần bật 1 lần khi điều kiện chuyển sai → đúng; không lặp lại trong 1 phút | | Chưa chạy |
| AUTO-05 | Hẹn giờ | Tạo lịch bật Đèn sảnh ở phút kế tiếp | | Đúng phút đã hẹn đèn bật, chỉ chạy 1 lần | | Chưa chạy |
| AUTO-06 | Ngữ cảnh | Tạo ngữ cảnh "Tan làm" (tắt đèn, khóa cửa) → chạy | | Các thiết bị đổi đúng; cửa yêu cầu PIN | | Chưa chạy |
| AUTO-07 | Ngữ cảnh rỗng | Tạo ngữ cảnh không chọn hành động | | Báo "Chọn ít nhất một hành động" | | Chưa chạy |
| AUTO-08 | Cửa tủ đông mở quá 60 giây | Trên Wokwi gạt công tắc "Cua tu dong" sang mở, chờ > 60 giây | | App cảnh báo nguy hiểm, mạch kêu còi | | Chưa chạy |
| AUTO-09 | Báo cháy tại mạch | Trên Wokwi bấm DHT22, kéo nhiệt độ lên ≥ 45°C, sau đó hạ về < 42°C | 53,3°C → 28,8°C | Còi kêu, LCD dòng 2 "!! BAO CHAY !!"; hạ nhiệt thì còi tắt | Serial `Nhiet do 53.3C >= 45C -> BAO CHAY`, còi kêu, LCD đúng; hạ về 28,8°C thì `het bao chay`, còi tắt, LCD về "MQTT: OK" (10/12/2026) | Đạt |
| AUTO-10 | Báo cháy trên app | App kết nối Wokwi, kéo DHT22 lên ≥ 45°C | 50°C | App hiện cảnh báo đỏ "Nhiệt độ bất thường", lịch sử có dòng "Báo cháy"; chỉ báo 1 lần đến khi nhiệt độ < 42°C | | Chưa chạy |

## 7. RFID, chấm công, phòng họp (OFF)

| Mã | Chức năng | Các bước | Dữ liệu | Kết quả mong đợi | Kết quả thực tế | Trạng thái |
|---|---|---|---|---|---|---|
| OFF-01 | Quẹt thẻ hợp lệ | Bấm nút "Quet the RFID" trên Wokwi (thẻ 1) | `3A:7F:22:91` | Servo cửa mở, còi bíp, LCD "Moi vao: Quan tri vien"; sau 5 giây tự khóa; app ghi chấm công | | Chưa chạy |
| OFF-02 | Thẻ Khách trong giờ | Bấm nút đến thẻ thứ 4 | `06:4B:C9:18`, giờ 10:00 | Mạch báo "Cho app xac nhan"; app gửi lệnh mở cửa | | Chưa chạy |
| OFF-03 | Thẻ lạ | Bấm nút đến thẻ thứ 5 | `DE:AD:BE:EF` | Cửa không mở; app cảnh báo thẻ lạ | | Chưa chạy |
| OFF-04 | Đi muộn (biên 08:05) | Quẹt thẻ lúc 08:05 và 08:06 | | 08:05: đúng giờ; 08:06: đi muộn | | Chưa chạy |
| OFF-05 | Đặt phòng họp trùng lịch | Đặt 2 cuộc họp trùng giờ cùng phòng | 09:00–10:00 hai lần | Lần 2 báo "Trùng với một lịch họp khác trong phòng này" | | Chưa chạy |
| OFF-06 | Đặt phòng họp giờ đã qua | Chọn giờ bắt đầu trước giờ hiện tại | | Báo "Giờ này đã qua" | | Chưa chạy |
| OFF-07 | Tự bật phòng họp | Đặt họp bắt đầu sau 10 phút | | Trước giờ họp 10 phút: đèn + điều hòa phòng họp bật; kết thúc: tắt | | Chưa chạy |
| OFF-08 | Gán thẻ RFID sai định dạng | Thành viên → nhập mã thẻ | `12345` | Báo "Mã thẻ dạng AA:BB:CC:DD" | | Chưa chạy |

## 8. Kết nối và đồng bộ MQTT (CONN)

| Mã | Chức năng | Các bước | Kết quả mong đợi | Kết quả thực tế | Trạng thái |
|---|---|---|---|---|---|
| CONN-01 | Mạch nối mạng và broker | Bấm ▶ trên Wokwi | Serial: `WiFi OK`, `MQTT da ket noi`; broker nhận `status: online Wokwi-ESP32` | Serial in đúng; broker nhận `online Wokwi-ESP32` | Đạt |
| CONN-02 | Không báo "Đã kết nối" ảo | Đang ở chế độ Mô phỏng (xanh) → chuyển sang MQTT khi mạch Wokwi đang TẮT | Chấm kết nối chuyển sang chưa kết nối ngay, không xanh | | Chưa chạy |
| CONN-03 | Chuyển xanh khi mạch online | Tiếp CONN-02, bấm ▶ trên Wokwi | Chấm chuyển xanh khi nhận `status: online` hoặc gói cảm biến | | Chưa chạy |
| CONN-04 | Phát hiện mạch dừng | Đang xanh, bấm ■ dừng Wokwi | Sau khoảng 60–65 giây im lặng app chuyển sang mất kết nối (`BOARD_TIMEOUT` = 60 giây, watchdog kiểm tra mỗi 5 giây; Wokwi chạy chậm hơn thời gian thật nên không dùng ngưỡng ngắn) | | Chưa chạy |
| CONN-05 | Mạng chặn cổng 8884 | Điện thoại dùng Wi-Fi chặn cổng lạ | App hiện chưa kết nối, tự thử lại mỗi 10 + 3 giây, không treo | | Chưa chạy |
| CONN-06 | Đồng bộ không dồn gói | Mạch khởi động lại khi app đang mở | Mạch nhận đủ 12 lệnh đồng bộ, mỗi gói cách 80ms, chỉ 1 lượt đồng bộ | Gửi 12 lệnh cách 80ms: Serial nhận đủ 12/12 | Đạt |
| CONN-07 | Lệnh người dùng trong lúc đồng bộ | Ngay khi mạch online, bấm tắt Đèn trần | Trạng thái cuối trên mạch là đèn tắt (không bị gói đồng bộ cũ ghi đè) | | Chưa chạy |
| CONN-08 | Trạng thái từ mạch về app | Quẹt thẻ hợp lệ trên Wokwi | App hiện "Cửa chính được mở (từ mạch)", 5 giây sau "đã khóa lại" | | Chưa chạy |
| CONN-09 | Vuốt để làm mới (MQTT) | Trang chủ, mạch Wokwi đang chạy, vuốt từ trên xuống | Serial Wokwi in `[CMD] sync`; app nhận cảm biến + trạng thái 12 thiết bị, vòng xoay biến mất | | Chưa chạy |
| CONN-10 | Kiểm tra kết nối khi thêm thiết bị | Tắt Mô phỏng, chế độ HTTP, địa chỉ sai `http://192.168.1.250` → Thêm thiết bị → "Kiểm tra kết nối" | Sau tối đa 4 giây báo "Không có ESP32 trả lời tại ..." (không còn sinh IP ngẫu nhiên) | | Chưa chạy |

## 9. Bảo mật và Auth Guard (SEC)

| Mã | Chức năng | Các bước | Kết quả mong đợi | Kết quả thực tế | Trạng thái |
|---|---|---|---|---|---|
| SEC-01 | Mở thẳng URL khi chưa đăng nhập | Đăng xuất → trên web mở `/members`, `/device/door`, `/settings` (điện thoại: `npx uri-scheme open smartoffice://members --android`) | Không thấy nội dung, chuyển ngay về màn Đăng nhập | | Chưa chạy |
| SEC-02 | Mở thẳng `/reset-password` | Chưa qua OTP, mở `/reset-password` | Bị đưa về Quên mật khẩu (bước nhập email) | | Chưa chạy |
| SEC-03 | Giả mã OTP qua URL | Mở `/verify-otp?email=admin@office.vn&code=111111`, nhập `111111` | Bị đưa về Quên mật khẩu; mã OTP không nhận qua URL nên không đổi được mật khẩu Admin | | Chưa chạy |
| SEC-04 | OTP hết hạn | Gửi mã, chờ quá 5 phút, nhập đúng mã | Báo "Mã xác thực đã hết hạn" | | Chưa chạy |
| SEC-05 | Khách xóa thông báo | Đăng nhập Khách → tab Thông báo | Không có nút xóa tất cả; thông báo an ninh còn nguyên | | Chưa chạy |
| SEC-06 | Nhân viên / Khách xóa lịch sử | Đăng nhập Nhân viên → Lịch sử | Không có nút xóa lịch sử (chỉ Quản trị viên) | | Chưa chạy |
| SEC-07 | Hủy lịch họp của người khác | Nhân viên `nhanvien@office.vn` → Đặt phòng họp | Chỉ lịch do mình đặt (theo `hostId`) có nút thùng rác; lịch của Admin không có | | Chưa chạy |
| SEC-08 | Trùng tên người đặt | Admin đổi tên một tài khoản khác thành "Nguyễn Quốc Anh" → đăng nhập tài khoản đó | Vẫn không hủy được lịch của `nhanvien@office.vn` (so theo mã tài khoản, không theo tên) | | Chưa chạy |

## 10. Kỹ thuật đặc thù React Native (RN)

| Mã | Chức năng | Các bước | Kết quả mong đợi | Kết quả thực tế | Trạng thái |
|---|---|---|---|---|---|
| RN-01 | FlatList ảo hóa | Lịch sử có 200 sự kiện, cuộn nhanh xuống cuối | Cuộn mượt, không giật; React DevTools chỉ thấy khoảng 15–30 dòng được mount | | Chưa chạy |
| RN-02 | Pull-to-refresh ở Cảm biến | Màn Cảm biến → vuốt xuống | Hiện vòng xoay, số đo cập nhật; mạch tắt thì báo "Chưa làm mới được" | | Chưa chạy |
| RN-03 | Bàn phím không che ô nhập | Cài đặt → ô mã PIN; Camera → ô URL; Thành viên → ô mã thẻ RFID; Quên mật khẩu → ô OTP | Ô đang nhập luôn nằm trên bàn phím | | Chưa chạy |
| RN-04 | Nút Back cứng Android khi đang nhập PIN | Mở khóa cửa → hộp PIN hiện → bấm Back | Hộp PIN đóng, cửa vẫn khóa, không thoát màn hình | | Chưa chạy |
| RN-05 | Back ở tab chính | Trang chủ → bấm Back 1 lần, rồi 2 lần trong 2 giây | Lần 1 hiện "Nhấn Back lần nữa để thoát"; lần 2 thoát app | | Chưa chạy |
| RN-06 | Thanh tab trên máy có thanh cử chỉ | Máy Android 10+ / iPhone có Face ID | Thanh tab nổi nằm trên thanh cử chỉ, không bị đè | | Chưa chạy |
| RN-07 | expo-doctor | `npx expo-doctor` | `20/20 checks passed` | | Chưa chạy |

## 11. Thông báo đẩy FCM qua push-server (PUSH)

Tiền điều kiện chung: APK build bằng EAS (có `google-services.json`), app ở chế độ MQTT, `push-server` đang chạy (`npm start`), đã cho phép thông báo.

| Mã | Chức năng | Các bước | Kết quả mong đợi | Kết quả thực tế | Trạng thái |
|---|---|---|---|---|---|
| PUSH-01 | Đăng ký token | Mở app, đăng nhập | Cửa sổ push-server in "Đăng ký máy: <tên người dùng>" | | Chưa chạy |
| PUSH-02 | Gas khi app đã tắt hẳn | Vuốt tắt app khỏi đa nhiệm → Wokwi kéo biến trở gas > 400 | Điện thoại nhận thông báo "Rò rỉ khí gas" trong vài giây; chạm vào mở tab Thông báo có cảnh báo này | | Chưa chạy |
| PUSH-03 | Không gửi trùng khi app đang mở | App đang mở → kéo gas > 400 | Chỉ hiện banner trong app; push-server in "các máy đều đang mở app", không có thông báo hệ thống thứ 2 | | Chưa chạy |
| PUSH-04 | Đăng xuất thì ngừng nhận | Đăng xuất → tắt app → kéo gas > 400 | Không nhận FCM (token đã gỡ, trạng thái online = 0 nhưng không còn đăng ký) | | Chưa chạy |
| PUSH-05 | Mạch mất kết nối / nhiệt độ cao | App chạy nền → dừng Wokwi (■) hoặc đặt DHT22 ≥ 45 °C | Nhận "Mạch ESP32 mất kết nối" / "Nhiệt độ bất thường"; mở app không bị hiện trùng thông báo cùng loại | | Chưa chạy |

## 12. Đồng bộ đa máy qua Cloud Firestore (SYNC)

Tiền điều kiện chung: đã điền `.env` cấu hình Firebase (xem `docs/FIREBASE.md`), 2 máy cùng `EXPO_PUBLIC_OFFICE_ID`; Cài đặt hiện "Đang đồng bộ realtime".

| Mã | Chức năng | Các bước | Kết quả mong đợi | Kết quả thực tế | Trạng thái |
|---|---|---|---|---|---|
| SYNC-01 | Đặt phòng họp realtime | Máy Nhân viên đặt phòng họp | Máy Admin thấy lịch mới trong khoảng 1–2 giây, không cần tải lại | | Chưa chạy |
| SYNC-02 | Chấm công RFID trên 2 máy | Bấm nút quẹt thẻ trên Wokwi | Cả 2 máy hiện cùng 1 bản ghi chấm công và 1 dòng lịch sử (không nhân đôi) | | Chưa chạy |
| SYNC-03 | Mất mạng (offline cache) | Tắt Wi-Fi/4G máy Admin → bật đèn, đặt họp → bật mạng lại | Khi offline app vẫn chạy bằng dữ liệu AsyncStorage; có mạng lại thì máy kia nhận thay đổi | | Chưa chạy |
| SYNC-04 | Thêm thành viên | Admin thêm thành viên mới | Máy kia đăng nhập được bằng tài khoản mới (mật khẩu `123456`) | | Chưa chạy |
| SYNC-05 | Chưa cấu hình Firebase | Xóa `.env`, chạy lại | Cài đặt hiện "Chưa cấu hình Firebase"; app chạy bình thường, chỉ lưu trên máy | | Chưa chạy |
| SYNC-06 | Trạng thái thiết bị realtime | Máy A (Admin) và máy B (Nhân viên) mở app; máy A tắt rồi bật lại "Đèn trần chính" | Máy B đổi số thiết bị đang bật theo, không cần tải lại | Máy B đổi 7/14 → 6/14 → 7/14, mỗi lần dưới 4 giây (2 tab web khác nguồn `localhost` / `127.0.0.1`, ngày 10/12/2026) | Đạt |
| SYNC-07 | Firestore Rules chặn ngoài phạm vi | Dùng Firebase JS SDK ghi vào `offices/so-8f3k2q/data/_ping`, rồi ghi vào một collection khác | Ghi/đọc trong `offices/...` được; ghi chỗ khác bị từ chối | Ghi/đọc `offices/...` thành công; chỗ khác trả `permission-denied` (10/12/2026) | Đạt |

---

## 13. Tổng hợp

| Nhóm | Số ca | Đạt | Chưa chạy |
|---|---|---|---|
| AUTH: Xác thực | 17 | 0 | 17 |
| ROLE: Phân quyền | 10 | 0 | 10 |
| DEV: Điều khiển thiết bị | 9 | 7 | 2 |
| PIN: Khóa cửa và PIN | 5 | 0 | 5 |
| AUTO: Cảm biến và tự động hóa | 10 | 2 | 8 |
| OFF: RFID, chấm công, phòng họp | 8 | 0 | 8 |
| CONN: Kết nối MQTT | 10 | 2 | 8 |
| SEC: Bảo mật, Auth Guard | 8 | 0 | 8 |
| RN: Kỹ thuật React Native | 7 | 0 | 7 |
| PUSH: Thông báo FCM | 5 | 0 | 5 |
| SYNC: Đồng bộ Firestore | 7 | 2 | 5 |
| **Tổng** | **96** | **13** | **83** |

Các ca **Đạt** đã chạy ngày 25/11/2026 trên mạch Wokwi thật, qua broker HiveMQ (lệnh gửi từ máy tính và từ app trên điện thoại). DEV-09, AUTO-09, SYNC-06 và SYNC-07 chạy ngày 10/12/2026 trên project Firebase `smart-office-c5f7f`.
Các ca **Chưa chạy** cần chạy trên điện thoại thật / APK rồi điền cột "Kết quả thực tế" và đổi trạng thái; không ghi "Đạt" khi chưa chạy.
