import { articulateHood } from './bonnet'
import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import url from '../assets/tractor.glb?url'
import optionUrl from '../assets/options.glb?url'
import { assemblies, anchors, views, pickKeys, isElectric } from './assemblies'
export type Pin = { id: string; x: number; y: number; u: number; v: number; side: number }
type Settings = {
  selected: string
  available: string[]
  targets: string[]
  changed: string[]
  view: number
  explode: number
  hood: boolean
  labels: boolean
}
type Part = { root: T.Object3D; box: T.Box3; point: T.Vector3 }
const v = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z)
const electricPaint: Record<string, T.Color> = {
  paint: new T.Color(0x116aca),
  stripe: new T.Color(0x65f5fc),
  enamel: new T.Color(0x0f4189),
  light: new T.Color(0x28a5fa),
}
const underHood = new Set(['100', '131', '110', '481', '503', '241', '242', '243', '244', '245', '246'])
const shots = [
  v(-6.55, 2.66, 8),
  v(0, 0, 8),
  v(-9, 0, 0),
  v(0, 10, 0.001),
  v(7.7, 2.9, 5.5),
  v(9, 0, 0),
  v(0, 0, -8),
  v(-6, 2.5, -8),
  v(0, -10, 0.001),
]
let glbBuffers: Promise<[ArrayBuffer, ArrayBuffer]> | undefined
function fetchGlbs() {
  if (!glbBuffers) {
    glbBuffers = Promise.all([url, optionUrl].map((u) => fetch(u).then((r) => {
      if (!r.ok) throw Error('模型读取失败: ' + r.status)
      return r.arrayBuffer()
    }))) as Promise<[ArrayBuffer, ArrayBuffer]>
    glbBuffers.catch(() => {
      glbBuffers = undefined
    })
  }
  return glbBuffers
}
export function studio(
  canvas: HTMLCanvasElement,
  callbacks: {
    select: (c: string) => void
    hover: (c: string, x: number, y: number) => void
    pins: (p: Pin[]) => void
    loaded: () => void
    fail: () => void
  },
) {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance',
  })
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio))
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.03
  const scene = new T.Scene()
  const cam = new T.OrthographicCamera(-1, 1, 1, -1, 0.03, 90)
  const controls = new OrbitControls(cam, canvas)
  controls.minZoom = 0.42
  controls.maxZoom = 7
  controls.zoomSpeed = 0.75
  controls.maxPolarAngle = Math.PI - 0.01
  controls.enableDamping = false
  const pm = new T.PMREMGenerator(renderer)
  const studio = new RoomEnvironment()
  const env = pm.fromScene(studio, 0.04, 0.1, 100, { size: 128 })
  scene.environment = env.texture
  scene.environmentIntensity = 0.41
  pm.dispose()
  studio.dispose()
  const lamp = (x: number, y: number, z: number, color: number, strength: number) => {
    const light = new T.DirectionalLight(color, strength)
    light.position.set(x, y, z)
    scene.add(light)
  }
  lamp(-4, 7, 4, 0xfff8ed, 2.31)
  lamp(3, 3, -5, 0xd2eaff, 2.74)
  lamp(-4, 1, -2, 0x9ee9ff, 0.65)
  scene.add(new T.HemisphereLight(0xe7efff, 0x888890, 0.39))
  const floor = new T.Group()
  scene.add(floor)
  const planes = new T.PlaneGeometry(1, 1)
  const pad = document.createElement('canvas')
  pad.width = pad.height = 128
  const ctx = pad.getContext('2d')!,
    grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  grad.addColorStop(0, '#000000')
  grad.addColorStop(0.46, 'rgba(0,0,0,.7)')
  grad.addColorStop(1, 'transparent')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 128, 128)
  const shade = new T.CanvasTexture(pad)
  const shadow = (x: number, z: number, w: number, h: number, alpha: number) => {
    const i = new T.Mesh(
      planes,
      new T.MeshBasicMaterial({ transparent: true, map: shade, opacity: alpha, depthWrite: false }),
    )
    i.rotation.x = -Math.PI / 2
    i.position.set(x, -0.008, z)
    i.scale.set(w, h, 1)
    floor.add(i)
  }
  shadow(0, 0, 6.9, 3.9, 0.69)
  for (const s of [-1, 1]) {
    shadow(-1.34, s * 0.99, 1.36, 1.02, 0.9)
    shadow(1.28, s * 0.99, 1.73, 1.24, 0.9)
  }
  const grid = new T.GridHelper(20, 40, 0x538e9c, 0x5c8798)
  grid.material.transparent = true
  grid.material.opacity = 0.095
  grid.position.y = -0.02
  grid.material.depthWrite = false
  floor.add(grid)
  const circle = new T.Mesh(
    new T.RingGeometry(3.09, 3.097, 144),
    new T.MeshBasicMaterial({ color: 0x6bacbc, transparent: true, opacity: 0.4, depthWrite: false }),
  )
  circle.rotation.x = -Math.PI / 2
  circle.position.y = -0.017
  floor.add(circle)
  const parts = new Map<string, Part>()
  const picks: T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>[] = []
  const ray = new T.Raycaster()
  let state: Settings,
    frame = 0,
    dead = false,
    ready = false,
    width = 1,
    height = 1,
    shot = 0,
    over = ''
  let opening = 0,
    from = 0,
    start = 0
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
  function draw() {
    if (!frame && !dead) frame = requestAnimationFrame(render)
  }
  function render(now: number) {
    frame = 0
    if (!ready || !state || dead) return
    const goal = Number(state.hood)
    if (opening !== goal) {
      const t = T.MathUtils.clamp((now - start) / 620, 0, 1)
      opening = t === 1 ? goal : T.MathUtils.lerp(from, goal, t * t * (3 - 2 * t))
      for (const { root } of parts.values()) {
        if (!root.userData.hinge) continue
        root.position.set(0, 0, 0)
        articulateHood(root, opening)
      }
      fit(true)
    }
    const elevation = cam.position.y - controls.target.y
    grid.visible = elevation > 0.45
    circle.visible = grid.visible
    floor.visible = (state.view === 0 || state.view === 5) && !state.explode && elevation > 0.05
    renderer.render(scene, cam)
    if (!state.labels || state.view === 7) {
      callbacks.pins([])
      return
    }
    const { view, selected, available } = state
    const candidates = [...new Set([selected, ...views[view].pins.split(' '), ...available])]
    const max = width < 480 ? 1 : width < 630 || height < 230 ? 2 : 3
    const columns: Pin[][] = [[], []]
    for (const id of candidates) {
      const part = parts.get(id)
      if (!part?.root.visible || !available.includes(id)) continue
      const anchor = part.point.clone()
      if (['320', '340', '455', '477'].includes(id) && cam.position.z < controls.target.z)
        anchor.z *= -1
      const pt = anchor.applyMatrix4(part.root.matrixWorld).project(cam)
      if (Math.abs(pt.x) > 1 || Math.abs(pt.y) > 1) continue
      const x = Math.round(((pt.x + 1) * width) / 2),
        y = Math.round(((1 - pt.y) * height) / 2)
      const side = pt.x < 0 ? 0 : 1
      if (columns[side].length >= max) continue
      if (columns[side].some((p) => Math.hypot(p.x - x, p.y - y) < 32)) continue
      columns[side].push({ x, y, u: side ? width - 13 : 13, v: 0, side, id })
    }
    for (const list of columns) {
      list.sort((a, b) => a.y - b.y)
      list.forEach(
        (p, i) => (p.v = Math.round(height * (0.14 + (0.71 * (i + 0.35)) / (list.length - 0.3)))),
      )
    }
    callbacks.pins(columns.flat())
  }
  function resize() {
    width = Math.max(1, canvas.clientWidth)
    height = Math.max(1, canvas.clientHeight)
    renderer.setSize(width, height, false)
    if (ready && state) fit(true)
  }
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  resize()
  function fit(keepAngle = false) {
    const direction = keepAngle ? cam.position.clone().sub(controls.target) : shots[shot].clone()
    scene.updateMatrixWorld(true)
    const bounds = new T.Box3()
    for (const { root, box } of parts.values())
      if (root.visible) bounds.union(box.clone().applyMatrix4(root.matrixWorld))
    if (bounds.isEmpty()) {
      bounds.set(v(-2, 0, -1), v(2, 3, 1))
    }
    const center = bounds.getCenter(v())
    cam.zoom = 1
    controls.target.copy(center)
    cam.position.copy(center).addScaledVector(direction.normalize(), 16)
    controls.update()
    cam.updateMatrixWorld()
    const span = new T.Box3()
    for (const { root } of parts.values()) {
      if (!root.visible) continue
      const modelView = new T.Matrix4().multiplyMatrices(cam.matrixWorldInverse, root.matrixWorld)
      // Per-material bounds keep diagonal shots tight, particularly with the bonnet raised.
      for (const child of root.children) {
        if (!(child instanceof T.Mesh)) continue
        if (!child.geometry.boundingBox) child.geometry.computeBoundingBox()
        span.union(
          child.geometry.boundingBox
            .clone()
            .applyMatrix4(new T.Matrix4().multiplyMatrices(modelView, child.matrix)),
        )
      }
    }
    const mid = span.getCenter(v())
    const delta = v(mid.x, mid.y, 0).applyQuaternion(cam.quaternion)
    cam.position.add(delta)
    controls.target.add(delta)
    const aspect = width / height,
      dims = span.getSize(v())
    const space = state.labels && state.view !== 7 && width > 520 ? Math.min(0.32, 190 / width) : 0.08
    const h = Math.max(dims.y * 1.1, dims.x / (aspect * (1 - space)), 0.25) / 2
    cam.top = h
    cam.bottom = -h
    cam.left = -h * aspect
    cam.right = h * aspect
    cam.updateProjectionMatrix()
    controls.update()
    cam.updateMatrixWorld()
    draw()
  }
  function update(s: Settings, reset = false) {
    const prev = state
    state = s
    if (!ready) return
    const ids = pickKeys(s.view, s.selected, s.targets)
    const t = s.explode / 100
    if (reset || s.view !== 0 || t || motion.matches || !s.available.includes('471')) {
      opening = Number(s.hood)
    } else if (prev?.hood !== s.hood) {
      from = opening
      start = performance.now()
    }

    for (const [id, part] of parts) {
      const [, x, y, z] = assemblies[id]
      part.root.visible = ids.includes(id) && s.available.includes(id)
      part.root.position.set(t * x, t * y, t * z)
      if (part.root.userData.hinge) articulateHood(part.root, opening)
      // Wheels and fenders consist of two discrete halves under one BOM code.
      if (['320', '340', '477', '455'].includes(id) && prev?.explode !== s.explode) {
        const shift = t * (id === '320' || id === '340' ? 1.13 : 0.71)
        part.root.children.forEach((o) => {
          if (!(o instanceof T.Mesh)) return
          const pos = o.geometry.attributes.position
          const src = (o.userData.coords ??= pos.array.slice())
          for (let j = 0; j < pos.count; j++) {
            const z = src[3 * j + 2]
            pos.setZ(j, z + Math.sign(z) * shift)
          }
          pos.needsUpdate = true
          o.geometry.computeBoundingSphere()
          o.geometry.computeBoundingBox()
        })
        part.box.makeEmpty()
        for (const m of part.root.children)
          if (m instanceof T.Mesh) part.box.union(m.geometry.boundingBox)
        part.point.fromArray(anchors[id])
        part.point.z += shift
      }
    }
    const electric = isElectric(s.available)
    for (const m of picks) {
      const id = m.userData.id,
        mat = m.material,
        data = m.userData
      const active = s.selected === id,
        linked = s.targets.includes(id),
        changed = s.changed.includes(id)
      const ghost =
        ((id === '371' && s.selected === '372') ||
          (id === '384' && s.selected === '382') ||
          (id === '471' && !s.hood && underHood.has(s.selected))) &&
        t < 0.48 &&
        s.view !== 7
      mat.transparent = data.alpha < 1 || ghost
      mat.opacity = ghost ? 0.13 : data.alpha
      mat.depthWrite = !mat.transparent
      mat.color.copy(electric ? (electricPaint[mat.name] ?? data.base) : data.base)
      mat.emissive.copy(data.glow)
      if ((active || changed || linked || id === over) && s.view !== 7) {
        const color = new T.Color(
          id === over ? 0x79e6ff : active ? 0x12e6b0 : changed ? 0xffac32 : 0x49a9ff,
        )
        const dark = ['tyre', 'lug', 'rub', 'iron', 'navy', 'hose'].includes(mat.name)
        const amount = active ? 0.19 : changed ? 0.28 : linked ? 0.032 : 0.16
        mat.color.lerp(color, amount * (dark ? 0.22 : 1))
        mat.emissive.add(
          color.multiplyScalar(
            (id === over ? 0.22 : active ? 0.109 : changed ? 0.102 : 0.008) * (dark ? 0.43 : 1),
          ),
        )
      }
    }
    if (
      reset ||
      !prev ||
      prev.view !== s.view ||
      prev.explode !== s.explode ||
      prev.labels !== s.labels ||
      prev.hood !== s.hood ||
      (!views[s.view].codes.length && prev.selected !== s.selected) ||
      prev.available.join() !== s.available.join() ||
      (s.view === 6 && prev.targets.join() !== s.targets.join())
    )
      fit(!reset && !!prev && prev.view === s.view)
    else draw()
  }
  function hit(e: PointerEvent) {
    const r = canvas.getBoundingClientRect(),
      x = e.clientX - r.left,
      y = e.clientY - r.top
    ray.setFromCamera(new T.Vector2((x / width) * 2 - 1, 1 - (y / height) * 2), cam)
    const hits = ray.intersectObjects(
      picks.filter((o) => o.parent?.visible && o.material.opacity > 0.15),
      false,
    )
    return { id: hits[0]?.object.userData.id || '', x, y }
  }
  let down = [-1, -1]
  function press(e: PointerEvent) {
    down = [e.clientX, e.clientY]
    leave()
  }
  function release(e: PointerEvent) {
    if (!ready || e.button !== 0 || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4) return
    const { id } = hit(e)
    if (id) callbacks.select(id)
  }
  function leave() {
    callbacks.hover('', 0, 0)
    if (over) {
      over = ''
      update(state)
    }
  }
  function hover(e: PointerEvent) {
    if (!ready || e.buttons || e.pointerType === 'touch') return
    const { id, x, y } = hit(e)
    if (id !== over) {
      over = id
      update(state)
    }
    callbacks.hover(id, x, y)
  }
  canvas.addEventListener('pointerdown', press)
  canvas.addEventListener('pointerup', release)
  canvas.addEventListener('pointermove', hover)
  canvas.addEventListener('pointerleave', leave)
  canvas.addEventListener('webglcontextlost', callbacks.fail)
  controls.addEventListener('change', draw)
  const releaseMeshes = (root: T.Object3D) =>
    root.traverse((m) => {
      if (m instanceof T.Mesh || m instanceof T.LineSegments) {
        m.geometry.dispose()
        if (Array.isArray(m.material)) m.material.forEach((x) => x.dispose())
        else m.material.dispose()
      }
    })
  const loader = new GLTFLoader()
  fetchGlbs()
    .then(([mainBuf, optBuf]) =>
      Promise.all([loader.parseAsync(mainBuf.slice(0), ''), loader.parseAsync(optBuf.slice(0), '')]),
    )
    .then(
    (models) => {
      const gltf = models[0]
      gltf.scene.add(...models[1].scene.children)
      if (dead) {
        releaseMeshes(gltf.scene)
        return
      }
      scene.add(gltf.scene)
      for (const root of gltf.scene.children) {
        const id = root.userData.assembly
        if (!assemblies[id]) continue
        const box = new T.Box3().setFromObject(root)
        const point = anchors[id] ? new T.Vector3().fromArray(anchors[id]) : box.getCenter(v())
        parts.set(id, { root, box, point })
        root.traverse((m) => {
          if (!(m instanceof T.Mesh)) return
          const mat = (m.material = m.material.clone() as T.MeshStandardMaterial)
          if (mat.name === 'led') {
            mat.emissive.setHex(0xc8eeff).multiplyScalar(1.35)
          }
          if (mat.name === 'paint') mat.roughness = 0.295
          if (['signal', 'amber', 'reflect'].includes(mat.name))
            mat.emissive.copy(mat.color).multiplyScalar(0.16)
          if (mat.name === 'glass') {
            mat.opacity = 0.29
            mat.roughness = 0.105
            mat.metalness = 0.18
            mat.envMapIntensity = 1.7
          }
          m.userData = { id, alpha: mat.opacity, base: mat.color.clone(), glow: mat.emissive.clone() }
          picks.push(m as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>)
        })
      }
      if (parts.size !== Object.keys(assemblies).length) {
        callbacks.fail()
        return
      }
      ready = true
      callbacks.loaded()
      update(state, true)
    },
    (error) => {
      console.error(error)
      if (!dead) callbacks.fail()
    },
  )
  return {
    update,
    reset: (n: number) => {
      shot = n
      if (ready) fit()
    },
    dispose() {
      dead = true
      observer.disconnect()
      cancelAnimationFrame(frame)
      controls.dispose()
      canvas.removeEventListener('pointerdown', press)
      canvas.removeEventListener('pointerup', release)
      canvas.removeEventListener('pointermove', hover)
      canvas.removeEventListener('pointerleave', leave)
      canvas.removeEventListener('webglcontextlost', callbacks.fail)
      releaseMeshes(scene)
      shade.dispose()
      env.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}
