/*
 * Novelist Safety Band — ESP32 BLE Firmware Prototype (v1.2.0)
 *
 * Target Hardware:
 *   - ESP32-C3 / ESP32-S3 (BLE 5.0)
 *   - LSM6DS3 6-Axis IMU (I2C: SDA=GPIO8, SCL=GPIO9, Addr=0x6A)
 *   - Record Tactile Button (GPIO4, active LOW with internal pull-up)
 *   - SOS Tactile Button    (GPIO5, active LOW with internal pull-up, 3s hold)
 *   - Coin LRA/ERM Motor    (GPIO6 via MOSFET driver)
 *   - Status LED (R/G/B)    (GPIO7 / GPIO10 / GPIO2)
 *   - LiPo Battery Divider  (GPIO1 ADC)
 *
 * Safety Note:
 *   - Never records audio on the wristband itself; sends BLE events to the
 *     authenticated Novelist mobile app.
 *   - Fall detection is a prototype heuristic and always requires phone-side
 *     confirmation countdown before escalating.
 */

#include <Arduino.h>
#include <Wire.h>
#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLEUtils.h>
#include <BLE2902.h>
#include <math.h>
#include "ble_protocol.h"

// Pin Assignments (ESP32-C3 SuperMini / DevKit compatible)
static const int PIN_BTN_RECORD = 4;
static const int PIN_BTN_SOS    = 5;
static const int PIN_MOTOR      = 6;
static const int PIN_LED_R      = 7;
static const int PIN_LED_G      = 10;
static const int PIN_LED_B      = 2;
static const int PIN_BATT_ADC   = 1;
static const int PIN_I2C_SDA    = 8;
static const int PIN_I2C_SCL    = 9;

// LSM6DS3 I2C Registers
static const uint8_t LSM6DS3_ADDR      = 0x6A;
static const uint8_t REG_CTRL1_XL      = 0x10;
static const uint8_t REG_CTRL2_G       = 0x11;
static const uint8_t REG_OUTX_L_XL     = 0x28;

// BLE Handles
BLEServer*         pServer      = nullptr;
BLECharacteristic* pInfoChar    = nullptr;
BLECharacteristic* pEventChar   = nullptr;
BLECharacteristic* pCmdChar     = nullptr;
BLECharacteristic* pBatteryChar = nullptr;
BLECharacteristic* pStatusChar  = nullptr;

volatile bool deviceConnected = false;
bool recordingLedOn           = false;

// Button State
bool lastRecordReading        = HIGH;
unsigned long lastRecDebounce = 0;
bool sosPressing              = false;
bool sosTriggeredThisHold     = false;
unsigned long sosPressStart   = 0;

// Fall Detection State
bool impactDetected           = false;
unsigned long impactTimeMs    = 0;
float peakImpactG             = 0.0f;

// Battery Reporting
unsigned long lastBattReport  = 0;
int lastBatteryPct            = 90;

void setLed(bool r, bool g, bool b) {
  digitalWrite(PIN_LED_R, r ? HIGH : LOW);
  digitalWrite(PIN_LED_G, g ? HIGH : LOW);
  digitalWrite(PIN_LED_B, b ? HIGH : LOW);
}

void pulseMotor(int durationMs, int pulses = 1) {
  for (int i = 0; i < pulses; i++) {
    digitalWrite(PIN_MOTOR, HIGH);
    delay(durationMs);
    digitalWrite(PIN_MOTOR, LOW);
    if (i + 1 < pulses) delay(120);
  }
}

void notifyEvent(const char* eventCode, const char* extraJson = "") {
  if (!deviceConnected || !pEventChar) return;
  char buf[220];
  if (strlen(extraJson) > 0) {
    snprintf(buf, sizeof(buf), "{\"evt\":\"%s\",%s,\"ts\":%lu}", eventCode, extraJson, millis());
  } else {
    snprintf(buf, sizeof(buf), "{\"evt\":\"%s\",\"ts\":%lu}", eventCode, millis());
  }
  pEventChar->setValue((uint8_t*)buf, strlen(buf));
  pEventChar->notify();
  Serial.print("[BLE NOTIFY] ");
  Serial.println(buf);
}

class BandServerCallbacks : public BLEServerCallbacks {
  void onConnect(BLEServer* server) override {
    deviceConnected = true;
    setLed(false, true, true); // Calm teal
    pulseMotor(120, 1);
    Serial.println("[BLE] Mobile app connected.");
  }

  void onDisconnect(BLEServer* server) override {
    deviceConnected = false;
    recordingLedOn = false;
    setLed(false, false, false);
    Serial.println("[BLE] Disconnected — restarting advertising.");
    BLEDevice::startAdvertising();
  }
};

class BandCommandCallbacks : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic* pCharacteristic) override {
    String val = pCharacteristic->getValue();
    Serial.print("[BLE CMD] ");
    Serial.println(val);

    if (val.indexOf(CMD_HAPTIC_SHORT) >= 0) {
      pulseMotor(140, 1);
    } else if (val.indexOf(CMD_HAPTIC_SOS) >= 0) {
      setLed(true, false, false);
      pulseMotor(350, 3);
    } else if (val.indexOf(CMD_HAPTIC_CANCEL) >= 0) {
      setLed(false, true, true);
      pulseMotor(100, 2);
    } else if (val.indexOf(CMD_LED_RECORD_ON) >= 0) {
      recordingLedOn = true;
      setLed(true, false, false);
    } else if (val.indexOf(CMD_LED_RECORD_OFF) >= 0) {
      recordingLedOn = false;
      setLed(false, true, true);
    }
  }
};

bool initLSM6DS3() {
  Wire.begin(PIN_I2C_SDA, PIN_I2C_SCL);
  // Configure accelerometer: 52 Hz, +/- 16g (0x34)
  Wire.beginTransmission(LSM6DS3_ADDR);
  Wire.write(REG_CTRL1_XL);
  Wire.write(0x34);
  if (Wire.endTransmission() != 0) {
    return false;
  }
  // Configure gyroscope: 52 Hz, 2000 dps (0x3C)
  Wire.beginTransmission(LSM6DS3_ADDR);
  Wire.write(REG_CTRL2_G);
  Wire.write(0x3C);
  Wire.endTransmission();
  return true;
}

bool readAccelG(float& ax, float& ay, float& az) {
  Wire.beginTransmission(LSM6DS3_ADDR);
  Wire.write(REG_OUTX_L_XL);
  if (Wire.endTransmission(false) != 0) return false;
  if (Wire.requestFrom((int)LSM6DS3_ADDR, 6) != 6) return false;

  int16_t rx = (int16_t)(Wire.read() | (Wire.read() << 8));
  int16_t ry = (int16_t)(Wire.read() | (Wire.read() << 8));
  int16_t rz = (int16_t)(Wire.read() | (Wire.read() << 8));

  // +/-16g sensitivity = 0.488 mg/LSB
  const float scale = 0.000488f;
  ax = rx * scale;
  ay = ry * scale;
  az = rz * scale;
  return true;
}

int readBatteryPercent() {
  int raw = analogRead(PIN_BATT_ADC);
  // Assuming 1:1 voltage divider on 12-bit ADC (3.3V ref)
  float volts = (raw / 4095.0f) * 3.3f * 2.0f;
  int pct = (int)round(((volts - 3.3f) / (4.2f - 3.3f)) * 100.0f);
  if (pct < 0) pct = 0;
  if (pct > 100) pct = 100;
  return pct;
}

void pollButtons() {
  unsigned long now = millis();

  // 1. Record button (short click)
  bool recReading = digitalRead(PIN_BTN_RECORD);
  if (recReading == LOW && lastRecordReading == HIGH && (now - lastRecDebounce) > BUTTON_DEBOUNCE_MS) {
    lastRecDebounce = now;
    pulseMotor(100, 1);
    notifyEvent(EVT_RECORD_TOGGLE);
  }
  lastRecordReading = recReading;

  // 2. SOS button (3-second hold)
  bool sosLow = (digitalRead(PIN_BTN_SOS) == LOW);
  if (sosLow) {
    if (!sosPressing) {
      sosPressing = true;
      sosTriggeredThisHold = false;
      sosPressStart = now;
    } else if (!sosTriggeredThisHold && (now - sosPressStart) >= SOS_LONG_PRESS_MS) {
      sosTriggeredThisHold = true;
      setLed(true, false, false);
      pulseMotor(300, 3);
      notifyEvent(EVT_SOS_HOLD_3S, "\"hold_ms\":3000");
    }
  } else {
    sosPressing = false;
    sosTriggeredThisHold = false;
  }
}

void pollFallHeuristic() {
  float ax = 0, ay = 0, az = 0;
  if (!readAccelG(ax, ay, az)) return;

  float mag = sqrtf(ax * ax + ay * ay + az * az);
  unsigned long now = millis();

  if (!impactDetected && mag >= FALL_IMPACT_THRESHOLD_G) {
    impactDetected = true;
    impactTimeMs = now;
    peakImpactG = mag;
  } else if (impactDetected && (now - impactTimeMs) >= 700) {
    // Evaluate post-impact orientation tilt
    float pitchDeg = fabsf(atan2f(ax, sqrtf(ay * ay + az * az)) * 180.0f / PI);
    if (pitchDeg >= FALL_TILT_THRESHOLD_DEG) {
      char extra[80];
      snprintf(extra, sizeof(extra), "\"peak_g\":%.2f,\"tilt_deg\":%.1f", peakImpactG, pitchDeg);
      setLed(true, true, false); // Amber
      pulseMotor(250, 2);
      notifyEvent(EVT_FALL_POSSIBLE, extra);
    }
    impactDetected = false;
    peakImpactG = 0.0f;
  }
}

void setup() {
  Serial.begin(115200);
  pinMode(PIN_BTN_RECORD, INPUT_PULLUP);
  pinMode(PIN_BTN_SOS, INPUT_PULLUP);
  pinMode(PIN_MOTOR, OUTPUT);
  pinMode(PIN_LED_R, OUTPUT);
  pinMode(PIN_LED_G, OUTPUT);
  pinMode(PIN_LED_B, OUTPUT);
  setLed(false, false, false);

  bool imuOk = initLSM6DS3();
  Serial.println(imuOk ? "[IMU] LSM6DS3 initialized." : "[IMU] LSM6DS3 not detected (check I2C wiring).");

  // Initialize BLE Server
  BLEDevice::init(NOVELIST_DEVICE_NAME);
  pServer = BLEDevice::createServer();
  pServer->setCallbacks(new BandServerCallbacks());

  BLEService* pService = pServer->createService(NOVELIST_SERVICE_UUID);

  pInfoChar = pService->createCharacteristic(CHAR_DEVICE_INFO_UUID, BLECharacteristic::PROPERTY_READ);
  pInfoChar->setValue("{\"id\":\"NVB-ESP32-01\",\"fw\":\"" NOVELIST_FIRMWARE_VERSION "\"}");

  pEventChar = pService->createCharacteristic(CHAR_EVENT_NOTIFY_UUID, BLECharacteristic::PROPERTY_NOTIFY);
  pEventChar->addDescriptor(new BLE2902());

  pCmdChar = pService->createCharacteristic(CHAR_COMMAND_WRITE_UUID, BLECharacteristic::PROPERTY_WRITE);
  pCmdChar->setCallbacks(new BandCommandCallbacks());

  pBatteryChar = pService->createCharacteristic(
    CHAR_BATTERY_UUID,
    BLECharacteristic::PROPERTY_READ | BLECharacteristic::PROPERTY_NOTIFY
  );
  pBatteryChar->addDescriptor(new BLE2902());
  pBatteryChar->setValue("{\"pct\":90,\"chg\":0}");

  pStatusChar = pService->createCharacteristic(
    CHAR_STATUS_UUID,
    BLECharacteristic::PROPERTY_READ | BLECharacteristic::PROPERTY_NOTIFY
  );
  pStatusChar->addDescriptor(new BLE2902());
  pStatusChar->setValue("{\"conn\":1,\"mon\":1}");

  pService->start();

  BLEAdvertising* pAdvertising = BLEDevice::getAdvertising();
  pAdvertising->addServiceUUID(NOVELIST_SERVICE_UUID);
  pAdvertising->setScanResponse(true);
  BLEDevice::startAdvertising();
  Serial.println("[BLE] Novelist Safety Band advertising started.");
}

void loop() {
  pollButtons();
  pollFallHeuristic();

  unsigned long now = millis();
  if (deviceConnected && (now - lastBattReport) >= BATTERY_REPORT_INTERVAL_MS) {
    lastBattReport = now;
    int pct = readBatteryPercent();
    char bbuf[48];
    snprintf(bbuf, sizeof(bbuf), "{\"pct\":%d,\"chg\":0}", pct);
    pBatteryChar->setValue((uint8_t*)bbuf, strlen(bbuf));
    pBatteryChar->notify();
    if (pct <= BATTERY_LOW_THRESHOLD_PCT && lastBatteryPct > BATTERY_LOW_THRESHOLD_PCT) {
      notifyEvent(EVT_BATTERY_LOW, bbuf + 1); // low battery alert
    }
    lastBatteryPct = pct;
  }

  delay(20);
}
