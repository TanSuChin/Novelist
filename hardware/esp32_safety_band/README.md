# Novelist Safety Band — ESP32 Hardware & BLE Protocol Guide

This folder contains the Arduino/C++ BLE firmware prototype for the **Novelist Safety Band** wearable device.

## 1. Hardware Bill of Materials (Prototype)
| Component | Recommended Part | Pin / Bus |
|---|---|---|
| Microcontroller + BLE 5.0 | ESP32-C3 SuperMini or ESP32-S3 | Main MCU |
| 6-Axis IMU (Accel + Gyro) | LSM6DS3 (I2C addr `0x6A`) | `SDA=GPIO8`, `SCL=GPIO9` |
| Record Tactile Button | IP67 Tactile Dome Switch | `GPIO4` (Active LOW, `INPUT_PULLUP`) |
| SOS Tactile Button | Recessed Tactile Switch | `GPIO5` (Active LOW, 3s hold) |
| Haptic Vibration Motor | 8mm Coin LRA/ERM + N-MOSFET | `GPIO6` |
| Status RGB LED | Common-Cathode Micro RGB SMD | `R=GPIO7`, `G=GPIO10`, `B=GPIO2` |
| Rechargeable Battery | 3.7V 180mAh LiPo + TP4056 + 1:1 Divider | `ADC=GPIO1` |

## 2. BLE GATT Protocol (`ble_protocol.h`)
- **Advertising Name:** `Novelist-Band-01`
- **Primary Service UUID:** `6e400001-b5a3-f393-e0a9-e50e24dcca9e`

| Characteristic | UUID | Properties | Payload Example |
|---|---|---|---|
| Device Info | `6e400002-b5a3-f393-e0a9-e50e24dcca9e` | `READ` | `{"id":"NVB-ESP32-01","fw":"1.2.0"}` |
| Event Notify | `6e400003-b5a3-f393-e0a9-e50e24dcca9e` | `NOTIFY` | `{"evt":"RECORD_TOGGLE","ts":12400}` |
| Command Write | `6e400004-b5a3-f393-e0a9-e50e24dcca9e` | `WRITE` | `{"cmd":"HAPTIC_SHORT"}` |
| Battery | `6e400005-b5a3-f393-e0a9-e50e24dcca9e` | `READ`, `NOTIFY` | `{"pct":88,"chg":0}` |
| Status | `6e400006-b5a3-f393-e0a9-e50e24dcca9e` | `READ`, `NOTIFY` | `{"conn":1,"mon":1}` |

### Outbound Events (Band → Mobile App)
- `RECORD_TOGGLE` — Instructs the Novelist mobile app to start/stop `expo-av` recording and upload via `POST /api/recordings`.
- `SOS_HOLD_3S` — Starts the cancellable SOS emergency countdown in the mobile app (`POST /api/iot/events`).
- `FALL_POSSIBLE` — Prototype IMU heuristic (`>2.8g` impact + `>55°` tilt); starts the user confirmation countdown ("I'm OK" / "Request Help"). Never classified as abuse.
- `BATTERY_LOW` — Emitted when battery drops to `<= 20%`.

## 3. Flashing the Firmware (Arduino IDE)
1. Install **ESP32 Board Support** (`esp32` by Espressif Systems) in Arduino IDE.
2. Open `esp32_safety_band.ino` (keeping `ble_protocol.h` in the same folder).
3. Select **ESP32C3 Dev Module** (or **ESP32S3 Dev Module**), connect via USB, and click **Upload**.
4. Open Serial Monitor at `115200` baud to verify `[BLE] Novelist Safety Band advertising started.`

## 4. Connecting with the Novelist Mobile App
> **Important:** Standard **Expo Go** does **not** include native BLE modules (`react-native-ble-plx`). To connect to physical ESP32 hardware, build an **Expo Development Build**:
>
> ```bash
> cd mobile
> npm install react-native-ble-plx
> npx expo prebuild
> npx expo run:android   # or: eas build --profile development --platform android
> ```
>
> When running in Expo Go without native BLE, the Novelist mobile app safely stays in **Simulation Mode** and never crashes.
>
> **Background Limitations:** Android and iOS restrict background microphone recording and background BLE execution. Novelist starts with a reliable foreground session while the app is open and documents OS background constraints clearly.
