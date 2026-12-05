#ifndef NOVELIST_BLE_PROTOCOL_H
#define NOVELIST_BLE_PROTOCOL_H

// Novelist Safety Band — BLE GATT Protocol Definition (v1.2.0)
// Shared between ESP32 firmware and Novelist Expo React Native Mobile App.

#define NOVELIST_DEVICE_NAME       "Novelist-Band-01"
#define NOVELIST_FIRMWARE_VERSION  "1.2.0"

// Custom 128-bit Service & Characteristic UUIDs
#define NOVELIST_SERVICE_UUID      "6e400001-b5a3-f393-e0a9-e50e24dcca9e"
#define CHAR_DEVICE_INFO_UUID      "6e400002-b5a3-f393-e0a9-e50e24dcca9e" // READ: JSON {id, fw}
#define CHAR_EVENT_NOTIFY_UUID     "6e400003-b5a3-f393-e0a9-e50e24dcca9e" // NOTIFY: JSON {evt, ...}
#define CHAR_COMMAND_WRITE_UUID    "6e400004-b5a3-f393-e0a9-e50e24dcca9e" // WRITE: JSON {cmd}
#define CHAR_BATTERY_UUID          "6e400005-b5a3-f393-e0a9-e50e24dcca9e" // READ/NOTIFY: JSON {pct, chg}
#define CHAR_STATUS_UUID           "6e400006-b5a3-f393-e0a9-e50e24dcca9e" // READ/NOTIFY: JSON {conn, mon}

// Outbound Event Codes (ESP32 -> Mobile App)
#define EVT_RECORD_TOGGLE          "RECORD_TOGGLE"
#define EVT_SOS_HOLD_3S            "SOS_HOLD_3S"
#define EVT_FALL_POSSIBLE          "FALL_POSSIBLE"
#define EVT_BATTERY_LOW            "BATTERY_LOW"
#define EVT_HEARTBEAT              "HEARTBEAT"

// Inbound Command Codes (Mobile App -> ESP32)
#define CMD_HAPTIC_SHORT           "HAPTIC_SHORT"
#define CMD_HAPTIC_SOS             "HAPTIC_SOS"
#define CMD_HAPTIC_CANCEL          "HAPTIC_CANCEL"
#define CMD_LED_RECORD_ON          "LED_RECORD_ON"
#define CMD_LED_RECORD_OFF         "LED_RECORD_OFF"

// Hardware Timing & Prototype Fall-Detection Thresholds
#define BUTTON_DEBOUNCE_MS         60
#define SOS_LONG_PRESS_MS          3000
#define FALL_IMPACT_THRESHOLD_G    2.80f
#define FALL_TILT_THRESHOLD_DEG    55.0f
#define BATTERY_REPORT_INTERVAL_MS 30000
#define BATTERY_LOW_THRESHOLD_PCT  20

#endif // NOVELIST_BLE_PROTOCOL_H
