// push-server: cầu nối MQTT -> Firebase Cloud Messaging (FCM) cho Smart Office.
//
// - Nghe cảm biến/trạng thái của mạch ESP32 (Wokwi) trên broker MQTT, giống app.
// - Khi có sự cố (rò rỉ gas, nhiệt độ cao, chuyển động ngoài giờ, cửa tủ đông mở lâu, mạch mất kết nối)
//   thì gửi push FCM tới các điện thoại đã đăng ký mà app ĐANG KHÔNG MỞ (chạy nền hoặc đã tắt).
// - Ghi 20 cảnh báo gần nhất vào topic BASE/alerts (retain) để app mở lại thì bổ sung vào trung tâm thông báo.
//
// Chạy:  npm start              (cần service-account.json, xem docs/FIREBASE.md)
//        npm run dry-run        (không gửi FCM, chỉ in ra màn hình: thử mà chưa cần Firebase)
//        npm run test-push      (gửi 1 thông báo thử tới mọi máy đã đăng ký rồi thoát)
const fs = require('fs');
const path = require('path');
const mqtt = require('mqtt');

const args = process.argv.slice(2);
const DRY_RUN = args.includes('--dry-run');
const TEST = args.includes('--test');

const num = (v, d) => (v !== undefined && v !== '' && !Number.isNaN(Number(v)) ? Number(v) : d);
const cfg = {
  mqttUrl: process.env.MQTT_URL || 'mqtt://broker.hivemq.com:1883',
  base: (process.env.MQTT_BASE || 'smartoffice/so-8f3k2q').replace(/\/$/, ''),
  credentials: process.env.GOOGLE_APPLICATION_CREDENTIALS || path.join(__dirname, 'service-account.json'),
  gasLimit: num(process.env.GAS_LIMIT, 400),          // trùng ngưỡng còi trên firmware
  fireTemp: num(process.env.FIRE_TEMP, 45),           // °C
  workFrom: num(process.env.WORK_FROM, 7),            // giờ làm việc: ngoài khung này có chuyển động là cảnh báo
  workTo: num(process.env.WORK_TO, 18),
  freezerSec: num(process.env.FREEZER_LIMIT_SEC, 60), // trùng FREEZER_DOOR_LIMIT_SEC của app
  cooldownMin: num(process.env.ALERT_COOLDOWN_MIN, 5),// cùng một loại cảnh báo cách nhau ít nhất
  tz: process.env.TZ_NAME || 'Asia/Ho_Chi_Minh',
};

const log = (...a) => console.log(new Date().toLocaleTimeString('vi-VN', { timeZone: cfg.tz }), ...a);
const timeParts = () => {
  const p = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: cfg.tz })
    .formatToParts(new Date());
  const h = p.find((x) => x.type === 'hour').value;
  const m = p.find((x) => x.type === 'minute').value;
  return { hour: Number(h), hhmm: `${h}:${m}` };
};

// ---------- Firebase ----------
let messaging = null;
if (!DRY_RUN) {
  if (!fs.existsSync(cfg.credentials)) {
    console.error(
      `Không tìm thấy khóa dịch vụ Firebase: ${cfg.credentials}\n`
      + 'Tải ở Firebase Console > Project settings > Service accounts > Generate new private key,\n'
      + 'lưu thành push-server/service-account.json (hoặc đặt GOOGLE_APPLICATION_CREDENTIALS).\n'
      + 'Muốn thử khi chưa có Firebase: npm run dry-run',
    );
    process.exit(1);
  }
  // firebase-admin v12+: API dạng module (admin.credential đã bị bỏ từ v14)
  const { initializeApp, cert } = require('firebase-admin/app');
  const { getMessaging } = require('firebase-admin/messaging');
  const sa = JSON.parse(fs.readFileSync(cfg.credentials, 'utf8'));
  messaging = getMessaging(initializeApp({ credential: cert(sa) }));
  log(`Firebase project: ${sa.project_id}`);
}

// ---------- Máy đã đăng ký: BASE/push/<mã cài đặt>/token và /online ----------
/** @type {Map<string, {token?: string, user?: string, online?: boolean}>} */
const devices = new Map();
const dev = (id) => {
  if (!devices.has(id)) devices.set(id, {});
  return devices.get(id);
};

// ---------- MQTT ----------
const T = {
  sensors: `${cfg.base}/sensors`,
  status: `${cfg.base}/status`,
  state: `${cfg.base}/state/`,
  alerts: `${cfg.base}/alerts`,
  server: `${cfg.base}/push/server`,
  push: `${cfg.base}/push/`,
};

const client = mqtt.connect(cfg.mqttUrl, {
  clientId: `so-push-${Math.random().toString(16).slice(2, 10)}`,
  reconnectPeriod: 3000,
  keepalive: 60,
  // push-server tắt đột ngột -> app biết để tự hiện thông báo như trước
  will: { topic: T.server, payload: 'offline', retain: true, qos: 0 },
});

client.on('connect', () => {
  log(`Đã kết nối ${cfg.mqttUrl}, topic gốc ${cfg.base}${DRY_RUN ? ' (dry-run: không gửi FCM)' : ''}`);
  client.subscribe([`${cfg.base}/push/+/token`, `${cfg.base}/push/+/online`, T.sensors, T.status, `${T.state}#`, T.alerts]);
  if (!TEST) client.publish(T.server, 'online', { retain: true });
});
client.on('reconnect', () => log('Đang kết nối lại broker…'));
client.on('error', (e) => log('Lỗi MQTT:', e.message));

// ---------- Gửi FCM ----------
const INVALID = new Set(['messaging/registration-token-not-registered', 'messaging/invalid-registration-token', 'messaging/invalid-argument']);

async function sendPush({ id, kind, title, message }, { all = false } = {}) {
  const targets = [...devices.entries()].filter(([, d]) => d.token && (all || !d.online));
  if (!targets.length) {
    log(`  (không có máy nào cần gửi: ${devices.size ? 'các máy đều đang mở app' : 'chưa máy nào đăng ký'})`);
    return;
  }
  if (!messaging) {
    log(`  [dry-run] sẽ gửi tới ${targets.length} máy: ${targets.map(([, d]) => d.user || '?').join(', ')}`);
    return;
  }
  for (let i = 0; i < targets.length; i += 500) {
    const chunk = targets.slice(i, i + 500);
    try {
      const res = await messaging.sendEachForMulticast({
        tokens: chunk.map(([, d]) => d.token),
        notification: { title, body: message },
        data: { source: 'push-server', kind, id },
        android: {
          priority: 'high',
          ttl: 60 * 60 * 1000,
          collapseKey: kind,
          notification: { channelId: 'alerts', sound: 'default', tag: kind, color: '#6366F1', defaultVibrateTimings: true },
        },
      });
      res.responses.forEach((r, j) => {
        const [iid, d] = chunk[j];
        if (r.success) return;
        const code = r.error?.code;
        log(`  Gửi tới ${d.user || iid} lỗi: ${code || r.error?.message}`);
        if (INVALID.has(code)) {
          // Token hết hạn / app đã gỡ: xóa đăng ký
          devices.delete(iid);
          client.publish(`${T.push}${iid}/token`, '', { retain: true });
        }
      });
      log(`  FCM: ${res.successCount}/${chunk.length} máy nhận thành công`);
    } catch (e) {
      log('  Lỗi gửi FCM:', e.message);
    }
  }
}

// ---------- Cảnh báo ----------
let history = [];        // 20 cảnh báo gần nhất (đồng bộ với BASE/alerts)
let historyLoaded = false;
const lastAlert = {};

function alert(kind, type, title, message) {
  const now = Date.now();
  if (now - (lastAlert[kind] || 0) < cfg.cooldownMin * 60000) return;
  lastAlert[kind] = now;
  const a = { id: `${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`, kind, type, title, message, ts: now };
  log(`CẢNH BÁO [${kind}] ${title}: ${message}`);
  history = [a, ...history].slice(0, 20);
  historyLoaded = true;
  client.publish(T.alerts, JSON.stringify(history), { retain: true });
  sendPush(a);
}

// ---------- Theo dõi mạch ----------
let boardOnline = null; // null = chưa biết (vừa khởi động)
const flag = { gas: false, fire: false, motion: false };
const freezer = { open: false, since: 0, alerted: false };

function setFreezerOpen(open) {
  if (open && !freezer.open) Object.assign(freezer, { open: true, since: Date.now(), alerted: false });
  else if (!open) freezer.open = false;
}

function onSensors(s) {
  if (typeof s.gas === 'number') {
    if (s.gas > cfg.gasLimit && !flag.gas) {
      flag.gas = true;
      alert('gas', 'danger', 'Rò rỉ khí gas', `Nồng độ gas ${s.gas} vượt ngưỡng ${cfg.gasLimit}. Hãy kiểm tra và mở cửa thông gió ngay!`);
    } else if (s.gas < cfg.gasLimit - 50) flag.gas = false;
  }
  if (typeof s.temperature === 'number') {
    if (s.temperature >= cfg.fireTemp && !flag.fire) {
      flag.fire = true;
      alert('fire', 'danger', 'Nhiệt độ bất thường', `Nhiệt độ văn phòng lên tới ${s.temperature}°C (ngưỡng ${cfg.fireTemp}°C), có thể có cháy. Hãy kiểm tra ngay!`);
    } else if (s.temperature < cfg.fireTemp - 3) flag.fire = false;
  }
  if (typeof s.motion === 'boolean') {
    const { hour, hhmm } = timeParts();
    if (s.motion && !flag.motion && (hour < cfg.workFrom || hour >= cfg.workTo)) {
      alert('motion', 'danger', 'Phát hiện chuyển động', `Có người trong văn phòng lúc ${hhmm} (ngoài giờ làm việc ${cfg.workFrom}h–${cfg.workTo}h).`);
    }
    flag.motion = s.motion;
  }
  if (typeof s.fridgeOpen === 'boolean') setFreezerOpen(s.fridgeOpen);
}

setInterval(() => {
  if (freezer.open && !freezer.alerted && Date.now() - freezer.since >= cfg.freezerSec * 1000) {
    freezer.alerted = true;
    alert('freezer', 'danger', 'Cửa tủ đông chưa đóng', `Cửa tủ đông đã mở quá ${cfg.freezerSec} giây, thực phẩm có thể bị rã đông.`);
  }
}, 5000);

client.on('message', (topic, buf) => {
  const msg = buf.toString();

  if (topic.startsWith(T.push) && topic !== T.server) {
    const [iid, field] = topic.slice(T.push.length).split('/');
    if (!iid || !field) return;
    if (field === 'token') {
      if (!msg) {
        if (devices.get(iid)?.token) log(`Hủy đăng ký: ${devices.get(iid).user || iid}`);
        devices.delete(iid);
        return;
      }
      try {
        const { token, user } = JSON.parse(msg);
        if (typeof token !== 'string' || !token) return;
        const d = dev(iid);
        if (d.token !== token) log(`Đăng ký máy: ${user || iid}`);
        Object.assign(d, { token, user });
      } catch { /* bỏ qua */ }
    } else if (field === 'online') {
      dev(iid).online = msg === '1';
    }
    return;
  }

  if (topic === T.alerts) {
    // Lấy lại lịch sử cũ (retain) khi push-server khởi động lại
    if (!historyLoaded) {
      try { const h = JSON.parse(msg); if (Array.isArray(h)) history = h.slice(0, 20); } catch { /* bỏ qua */ }
      historyLoaded = true;
    }
    return;
  }

  if (topic === T.status) {
    const online = msg.startsWith('online');
    if (!online && boardOnline === true) {
      alert('offline', 'warning', 'Mạch ESP32 mất kết nối', 'Không còn nhận được dữ liệu từ mạch. Kiểm tra nguồn điện và Wi-Fi của mạch.');
    }
    if (online && boardOnline === false) log('Mạch online trở lại');
    boardOnline = online;
    return;
  }

  let data;
  try { data = JSON.parse(msg); } catch { return; }
  if (topic === T.sensors) {
    boardOnline = true;
    onSensors(data);
  } else if (topic === `${T.state}d9` && typeof data.doorOpen === 'boolean') {
    setFreezerOpen(data.doorOpen);
  }
});

// ---------- Chế độ thử: gửi 1 thông báo tới mọi máy đã đăng ký ----------
if (TEST) {
  setTimeout(async () => {
    log(`Có ${[...devices.values()].filter((d) => d.token).length} máy đã đăng ký`);
    await sendPush({
      id: `test${Date.now().toString(36)}`,
      kind: 'test',
      title: 'Smart Office',
      message: 'Thông báo thử từ push-server: Firebase đã hoạt động!',
    }, { all: true });
    client.end(false, {}, () => process.exit(0));
  }, 4000);
}

// Tắt bằng Ctrl+C: báo app biết push-server đã dừng
const shutdown = () => {
  log('Đang dừng push-server…');
  if (TEST || !client.connected) process.exit(0);
  client.publish(T.server, 'offline', { retain: true }, () => client.end(false, {}, () => process.exit(0)));
  setTimeout(() => process.exit(0), 2000);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
