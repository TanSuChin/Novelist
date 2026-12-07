export type BandMode = 'simulation' | 'real';
export type ConnectionStatus = 'connected' | 'disconnected' | 'reconnecting';
export type RecordingState = 'idle' | 'recording' | 'saved' | 'failed';
export type SosDeliveryState =
  | 'inactive'
  | 'countdown'
  | 'pending'
  | 'awaiting_confirmation'
  | 'sending'
  | 'sent'
  | 'simulated'
  | 'failed'
  | 'cancelled';
export type FallState = 'monitoring' | 'possible_fall' | 'cancelled' | 'alert_triggered';
export type CameraPreset = 'default' | 'top' | 'side' | 'bottom';

export type HardwareComponentId =
  | 'esp32'
  | 'record_button'
  | 'sos_button'
  | 'accelerometer'
  | 'gyroscope'
  | 'vibration_motor'
  | 'led'
  | 'battery';

export interface HardwareComponentSpec {
  id: HardwareComponentId;
  name: string;
  partNumber: string;
  function: string;
  details: string;
  position: [number, number, number];
  explodedPosition: [number, number, number];
}

export interface IoTDevice {
  device_id: number;
  user_id: number;
  device_identifier: string;
  device_name: string;
  firmware_version: string;
  mode: BandMode;
  monitoring_enabled: boolean;
  fall_detection_enabled: boolean;
  fall_countdown_seconds: number;
  real_alerts_consented: boolean;
  paired_at: string;
  connection_status: ConnectionStatus;
  ble_rssi: number;
  battery_percent: number;
  is_charging: boolean;
  recording_state: RecordingState;
  sos_state: string;
  fall_state: FallState;
  last_sync_at: string;
}

export interface IoTEvent {
  event_id: number;
  device_id: number;
  user_id: number;
  event_type: string;
  source_mode: BandMode;
  status: string;
  delivery_status: string;
  summary: string;
  payload: Record<string, any>;
  incident_id?: number | null;
  recording_id?: number | null;
  created_at: string;
  updated_at: string;
}

export interface TelemetryReading {
  accelX: number;
  accelY: number;
  accelZ: number;
  accelMagG: number;
  gyroX: number;
  gyroY: number;
  gyroZ: number;
  pitchDeg: number;
  rollDeg: number;
}

export interface RemoteRecordingSession {
  session_id: string;
  user_id: number;
  device_id: number;
  command_id: string;
  source: string;
  status:
    | 'requested'
    | 'recording'
    | 'stopping'
    | 'uploading'
    | 'transcribing'
    | 'completed'
    | 'failed'
    | 'rejected';
  error_message: string;
  recording_id?: number | null;
  transcript: string;
  ai_analysis?: any;
  duration_seconds: number;
  started_at?: string | null;
  stopped_at?: string | null;
  updated_at?: string | null;
}

export interface PhonePairingStatus {
  paired: boolean;
  pairing_status?: 'unpaired' | 'pending' | 'paired' | 'revoked' | 'expired';
  device_id?: number | null;
  user_id?: number | null;
  phone_connected: boolean;
  remote_recording_enabled: boolean;
  mic_permission_status: 'granted' | 'denied' | 'permanently_denied' | 'unknown';
  phone_name?: string | null;
  last_connected_at?: string | null;
  pending_code?: string | null;
  pending_expires_at?: string | null;
  active_session?: RemoteRecordingSession | null;
  latest_session?: RemoteRecordingSession | null;
}

export const HARDWARE_COMPONENTS: HardwareComponentSpec[] = [
  {
    id: 'esp32',
    name: 'ESP32 Controller',
    partNumber: 'ESP32-C3 / S3 BLE 5.0 SoC',
    function: 'Main controller and Bluetooth Low Energy communication',
    details:
      'Runs the Novelist Safety Band firmware, reads IMU interrupts over I2C, debounces physical buttons, and notifies the paired Novelist mobile app over encrypted BLE.',
    position: [0, 0.88, 0],
    explodedPosition: [0, 1.55, 0],
  },
  {
    id: 'record_button',
    name: 'Record Button',
    partNumber: 'IP67 Tactile Dome Switch (Upper Side)',
    function: 'Controls phone audio recording',
    details:
      'Single short press sends a BLE RECORD_TOGGLE event to start or stop authorized microphone recording on the paired phone.',
    position: [-0.88, 0.92, -0.18],
    explodedPosition: [-1.45, 1.65, -0.25],
  },
  {
    id: 'sos_button',
    name: 'SOS Button',
    partNumber: 'Recessed Tactile Switch (Lower Side)',
    function: 'Activates emergency alerts',
    details:
      'Recessed ridge prevents accidental presses. Holding for 3 seconds triggers haptic feedback and starts the cancellable emergency SOS countdown.',
    position: [0.88, 0.92, 0.18],
    explodedPosition: [1.45, 1.65, 0.25],
  },
  {
    id: 'accelerometer',
    name: 'Accelerometer',
    partNumber: 'LSM6DS3 3-Axis Accelerometer (±16g)',
    function: 'Measures acceleration and impact',
    details:
      'Continuously samples wrist acceleration to detect sudden impact spikes (>2.8g) as part of the prototype fall-detection heuristic.',
    position: [-0.28, 0.91, 0.26],
    explodedPosition: [-0.72, 1.95, 0.45],
  },
  {
    id: 'gyroscope',
    name: 'Gyroscope',
    partNumber: 'LSM6DS3 3-Axis Gyroscope (±2000 dps)',
    function: 'Detects orientation and rotation',
    details:
      'Tracks angular velocity and wrist pitch/roll changes following an impact to distinguish a possible fall from normal hand gestures.',
    position: [0.28, 0.91, 0.26],
    explodedPosition: [0.72, 1.95, 0.45],
  },
  {
    id: 'vibration_motor',
    name: 'Vibration Motor',
    partNumber: '8mm Coin LRA Haptic Actuator',
    function: 'Provides haptic feedback',
    details:
      'Delivers discreet silent vibrations to confirm recording start/stop, SOS activation, fall countdown alerts, or low battery without making noise.',
    position: [0.36, 0.82, -0.28],
    explodedPosition: [0.85, 1.18, -0.55],
  },
  {
    id: 'led',
    name: 'Status LED',
    partNumber: 'Micro RGB SMD + Smoked Diffuser',
    function: 'Shows device status',
    details:
      'Compact flush status indicator: calm teal (connected), red-amber (recording), rapid crimson (SOS), amber-red (possible fall), slow amber (low battery), green (charging).',
    position: [0, 1.07, -0.34],
    explodedPosition: [0, 2.38, -0.45],
  },
  {
    id: 'battery',
    name: 'Rechargeable Battery',
    partNumber: '3.7V 180mAh LiPo Cell + Protection IC',
    function: 'Powers the wristband',
    details:
      'Ultra-thin lithium-polymer pouch cell seated in the lower chassis cavity, providing multi-day BLE standby with magnetic pogo-pin charging.',
    position: [0, 0.72, 0],
    explodedPosition: [0, 0.85, 0],
  },
];
