import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { PLATFORM_TOP_Y } from '@/game/arena/arenaConfig.ts';
import type { TempleMaterialSuite } from './templeMaterials.ts';

export interface TempleArchitectureProps {
  readonly suite: TempleMaterialSuite;
  readonly receiveShadow: boolean;
  readonly bambooCount: number;
}

const _dummy = new THREE.Object3D();

/**
 * Pure geometry builder creating a traditional curved concave Japanese hipped
 * roof (mokoshi / irimoya silhouette) with gracefully swept upturned eaves.
 */
function createCurvedRoofGeometry(
  topWidth: number,
  botWidth: number,
  topDepth: number,
  botDepth: number,
  height: number,
  segments = 6,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const rings = segments + 1;
  const ringVerts = 5; // 4 sides closed back to vertex 0 for seamless UV wrapping

  for (let r = 0; r < rings; r += 1) {
    const t = r / segments; // 0 = top ridge, 1 = bottom flying eave
    const curveXZ = Math.pow(t, 0.76);
    const w = THREE.MathUtils.lerp(topWidth, botWidth, curveXZ) * 0.5;
    const d = THREE.MathUtils.lerp(topDepth, botDepth, curveXZ) * 0.5;
    // Concave traditional profile: steep near ridge, sweeps gently outward at eaves,
    // strictly grounded at y = -height * 0.5 at t = 1 so zero vertical gap forms above walls.
    const y = Math.pow(1 - t, 1.55) * height - height * 0.5;

    const corners: ReadonlyArray<readonly [number, number, number]> = [
      [-w, y, d],
      [w, y, d],
      [w, y, -d],
      [-w, y, -d],
      [-w, y, d],
    ];

    for (let c = 0; c < ringVerts; c += 1) {
      const corner = corners[c] ?? corners[0]!;
      // Subtle traditional upward flare exclusively on the outermost corner horns (t near 1).
      const cornerLift = Math.pow(t, 3.0) * height * 0.08;
      positions.push(corner[0], corner[1] + cornerLift, corner[2]);
      uvs.push(c * 1.15, t);
    }
  }

  for (let r = 0; r < segments; r += 1) {
    for (let c = 0; c < 4; c += 1) {
      const a = r * ringVerts + c;
      const b = a + 1;
      const d = (r + 1) * ringVerts + c;
      const e = d + 1;
      // Outward CCW winding so normals point up & outward toward the sunset key light.
      indices.push(a, d, b);
      indices.push(b, d, e);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

function HangingLantern({
  position,
  glowMap,
}: {
  position: readonly [number, number, number];
  glowMap: THREE.CanvasTexture;
}) {
  return (
    <group position={[position[0], position[1], position[2]]} name="hanging_chochin_lantern">
      <mesh position={[0, 0.3, 0]}>
        <cylinderGeometry args={[0.016, 0.016, 0.6, 6]} />
        <meshStandardMaterial color="#1a1210" roughness={0.7} />
      </mesh>
      <mesh scale={[1, 1.18, 1]}>
        <sphereGeometry args={[0.23, 12, 10]} />
        <meshStandardMaterial
          color="#ffd199"
          emissive="#ff7f24"
          emissiveIntensity={1.65}
          roughness={0.52}
        />
      </mesh>
      {/* Controlled additive glow halo mimicking subtle lantern bloom without post-processing */}
      <mesh position={[0, 0, 0.25]} renderOrder={4}>
        <planeGeometry args={[1.45, 1.45]} />
        <meshBasicMaterial
          map={glowMap}
          transparent
          opacity={0.48}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>
      <mesh position={[0, 0.25, 0]}>
        <cylinderGeometry args={[0.13, 0.13, 0.06, 10]} />
        <meshStandardMaterial color="#181210" roughness={0.65} />
      </mesh>
      <mesh position={[0, -0.25, 0]}>
        <cylinderGeometry args={[0.11, 0.11, 0.05, 10]} />
        <meshStandardMaterial color="#181210" roughness={0.65} />
      </mesh>
    </group>
  );
}

function ShimenawaRope() {
  // Sacred braided straw rope with 3 white paper shide zigzag streamers centered above temple entrance
  return (
    <group position={[0, 4.45, 3.38]} name="sacred_shimenawa">
      {[-1.5, -0.75, 0, 0.75, 1.5].map((x, idx) => {
        const sagY = Math.cos((x / 2.2) * Math.PI * 0.5) * -0.18;
        const radius = idx === 2 ? 0.16 : idx === 1 || idx === 3 ? 0.125 : 0.085;
        return (
          <mesh key={x} position={[x, sagY, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[radius, radius, 0.92, 8]} />
            <meshStandardMaterial color="#9e824d" roughness={0.92} />
          </mesh>
        );
      })}
      {[-0.95, 0, 0.95].map((x) => (
        <group key={x} position={[x, -0.34, 0.08]}>
          <mesh position={[0, 0, 0]} rotation={[0, 0, 0.18]}>
            <boxGeometry args={[0.12, 0.24, 0.02]} />
            <meshStandardMaterial color="#ece8e0" roughness={0.85} />
          </mesh>
          <mesh position={[0.06, -0.2, 0]} rotation={[0, 0, -0.22]}>
            <boxGeometry args={[0.12, 0.24, 0.02]} />
            <meshStandardMaterial color="#ece8e0" roughness={0.85} />
          </mesh>
          <mesh position={[0, -0.39, 0]} rotation={[0, 0, 0.18]}>
            <boxGeometry args={[0.11, 0.22, 0.02]} />
            <meshStandardMaterial color="#ece8e0" roughness={0.85} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function ToriiGate({
  position,
  rotationY = 0,
  receiveShadow,
  lacquerMap,
}: {
  position: readonly [number, number, number];
  rotationY?: number;
  receiveShadow: boolean;
  lacquerMap: THREE.CanvasTexture;
}) {
  return (
    <group
      position={[position[0], position[1], position[2]]}
      rotation={[0, rotationY, 0]}
      name="side_torii_gate"
    >
      {[-2.2, 2.2].map((x) => (
        <group key={x} position={[x, 0, 0]}>
          <mesh position={[0, 0.42, 0]} castShadow={receiveShadow} receiveShadow={receiveShadow}>
            <cylinderGeometry args={[0.38, 0.44, 0.84, 14]} />
            <meshStandardMaterial color="#2b3038" roughness={0.88} />
          </mesh>
          {/* Dark bronze base collar */}
          <mesh position={[0, 0.86, 0]}>
            <cylinderGeometry args={[0.36, 0.37, 0.14, 14]} />
            <meshStandardMaterial color="#1d1a18" roughness={0.42} metalness={0.52} />
          </mesh>
          <mesh position={[0, 3.05, 0]} castShadow={receiveShadow} receiveShadow={receiveShadow}>
            <cylinderGeometry args={[0.27, 0.33, 4.6, 14]} />
            <meshStandardMaterial
              map={lacquerMap}
              color="#c84336"
              roughness={0.46}
              metalness={0.08}
            />
          </mesh>
          {/* Upper collar band under tie beam */}
          <mesh position={[0, 5.15, 0]}>
            <cylinderGeometry args={[0.3, 0.3, 0.16, 14]} />
            <meshStandardMaterial color="#1c1917" roughness={0.45} metalness={0.48} />
          </mesh>
        </group>
      ))}
      <mesh position={[0, 4.35, 0]} castShadow={receiveShadow}>
        <boxGeometry args={[6.1, 0.34, 0.28]} />
        <meshStandardMaterial
          map={lacquerMap}
          color="#c84336"
          roughness={0.46}
          metalness={0.08}
        />
      </mesh>
      <mesh position={[0, 4.86, 0.08]}>
        <boxGeometry args={[0.72, 0.86, 0.14]} />
        <meshStandardMaterial color="#1b1715" roughness={0.38} metalness={0.28} />
      </mesh>
      <mesh position={[0, 4.86, 0.16]}>
        <boxGeometry args={[0.52, 0.66, 0.03]} />
        <meshStandardMaterial color="#c99c47" roughness={0.32} metalness={0.82} />
      </mesh>
      {/* Swept upper lintel (kasagi) + curved dark cap */}
      <mesh position={[0, 5.38, 0]} castShadow={receiveShadow}>
        <boxGeometry args={[7.25, 0.4, 0.48]} />
        <meshStandardMaterial
          map={lacquerMap}
          color="#b83b30"
          roughness={0.46}
          metalness={0.08}
        />
      </mesh>
      <mesh position={[0, 5.66, 0]} castShadow={receiveShadow}>
        <boxGeometry args={[7.7, 0.2, 0.62]} />
        <meshStandardMaterial color="#191e26" roughness={0.6} metalness={0.22} />
      </mesh>
      {[-3.95, 3.95].map((x) => (
        <group
          key={x}
          position={[x, 5.77, 0]}
          rotation={[0, 0, x < 0 ? -0.26 : 0.26]}
        >
          <mesh>
            <boxGeometry args={[0.78, 0.22, 0.62]} />
            <meshStandardMaterial color="#191e26" roughness={0.58} metalness={0.24} />
          </mesh>
          <mesh position={[0, -0.18, 0]}>
            <boxGeometry args={[0.68, 0.18, 0.46]} />
            <meshStandardMaterial map={lacquerMap} color="#a8342a" roughness={0.48} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function PainterlyTree({
  x,
  h,
  z,
  radius,
  canopyMap,
}: {
  x: number;
  h: number;
  z: number;
  radius: number;
  canopyMap: THREE.CanvasTexture;
}) {
  const lean = x < 0 ? -0.15 : 0.15;
  return (
    <group position={[x, -0.52, z]} name="garden_painted_tree">
      {/* Tapered organic dark trunk + reaching branch */}
      <mesh position={[0, h * 0.48, 0]} rotation={[0, 0, lean]}>
        <cylinderGeometry args={[0.14, 0.3, h * 1.0, 8]} />
        <meshStandardMaterial color="#2a1e18" roughness={0.94} />
      </mesh>
      <mesh
        position={[x < 0 ? 0.65 : -0.65, h * 0.72, 0.1]}
        rotation={[0, 0, x < 0 ? -0.68 : 0.68]}
      >
        <cylinderGeometry args={[0.07, 0.14, h * 0.52, 6]} />
        <meshStandardMaterial color="#2a1e18" roughness={0.94} />
      </mesh>

      {/* Multi-layered painted alpha-masked canopy clusters for soft organic silhouettes */}
      <mesh position={[0, h * 0.96, 0.1]}>
        <planeGeometry args={[radius * 2.8, radius * 1.85]} />
        <meshBasicMaterial map={canopyMap} transparent alphaTest={0.08} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[x < 0 ? 1.05 : -1.05, h * 1.08, -0.18]} rotation={[0, 0.3, 0]}>
        <planeGeometry args={[radius * 2.15, radius * 1.45]} />
        <meshBasicMaterial map={canopyMap} transparent alphaTest={0.08} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[x < 0 ? -0.85 : 0.85, h * 0.84, 0.32]} rotation={[0, -0.25, 0]}>
        <planeGeometry args={[radius * 1.9, radius * 1.25]} />
        <meshBasicMaterial map={canopyMap} transparent alphaTest={0.08} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

function BambooAndGardenFoliage({
  bambooCount,
  suite,
}: {
  bambooCount: number;
  suite: TempleMaterialSuite;
}) {
  const stalkRef = useRef<THREE.InstancedMesh | null>(null);
  const leafRef = useRef<THREE.InstancedMesh | null>(null);

  const placements = useMemo(() => {
    const out: Array<{
      x: number;
      z: number;
      h: number;
      leanX: number;
      leanZ: number;
      r: number;
      yaw: number;
    }> = [];
    for (let i = 0; i < bambooCount; i += 1) {
      const side = i % 2 === 0 ? -1 : 1;
      const idx = Math.floor(i / 2);
      // Strictly behind/outside the Torii gate (-10.2, -9.8) and kairo wall (11.6, -7.2).
      const x = side * (12.2 + (idx % 5) * 1.15 + Math.sin(idx * 2.1) * 0.45);
      const z = -12.8 - idx * 0.52 - Math.cos(idx * 1.7) * 0.65;
      const h = 6.2 + ((idx * 17) % 10) * 0.34;
      const leanX = Math.sin(i * 1.9) * 0.05;
      const leanZ = Math.cos(i * 1.3) * 0.04;
      const r = 0.072 + (idx % 3) * 0.015;
      const yaw = (i * 1.37) % (Math.PI * 2);
      out.push({ x, z, h, leanX, leanZ, r, yaw });
    }
    return out;
  }, [bambooCount]);

  useEffect(() => {
    const inst = stalkRef.current;
    const leaves = leafRef.current;
    if (!inst || !leaves) return;
    placements.forEach((p, idx) => {
      _dummy.position.set(p.x, p.h * 0.5 - 0.5, p.z);
      _dummy.rotation.set(p.leanZ, 0, p.leanX);
      _dummy.scale.set(p.r, p.h, p.r);
      _dummy.updateMatrix();
      inst.setMatrixAt(idx, _dummy.matrix);

      // Attach feathery bamboo leaf spray card near top of each culm
      _dummy.position.set(p.x + p.leanX * p.h * 0.4, p.h - 1.15, p.z + 0.12);
      _dummy.rotation.set(0, p.yaw * 0.25, p.leanX * 1.5);
      const ls = 1.65 + (idx % 3) * 0.28;
      _dummy.scale.set(ls, ls * 0.85, 1);
      _dummy.updateMatrix();
      leaves.setMatrixAt(idx, _dummy.matrix);
    });
    inst.instanceMatrix.needsUpdate = true;
    leaves.instanceMatrix.needsUpdate = true;
  }, [placements]);

  return (
    <group name="courtyard_foliage">
      <instancedMesh ref={stalkRef} args={[undefined, undefined, bambooCount]}>
        <cylinderGeometry args={[0.85, 1.0, 1, 6]} />
        <meshStandardMaterial
          map={suite.bambooColorMap}
          roughness={0.62}
          metalness={0.05}
        />
      </instancedMesh>
      <instancedMesh ref={leafRef} args={[undefined, undefined, bambooCount]}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial
          map={suite.bambooLeafMap}
          transparent
          alphaTest={0.12}
          side={THREE.DoubleSide}
        />
      </instancedMesh>

      {/* Painterly layered sakura (west/left) and black pine (east/right) trees */}
      <PainterlyTree
        x={-13.6}
        h={3.45}
        z={-15.2}
        radius={1.9}
        canopyMap={suite.sakuraCanopyMap}
      />
      <PainterlyTree
        x={-16.2}
        h={2.95}
        z={-13.8}
        radius={1.65}
        canopyMap={suite.sakuraCanopyMap}
      />
      <PainterlyTree
        x={13.5}
        h={3.55}
        z={-15.6}
        radius={1.95}
        canopyMap={suite.pineCanopyMap}
      />
      <PainterlyTree
        x={16.4}
        h={3.0}
        z={-14.0}
        radius={1.7}
        canopyMap={suite.pineCanopyMap}
      />
    </group>
  );
}

/**
 * Real 3D Japanese mountain-temple courtyard architecture framing the combat lane:
 * outer raked gravel with stepping stones, curved-roof hondo hall with shimenawa
 * & kōran railing, upgraded Torii gate, aged plaster kairo wall, garden boulders,
 * ringed bamboo grove with feathery foliage sprays, and painterly sakura/pine trees.
 */
export function TempleArchitecture({
  suite,
  receiveShadow,
  bambooCount,
}: TempleArchitectureProps) {
  const { lowerRoofGeom, upperRoofGeom, kairoRoofGeom } = useMemo(
    () => ({
      lowerRoofGeom: createCurvedRoofGeometry(13.8, 21.8, 5.2, 10.6, 2.25, 6),
      upperRoofGeom: createCurvedRoofGeometry(6.8, 17.4, 2.2, 8.2, 2.55, 6),
      kairoRoofGeom: createCurvedRoofGeometry(6.8, 8.1, 0.36, 2.8, 0.72, 4),
    }),
    [],
  );

  useEffect(() => {
    return () => {
      lowerRoofGeom.dispose();
      upperRoofGeom.dispose();
      kairoRoofGeom.dispose();
    };
  }, [lowerRoofGeom, upperRoofGeom, kairoRoofGeom]);

  const rocks: ReadonlyArray<{
    x: number;
    y: number;
    z: number;
    sx: number;
    sy: number;
    sz: number;
    rot: number;
  }> = [
    { x: -10.4, y: -0.22, z: -4.8, sx: 1.25, sy: 0.72, sz: 0.95, rot: 0.3 },
    { x: -11.5, y: -0.32, z: -3.6, sx: 0.75, sy: 0.5, sz: 0.7, rot: 1.1 },
    { x: 10.6, y: -0.2, z: -5.1, sx: 1.35, sy: 0.78, sz: 1.05, rot: -0.5 },
    { x: 11.7, y: -0.3, z: -3.8, sx: 0.82, sy: 0.52, sz: 0.74, rot: 0.8 },
    { x: -8.6, y: -0.36, z: -11.2, sx: 1.1, sy: 0.62, sz: 0.88, rot: 0.4 },
    { x: 8.8, y: -0.36, z: -11.4, sx: 1.05, sy: 0.58, sz: 0.85, rot: -0.7 },
  ];

  const steppingStones: ReadonlyArray<readonly [number, number, number]> = [
    [0, -0.49, -6.2],
    [0.18, -0.49, -7.8],
    [-0.14, -0.49, -9.4],
    [0.08, -0.49, -11.0],
    [0, -0.49, -12.6],
  ];

  return (
    <group name="temple_architecture">
      {/* Outer raked courtyard gravel ground */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, PLATFORM_TOP_Y - 0.52, -4]}
        receiveShadow={receiveShadow}
        name="raked_gravel_courtyard"
      >
        <planeGeometry args={[92, 76]} />
        <meshStandardMaterial
          map={suite.gravelColorMap}
          bumpMap={suite.gravelBumpMap}
          bumpScale={0.04}
          color="#7f7974"
          roughness={0.96}
          metalness={0.02}
        />
      </mesh>

      {/* Traditional flat garden stepping stones (tobi-ishi) leading toward temple hall */}
      <group name="courtyard_stepping_stones">
        {steppingStones.map(([sx, sy, sz], idx) => (
          <mesh key={idx} position={[sx, sy + 0.02, sz]} rotation={[0, idx * 0.55, 0]}>
            <cylinderGeometry args={[0.56, 0.62, 0.09, 7]} />
            <meshStandardMaterial color="#424752" roughness={0.9} metalness={0.04} />
          </mesh>
        ))}
      </group>

      {/* === GRAND JAPANESE TEMPLE HALL (HONDO) === */}
      <group position={[0, -0.78, -17.6]} scale={[0.84, 0.72, 0.84]} name="temple_main_hall">
        {/* Stepped granite terrace foundation */}
        <mesh position={[0, 0.55, 0]} receiveShadow={receiveShadow}>
          <boxGeometry args={[18.8, 1.1, 8.8]} />
          <meshStandardMaterial color="#343842" roughness={0.9} />
        </mesh>
        <mesh position={[0, 1.25, 0]} receiveShadow={receiveShadow}>
          <boxGeometry args={[17.4, 0.3, 7.8]} />
          <meshStandardMaterial map={suite.woodColorMap} roughness={0.82} />
        </mesh>

        {/* Central stone temple stairs */}
        {[0, 1, 2, 3].map((step) => (
          <mesh
            key={step}
            position={[0, 0.16 + step * 0.28, 4.8 - step * 0.42]}
            receiveShadow={receiveShadow}
          >
            <boxGeometry args={[4.6, 0.28, 0.52]} />
            <meshStandardMaterial color="#454a54" roughness={0.88} />
          </mesh>
        ))}

        {/* Dark aged cedar rear hall core */}
        <mesh position={[0, 3.65, -0.55]}>
          <boxGeometry args={[14.8, 4.7, 5.2]} />
          <meshStandardMaterial map={suite.woodColorMap} color="#3a261c" roughness={0.88} />
        </mesh>

        {/* Glowing warm shoji lattice doors */}
        {[-4.2, -1.6, 1.6, 4.2].map((x, idx) => (
          <mesh key={x} position={[x, 3.25, 2.09]}>
            <planeGeometry args={[idx === 1 || idx === 2 ? 2.4 : 2.1, 3.6]} />
            <meshStandardMaterial
              map={suite.shojiColorMap}
              emissive="#e0822a"
              emissiveMap={suite.shojiColorMap}
              emissiveIntensity={0.56}
              roughness={0.78}
            />
          </mesh>
        ))}

        {/* 8 front deep urushi vermilion lacquered columns on stone plinths */}
        {[-7.4, -5.2, -2.9, -0.8, 0.8, 2.9, 5.2, 7.4].map((x) => (
          <group key={x} position={[x, 1.4, 3.15]}>
            <mesh position={[0, 0.16, 0]}>
              <cylinderGeometry args={[0.34, 0.38, 0.32, 12]} />
              <meshStandardMaterial color="#30353e" roughness={0.86} />
            </mesh>
            <mesh position={[0, 2.55, 0]}>
              <cylinderGeometry args={[0.25, 0.29, 4.55, 14]} />
              <meshStandardMaterial
                map={suite.lacquerRedMap}
                color="#a82c22"
                roughness={0.48}
                metalness={0.08}
              />
            </mesh>
          </group>
        ))}

        {/* Horizontal tie beams (nuki) & dark bracket frieze */}
        <mesh position={[0, 5.15, 3.15]}>
          <boxGeometry args={[16.2, 0.38, 0.42]} />
          <meshStandardMaterial map={suite.lacquerRedMap} color="#9c281e" roughness={0.5} />
        </mesh>
        <mesh position={[0, 5.82, 2.75]}>
          <boxGeometry args={[16.8, 0.56, 1.4]} />
          <meshStandardMaterial color="#21140e" roughness={0.78} />
        </mesh>

        {/* Exposed timber rafter tails (taruki) beneath the lower eaves */}
        {[-7.2, -6.0, -4.8, -3.6, -2.4, -1.2, 0, 1.2, 2.4, 3.6, 4.8, 6.0, 7.2].map((x) => (
          <mesh key={x} position={[x, 5.75, 4.1]}>
            <boxGeometry args={[0.14, 0.18, 1.4]} />
            <meshStandardMaterial color="#2b1b12" roughness={0.82} />
          </mesh>
        ))}

        {/* Sacred braided rope (shimenawa) & paper streamers */}
        <ShimenawaRope />

        {/* Hanging glowing paper lanterns (chōchin) with additive glow halos */}
        {[-4.05, -1.85, 1.85, 4.05].map((x) => (
          <HangingLantern
            key={x}
            position={[x, 4.7, 4.12]}
            glowMap={suite.lanternGlowMap}
          />
        ))}

        {/* Curved concave lower hipped tiled roof (mokoshi) */}
        <mesh geometry={lowerRoofGeom} position={[0, 6.72, 0.2]}>
          <meshStandardMaterial
            map={suite.roofColorMap}
            bumpMap={suite.roofBumpMap}
            bumpScale={0.085}
            color="#d8dce4"
            roughness={0.62}
            metalness={0.16}
            side={THREE.DoubleSide}
          />
        </mesh>

        {/* Upper balcony balustrade railing (kōran) */}
        <mesh position={[0, 7.62, 2.32]}>
          <boxGeometry args={[11.6, 0.16, 0.16]} />
          <meshStandardMaterial map={suite.lacquerRedMap} color="#9e281f" roughness={0.5} />
        </mesh>
        {[-5.4, -3.6, -1.8, 0, 1.8, 3.6, 5.4].map((x) => (
          <mesh key={x} position={[x, 7.28, 2.32]}>
            <boxGeometry args={[0.16, 0.65, 0.16]} />
            <meshStandardMaterial color="#281812" roughness={0.78} />
          </mesh>
        ))}

        {/* Upper sanctuary core in rich deep urushi lacquer wood (eliminates flat pinkish look) */}
        <mesh position={[0, 8.28, -0.25]}>
          <boxGeometry args={[10.4, 2.3, 4.2]} />
          <meshStandardMaterial
            map={suite.lacquerRedMap}
            color="#8f241c"
            roughness={0.58}
            metalness={0.06}
          />
        </mesh>
        {/* Dark cedar structural pilasters framing upper sanctuary window */}
        {[-5.1, -2.0, 2.0, 5.1].map((x) => (
          <mesh key={x} position={[x, 8.28, 1.88]}>
            <boxGeometry args={[0.32, 2.34, 0.16]} />
            <meshStandardMaterial color="#261710" roughness={0.78} />
          </mesh>
        ))}
        <mesh position={[0, 8.28, 1.9]}>
          <planeGeometry args={[2.9, 1.55]} />
          <meshStandardMaterial
            map={suite.shojiColorMap}
            emissive="#e4862e"
            emissiveMap={suite.shojiColorMap}
            emissiveIntensity={0.48}
            roughness={0.76}
          />
        </mesh>

        {/* Curved concave upper hipped tiled roof (irimoya) seated flush on sanctuary walls */}
        <mesh geometry={upperRoofGeom} position={[0, 10.3, -0.25]}>
          <meshStandardMaterial
            map={suite.roofColorMap}
            bumpMap={suite.roofBumpMap}
            bumpScale={0.09}
            color="#d8dce4"
            roughness={0.6}
            metalness={0.18}
            side={THREE.DoubleSide}
          />
        </mesh>

        {/* Flush ridge beam (mune) + sculpted gold shibi finials */}
        <mesh position={[0, 11.68, -0.25]}>
          <boxGeometry args={[7.0, 0.4, 0.62]} />
          <meshStandardMaterial color="#202630" roughness={0.52} metalness={0.28} />
        </mesh>
        {[-3.52, 3.52].map((x) => (
          <mesh
            key={x}
            position={[x, 12.02, -0.25]}
            rotation={[0, 0, x < 0 ? 0.22 : -0.22]}
          >
            <boxGeometry args={[0.34, 0.72, 0.44]} />
            <meshStandardMaterial color="#d9a84a" roughness={0.28} metalness={0.85} />
          </mesh>
        ))}
      </group>

      {/* Side Torii gate framing left courtyard sightline */}
      <ToriiGate
        position={[-10.2, -0.52, -9.8]}
        rotationY={0.44}
        receiveShadow={receiveShadow}
        lacquerMap={suite.lacquerRedMap}
      />

      {/* Right courtyard side corridor wall (kairo) with aged plaster & curved tiled cap */}
      <group
        position={[11.6, -0.52, -7.2]}
        rotation={[0, -0.35, 0]}
        name="side_kairo_wall"
      >
        <mesh position={[0, 0.58, 0]}>
          <boxGeometry args={[6.6, 1.16, 0.92]} />
          <meshStandardMaterial color="#3c4049" roughness={0.9} />
        </mesh>
        <mesh position={[0, 2.02, 0]}>
          <boxGeometry args={[6.3, 1.88, 0.5]} />
          <meshStandardMaterial map={suite.plasterWallMap} color="#a89e92" roughness={0.94} />
        </mesh>
        {[-2.95, 0, 2.95].map((x) => (
          <mesh key={x} position={[x, 2.08, 0.28]}>
            <boxGeometry args={[0.24, 2.05, 0.14]} />
            <meshStandardMaterial color="#2b1b13" roughness={0.8} />
          </mesh>
        ))}
        <mesh geometry={kairoRoofGeom} position={[0, 3.25, 0]}>
          <meshStandardMaterial
            map={suite.roofColorMap}
            bumpMap={suite.roofBumpMap}
            bumpScale={0.07}
            color="#d8dce4"
            roughness={0.64}
            metalness={0.16}
            side={THREE.DoubleSide}
          />
        </mesh>
        {/* Soft glowing lantern mounted beside kairo corridor */}
        <HangingLantern
          position={[-1.4, 2.55, 0.95]}
          glowMap={suite.lanternGlowMap}
        />
      </group>

      {/* Sculpted courtyard garden boulders */}
      <group name="courtyard_rocks">
        {rocks.map((r, idx) => (
          <mesh
            key={idx}
            position={[r.x, r.y, r.z]}
            rotation={[0, r.rot, 0]}
            scale={[r.sx, r.sy, r.sz]}
            receiveShadow={receiveShadow}
          >
            <dodecahedronGeometry args={[0.68, 0]} />
            <meshStandardMaterial color="#42464f" roughness={0.94} flatShading />
          </mesh>
        ))}
      </group>

      {/* Living ringed bamboo grove with feathery leaf sprays + painterly sakura/pine trees */}
      <BambooAndGardenFoliage bambooCount={bambooCount} suite={suite} />
    </group>
  );
}
