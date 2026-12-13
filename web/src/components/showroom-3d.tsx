import { Suspense, useMemo, useRef } from "react"
import { Canvas, useFrame } from "@react-three/fiber"
import { ContactShadows, Environment, Lightformer, OrbitControls, useGLTF } from "@react-three/drei"
import * as THREE from "three"

// 收藏室: one collectible on a slowly turning display stand. Cars are Kenney's Car Kit (CC0); bottles are built here.
// Not owned yet → shown as a hologram; owned → real materials.

const TOP = 0.22 // height of the stand's top surface
const HOLO = new THREE.MeshBasicMaterial({ color: "#5ecbff", wireframe: true, transparent: true, opacity: 0.38 })
const HOLO_FILL = new THREE.MeshBasicMaterial({ color: "#5ecbff", transparent: true, opacity: 0.06, depthWrite: false })

function Stand() {
  const top = useRef<THREE.Group>(null)
  useFrame((_, dt) => {
    if (top.current) top.current.rotation.y += dt * 0.35
  })
  return (
    <group>
      <mesh position={[0, 0.08, 0]} receiveShadow>
        <cylinderGeometry args={[1.75, 1.9, 0.16, 96]} />
        <meshStandardMaterial color="#0b1628" metalness={0.85} roughness={0.32} />
      </mesh>
      <mesh position={[0, 0.165, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <torusGeometry args={[1.72, 0.018, 12, 160]} />
        <meshBasicMaterial color="#5ecbff" toneMapped={false} />
      </mesh>
      <group ref={top}>
        <mesh position={[0, 0.195, 0]} receiveShadow>
          <cylinderGeometry args={[1.55, 1.55, 0.05, 96]} />
          <meshStandardMaterial color="#13233d" metalness={0.6} roughness={0.25} />
        </mesh>
        {Array.from({ length: 24 }, (_, i) => (
          <mesh key={i} position={[Math.cos((i / 24) * Math.PI * 2) * 1.42, TOP + 0.001, Math.sin((i / 24) * Math.PI * 2) * 1.42]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.018, 8]} />
            <meshBasicMaterial color="#5ecbff" toneMapped={false} />
          </mesh>
        ))}
      </group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
        <circleGeometry args={[9, 64]} />
        <meshStandardMaterial color="#050b16" metalness={0.2} roughness={0.9} />
      </mesh>
      <gridHelper args={[18, 36, "#163150", "#0e2036"]} position={[0, 0.002, 0]} />
    </group>
  )
}

/** Spins with the stand's top so the model turns with it. */
function Turntable({ children }: { children: React.ReactNode }) {
  const g = useRef<THREE.Group>(null)
  useFrame((_, dt) => {
    if (g.current) g.current.rotation.y += dt * 0.35
  })
  return <group ref={g}>{children}</group>
}

function Car({ model, owned }: { model: string; owned: boolean }) {
  const { scene } = useGLTF(`${import.meta.env.BASE_URL}models/cars/${model}.glb`, false)
  const obj = useMemo(() => {
    const c = scene.clone(true)
    c.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh) return
      m.castShadow = true
      if (!owned) m.material = HOLO
    })
    // fit: about 2.7 long, sitting on the stand
    const box = new THREE.Box3().setFromObject(c)
    const size = box.getSize(new THREE.Vector3())
    const k = 2.4 / Math.max(size.x, size.z)
    c.scale.setScalar(k)
    const b2 = new THREE.Box3().setFromObject(c)
    const center = b2.getCenter(new THREE.Vector3())
    c.position.set(-center.x, TOP - b2.min.y, -center.z)
    return c
  }, [scene, owned])
  // a faint solid fill under the hologram's wireframe
  const fill = useMemo(() => {
    const f = obj.clone(true)
    f.traverse((o) => {
      const m = o as THREE.Mesh
      if (m.isMesh) m.material = HOLO_FILL
    })
    return f
  }, [obj])
  return (
    <group>
      <primitive object={obj} />
      {!owned && <primitive object={fill} />}
    </group>
  )
}

// ── bottles: a radius profile (radius, height) turned on a lathe ──
type Closure = "cork" | "foil" | "cap" | "stopper" | "wax"
type BottleSpec = { profile: [number, number][]; glass: string; tint: number; liquid: string; fill: number; label: [string, string]; labelColor: string; labelInk: string; labelY: [number, number]; closure: Closure; closureColor: string }

const neck = (top: number, r: number): [number, number][] => [[r, top - 0.42], [r, top - 0.04], [r + 0.025, top - 0.02], [r + 0.025, top]]
const SHAPES: Record<string, [number, number][]> = {
  bordeaux: [[0.36, 0], [0.38, 0.04], [0.38, 1.18], [0.34, 1.3], [0.2, 1.42], [0.135, 1.52], ...neck(1.98, 0.13)],
  burgundy: [[0.38, 0], [0.4, 0.04], [0.4, 0.9], [0.36, 1.12], [0.26, 1.34], [0.155, 1.54], ...neck(1.98, 0.13)],
  champagne: [[0.4, 0], [0.42, 0.05], [0.42, 0.92], [0.38, 1.12], [0.28, 1.34], [0.17, 1.56], ...neck(1.96, 0.15)],
  hock: [[0.3, 0], [0.32, 0.04], [0.32, 0.92], [0.28, 1.2], [0.19, 1.48], [0.125, 1.66], ...neck(2.1, 0.115)],
  whisky: [[0.4, 0], [0.43, 0.04], [0.43, 1.08], [0.4, 1.18], [0.28, 1.27], [0.17, 1.32], ...neck(1.66, 0.155)],
  cognac: [[0.28, 0], [0.42, 0.06], [0.56, 0.32], [0.58, 0.48], [0.52, 0.72], [0.36, 0.92], [0.18, 1.04], ...neck(1.36, 0.14)],
  sake: [[0.36, 0], [0.38, 0.04], [0.38, 1.36], [0.34, 1.5], [0.22, 1.66], [0.14, 1.76], ...neck(2.22, 0.13)],
  gin: [[0.38, 0], [0.4, 0.04], [0.4, 1.12], [0.36, 1.24], [0.24, 1.32], [0.19, 1.36], ...neck(1.64, 0.18)],
  tequila: [[0.42, 0], [0.43, 0.04], [0.39, 0.98], [0.34, 1.1], [0.2, 1.22], [0.15, 1.28], ...neck(1.6, 0.14)],
  port: [[0.37, 0], [0.39, 0.04], [0.39, 1.12], [0.33, 1.26], [0.2, 1.36], [0.15, 1.44], [0.19, 1.52], [0.15, 1.6], ...neck(1.98, 0.13)],
  kaoliang: [[0.34, 0], [0.36, 0.04], [0.36, 1.12], [0.3, 1.26], [0.18, 1.36], [0.13, 1.42], ...neck(1.78, 0.12)],
}
const BOTTLES: Record<string, BottleSpec> = {
  bordeaux: { profile: SHAPES.bordeaux, glass: "#1d3a24", tint: 0.55, liquid: "#3a0710", fill: 1.36, label: ["波爾多紅酒", "GRAND VIN · 2016"], labelColor: "#f3ead6", labelInk: "#3a1a10", labelY: [0.35, 0.95], closure: "foil", closureColor: "#5a0f18" },
  burgundy: { profile: SHAPES.burgundy, glass: "#2a3a1c", tint: 0.5, liquid: "#5a0c18", fill: 1.3, label: ["勃艮第黑皮諾", "PINOT NOIR · 2019"], labelColor: "#efe6cf", labelInk: "#2a1810", labelY: [0.3, 0.82], closure: "wax", closureColor: "#8a1a22" },
  sauvignon: { profile: SHAPES.bordeaux, glass: "#9fd08a", tint: 0.18, liquid: "#e8e08a", fill: 1.34, label: ["白蘇維濃", "SAUVIGNON BLANC"], labelColor: "#ffffff", labelInk: "#1f4a3a", labelY: [0.35, 0.92], closure: "cap", closureColor: "#c8d0c4" },
  riesling: { profile: SHAPES.hock, glass: "#5f8a3a", tint: 0.35, liquid: "#e6d77a", fill: 1.5, label: ["麗絲玲", "RIESLING · MOSEL"], labelColor: "#fbf6e8", labelInk: "#244a6a", labelY: [0.28, 0.8], closure: "cap", closureColor: "#d8c27a" },
  champagne: { profile: SHAPES.champagne, glass: "#20301c", tint: 0.6, liquid: "#e8d47a", fill: 1.32, label: ["年份香檳", "MILLÉSIME · BRUT"], labelColor: "#111111", labelInk: "#d8b65a", labelY: [0.32, 0.8], closure: "foil", closureColor: "#c9a646" },
  whisky: { profile: SHAPES.whisky, glass: "#f2f6f8", tint: 0.05, liquid: "#b8651c", fill: 1.12, label: ["單一麥芽威士忌", "SINGLE MALT · 18 YEARS"], labelColor: "#0e1e2e", labelInk: "#d8b65a", labelY: [0.32, 0.9], closure: "cork", closureColor: "#2a1a10" },
  cognac: { profile: SHAPES.cognac, glass: "#f4f7f9", tint: 0.04, liquid: "#9a4a12", fill: 0.86, label: ["XO 干邑", "COGNAC · EXTRA OLD"], labelColor: "#e8d8a8", labelInk: "#3a2008", labelY: [0.3, 0.6], closure: "stopper", closureColor: "#f4f7f9" },
  sake: { profile: SHAPES.sake, glass: "#5a3412", tint: 0.6, liquid: "#efe8c8", fill: 1.6, label: ["純米大吟釀", "JUNMAI DAIGINJO"], labelColor: "#f8f4ea", labelInk: "#1a1a1a", labelY: [0.45, 1.25], closure: "cap", closureColor: "#e8e0cc" },
  gin: { profile: SHAPES.gin, glass: "#eaf6f4", tint: 0.04, liquid: "#e8f4f2", fill: 1.2, label: ["倫敦琴酒", "LONDON DRY GIN"], labelColor: "#0f3a3a", labelInk: "#e8f4f2", labelY: [0.35, 0.95], closure: "cork", closureColor: "#3a2a1a" },
  tequila: { profile: SHAPES.tequila, glass: "#eef4f6", tint: 0.04, liquid: "#c8862a", fill: 1.06, label: ["陳年龍舌蘭", "AÑEJO · 100% AGAVE"], labelColor: "#1a1a1a", labelInk: "#e8c27a", labelY: [0.3, 0.86], closure: "cork", closureColor: "#1a1a1a" },
  port: { profile: SHAPES.port, glass: "#1a2a14", tint: 0.65, liquid: "#4a0812", fill: 1.3, label: ["陳年波特酒", "TAWNY PORT · 20 YEARS"], labelColor: "#efe2c2", labelInk: "#4a1a10", labelY: [0.35, 0.95], closure: "wax", closureColor: "#2a1a12" },
  kaoliang: { profile: SHAPES.kaoliang, glass: "#f0f4f6", tint: 0.04, liquid: "#f4f6f8", fill: 1.28, label: ["陳年高粱", "KAOLIANG · 58%"], labelColor: "#b8141e", labelInk: "#f6e6a8", labelY: [0.3, 0.92], closure: "cap", closureColor: "#c8141e" },
}

function labelTexture(title: string, sub: string, bg: string, ink: string) {
  const c = document.createElement("canvas")
  c.width = 1024
  c.height = 512
  const g = c.getContext("2d")!
  g.fillStyle = bg
  g.fillRect(0, 0, 1024, 512)
  g.strokeStyle = ink
  g.globalAlpha = 0.6
  g.lineWidth = 6
  g.strokeRect(70, 40, 884, 432)
  g.globalAlpha = 1
  g.fillStyle = ink
  g.textAlign = "center"
  g.font = 'bold 118px "Noto Serif TC", "PMingLiU", serif'
  g.fillText(title, 512, 270)
  g.font = '42px "Geist Variable", sans-serif'
  g.fillText(sub, 512, 380)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

function Bottle({ kind, owned }: { kind: string; owned: boolean }) {
  const s = BOTTLES[kind] ?? BOTTLES.bordeaux
  const parts = useMemo(() => {
    const pts = (scale: number, upTo = Infinity) => {
      const out = [new THREE.Vector2(0, 0.012)]
      for (const [r, y] of s.profile) if (y <= upTo) out.push(new THREE.Vector2(r * scale, y + 0.012))
      if (upTo !== Infinity) out.push(new THREE.Vector2(0, upTo))
      return out
    }
    const glass = new THREE.LatheGeometry(pts(1), 96)
    const liquid = new THREE.LatheGeometry(pts(0.93, s.fill), 96)
    // the label band hugs the body at its height
    const atY = (y: number) => {
      const p = s.profile
      for (let i = 1; i < p.length; i++) if (p[i][1] >= y) {
        const [r0, y0] = p[i - 1]
        const [r1, y1] = p[i]
        return r0 + ((r1 - r0) * (y - y0)) / Math.max(1e-6, y1 - y0)
      }
      return p[p.length - 1][0]
    }
    const [ly0, ly1] = s.labelY
    const lr = Math.max(atY(ly0), atY(ly1)) + 0.006
    const label = new THREE.CylinderGeometry(lr, lr, ly1 - ly0, 96, 1, true, Math.PI * 0.2, Math.PI * 1.6)
    const top = s.profile[s.profile.length - 1]
    return { glass, liquid, label, labelMid: (ly0 + ly1) / 2, top, tex: labelTexture(s.label[0], s.label[1], s.labelColor, s.labelInk) }
  }, [s])
  const [topR, topY] = parts.top
  const height = topY + 0.25
  const k = 2.15 / height // bottles stand about 2.15 tall

  return (
    <group scale={k} position={[0, TOP, 0]}>
      {owned ? (
        <>
          <mesh geometry={parts.glass} castShadow>
            <meshPhysicalMaterial color={s.glass} roughness={0.05} metalness={0.1} clearcoat={1} clearcoatRoughness={0.05}
              transparent opacity={0.28 + s.tint * 0.5} depthWrite={false} side={THREE.DoubleSide} envMapIntensity={2.2} />
          </mesh>
          <mesh geometry={parts.liquid}>
            <meshStandardMaterial color={s.liquid} roughness={0.2} emissive={s.liquid} emissiveIntensity={0.25} transparent opacity={0.92} />
          </mesh>
          <mesh geometry={parts.label} position={[0, parts.labelMid + 0.012, 0]} rotation={[0, Math.PI, 0]}>
            <meshStandardMaterial map={parts.tex} roughness={0.7} side={THREE.FrontSide} />
          </mesh>
          <Cap closure={s.closure} color={s.closureColor} r={topR} y={topY} />
        </>
      ) : (
        <>
          <mesh geometry={parts.glass} material={HOLO} />
          <mesh geometry={parts.glass} material={HOLO_FILL} />
        </>
      )}
    </group>
  )
}

function Cap({ closure, color, r, y }: { closure: Closure; color: string; r: number; y: number }) {
  if (closure === "cork")
    return (
      <group position={[0, y, 0]}>
        <mesh position={[0, 0.05, 0]}><cylinderGeometry args={[r + 0.05, r + 0.05, 0.1, 48]} /><meshStandardMaterial color={color} metalness={0.4} roughness={0.4} /></mesh>
        <mesh position={[0, -0.04, 0]}><cylinderGeometry args={[r * 0.9, r * 0.9, 0.1, 32]} /><meshStandardMaterial color="#b8874a" roughness={0.9} /></mesh>
      </group>
    )
  if (closure === "stopper")
    return (
      <mesh position={[0, y + 0.14, 0]}>
        <sphereGeometry args={[r + 0.09, 48, 32]} />
        <meshPhysicalMaterial color={color} transmission={0.9} roughness={0.05} thickness={0.3} ior={1.5} transparent />
      </mesh>
    )
  const h = closure === "foil" ? 0.42 : closure === "wax" ? 0.3 : 0.16
  return (
    <mesh position={[0, y - h / 2 + 0.01, 0]}>
      <cylinderGeometry args={[r + 0.012, r + (closure === "wax" ? 0.03 : 0.014), h, 48]} />
      <meshStandardMaterial color={color} metalness={closure === "wax" ? 0 : 0.85} roughness={closure === "wax" ? 0.55 : 0.25} />
    </mesh>
  )
}

export default function Showroom3D({ cat, model, owned }: { cat: "car" | "drink"; model: string; owned: boolean }) {
  return (
    <Canvas shadows camera={{ position: cat === "car" ? [4.6, 2.4, 5.2] : [3.6, 2.4, 4.2], fov: 34 }} dpr={[1, 2]}
      gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.25 }}>
      <color attach="background" args={["#060d1a"]} />
      <fog attach="fog" args={["#060d1a", 9, 18]} />
      <ambientLight intensity={0.55} />
      <hemisphereLight args={["#cfe8ff", "#0a1424", 0.8]} />
      <spotLight position={[3, 7, 3]} angle={0.5} penumbra={0.9} intensity={140} castShadow shadow-mapSize={[1024, 1024]} color="#ffffff" />
      <spotLight position={[-4, 4, 4]} angle={0.6} penumbra={1} intensity={60} color="#ffffff" />
      <pointLight position={[-4, 2, -3]} intensity={18} color="#5ecbff" />
      <pointLight position={[0, 1.2, 3.5]} intensity={6} color="#ffffff" />
      <Environment resolution={256} frames={1}>
        <group rotation={[-Math.PI / 3, 0, 1]}>
          <Lightformer form="circle" intensity={4} rotation-x={Math.PI / 2} position={[0, 5, -9]} scale={2} />
          <Lightformer form="rect" intensity={2.4} rotation-y={Math.PI / 2} position={[-5, 1, -1]} scale={[10, 2, 1]} color="#9fdcff" />
          <Lightformer form="rect" intensity={2} rotation-y={-Math.PI / 2} position={[10, 1, 0]} scale={[20, 2, 1]} />
          <Lightformer form="ring" intensity={1.5} position={[0, 3, 6]} scale={3} color="#5ecbff" />
        </group>
      </Environment>
      <Stand />
      <Suspense fallback={null}>
        <Turntable>{cat === "car" ? <Car key={model + owned} model={model} owned={owned} /> : <Bottle key={model + owned} kind={model} owned={owned} />}</Turntable>
      </Suspense>
      <ContactShadows position={[0, TOP + 0.003, 0]} opacity={0.65} scale={4} blur={2.4} far={2.5} />
      <OrbitControls enablePan={false} minDistance={3} maxDistance={8} minPolarAngle={0.35} maxPolarAngle={1.45} target={[0, cat === "car" ? 0.6 : 1.15, 0]} />
    </Canvas>
  )
}
