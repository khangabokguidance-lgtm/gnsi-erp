import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { getActiveStudents } from './studentQueries'
import { nowAndNext } from './timetableTools'

// ─── GNSI Class Building (3D) ───────────────────────────────────────────────
// The older class system as a building: three wings.
//   Sainik wing   — Achiever (Foundation) → Leader (Intermediate) → Champion (Advanced), one floor each
//   Navodaya wing — Umeed (Foundational) → Lakshya (Intensive), one floor each
//   Foundation wing — Udaan and Pragati (Mission Foundation batches), one floor each
// Drag to orbit, scroll to zoom, click a floor to focus it.
const BUILDING_WINGS = [
  { id: 'sainik', name: 'Sainik Wing', exam: 'AISSEE · Class 6 entry', x: -7.5, floors: [
    { name: 'Achiever', level: 'Foundation level',   color: '#2E5E4E' },
    { name: 'Leader',   level: 'Intermediate level', color: '#1F4E79' },
    { name: 'Champion', level: 'Advanced level',     color: '#B23A48' },
  ] },
  { id: 'navodaya', name: 'Navodaya Wing', exam: 'JNVST', x: 0, floors: [
    { name: 'Umeed',   level: 'Foundational track',   color: '#A05A00' },
    { name: 'Lakshya', level: 'Intensive programme',  color: '#6A2C70' },
  ] },
  { id: 'foundation', name: 'Foundation Wing', exam: 'Mission Foundation', x: 7.5, floors: [
    { name: 'Udaan',   level: 'Foundation batch', color: '#1B5E5E' },
    { name: 'Pragati', level: 'Foundation batch', color: '#4A4A00' },
  ] },
]

const FLOOR_H = 2.2, W = 6, D = 5

function drawLabel(c, text, sub) {
  const g = c.getContext('2d'); g.clearRect(0, 0, c.width, c.height)
  g.fillStyle = 'rgba(255,255,255,.92)'; g.beginPath(); g.roundRect(4, 4, 504, 152, 28); g.fill()
  g.fillStyle = '#132a4f'; g.font = 'bold 64px sans-serif'; g.textAlign = 'center'; g.fillText(text, 256, 78)
  g.fillStyle = '#555'; g.font = '34px sans-serif'; g.fillText(sub, 256, 128)
}
function labelSprite(text, sub) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 160
  drawLabel(c, text, sub)
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthTest: false }))
  s.userData.canvas = c
  s.scale.set(3.4, 1.06, 1); s.renderOrder = 10
  return s
}

// Which students belong on a floor: `batch` is the Achiever/Leader/Champion/Umeed/Lakshya split
// (sometimes saved as "Lakshya B"); Udaan/Pragati can sit in `batch` or `class_name`.
const onFloor = (st, name) => {
  const n = name.toLowerCase()
  return [st.batch, st.class_name].some(v => String(v || '').trim().toLowerCase().split(/\s+/)[0] === n)
}

// entries/now come from the Timetable page (now = { day, minutes }); both are optional.
export default function ClassBuilding3D({ entries = [], now = null }) {
  const mount = useRef(null)
  const api = useRef({})
  const [picked, setPicked] = useState(null)
  const [counts, setCounts] = useState(null)   // { Achiever: 31, ... } or null while loading / unavailable

  useEffect(() => {
    const el = mount.current
    const scene = new THREE.Scene(); scene.background = new THREE.Color('#dbe7f3')
    const cam = new THREE.PerspectiveCamera(45, 1, 0.1, 200)
    const ren = new THREE.WebGLRenderer({ antialias: true }); ren.setPixelRatio(Math.min(devicePixelRatio, 2))
    ren.shadowMap.enabled = true; el.appendChild(ren.domElement)

    scene.add(new THREE.HemisphereLight('#ffffff', '#8a9a8a', 1.1))
    const sun = new THREE.DirectionalLight('#fff4e0', 1.6); sun.position.set(10, 16, 8); sun.castShadow = true
    sun.shadow.camera.left = sun.shadow.camera.bottom = -16; sun.shadow.camera.right = sun.shadow.camera.top = 16
    scene.add(sun)
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(90, 60), new THREE.MeshStandardMaterial({ color: '#8fbf8a' }))
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground)
    // courtyard between wings
    const yard = new THREE.Mesh(new THREE.PlaneGeometry(16, D + 1), new THREE.MeshStandardMaterial({ color: '#d8cfb8' }))
    yard.rotation.x = -Math.PI / 2; yard.position.y = 0.01; scene.add(yard)

    const floors = [], sprites = {}, glass = {}
    BUILDING_WINGS.forEach(w => {
      const g = new THREE.Group(); g.position.x = w.x; scene.add(g)
      w.floors.forEach((f, i) => {
        const y = i * FLOOR_H
        const body = new THREE.Mesh(new THREE.BoxGeometry(W, FLOOR_H - 0.1, D),
          new THREE.MeshStandardMaterial({ color: f.color, roughness: .7 }))
        body.position.y = y + FLOOR_H / 2; body.castShadow = body.receiveShadow = true
        body.userData = { wing: w.name, ...f, floor: i === 0 ? 'Ground floor' : `Floor ${i}`, base: new THREE.Color(f.color) }
        g.add(body); floors.push(body)
        // slab
        const slab = new THREE.Mesh(new THREE.BoxGeometry(W + .3, .12, D + .3), new THREE.MeshStandardMaterial({ color: '#f1efe9' }))
        slab.position.y = y + FLOOR_H - .05; g.add(slab)
        // windows on the front and back
        const wm = glass[f.name] = new THREE.MeshStandardMaterial({ color: '#cfe8ff', emissive: '#7fb2e5', emissiveIntensity: .35 })
        for (let k = 0; k < 4; k++) for (const s of [1, -1]) {
          const win = new THREE.Mesh(new THREE.BoxGeometry(.9, .8, .06), wm)
          win.position.set(-2.25 + k * 1.5, y + 1.25, s * (D / 2 + .02)); g.add(win)
        }
        const lab = sprites[f.name] = labelSprite(f.name, f.level); lab.position.set(0, y + FLOOR_H / 2, D / 2 + .7); g.add(lab)
      })
      const top = w.floors.length * FLOOR_H
      const roof = new THREE.Mesh(new THREE.BoxGeometry(W + .5, .25, D + .5), new THREE.MeshStandardMaterial({ color: '#4a4f57' }))
      roof.position.y = top + .08; roof.castShadow = true; g.add(roof)
      const door = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.6, .1), new THREE.MeshStandardMaterial({ color: '#5b3a1e' }))
      door.position.set(0, .8, D / 2 + .03); g.add(door)
      const wl = labelSprite(w.name, w.exam); wl.position.set(0, top + 1.3, 0); g.add(wl)
    })

    // orbit controls (minimal, no extra deps)
    const t = { th: .6, ph: 1.05, r: 22, tgt: new THREE.Vector3(0, 2.4, 0) }
    const goal = { tgt: t.tgt.clone(), r: t.r }
    const place = () => {
      t.tgt.lerp(goal.tgt, .1); t.r += (goal.r - t.r) * .1
      cam.position.set(t.tgt.x + t.r * Math.sin(t.ph) * Math.sin(t.th), t.tgt.y + t.r * Math.cos(t.ph), t.tgt.z + t.r * Math.sin(t.ph) * Math.cos(t.th))
      cam.lookAt(t.tgt)
    }
    let drag = null, moved = 0
    const dom = ren.domElement
    dom.style.touchAction = 'none'
    const down = e => { drag = { x: e.clientX, y: e.clientY }; moved = 0 }
    const move = e => {
      if (!drag) return
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y; moved += Math.abs(dx) + Math.abs(dy)
      t.th -= dx * .008; t.ph = Math.min(1.5, Math.max(.2, t.ph - dy * .006)); drag = { x: e.clientX, y: e.clientY }
    }
    const ray = new THREE.Raycaster(), ptr = new THREE.Vector2()
    const up = e => {
      drag = null; if (moved > 5) return
      const r = dom.getBoundingClientRect()
      ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
      ray.setFromCamera(ptr, cam)
      const hit = ray.intersectObjects(floors)[0]
      if (hit) focus(hit.object); else { goal.tgt.set(0, 2.4, 0); goal.r = 22; setPicked(null); mark(null) }
    }
    const wheel = e => { e.preventDefault(); goal.r = Math.min(50, Math.max(8, goal.r + e.deltaY * .02)) }
    const mark = obj => floors.forEach(m => { m.material.emissive.set(m === obj ? '#ffffff' : '#000000'); m.material.emissiveIntensity = m === obj ? .25 : 0 })
    const focus = obj => {
      const p = new THREE.Vector3(); obj.getWorldPosition(p); goal.tgt.copy(p); goal.r = 13
      mark(obj); setPicked(obj.userData)
    }
    api.current.sprites = sprites; api.current.glass = glass
    api.current.focusByName = n => { const m = floors.find(f => f.userData.name === n); if (m) focus(m) }
    dom.addEventListener('pointerdown', down); addEventListener('pointermove', move); addEventListener('pointerup', up)
    dom.addEventListener('wheel', wheel, { passive: false })

    const resize = () => { const w = el.clientWidth, h = el.clientHeight; ren.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix() }
    resize(); const ro = new ResizeObserver(resize); ro.observe(el)
    let raf; const loop = () => { raf = requestAnimationFrame(loop); if (!drag && !api.current.picked) t.th += .0015; place(); ren.render(scene, cam) }
    loop()
    return () => {
      cancelAnimationFrame(raf); ro.disconnect()
      removeEventListener('pointermove', move); removeEventListener('pointerup', up)
      scene.traverse(o => { o.geometry?.dispose(); const m = o.material; m && (m.map?.dispose(), m.dispose()) })
      ren.dispose(); el.removeChild(ren.domElement)
    }
  }, [])
  useEffect(() => { api.current.picked = picked }, [picked])

  // live student counts (refresh every 2 min)
  useEffect(() => {
    let dead = false
    const load = () => getActiveStudents('batch,class_name,status,deleted_at').then(rows => {
      if (dead) return
      const out = {}
      BUILDING_WINGS.forEach(w => w.floors.forEach(f => { out[f.name] = rows.filter(r => onFloor(r, f.name)).length }))
      setCounts(out)
    }).catch(() => { if (!dead) setCounts(null) })
    load(); const t = setInterval(load, 120000)
    return () => { dead = true; clearInterval(t) }
  }, [])

  // what is on now / next per floor (timetable batches Udaan and Pragati)
  const live = {}
  BUILDING_WINGS.forEach(w => w.floors.forEach(f => {
    const has = entries.some(e => e.class_name === f.name)
    live[f.name] = has && now ? nowAndNext(entries, { day: now.day, batch: f.name, minutes: now.minutes }) : null
  }))
  const liveKey = JSON.stringify(Object.entries(live).map(([k, v]) => [k, v?.now?.subject_name || '', counts?.[k] ?? '']))

  // push live data into the 3D labels and window glow
  useEffect(() => {
    const { sprites, glass } = api.current
    if (!sprites) return
    BUILDING_WINGS.forEach(w => w.floors.forEach(f => {
      const sp = sprites[f.name]; if (!sp) return
      const n = counts?.[f.name], cur = live[f.name]?.now
      const sub = [n != null ? `${n} students` : f.level, cur ? cur.subject_name : null].filter(Boolean).join(' · ')
      drawLabel(sp.userData.canvas, f.name, sub); sp.material.map.needsUpdate = true
      glass[f.name].emissiveIntensity = cur ? 1.1 : .35
      glass[f.name].emissive.set(cur ? '#ffe27a' : '#7fb2e5')
    }))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveKey])

  return (
    <div style={{ position: 'relative', borderRadius: 14, overflow: 'hidden', border: '1px solid #d6dde6' }}>
      <div ref={mount} style={{ width: '100%', height: 'min(70vh, 560px)', minHeight: 360 }} />
      <div style={{ position: 'absolute', top: 10, left: 10, display: 'flex', gap: 6, flexWrap: 'wrap', maxWidth: '70%' }}>
        {BUILDING_WINGS.flatMap(w => w.floors).map(f => (
          <button key={f.name} onClick={() => api.current.focusByName(f.name)}
            style={{ background: f.color, color: '#fff', border: 0, borderRadius: 999, padding: '5px 12px', fontSize: 12, cursor: 'pointer' }}>{f.name}</button>
        ))}
      </div>
      {picked && (
        <div style={{ position: 'absolute', bottom: 10, left: 10, right: 10, background: 'rgba(255,255,255,.95)', borderLeft: `6px solid ${picked.color}`, borderRadius: 10, padding: '10px 14px', fontSize: 13 }}>
          <b style={{ fontSize: 16 }}>{picked.name}</b> · {picked.level}<br />
          {picked.wing} · {picked.floor}<br />
          <b>Students:</b> {counts ? (counts[picked.name] ?? 0) : 'not available'}
          {live[picked.name] && (<>
            <br /><b>Now:</b> {live[picked.name].now ? `${live[picked.name].now.subject_name || 'Class'}${live[picked.name].now.teacher_name ? ' · ' + live[picked.name].now.teacher_name : ''}` : 'No class right now'}
            {live[picked.name].next && <><br /><b>Next:</b> {live[picked.name].next.period_name} · {live[picked.name].next.subject_name}</>}
          </>)}
        </div>
      )}
      <div style={{ position: 'absolute', top: 10, right: 12, fontSize: 11, color: '#4a5a6a' }}>Drag to rotate · scroll to zoom · click a floor</div>
    </div>
  )
}
