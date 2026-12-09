# Thông báo đẩy qua Firebase Cloud Messaging (FCM)

Trước đây app chỉ tự hiện thông báo khi **app còn đang chạy**. Nếu app bị tắt hẳn, mạch báo gas hay có người lạ lúc nửa đêm thì điện thoại không biết. Bây giờ có thêm **push-server** gửi cảnh báo qua Firebase, nên điện thoại nhận được thông báo kể cả khi đã tắt app.

## Cách hoạt động

```
ESP32 (Wokwi) --MQTT--> broker.hivemq.com --MQTT--> push-server (Node, chạy trên máy tính)
                               ^                          |
                               | token + trạng thái app   | firebase-admin
                               |                          v
                        App Smart Office  <------  Firebase Cloud Messaging
```

1. App (bản APK Android) xin quyền thông báo, lấy **FCM token** rồi gửi lên broker (retain) ở topic `BASE/push/<mã cài đặt>/token`.
2. App báo trạng thái ở `BASE/push/<mã cài đặt>/online`: `1` khi đang mở, `0` khi chạy nền hoặc đã **Đăng xuất**. Nếu app bị tắt hẳn hoặc mất mạng, broker tự gửi `0` thay app (di chúc LWT).
3. push-server nghe cảm biến của mạch. Khi có sự cố, nó gửi FCM tới các máy đang ở trạng thái `0`. Máy đang mở app thì không cần, vì app đã tự hiện banner.
4. push-server lưu 20 cảnh báo gần nhất vào `BASE/alerts` (retain). App mở lại sẽ bổ sung các cảnh báo bị lỡ vào tab **Thông báo**.
5. Chạm vào thông báo thì app mở thẳng tab **Thông báo**.

| Cảnh báo | Điều kiện (sửa được trong `push-server/.env`) |
|---|---|
| Rò rỉ khí gas | `gas > 400` (`GAS_LIMIT`, trùng ngưỡng còi trên mạch) |
| Nhiệt độ bất thường | `temperature >= 45°C` (`FIRE_TEMP`) |
| Phát hiện chuyển động | Có chuyển động ngoài 7h–18h (`WORK_FROM`, `WORK_TO`) |
| Cửa tủ đông chưa đóng | Mở quá 60 giây (`FREEZER_LIMIT_SEC`) |
| Mạch ESP32 mất kết nối | Mạch đang online chuyển sang `offline` |

Cùng một loại cảnh báo chỉ gửi lại sau ít nhất 5 phút (`ALERT_COOLDOWN_MIN`).

Khi app chạy nền mà push-server đang chạy (`BASE/push/server` = `online`), app **không** tự hiện thông báo hệ thống cho gas, nhiệt độ cao (`fire`), chuyển động, tủ đông và mạch mất kết nối (`offline`) nữa (danh sách `RELAY_KINDS` trong `OfficeContext.js` khớp với các loại push-server gửi), để không bị nhận 2 lần. Nếu push-server tắt, app tự hiện như cũ.

Push từ máy chủ chỉ chạy khi app kết nối bằng **MQTT** (Cá nhân → Kết nối ESP32) và trên **APK Android**. Expo Go trên Android không nhận được push FCM. Web và iOS vẫn dùng thông báo trong app như trước. Riêng iOS còn cần thêm khóa APNs.

---

## Bước 1: Tạo project Firebase

1. Vào https://console.firebase.google.com, bấm **Create a project** (hoặc **Add project**), đặt tên (VD `smart-office`). Có thể tắt Google Analytics.
2. Gói miễn phí **Spark** là đủ, FCM không mất phí.

## Bước 2: Thêm app Android và tải `google-services.json`

1. Trong project, bấm biểu tượng **Android** (Add app).
2. **Android package name**: `vn.quocanh.smartoffice` (phải trùng `android.package` trong `app.json`).
3. Bấm **Register app**, tải file **`google-services.json`**.
4. Chép file vào **thư mục gốc** của dự án, cạnh `app.json`:
   ```
   SmartOffice/
     app.json
     app.config.js
     google-services.json   <- đây
   ```
   `app.config.js` tự gắn file này vào bản build khi file có mặt. Các bước "Add Firebase SDK" còn lại trên web thì **bỏ qua** (Expo tự làm).

> `google-services.json` không phải là khóa bí mật (chỉ định danh project), nên được commit để EAS Build lấy được file. Nếu không muốn đưa lên GitHub, xem mục *Giữ kín google-services.json* bên dưới.

## Bước 3: Tạo khóa dịch vụ cho push-server

1. Firebase Console → ⚙️ **Project settings** → tab **Service accounts**.
2. Bấm **Generate new private key** → **Generate key**, một file JSON được tải về.
3. Đổi tên thành **`service-account.json`** và chép vào thư mục `push-server/`.

> ⚠️ File này là **khóa bí mật**: ai có nó có thể gửi thông báo tới mọi máy cài app. Đã có sẵn trong `.gitignore`, **tuyệt đối không commit hay gửi cho người khác**. Lỡ lộ thì vào lại trang trên xóa khóa và tạo khóa mới.

## Bước 4: Build APK mới

Thêm Firebase cần build lại app (Expo Go không dùng được):

```bash
npx eas build -p android --profile preview
```

Cài APK vừa build lên điện thoại, đăng nhập, cho phép **thông báo** khi app hỏi, rồi vào **Cá nhân → Kết nối ESP32 → MQTT**. Kiểm tra **Cài đặt → Thông báo đẩy** đang bật.

## Bước 5: Chạy push-server

```bash
cd push-server
npm install
npm start
```

Màn hình sẽ hiện:
```
Firebase project: smart-office-xxxxx
Đã kết nối mqtt://broker.hivemq.com:1883, topic gốc smartoffice/so-8f3k2q
Đăng ký máy: Quản trị viên
```

Gửi thử một thông báo tới mọi máy đã đăng ký (kể cả máy đang mở app):
```bash
npm run test-push
```

Chưa có Firebase mà muốn xem push-server phản ứng thế nào thì dùng `npm run dry-run`. Lệnh này chỉ in ra màn hình, không gửi gì.

Phải để push-server chạy liên tục thì mới gửi được cảnh báo. Khi demo, chỉ cần để nó chạy trên laptop. Muốn chạy 24/7 thì đưa lên một máy chủ hoặc VPS có Node 20.12+.

## Kiểm tra nhanh

1. Chạy mạch Wokwi, app đang kết nối MQTT, push-server đang chạy.
2. **Tắt hẳn app** (vuốt khỏi danh sách đa nhiệm).
3. Trên Wokwi, kéo biến trở gas lên cao (`> 400`) hoặc gạt công tắc cửa tủ đông và đợi 60 giây.
4. Điện thoại nhận thông báo **Rò rỉ khí gas** / **Cửa tủ đông chưa đóng**. Chạm vào thì app mở tab Thông báo, có cảnh báo vừa rồi.

| Hiện tượng | Nguyên nhân thường gặp |
|---|---|
| push-server không hiện "Đăng ký máy" | App đang dùng Expo Go, chưa cấp quyền thông báo, không ở chế độ MQTT, hoặc APK được build khi chưa có `google-services.json` |
| `FCM: 0/1 máy nhận thành công` kèm `messaging/mismatched-credential` | `service-account.json` và `google-services.json` thuộc 2 project Firebase khác nhau |
| "các máy đều đang mở app" | Đúng thiết kế: app đang mở thì tự hiện banner, không cần push |
| Báo trễ khoảng 1–2 phút sau khi tắt app | Mạng ngắt đột ngột nên broker phải chờ hết keep-alive mới biết app đã tắt |

## Giữ kín google-services.json (tùy chọn)

Nếu thêm `google-services.json` vào `.gitignore` thì EAS Build không tải file lên được. Khi đó tạo một biến môi trường **dạng file** tên `GOOGLE_SERVICES_JSON` trên trang project ở expo.dev (mục *Environment variables*, xem tài liệu "Upload a secret file" của EAS), rồi trong `app.config.js` dùng `process.env.GOOGLE_SERVICES_JSON` làm đường dẫn `googleServicesFile`.

## Bảo mật

Broker HiveMQ công cộng không có mật khẩu. Ai biết topic gốc cũng đọc được FCM token và cảnh báo. Token không đủ để gửi thông báo (cần `service-account.json`), nhưng nên đổi topic gốc thành chuỗi riêng của bạn, và dùng broker riêng có mật khẩu nếu triển khai thật.

## File liên quan

| File | Vai trò |
|---|---|
| `src/services/pushRemote.js` | Lấy FCM token, mã cài đặt |
| `src/services/localNotify.js` | Kênh thông báo `alerts`, xử lý chạm vào thông báo |
| `src/services/mqtt.js` | Client MQTT, hỗ trợ di chúc (LWT) |
| `src/context/OfficeContext.js` | Đăng ký token, báo trạng thái `online`, nhập cảnh báo từ `BASE/alerts` |
| `app.config.js`, `app.json` | Gắn `google-services.json`, plugin `expo-notifications` (icon, màu, kênh mặc định) |
| `push-server/index.js` | Nghe MQTT, phát hiện sự cố, gửi FCM |

---

# Đồng bộ đa máy qua Cloud Firestore (Hybrid)

Dùng chung project Firebase ở trên. Khi bật, máy Admin và máy Nhân viên thấy **cùng một dữ liệu gần như tức thì**: lịch họp, chấm công RFID, lịch sử hoạt động, thành viên, phòng, thiết bị, ngữ cảnh, quy tắc, hẹn giờ và mã PIN cửa.

```
Máy Admin  ──onSnapshot──┐                ┌──onSnapshot──  Máy Nhân viên
   │ AsyncStorage (cache) │  Cloud Firestore │ AsyncStorage (cache)
   └──── ghi thay đổi ────┘  offices/{id}/…  └──── ghi thay đổi ────
```

- **Hybrid**: AsyncStorage vẫn là bộ nhớ đệm. Mất mạng thì app vẫn mở, vẫn điều khiển được; có mạng lại thì Firestore tự gửi các thay đổi đang chờ.
- **Realtime**: mỗi danh sách được nghe bằng `onSnapshot`, máy khác sửa là máy này cập nhật ngay, không cần kéo để tải lại.
- **Không ghi đè lẫn nhau**: lịch họp, chấm công, lịch sử lưu **mỗi phần tử một tài liệu**, nên 2 người cùng đặt phòng một lúc không mất lịch của nhau. Sự kiện do mạch sinh ra (quẹt thẻ, quy tắc tự động, hẹn giờ) có mã cố định, 2 máy cùng nhận thì vẫn chỉ còn 1 bản ghi.
- **Không đồng bộ**: thông báo (mỗi máy tự nhận cảnh báo của mình), cài đặt cá nhân (đơn vị nhiệt độ, âm thanh, chế độ kết nối).
- Code: `src/services/cloud.js` (hook `useCloudBlob`, `useCloudList`), dùng trong `AuthContext` và `OfficeContext`.

## Bước 6: Bật Firestore và lấy cấu hình Web

1. Firebase Console → **Build → Firestore Database → Create database** → chọn vùng gần (VD `asia-southeast1`) → **Start in test mode**.
2. Tab **Rules**: dán nội dung file `firestore.rules` ở thư mục gốc dự án → **Publish**.
3. ⚙️ **Project settings → General → Your apps** → bấm biểu tượng **Web `</>`** → đặt tên (VD `smart-office-web`) → **Register app**. Không cần bật Hosting.
4. Firebase hiện đoạn `const firebaseConfig = { apiKey: ..., projectId: ..., appId: ... }`.
5. Chép `.env.example` thành `.env` ở thư mục gốc rồi điền các giá trị đó:
   ```
   EXPO_PUBLIC_FIREBASE_API_KEY=AIza...
   EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN=smart-office-xxxxx.firebaseapp.com
   EXPO_PUBLIC_FIREBASE_PROJECT_ID=smart-office-xxxxx
   EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET=smart-office-xxxxx.firebasestorage.app
   EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=1234567890
   EXPO_PUBLIC_FIREBASE_APP_ID=1:1234567890:web:abcdef
   EXPO_PUBLIC_OFFICE_ID=so-8f3k2q
   ```
6. Chạy lại `npx expo start -c` (cờ `-c` xóa cache để Expo đọc `.env` mới). Vào **Cá nhân → Cài đặt → Kết nối**, dòng **Đồng bộ đa máy (Cloud Firestore)** phải hiện **Đang đồng bộ realtime**.

`.env` đã nằm trong `.gitignore` (không lên GitHub) nhưng **không** nằm trong `.easignore`, nên `eas build` vẫn đóng gói được cấu hình vào APK.

> Cấu hình Web (`apiKey`...) chỉ là mã định danh project, không phải mật khẩu. Thứ bảo vệ dữ liệu là **Security Rules**. File `firestore.rules` của bản demo cho mọi máy đọc/ghi trong `offices/…` vì app chưa dùng Firebase Authentication; phân quyền vai trò đang kiểm tra trong app. Triển khai thật cần thêm Firebase Auth và khóa Rules theo `request.auth`.

Lần đầu một máy kết nối mà Firestore còn trống, máy đó đẩy dữ liệu đang có lên. Từ đó trở đi dữ liệu trên Firestore là bản chung: máy nào mở app sau sẽ nhận theo.

## Kịch bản demo 2 người (gợi ý khi bảo vệ)

| Bước | Thành viên 1 (máy Admin) | Thành viên 2 (máy Nhân viên + laptop Wokwi) |
|---|---|---|
| 1 | Đăng nhập `admin@office.vn` | Đăng nhập `nhanvien@office.vn`, chạy mạch Wokwi, chạy `push-server` |
| 2 | Thấy lịch họp mới hiện ngay (SYNC-01) | Đặt phòng họp |
| 3 | Thấy bản ghi chấm công + lịch sử "quẹt thẻ" cùng lúc (SYNC-02) | Bấm nút quẹt thẻ RFID trên Wokwi |
| 4 | Vuốt tắt hẳn app khỏi đa nhiệm | Kéo biến trở gas trên Wokwi > 400 |
| 5 | Điện thoại nhận thông báo FCM "Rò rỉ khí gas" dù app đã tắt (PUSH-02) | Còi trên mạch kêu |
