// Must match hardware/esp32_safety_band/ble_protocol.h
export const NOVELIST_SERVICE_UUID = '6e400001-b5a3-f393-e0a9-e50e24dcca9e';
export const CHAR_DEVICE_INFO_UUID = '6e400002-b5a3-f393-e0a9-e50e24dcca9e';
export const CHAR_EVENT_NOTIFY_UUID = '6e400003-b5a3-f393-e0a9-e50e24dcca9e';
export const CHAR_COMMAND_WRITE_UUID = '6e400004-b5a3-f393-e0a9-e50e24dcca9e';
export const CHAR_BATTERY_UUID = '6e400005-b5a3-f393-e0a9-e50e24dcca9e';

export type BandBleEventCode =
  | 'RECORD_TOGGLE'
  | 'SOS_HOLD_3S'
  | 'FALL_POSSIBLE'
  | 'BATTERY_LOW'
  | 'HEARTBEAT';

export interface BandBleEvent {
  evt: BandBleEventCode;
  ts?: number;
  peak_g?: number;
  tilt_deg?: number;
  pct?: number;
}

export interface ScannedBandDevice {
  id: string;
  name: string;
  rssi: number | null;
}

export interface SafetyBandBleCallbacks {
  onEvent: (event: BandBleEvent) => void;
  onBattery: (pct: number, charging: boolean) => void;
  onDisconnected: (reason: string) => void;
}

function decodeBase64Utf8(b64: string): string {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

function encodeBase64Utf8(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

/**
 * Clean abstraction over react-native-ble-plx.
 * Dynamically checks whether native BLE is linked (Expo Development Build).
 * In Expo Go, isNativeBleAvailable() returns false and never crashes.
 */
export class SafetyBandBleGateway {
  private manager: any = null;
  private connectedDevice: any = null;
  private subscriptions: Array<{ remove: () => void }> = [];

  constructor() {
    try {
      // Dynamic require so Expo Go does not crash when native BLE module is absent
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const blePlx = require('react-native-ble-plx');
      if (blePlx && blePlx.BleManager) {
        this.manager = new blePlx.BleManager();
      }
    } catch {
      this.manager = null;
    }
  }

  isNativeBleAvailable(): boolean {
    return this.manager !== null;
  }

  async scanForBands(onFound: (device: ScannedBandDevice) => void, timeoutMs = 8000): Promise<void> {
    if (!this.manager) {
      throw new Error('Native BLE requires an Expo Development Build (react-native-ble-plx is not in Expo Go).');
    }
    const seen = new Set<string>();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.manager.stopDeviceScan();
        resolve();
      }, timeoutMs);

      this.manager.startDeviceScan([NOVELIST_SERVICE_UUID], null, (error: any, device: any) => {
        if (error) {
          clearTimeout(timer);
          this.manager.stopDeviceScan();
          reject(new Error(error.message || 'BLE scan failed. Ensure Bluetooth & Location permissions are granted.'));
          return;
        }
        if (device && device.id && !seen.has(device.id)) {
          seen.add(device.id);
          onFound({
            id: device.id,
            name: device.name || 'Novelist-Band',
            rssi: device.rssi ?? null,
          });
        }
      });
    });
  }

  async connect(deviceId: string, callbacks: SafetyBandBleCallbacks): Promise<{ deviceIdentifier: string; firmware: string }> {
    if (!this.manager) {
      throw new Error('Native BLE unavailable in Expo Go.');
    }
    this.manager.stopDeviceScan();
    const device = await this.manager.connectToDevice(deviceId, { autoConnect: false });
    await device.discoverAllServicesAndCharacteristics();
    this.connectedDevice = device;

    const disconnectSub = this.manager.onDeviceDisconnected(deviceId, () => {
      this.cleanupSubscriptions();
      this.connectedDevice = null;
      callbacks.onDisconnected('Bluetooth link disconnected.');
    });
    this.subscriptions.push(disconnectSub);

    let deviceIdentifier = `NVB-${deviceId.slice(-6).toUpperCase()}`;
    let firmware = '1.2.0';
    try {
      const infoChar = await device.readCharacteristicForService(NOVELIST_SERVICE_UUID, CHAR_DEVICE_INFO_UUID);
      if (infoChar?.value) {
        const parsed = JSON.parse(decodeBase64Utf8(infoChar.value));
        if (parsed.id) deviceIdentifier = parsed.id;
        if (parsed.fw) firmware = parsed.fw;
      }
    } catch {
      // Fallback to derived ID
    }

    // Subscribe to button / SOS / fall notifications
    const evtSub = device.monitorCharacteristicForService(
      NOVELIST_SERVICE_UUID,
      CHAR_EVENT_NOTIFY_UUID,
      (error: any, char: any) => {
        if (error || !char?.value) return;
        try {
          const decoded = decodeBase64Utf8(char.value);
          const parsed = JSON.parse(decoded) as BandBleEvent;
          callbacks.onEvent(parsed);
        } catch {
          // Ignore malformed packet
        }
      }
    );
    this.subscriptions.push(evtSub);

    // Subscribe to battery updates
    const battSub = device.monitorCharacteristicForService(
      NOVELIST_SERVICE_UUID,
      CHAR_BATTERY_UUID,
      (error: any, char: any) => {
        if (error || !char?.value) return;
        try {
          const decoded = decodeBase64Utf8(char.value);
          const parsed = JSON.parse(decoded);
          if (typeof parsed.pct === 'number') {
            callbacks.onBattery(parsed.pct, Boolean(parsed.chg));
          }
        } catch {
          // Ignore malformed packet
        }
      }
    );
    this.subscriptions.push(battSub);

    return { deviceIdentifier, firmware };
  }

  async sendCommand(cmd: 'HAPTIC_SHORT' | 'HAPTIC_SOS' | 'HAPTIC_CANCEL' | 'LED_RECORD_ON' | 'LED_RECORD_OFF'): Promise<void> {
    if (!this.connectedDevice) return;
    try {
      const payload = encodeBase64Utf8(JSON.stringify({ cmd }));
      await this.connectedDevice.writeCharacteristicWithResponseForService(
        NOVELIST_SERVICE_UUID,
        CHAR_COMMAND_WRITE_UUID,
        payload
      );
    } catch {
      // Non-fatal haptic ACK error
    }
  }

  async disconnect(): Promise<void> {
    this.cleanupSubscriptions();
    if (this.connectedDevice) {
      try {
        await this.connectedDevice.cancelConnection();
      } catch {
        // Ignore
      }
      this.connectedDevice = null;
    }
  }

  private cleanupSubscriptions(): void {
    this.subscriptions.forEach((s) => {
      try {
        s.remove();
      } catch {
        // Ignore
      }
    });
    this.subscriptions = [];
  }
}
