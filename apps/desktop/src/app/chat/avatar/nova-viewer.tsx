import { useEffect, useRef } from 'react'
import type { Mesh, WebGLRenderer } from 'three'
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'

import { NOVA_VISEME_NAMES } from '@/lib/avatar-lipsync'
import { $avatarViseme } from '@/store/avatar'

const MODEL_URL = '/avatar/nova.glb'

// Plain glTF, not VRM (see ~/hermes-workspace/nova-avatar/README.md) — its
// lip meshes carry six hand-authored morph targets (viseme_AA/E/I/O/U/MBP +
// basis) driven directly, no VRM expression manager involved. Its own README
// notes both lip meshes should be driven together and gives the bone-axis
// conventions this file doesn't need (no bone rig animation here, morph
// targets only).
const LIP_MESH_NAMES = ['LipUpper', 'LipLower']

/**
 * Three.js canvas rendering the Nova avatar. Dynamically imports `three`
 * itself (not just this module) so the ~600KB+ library only loads once a
 * user actually enables the avatar panel. Disposes the renderer, geometry,
 * and textures on unmount — this app's chat windows can live for hours, so a
 * leaked WebGLRenderer per session-switch would compound badly.
 */
export function NovaViewer() {
  const containerRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const container = containerRef.current

    if (!container) {
      return
    }

    let disposed = false
    let raf = 0
    let renderer: WebGLRenderer | null = null
    let unsubscribeViseme: (() => void) | null = null

    void (async () => {
      const THREE = await import('three')
      const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js')

      if (disposed) {
        return
      }

      const width = container.clientWidth || 220
      const height = container.clientHeight || 280

      const scene = new THREE.Scene()
      const camera = new THREE.PerspectiveCamera(30, width / height, 0.05, 10)
      // Framed once the model loads below, via its measured bounding box —
      // Nova's rig scale isn't documented anywhere reliable enough to hardcode.

      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
      renderer.setSize(width, height)
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
      container.appendChild(renderer.domElement)

      scene.add(new THREE.AmbientLight(0xffffff, 1.2))
      const key = new THREE.DirectionalLight(0xffffff, 1.5)
      key.position.set(0.5, 2, 1.5)
      scene.add(key)

      const lipMeshes: Mesh[] = []

      try {
        const gltf = await new Promise<GLTF>((resolve, reject) => {
          new GLTFLoader().load(MODEL_URL, resolve, undefined, reject)
        })

        if (disposed) {
          gltf.scene.traverse(node => {
            const mesh = node as Mesh
            mesh.geometry?.dispose?.()
          })

          return
        }

        scene.add(gltf.scene)

        // Portrait-frame on the head: measure the loaded model instead of
        // guessing its scale/origin, then aim near the top of its bounding
        // box (the head, for a bust-style rig with feet near y=0) rather
        // than its geometric center.
        const box = new THREE.Box3().setFromObject(gltf.scene)
        const size = new THREE.Vector3()
        const center = new THREE.Vector3()
        box.getSize(size)
        box.getCenter(center)

        const headY = box.max.y - size.y * 0.12
        const distance = Math.max(size.y, size.x) * 0.9

        camera.position.set(center.x, headY, center.z + distance)
        camera.lookAt(center.x, headY, center.z)

        gltf.scene.traverse(node => {
          const mesh = node as Mesh

          if (mesh.isMesh && mesh.morphTargetDictionary && LIP_MESH_NAMES.includes(mesh.name)) {
            lipMeshes.push(mesh)
          }
        })
      } catch {
        // Missing/corrupt asset — render an empty scene rather than crash the
        // panel; the toggle button still lets the user turn the feature off.
      }

      const applyViseme = () => {
        const weights = $avatarViseme.get()

        for (const mesh of lipMeshes) {
          const dict = mesh.morphTargetDictionary!
          const influences = mesh.morphTargetInfluences!

          for (const name of NOVA_VISEME_NAMES) {
            const index = dict[name]

            if (index !== undefined) {
              influences[index] = weights[name] ?? 0
            }
          }
        }
      }

      unsubscribeViseme = $avatarViseme.subscribe(applyViseme)
      applyViseme()

      const tick = () => {
        if (disposed || !renderer) {
          return
        }

        renderer.render(scene, camera)
        raf = requestAnimationFrame(tick)
      }

      tick()
    })()

    return () => {
      disposed = true
      cancelAnimationFrame(raf)
      unsubscribeViseme?.()

      if (renderer) {
        renderer.dispose()
        renderer.forceContextLoss()
        renderer.domElement.remove()
      }
    }
  }, [])

  return <div className="size-full" ref={containerRef} />
}
