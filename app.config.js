// Cấu hình động bổ sung cho app.json.
// google-services.json (tải từ Firebase Console) chỉ được gắn vào bản build Android khi file có mặt,
// để máy chưa có file vẫn chạy `expo start` / build bình thường (chỉ không nhận được push FCM).
// Xem docs/FIREBASE.md
const fs = require('fs');
const path = require('path');

module.exports = ({ config }) => {
  if (fs.existsSync(path.join(__dirname, 'google-services.json'))) {
    config.android = { ...config.android, googleServicesFile: './google-services.json' };
  }
  return config;
};
