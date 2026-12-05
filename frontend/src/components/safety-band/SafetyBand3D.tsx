import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows, Environment, Html, OrbitControls, RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import {
  HARDWARE_COMPONENTS,
  type CameraPreset,
  type ConnectionStatus,
  type FallState,
  type HardwareComponentId,
  type RecordingState,
  type SosDeliveryState,
} from './types';

export interface SafetyBand3DProps {
  exploded: boolean;
  showHotspots: boolean;
  showWrist: boolean;
  cameraPreset: CameraPreset;
  selectedComponent: HardwareComponentId | null;
  onSelectComponent: (id: HardwareComponentId | null) => void;
  connectionStatus: ConnectionStatus;
  recordingState: RecordingState;
  sosState: SosDeliveryState;
  fallState: FallState;
  batteryPercent: number;
  isCharging: boolean;
  vibrating: boolean;
  recordBtnPressed: boolean;
  sosBtnPressed: boolean;
  fallTiltPhase: 'normal' | 'impact' | 'fallen';
  onRecordButtonClick: () => void;
  onSosHoldStart: () => void;
  onSosHoldEnd: () => void;
}

const CAMERA_PRESETS: Record<CameraPreset, { pos: [number, number, number]; target: [number, number, number] }> = {
  default: { pos: [3.2, 2.5, 3.6], target: [0, 0.45, 0] },
  top: { pos: [0.05, 4.8, 0.8], target: [0, 0.5, 0] },
  side: { pos: [4.6, 0.8, 0.1], target: [0, 0.4, 0] },
  bottom: { pos: [0.2, -3.9, 2.2], target: [0, 0.1, 0] },
};

function CameraRig({ preset, controlsRef }: { preset: CameraPreset; controlsRef: React.RefObject<OrbitControlsImpl | null> }) {
  const { camera } = useThree();
  const desiredPos = useRef(new THREE.Vector3(...CAMERA_PRESETS.default.pos));
  const desiredTarget = useRef(new THREE.Vector3(...CAMERA_PRESETS.default.target));
  const animating = useRef(false);

  useEffect(() => {
    const p = CAMERA_PRESETS[preset];
    desiredPos.current.set(...p.pos);
    desiredTarget.current.set(...p.target);
    animating.current = true;
  }, [preset]);

  useFrame((_, delta) => {
    if (!animating.current) return;
    const step = Math.min(1, delta * 5.5);
    camera.position.lerp(desiredPos.current, step);
    if (controlsRef.current) {
      controlsRef.current.target.lerp(desiredTarget.current, step);
      controlsRef.current.update();
    }
    if (camera.position.distanceTo(desiredPos.current) < 0.03) {
      animating.current = false;
    }
  });

  return null;
}

function WristbandAssembly({
  exploded,
  showHotspots,
  showWrist,
  selectedComponent,
  onSelectComponent,
  connectionStatus,
  recordingState,
  sosState,
  fallState,
  batteryPercent,
  isCharging,
  vibrating,
  recordBtnPressed,
  sosBtnPressed,
  fallTiltPhase,
  onRecordButtonClick,
  onSosHoldStart,
  onSosHoldEnd,
}: Omit<SafetyBand3DProps, 'cameraPreset'>) {
  const rootGroupRef = useRef<THREE.Group>(null);
  const topShellRef = useRef<THREE.Group>(null);
  const bottomShellRef = useRef<THREE.Group>(null);
  const pcbGroupRef = useRef<THREE.Group>(null);
  const batteryRef = useRef<THREE.Group>(null);
  const motorRef = useRef<THREE.Group>(null);
  const accelRef = useRef<THREE.Group>(null);
  const gyroRef = useRef<THREE.Group>(null);
  const ledGroupRef = useRef<THREE.Group>(null);
  const ledMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const recordBtnRef = useRef<THREE.Group>(null);
  const sosBtnRef = useRef<THREE.Group>(null);

  const [hoveredBtn, setHoveredBtn] = useState<'record' | 'sos' | null>(null);

  // Build an elliptical silicone strap wrapping around a realistic human wrist cross-section
  const strapGeometry = useMemo(() => {
    const shape = new THREE.Shape();
    const rxOuter = 1.08;
    const ryOuter = 0.84;
    const rxInner = 0.92;
    const ryInner = 0.69;
    const segments = 64;

    for (let i = 0; i <= segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      const x = Math.cos(a) * rxOuter;
      const y = Math.sin(a) * ryOuter;
      if (i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }

    const hole = new THREE.Path();
    for (let i = 0; i <= segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      const x = Math.cos(a) * rxInner;
      const y = Math.sin(a) * ryInner;
      if (i === 0) hole.moveTo(x, y);
      else hole.lineTo(x, y);
    }
    shape.holes.push(hole);

    const geom = new THREE.ExtrudeGeometry(shape, {
      depth: 0.78,
      bevelEnabled: true,
      bevelThickness: 0.045,
      bevelSize: 0.035,
      bevelSegments: 5,
      curveSegments: 48,
    });
    geom.center();
    return geom;
  }, []);

  // Anatomical wrist cross-section (slightly oval, narrower toward hand, wider toward forearm)
  const wristGeometry = useMemo(() => {
    const geom = new THREE.CylinderGeometry(0.86, 0.96, 4.6, 48, 12);
    geom.rotateX(Math.PI / 2);
    geom.scale(1.04, 0.76, 1.0);
    return geom;
  }, []);

  // Determine LED color & pulse speed from live device state
  const ledConfig = useMemo(() => {
    if (connectionStatus === 'disconnected') {
      return { color: '#334155', emissive: '#000000', baseIntensity: 0, pulseHz: 0 };
    }
    if (sosState === 'countdown' || sosState === 'awaiting_confirmation' || sosState === 'sending' || sosState === 'simulated' || sosState === 'sent') {
      return { color: '#ff2e55', emissive: '#e11d48', baseIntensity: 3.4, pulseHz: 5.5 };
    }
    if (fallState === 'possible_fall' || fallState === 'alert_triggered') {
      return { color: '#f97316', emissive: '#ea580c', baseIntensity: 3.2, pulseHz: 4.2 };
    }
    if (recordingState === 'recording') {
      return { color: '#ef4444', emissive: '#dc2626', baseIntensity: 2.6, pulseHz: 1.8 };
    }
    if (isCharging) {
      return { color: '#22c55e', emissive: '#16a34a', baseIntensity: 2.0, pulseHz: 0.9 };
    }
    if (batteryPercent <= 20) {
      return { color: '#f59e0b', emissive: '#d97706', baseIntensity: 2.2, pulseHz: 1.2 };
    }
    return { color: '#2dd4bf', emissive: '#0f766e', baseIntensity: 1.5, pulseHz: 0.55 };
  }, [connectionStatus, sosState, fallState, recordingState, isCharging, batteryPercent]);

  useFrame((state, delta) => {
    const t = state.clock.getElapsedTime();
    const k = Math.min(1, delta * 6.5);

    // 1. Exploded view smooth positions
    const targetTopY = exploded ? 2.15 : 0.96;
    const targetBottomY = exploded ? 0.52 : 0.72;
    const targetPcbY = exploded ? 1.52 : 0.87;
    const targetBattY = exploded ? 0.95 : 0.76;
    const targetMotorPos: [number, number, number] = exploded ? [0.78, 1.22, -0.45] : [0.32, 0.82, -0.24];
    const targetAccelPos: [number, number, number] = exploded ? [-0.62, 1.86, 0.36] : [-0.24, 0.91, 0.2];
    const targetGyroPos: [number, number, number] = exploded ? [0.62, 1.86, 0.36] : [0.24, 0.91, 0.2];
    const targetLedY = exploded ? 2.34 : 1.07;

    if (topShellRef.current) topShellRef.current.position.y = THREE.MathUtils.lerp(topShellRef.current.position.y, targetTopY, k);
    if (bottomShellRef.current) bottomShellRef.current.position.y = THREE.MathUtils.lerp(bottomShellRef.current.position.y, targetBottomY, k);
    if (pcbGroupRef.current) pcbGroupRef.current.position.y = THREE.MathUtils.lerp(pcbGroupRef.current.position.y, targetPcbY, k);
    if (batteryRef.current) batteryRef.current.position.y = THREE.MathUtils.lerp(batteryRef.current.position.y, targetBattY, k);
    if (motorRef.current) {
      motorRef.current.position.x = THREE.MathUtils.lerp(motorRef.current.position.x, targetMotorPos[0], k);
      motorRef.current.position.y = THREE.MathUtils.lerp(motorRef.current.position.y, targetMotorPos[1], k);
      motorRef.current.position.z = THREE.MathUtils.lerp(motorRef.current.position.z, targetMotorPos[2], k);
    }
    if (accelRef.current) {
      accelRef.current.position.x = THREE.MathUtils.lerp(accelRef.current.position.x, targetAccelPos[0], k);
      accelRef.current.position.y = THREE.MathUtils.lerp(accelRef.current.position.y, targetAccelPos[1], k);
      accelRef.current.position.z = THREE.MathUtils.lerp(accelRef.current.position.z, targetAccelPos[2], k);
    }
    if (gyroRef.current) {
      gyroRef.current.position.x = THREE.MathUtils.lerp(gyroRef.current.position.x, targetGyroPos[0], k);
      gyroRef.current.position.y = THREE.MathUtils.lerp(gyroRef.current.position.y, targetGyroPos[1], k);
      gyroRef.current.position.z = THREE.MathUtils.lerp(gyroRef.current.position.z, targetGyroPos[2], k);
    }
    if (ledGroupRef.current) ledGroupRef.current.position.y = THREE.MathUtils.lerp(ledGroupRef.current.position.y, targetLedY, k);

    // 2. Button press inward animation + exploded offset
    const recBaseX = exploded ? -1.25 : -0.78;
    const recBaseY = exploded ? 1.62 : 0.92;
    const recTargetX = recBaseX + (recordBtnPressed ? 0.055 : 0);
    if (recordBtnRef.current) {
      recordBtnRef.current.position.x = THREE.MathUtils.lerp(recordBtnRef.current.position.x, recTargetX, Math.min(1, delta * 18));
      recordBtnRef.current.position.y = THREE.MathUtils.lerp(recordBtnRef.current.position.y, recBaseY, k);
    }

    const sosBaseX = exploded ? 1.25 : 0.78;
    const sosBaseY = exploded ? 1.62 : 0.92;
    const sosTargetX = sosBaseX - (sosBtnPressed ? 0.055 : 0);
    if (sosBtnRef.current) {
      sosBtnRef.current.position.x = THREE.MathUtils.lerp(sosBtnRef.current.position.x, sosTargetX, Math.min(1, delta * 18));
      sosBtnRef.current.position.y = THREE.MathUtils.lerp(sosBtnRef.current.position.y, sosBaseY, k);
    }

    // 3. LED emissive pulsing
    if (ledMatRef.current) {
      if (ledConfig.baseIntensity === 0) {
        ledMatRef.current.emissiveIntensity = 0;
      } else {
        const wave = 0.55 + 0.45 * Math.sin(t * Math.PI * 2 * ledConfig.pulseHz);
        ledMatRef.current.emissiveIntensity = ledConfig.baseIntensity * wave;
      }
    }

    // 4. Haptic vibration + fall orientation animation on root group
    if (rootGroupRef.current) {
      const targetRotZ = fallTiltPhase === 'fallen' ? -0.95 : fallTiltPhase === 'impact' ? -0.45 : 0;
      const targetRotX = fallTiltPhase === 'fallen' ? 0.35 : fallTiltPhase === 'impact' ? 0.22 : 0;
      const targetY = fallTiltPhase === 'impact' ? -0.22 : fallTiltPhase === 'fallen' ? -0.14 : 0;

      rootGroupRef.current.rotation.z = THREE.MathUtils.lerp(rootGroupRef.current.rotation.z, targetRotZ, Math.min(1, delta * 8));
      rootGroupRef.current.rotation.x = THREE.MathUtils.lerp(rootGroupRef.current.rotation.x, targetRotX, Math.min(1, delta * 8));

      const vibX = vibrating ? Math.sin(t * 75) * 0.022 : 0;
      const vibY = vibrating ? Math.cos(t * 82) * 0.015 : 0;
      rootGroupRef.current.position.x = vibX;
      rootGroupRef.current.position.y = THREE.MathUtils.lerp(rootGroupRef.current.position.y, targetY, Math.min(1, delta * 8)) + vibY;
    }
  });

  const isSelected = (id: HardwareComponentId) => selectedComponent === id;

  return (
    <group ref={rootGroupRef}>
      {/* Anatomical 3D Human Wrist / Forearm */}
      {showWrist && (
        <group visible={!exploded}>
          <mesh geometry={wristGeometry} castShadow receiveShadow>
            <meshStandardMaterial color="#d6b49c" roughness={0.72} metalness={0.02} />
          </mesh>
          {/* Subtle cuff end-caps so forearm looks clean and studio-finished */}
          <mesh position={[0, 0, -2.3]} rotation={[Math.PI / 2, 0, 0]} scale={[1.04, 1, 0.76]}>
            <cylinderGeometry args={[0.85, 0.85, 0.08, 40]} />
            <meshStandardMaterial color="#c49f86" roughness={0.8} />
          </mesh>
          <mesh position={[0, 0, 2.3]} rotation={[Math.PI / 2, 0, 0]} scale={[1.04, 1, 0.76]}>
            <cylinderGeometry args={[0.95, 0.95, 0.08, 40]} />
            <meshStandardMaterial color="#c49f86" roughness={0.8} />
          </mesh>
        </group>
      )}

      {/* Adjustable Dark Charcoal Silicone Strap */}
      <mesh geometry={strapGeometry} castShadow receiveShadow>
        <meshStandardMaterial
          color="#1e2229"
          roughness={0.82}
          metalness={0.06}
          transparent={exploded}
          opacity={exploded ? 0.32 : 1}
        />
      </mesh>

      {/* Subtle Low-Profile Matte Buckle Clasp Underneath */}
      <group position={[0, -0.82, 0]}>
        <RoundedBox args={[0.56, 0.09, 0.88]} radius={0.03} smoothness={4} castShadow>
          <meshStandardMaterial color="#2c333f" metalness={0.65} roughness={0.32} />
        </RoundedBox>
        <RoundedBox args={[0.14, 0.11, 0.16]} radius={0.02} position={[0, -0.02, 0]}>
          <meshStandardMaterial color="#64748b" metalness={0.85} roughness={0.2} />
        </RoundedBox>
      </group>

      {/* Lower Ergonomic Casing Shell (with optical sensor / charging pogo-pin pads) */}
      <group ref={bottomShellRef} position={[0, 0.72, 0]}>
        <RoundedBox args={[1.52, 0.14, 0.98]} radius={0.06} smoothness={6} castShadow receiveShadow>
          <meshStandardMaterial color="#20252e" metalness={0.35} roughness={0.42} />
        </RoundedBox>
        {/* Two gold magnetic charging pogo pins */}
        <mesh position={[-0.2, -0.075, 0]} rotation={[0, 0, 0]}>
          <cylinderGeometry args={[0.045, 0.045, 0.02, 20]} />
          <meshStandardMaterial color="#eab308" metalness={0.9} roughness={0.2} />
        </mesh>
        <mesh position={[0.2, -0.075, 0]}>
          <cylinderGeometry args={[0.045, 0.045, 0.02, 20]} />
          <meshStandardMaterial color="#eab308" metalness={0.9} roughness={0.2} />
        </mesh>
      </group>

      {/* Rechargeable LiPo Battery (inside lower cavity) */}
      <group
        ref={batteryRef}
        position={[0, 0.76, 0]}
        onClick={(e) => {
          e.stopPropagation();
          onSelectComponent('battery');
        }}
      >
        <RoundedBox args={[1.08, 0.09, 0.62]} radius={0.02} smoothness={3} castShadow>
          <meshStandardMaterial
            color={isSelected('battery') ? '#38bdf8' : isCharging ? '#15803d' : batteryPercent <= 20 ? '#b45309' : '#475569'}
            metalness={0.65}
            roughness={0.28}
          />
        </RoundedBox>
        {/* Battery protection PCB strip */}
        <mesh position={[0.56, 0, 0]}>
          <boxGeometry args={[0.08, 0.06, 0.44]} />
          <meshStandardMaterial color="#ca8a04" metalness={0.7} roughness={0.3} />
        </mesh>
      </group>

      {/* Main ESP32 PCB Assembly */}
      <group
        ref={pcbGroupRef}
        position={[0, 0.87, 0]}
        onClick={(e) => {
          e.stopPropagation();
          onSelectComponent('esp32');
        }}
      >
        {/* Matte dark teal/emerald multi-layer PCB */}
        <RoundedBox args={[1.28, 0.045, 0.76]} radius={0.015} smoothness={2} castShadow>
          <meshStandardMaterial color={isSelected('esp32') ? '#0ea5e9' : '#0f3d3e'} roughness={0.5} metalness={0.2} />
        </RoundedBox>
        {/* ESP32 QFN Shielded SoC */}
        <RoundedBox args={[0.36, 0.065, 0.36]} radius={0.01} position={[0, 0.045, -0.05]} castShadow>
          <meshStandardMaterial
            color={isSelected('esp32') ? '#38bdf8' : '#94a3b8'}
            metalness={0.85}
            roughness={0.22}
          />
        </RoundedBox>
        {/* BLE Ceramic/Meander Antenna Trace */}
        <mesh position={[-0.48, 0.035, -0.2]}>
          <boxGeometry args={[0.2, 0.02, 0.16]} />
          <meshStandardMaterial color="#f59e0b" metalness={0.85} roughness={0.2} />
        </mesh>
      </group>

      {/* LSM6DS3 Accelerometer Sub-Module */}
      <group
        ref={accelRef}
        position={[-0.24, 0.91, 0.2]}
        onClick={(e) => {
          e.stopPropagation();
          onSelectComponent('accelerometer');
        }}
      >
        <RoundedBox args={[0.18, 0.055, 0.18]} radius={0.01} castShadow>
          <meshStandardMaterial
            color={isSelected('accelerometer') ? '#38bdf8' : fallState === 'possible_fall' ? '#f97316' : '#1e293b'}
            metalness={0.45}
            roughness={0.35}
          />
        </RoundedBox>
        <mesh position={[0, 0.032, 0]}>
          <boxGeometry args={[0.09, 0.01, 0.09]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.8} roughness={0.2} />
        </mesh>
      </group>

      {/* LSM6DS3 Gyroscope Sub-Module */}
      <group
        ref={gyroRef}
        position={[0.24, 0.91, 0.2]}
        onClick={(e) => {
          e.stopPropagation();
          onSelectComponent('gyroscope');
        }}
      >
        <RoundedBox args={[0.18, 0.055, 0.18]} radius={0.01} castShadow>
          <meshStandardMaterial
            color={isSelected('gyroscope') ? '#38bdf8' : fallState === 'possible_fall' ? '#f97316' : '#1e293b'}
            metalness={0.45}
            roughness={0.35}
          />
        </RoundedBox>
        <mesh position={[0, 0.032, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.045, 0.012, 12, 24]} />
          <meshStandardMaterial color="#38bdf8" metalness={0.7} roughness={0.2} />
        </mesh>
      </group>

      {/* Coin Vibration Motor (LRA) */}
      <group
        ref={motorRef}
        position={[0.32, 0.82, -0.24]}
        onClick={(e) => {
          e.stopPropagation();
          onSelectComponent('vibration_motor');
        }}
      >
        <mesh castShadow>
          <cylinderGeometry args={[0.15, 0.15, 0.06, 28]} />
          <meshStandardMaterial
            color={isSelected('vibration_motor') ? '#38bdf8' : vibrating ? '#fb7185' : '#cbd5e1'}
            metalness={0.88}
            roughness={0.2}
          />
        </mesh>
        <mesh position={[0, 0.032, 0]}>
          <cylinderGeometry args={[0.07, 0.07, 0.015, 20]} />
          <meshStandardMaterial color="#b45309" metalness={0.8} roughness={0.25} />
        </mesh>
      </group>

      {/* Upper Manufactured Anodized Aluminum / Matte Charcoal Top Shell */}
      <group ref={topShellRef} position={[0, 0.96, 0]}>
        <RoundedBox args={[1.56, 0.18, 1.02]} radius={0.08} smoothness={6} castShadow receiveShadow>
          <meshStandardMaterial color="#181c23" metalness={0.45} roughness={0.32} />
        </RoundedBox>
        {/* Smoked flush glass minimalist faceplate (no screen!) */}
        <RoundedBox args={[1.28, 0.03, 0.78]} radius={0.015} smoothness={4} position={[0, 0.082, 0]}>
          <meshPhysicalMaterial
            color="#0b0f17"
            metalness={0.15}
            roughness={0.08}
            clearcoat={1}
            clearcoatRoughness={0.08}
          />
        </RoundedBox>
        {/* Subtle brushed titanium bezel trim */}
        <RoundedBox args={[1.34, 0.02, 0.84]} radius={0.01} position={[0, 0.074, 0]}>
          <meshStandardMaterial color="#334155" metalness={0.8} roughness={0.25} />
        </RoundedBox>
      </group>

      {/* Compact Flush Status LED Indicator */}
      <group
        ref={ledGroupRef}
        position={[0, 1.07, -0.34]}
        onClick={(e) => {
          e.stopPropagation();
          onSelectComponent('led');
        }}
      >
        <RoundedBox args={[0.24, 0.025, 0.055]} radius={0.012} smoothness={4}>
          <meshStandardMaterial
            ref={ledMatRef}
            color={ledConfig.color}
            emissive={ledConfig.emissive}
            emissiveIntensity={ledConfig.baseIntensity}
            roughness={0.18}
            toneMapped={false}
          />
        </RoundedBox>
      </group>

      {/* Physical Tactile Button 1: RECORD (Left / Upper Side) */}
      <group
        ref={recordBtnRef}
        position={[-0.78, 0.92, -0.18]}
        onClick={(e) => {
          e.stopPropagation();
          onSelectComponent('record_button');
          onRecordButtonClick();
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHoveredBtn('record');
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          setHoveredBtn(null);
          document.body.style.cursor = 'auto';
        }}
      >
        <RoundedBox args={[0.14, 0.085, 0.32]} radius={0.028} smoothness={4} castShadow>
          <meshStandardMaterial
            color={
              recordingState === 'recording'
                ? '#ef4444'
                : hoveredBtn === 'record' || isSelected('record_button')
                ? '#3b82f6'
                : '#334155'
            }
            emissive={recordingState === 'recording' ? '#dc2626' : hoveredBtn === 'record' ? '#1d4ed8' : '#000000'}
            emissiveIntensity={recordingState === 'recording' ? 0.9 : hoveredBtn === 'record' ? 0.6 : 0}
            metalness={0.75}
            roughness={0.22}
          />
        </RoundedBox>
      </group>

      {/* Physical Tactile Button 2: SOS (Right / Lower Side — Press & Hold 3s) */}
      <group
        ref={sosBtnRef}
        position={[0.78, 0.92, 0.18]}
        onPointerDown={(e) => {
          e.stopPropagation();
          onSelectComponent('sos_button');
          onSosHoldStart();
        }}
        onPointerUp={(e) => {
          e.stopPropagation();
          onSosHoldEnd();
        }}
        onPointerLeave={() => {
          setHoveredBtn(null);
          document.body.style.cursor = 'auto';
          onSosHoldEnd();
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHoveredBtn('sos');
          document.body.style.cursor = 'pointer';
        }}
      >
        <RoundedBox args={[0.14, 0.085, 0.34]} radius={0.028} smoothness={4} castShadow>
          <meshStandardMaterial
            color={
              sosBtnPressed || sosState === 'countdown' || sosState === 'awaiting_confirmation'
                ? '#e11d48'
                : hoveredBtn === 'sos' || isSelected('sos_button')
                ? '#f43f5e'
                : '#3f2e36'
            }
            emissive={sosBtnPressed || sosState === 'countdown' ? '#be123c' : hoveredBtn === 'sos' ? '#9f1239' : '#000000'}
            emissiveIntensity={sosBtnPressed || sosState === 'countdown' ? 1.1 : hoveredBtn === 'sos' ? 0.55 : 0}
            metalness={0.72}
            roughness={0.25}
          />
        </RoundedBox>
      </group>

      {/* Interactive Hardware Hotspots */}
      {showHotspots &&
        HARDWARE_COMPONENTS.map((comp) => {
          // Only show internal components when exploded; show external controls/LED always
          const isExternal = comp.id === 'record_button' || comp.id === 'sos_button' || comp.id === 'led';
          if (!exploded && !isExternal) return null;
          const pos = exploded ? comp.explodedPosition : comp.position;
          const active = selectedComponent === comp.id;
          return (
            <Html key={comp.id} position={pos} center distanceFactor={6.5} zIndexRange={[20, 0]}>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectComponent(active ? null : comp.id);
                }}
                className={`px-2 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap border shadow-sm transition cursor-pointer ${
                  active
                    ? 'bg-[#1d4ed8] text-white border-[#93c5fd] scale-105'
                    : 'bg-[#0f172a]/85 text-[#f8fafc] border-[#475569] hover:bg-[#1e293b]'
                }`}
              >
                {comp.name}
              </button>
            </Html>
          );
        })}
    </group>
  );
}

export const SafetyBand3D: React.FC<SafetyBand3DProps> = (props) => {
  const controlsRef = useRef<OrbitControlsImpl | null>(null);

  return (
    <div className="relative w-full h-[380px] sm:h-[440px] lg:h-[480px] rounded-2xl overflow-hidden bg-gradient-to-b from-[#111827] via-[#161e2e] to-[#0f172a] border border-[#263248]">
      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{ position: CAMERA_PRESETS.default.pos, fov: 38, near: 0.1, far: 50 }}
        onPointerMissed={() => props.onSelectComponent(null)}
      >
        <color attach="background" args={['#111827']} />
        <ambientLight intensity={0.48} />
        <directionalLight
          position={[4.5, 6.5, 4.5]}
          intensity={1.55}
          castShadow
          shadow-mapSize-width={1024}
          shadow-mapSize-height={1024}
        />
        <pointLight position={[-4, 2, -3]} intensity={0.65} color="#93c5fd" />
        <pointLight position={[3, -2, 3]} intensity={0.35} color="#f8fafc" />
        <Environment preset="city" />

        <WristbandAssembly {...props} />

        <ContactShadows position={[0, -1.05, 0]} opacity={0.48} scale={8} blur={2.4} far={3.5} />

        <OrbitControls
          ref={controlsRef}
          enableDamping
          dampingFactor={0.07}
          minDistance={2.2}
          maxDistance={8.5}
          enablePan={false}
        />
        <CameraRig preset={props.cameraPreset} controlsRef={controlsRef} />
      </Canvas>

      {/* Subtle corner hint overlay */}
      <div className="pointer-events-none absolute bottom-3 left-3 flex flex-wrap items-center gap-2 text-[11px] text-[#cbd5e1]">
        <span className="px-2.5 py-1 rounded-full bg-[#0f172a]/80 border border-[#334155]">
          Drag to rotate 360° • Scroll to zoom
        </span>
        <span className="px-2.5 py-1 rounded-full bg-[#0f172a]/80 border border-[#334155]">
          Click left button (Record) • Hold right button 3s (SOS)
        </span>
      </div>
    </div>
  );
};
