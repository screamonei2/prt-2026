import * as OGL from "https://esm.sh/ogl@0.0.99?bundle"
import * as THREE from "https://esm.sh/three@0.160.0"
import { FBXLoader } from "https://esm.sh/three@0.160.0/examples/jsm/loaders/FBXLoader.js"
import { useEffect, useRef, useState } from "react"
import { addPropertyControls, ControlType, RenderTarget } from "framer"

const {
    Renderer,
    Geometry,
    Program,
    Mesh,
    Camera,
    Vec3,
    RenderTarget: OGLRenderTarget,
} = OGL

/**
 * @framerSupportedLayoutWidth any-prefer-fixed
 * @framerSupportedLayoutHeight any-prefer-fixed
 * @framerIntrinsicWidth 800
 * @framerIntrinsicHeight 600
 */

export default function Import_3D(props) {
    const {
        objFile,
        fbxFile,
        autoRotate = true,
        // ── Rotation speeds per axis (degrees/s) ──
        rotateSpeedX = 0,
        rotateSpeedY = 25,
        rotateSpeedZ = 0,
        color = "#ffffff",
        fitSize = 1,
        wireframe = false,

        // background
        background = "#000000",

        // Post FX
        effectsEnabled = true,
        effectMode = "glow",
        qualityScale = 1.0,
        chromaOffset = 1.25,
        chromaRadial = true,
        glowStrength = 0.85,
        glowThreshold = 0.75,
        glowRadius = 1.5,
        asciiCell = 8,
        asciiForeground = "#ffffff",
        asciiBackground = "#000000",

        // Stop motion in Framer editor
        stopMotionInEditor = false,
    } = props

    const wrapRef = useRef(null)
    const canvasRef = useRef(null)
    const rafRef = useRef(0)
    const roRef = useRef(null)
    const visibleRef = useRef(true)
    const [status, setStatus] = useState("")

    const sceneRef = useRef({
        renderer: null,
        gl: null,
        camera: null,
        meshesSolid: [],
        meshesWire: [],
        // ── Accumulated rotation per axis ──
        rotX: 0,
        rotY: 0,
        rotZ: 0,
        // ── Orbit drag deltas (added on top of auto-rotation) ──
        dragYaw: 0,
        dragPitch: 0,
        last: 0,
        radius: 2.0,
        dragging: false,
        pointerId: null,
        lastX: 0,
        lastY: 0,
        bs: 0,
        fs: 1,
        lastW: 0,
        lastH: 0,
        needsRefit: false,
        rtScene: null,
        postMesh: null,
        postProg: null,
        sizeX: 0,
        sizeY: 0,
        dpr: 1,
        timeSeed: 0,
    })

    const settingsRef = useRef({
        autoRotate,
        rotateSpeedX,
        rotateSpeedY,
        rotateSpeedZ,
        wireframe,
        color,
        background,
        effectsEnabled,
        effectMode,
        qualityScale,
        chromaOffset,
        chromaRadial,
        glowStrength,
        glowThreshold,
        glowRadius,
        asciiCell,
        asciiForeground,
        asciiBackground,
        stopMotionInEditor,
    })
    settingsRef.current = {
        autoRotate,
        rotateSpeedX,
        rotateSpeedY,
        rotateSpeedZ,
        wireframe,
        color,
        background,
        effectsEnabled,
        effectMode,
        qualityScale,
        chromaOffset,
        chromaRadial,
        glowStrength,
        glowThreshold,
        glowRadius,
        asciiCell,
        asciiForeground,
        asciiBackground,
        stopMotionInEditor,
    }

    // ---------- Init renderer, camera, post FX, loop ----------
    useEffect(() => {
        const canvas = canvasRef.current
        if (!canvas) return

        const renderer = new Renderer({
            canvas,
            antialias: true,
            alpha: true,
            premultipliedAlpha: true,
        })
        const gl = renderer.gl
        const bgInit = hexToRGBf(settingsRef.current.background)
        gl.enable(gl.DEPTH_TEST)
        gl.clearColor(bgInit[0], bgInit[1], bgInit[2], 1)

        const camera = new Camera(gl, { fov: 45 })
        camera.position.set(0, 0, sceneRef.current.radius)
        camera.lookAt([0, 0, 0])

        // Fullscreen quad for post-processing
        const fsGeom = new Geometry(gl, {
            position: {
                size: 2,
                data: new Float32Array([-1, -1, 3, -1, -1, 3]),
            },
        })

        const postProg = new Program(gl, {
            vertex: POST_VERT,
            fragment: POST_FRAG,
            uniforms: {
                tScene: { value: null },
                uResolution: { value: [1, 1] },
                uInvRes: { value: [1, 1] },
                uEffects: {
                    value: settingsRef.current.effectsEnabled ? 1.0 : 0.0,
                },
                uMode: { value: modeToInt(settingsRef.current.effectMode) },
                uChromaPx: { value: settingsRef.current.chromaOffset },
                uChromaRadial: {
                    value: settingsRef.current.chromaRadial ? 1.0 : 0.0,
                },
                uGlowK: { value: settingsRef.current.glowStrength },
                uGlowTh: { value: settingsRef.current.glowThreshold },
                uGlowRad: { value: settingsRef.current.glowRadius },
                uAsciiCell: {
                    value: Math.max(
                        4,
                        Math.floor(settingsRef.current.asciiCell)
                    ),
                },
                uAsciiFg: {
                    value: hexToRGBf(settingsRef.current.asciiForeground),
                },
                uAsciiBg: {
                    value: hexToRGBf(settingsRef.current.asciiBackground),
                },
                uSceneBg: { value: bgInit },
                uSeed: { value: 0.0 },
            },
            depthTest: false,
            depthWrite: false,
            transparent: true,
        })
        const postMesh = new Mesh(gl, { geometry: fsGeom, program: postProg })

        sceneRef.current.renderer = renderer
        sceneRef.current.gl = gl
        sceneRef.current.camera = camera
        sceneRef.current.postProg = postProg
        sceneRef.current.postMesh = postMesh
        sceneRef.current.last = performance.now()
        sceneRef.current.timeSeed = sceneRef.current.last

        const ensureRT = (w, h, dpr, q) => {
            const sw = Math.max(
                2,
                Math.floor(w * dpr * Math.max(0.5, Math.min(1, q)))
            )
            const sh = Math.max(
                2,
                Math.floor(h * dpr * Math.max(0.5, Math.min(1, q)))
            )
            if (
                !sceneRef.current.rtScene ||
                sceneRef.current.sizeX !== sw ||
                sceneRef.current.sizeY !== sh
            ) {
                sceneRef.current.rtScene?.dispose?.()
                sceneRef.current.rtScene = new OGLRenderTarget(gl, {
                    width: sw,
                    height: sh,
                })
                sceneRef.current.sizeX = sw
                sceneRef.current.sizeY = sh
                postProg.uniforms.uResolution.value = [sw, sh]
                postProg.uniforms.uInvRes.value = [1 / sw, 1 / sh]
            }
        }

        const recomputeByRect = (rect, dprOverride?: number) => {
            const dpr =
                dprOverride !== undefined
                    ? dprOverride
                    : Math.min(window.devicePixelRatio || 1, 2)
            renderer.setSize(rect.width * dpr, rect.height * dpr)
            canvas.style.width = rect.width + "px"
            canvas.style.height = rect.height + "px"
            const aspect = Math.max(1, rect.width) / Math.max(1, rect.height)
            camera.perspective({ aspect })
            ensureRT(
                rect.width,
                rect.height,
                dpr,
                settingsRef.current.qualityScale
            )
            sceneRef.current.lastW = rect.width
            sceneRef.current.lastH = rect.height
            sceneRef.current.dpr = dpr

            if (sceneRef.current.bs > 0) {
                const vFov = (camera.fov * Math.PI) / 180
                const hFov = 2 * Math.atan(Math.tan(vFov / 2) * aspect)
                const rV = sceneRef.current.bs / Math.sin(vFov / 2)
                const rH = sceneRef.current.bs / Math.sin(hFov / 2)
                sceneRef.current.radius =
                    (1.2 * Math.max(rV, rH)) / (sceneRef.current.fs || 1)
                camera.near = Math.max(0.01, sceneRef.current.radius / 100)
                camera.far = Math.max(10, sceneRef.current.radius * 10)
                camera.perspective({ aspect })
            }
        }

        const onResize = () => {
            if (!wrapRef.current) return
            const rect = wrapRef.current.getBoundingClientRect()
            if (rect.width && rect.height) recomputeByRect(rect)
        }

        let io = null
        if (typeof window !== "undefined" && "IntersectionObserver" in window) {
            if (wrapRef.current) {
                io = new IntersectionObserver(
                    (entries) => {
                        for (const entry of entries) {
                            if (entry.target === wrapRef.current) {
                                visibleRef.current =
                                    entry.isIntersecting &&
                                    entry.intersectionRatio > 0.01
                            }
                        }
                    },
                    { threshold: 0.01 }
                )
                io.observe(wrapRef.current)
            }
        }

        // ── Reusable matrix helpers (avoids allocations in hot loop) ──
        // We compose 3 Euler rotations: Ry * Rx * Rz applied to camera position.
        // Rather than orbit math, we apply the full rotation matrix to all meshes
        // via a model transform. OGL Mesh does not expose rotation directly, so we
        // compute a rotation matrix and upload it as a uniform, OR we orbit the camera.
        // Here we use the camera-orbit approach extended to 3-axis:
        //   position = R(yaw,pitch,roll) * [0, 0, radius]
        // where yaw≡rotY, pitch≡rotX, roll≡rotZ are accumulated angles.
        // Camera up vector is derived from the roll angle so viewport roll is visual.

        const loop = () => {
            rafRef.current = requestAnimationFrame(loop)

            const st = sceneRef.current
            const cfg = settingsRef.current
            const glLocal = st.gl
            if (!glLocal) return

            const isCanvas = RenderTarget.current() === RenderTarget.canvas

            if (!visibleRef.current && !isCanvas) return

            // Handle resize + DPR changes
            if (wrapRef.current) {
                const r = wrapRef.current.getBoundingClientRect()
                const dprCurrent = Math.min(window.devicePixelRatio || 1, 2)
                const sizeChanged =
                    Math.abs(r.width - st.lastW) > 0.5 ||
                    Math.abs(r.height - st.lastH) > 0.5
                const dprChanged = Math.abs(dprCurrent - (st.dpr || 1)) > 0.01
                if (r.width && r.height && (sizeChanged || dprChanged)) {
                    recomputeByRect(
                        sizeChanged ? r : { width: st.lastW, height: st.lastH },
                        dprCurrent
                    )
                }
            }

            const now = performance.now()
            const stopInEditor = isCanvas && cfg.stopMotionInEditor

            let dt = Math.max(0, Math.min(0.05, (now - st.last) / 1000))
            if (stopInEditor) {
                dt = 0
            } else {
                st.last = now
            }

            const bg = hexToRGBf(cfg.background)
            glLocal.clearColor(bg[0], bg[1], bg[2], 1)

            // ── Accumulate 3-axis rotation ──
            // Each axis is driven by its own speed prop (°/s → rad/frame).
            // Drag interaction adds to rotY (yaw) and rotX (pitch) via dragYaw/dragPitch.
            if (!st.dragging && cfg.autoRotate && !stopInEditor) {
                if (cfg.rotateSpeedX)
                    st.rotX += ((cfg.rotateSpeedX * Math.PI) / 180) * dt
                if (cfg.rotateSpeedY)
                    st.rotY += ((cfg.rotateSpeedY * Math.PI) / 180) * dt
                if (cfg.rotateSpeedZ)
                    st.rotZ += ((cfg.rotateSpeedZ * Math.PI) / 180) * dt
            }

            // Final Euler angles: auto-rotation + drag offset
            const pitch = clamp(
                st.rotX + st.dragPitch,
                -Math.PI / 2 + 0.001,
                Math.PI / 2 - 0.001
            )
            const yaw = st.rotY + st.dragYaw
            const roll = st.rotZ

            // ── Camera orbit from Euler (ZYX order: roll → yaw → pitch) ──
            // Position on sphere surface:
            const r = st.radius
            const cp = Math.cos(pitch)
            const sp = Math.sin(pitch)
            const cy = Math.cos(yaw)
            const sy = Math.sin(yaw)

            st.camera.position.set(r * cp * sy, r * sp, r * cp * cy)
            st.camera.lookAt([0, 0, 0])

            // ── Apply roll to the camera's up vector ──
            // Default up is [0,1,0]; we rotate it around the view direction by roll.
            const cr = Math.cos(roll)
            const sr = Math.sin(roll)
            // Right vector in XZ plane (perpendicular to look direction)
            const rightX = cy
            const rightY = 0
            const rightZ = -sy
            // Standard up
            const upX = -sp * sy
            const upY = cp
            const upZ = -sp * cy
            // Rolled up = up*cos(roll) + right*sin(roll)
            st.camera.up.set(
                upX * cr + rightX * sr,
                upY * cr + rightY * sr,
                upZ * cr + rightZ * sr
            )

            const meshes = cfg.wireframe ? st.meshesWire : st.meshesSolid

            if (!stopInEditor) st.timeSeed = now
            const timeForSeed = st.timeSeed

            if (cfg.effectsEnabled && st.rtScene && st.postMesh) {
                const tw = st.sizeX || glLocal.drawingBufferWidth
                const th = st.sizeY || glLocal.drawingBufferHeight
                glLocal.viewport(0, 0, tw, th)
                glLocal.clear(
                    glLocal.COLOR_BUFFER_BIT | glLocal.DEPTH_BUFFER_BIT
                )
                for (const m of meshes)
                    st.renderer.render({
                        scene: m,
                        camera: st.camera,
                        target: st.rtScene,
                    })

                const U = st.postProg.uniforms
                U.tScene.value = st.rtScene.texture
                U.uEffects.value = cfg.effectsEnabled ? 1.0 : 0.0
                U.uMode.value = modeToInt(cfg.effectMode)
                U.uChromaPx.value = cfg.chromaOffset
                U.uChromaRadial.value = cfg.chromaRadial ? 1.0 : 0.0
                U.uGlowK.value = cfg.glowStrength
                U.uGlowTh.value = cfg.glowThreshold
                U.uGlowRad.value = cfg.glowRadius
                U.uAsciiCell.value = Math.max(4, Math.floor(cfg.asciiCell))
                U.uAsciiFg.value = hexToRGBf(cfg.asciiForeground)
                U.uAsciiBg.value = hexToRGBf(cfg.asciiBackground)
                U.uSceneBg.value = bg
                const seedStep = Math.floor(timeForSeed / 3000)
                U.uSeed.value = seedStep

                glLocal.viewport(
                    0,
                    0,
                    glLocal.drawingBufferWidth,
                    glLocal.drawingBufferHeight
                )
                glLocal.disable(glLocal.DEPTH_TEST)
                st.renderer.render({ scene: st.postMesh })
                glLocal.enable(glLocal.DEPTH_TEST)
            } else {
                glLocal.viewport(
                    0,
                    0,
                    glLocal.drawingBufferWidth,
                    glLocal.drawingBufferHeight
                )
                glLocal.clear(
                    glLocal.COLOR_BUFFER_BIT | glLocal.DEPTH_BUFFER_BIT
                )
                for (const m of meshes)
                    st.renderer.render({ scene: m, camera: st.camera })
            }
        }

        // ── Pointer / drag controls (yaw + pitch, same as before) ──
        const onDown = (e) => {
            e.preventDefault()
            const st = sceneRef.current
            st.dragging = true
            st.pointerId = e.pointerId ?? null
            const clientX =
                e.clientX ??
                (e.touches && e.touches[0] && e.touches[0].clientX) ??
                0
            const clientY =
                e.clientY ??
                (e.touches && e.touches[0] && e.touches[0].clientY) ??
                0
            st.lastX = clientX
            st.lastY = clientY
            canvas.setPointerCapture?.(e.pointerId ?? 0)
            if (wrapRef.current) wrapRef.current.style.cursor = "grabbing"
        }
        const onMove = (e) => {
            const st = sceneRef.current
            if (!st.dragging) return
            const clientX =
                e.clientX ??
                (e.touches && e.touches[0] && e.touches[0].clientX) ??
                st.lastX
            const clientY =
                e.clientY ??
                (e.touches && e.touches[0] && e.touches[0].clientY) ??
                st.lastY
            const dx = clientX - st.lastX
            const dy = clientY - st.lastY
            st.lastX = clientX
            st.lastY = clientY
            const sens = 0.005
            st.dragYaw += dx * sens
            st.dragPitch = clamp(
                st.dragPitch + dy * sens,
                -Math.PI / 2 + 0.001,
                Math.PI / 2 - 0.001
            )
        }
        const endDrag = () => {
            const st = sceneRef.current
            st.dragging = false
            st.pointerId = null
            if (wrapRef.current) wrapRef.current.style.cursor = "grab"
        }

        canvas.addEventListener("pointerdown", onDown, { passive: false })
        canvas.addEventListener("pointermove", onMove, { passive: false })
        canvas.addEventListener("pointerup", endDrag)
        canvas.addEventListener("pointercancel", endDrag)
        canvas.addEventListener("contextmenu", (e) => e.preventDefault())
        canvas.style.touchAction = "none"
        if (wrapRef.current) wrapRef.current.style.touchAction = "none"

        window.addEventListener("resize", onResize)
        roRef.current = new ResizeObserver(onResize)
        if (wrapRef.current) roRef.current.observe(wrapRef.current)
        onResize()
        loop()

        return () => {
            cancelAnimationFrame(rafRef.current)
            window.removeEventListener("resize", onResize)
            try {
                roRef.current?.disconnect()
            } catch {}
            try {
                canvas.removeEventListener("pointerdown", onDown)
                canvas.removeEventListener("pointermove", onMove)
                canvas.removeEventListener("pointerup", endDrag)
                canvas.removeEventListener("pointercancel", endDrag)
            } catch {}
            try {
                gl.getExtension("WEBGL_lose_context")?.loseContext()
            } catch {}
            if (io) {
                try {
                    io.disconnect()
                } catch {}
            }
        }
    }, [])

    // ---------- Rebuild scene on OBJ/FBX/fitSize ----------
    useEffect(() => {
        let killed = false
        const run = async () => {
            const url = fbxFile || objFile
            if (!url) {
                setStatus("OBJ or FBX required")
                return
            }
            setStatus("Loading…")

            const st = sceneRef.current
            const gl = st.gl
            if (!gl) {
                setStatus("WebGL not ready")
                return
            }

            st.meshesSolid = []
            st.meshesWire = []

            let groups = []
            if (fbxFile) groups = await loadFBXGroups(fbxFile)
            else {
                const objText = await fetch(objFile).then((r) => r.text())
                groups = parseOBJ(objText)
            }
            if (!groups.length) throw new Error("Empty geometry")

            const bbox = computeBBox(groups)
            const center = [
                (bbox.min[0] + bbox.max[0]) / 2,
                (bbox.min[1] + bbox.max[1]) / 2,
                (bbox.min[2] + bbox.max[2]) / 2,
            ]
            const size = [
                bbox.max[0] - bbox.min[0],
                bbox.max[1] - bbox.min[1],
                bbox.max[2] - bbox.min[2],
            ]
            const longest = Math.max(size[0], size[1], size[2]) || 1
            const fs = Math.max(0.01, fitSize || 1)
            const baseScale = 1 / longest
            const modelScale = baseScale * fs

            const sx = size[0] * baseScale
            const sy = size[1] * baseScale
            const sz = size[2] * baseScale
            const bs = 0.5 * Math.hypot(sx, sy, sz)
            st.bs = bs
            st.fs = fs
            st.needsRefit = true

            const rect = wrapRef.current?.getBoundingClientRect() || {
                width: 1,
                height: 1,
            }
            const aspect = rect.height > 0 ? rect.width / rect.height : 1
            const vFov = (st.camera.fov * Math.PI) / 180
            const hFov = 2 * Math.atan(Math.tan(vFov / 2) * aspect)
            const rV = bs / Math.sin(vFov / 2)
            const rH = bs / Math.sin(hFov / 2)
            st.radius = (1.2 * Math.max(rV, rH)) / fs
            st.camera.near = Math.max(0.01, st.radius / 100)
            st.camera.far = Math.max(10, st.radius * 10)
            st.camera.perspective({ aspect })

            st.lastW = 0
            st.lastH = 0

            // Reset all rotation accumulators on new model load
            st.rotX = 0
            st.rotY = 0
            st.rotZ = 0
            st.dragYaw = 0
            st.dragPitch = 0

            const lightDir = new Vec3(0.4, 0.8, 0.6).normalize()
            const lightDir2 = new Vec3(-0.3, -1.0, 0.4).normalize()
            const kd = hexToRGBf(settingsRef.current.color)
            const uAmbient = 0.2
            const uL1 = 0.8
            const uL2 = 0.5

            for (const g of groups) {
                const positions = new Float32Array(g.positions.length)
                for (let i = 0; i < g.positions.length; i += 3) {
                    positions[i + 0] =
                        (g.positions[i + 0] - center[0]) * modelScale
                    positions[i + 1] =
                        (g.positions[i + 1] - center[1]) * modelScale
                    positions[i + 2] =
                        (g.positions[i + 2] - center[2]) * modelScale
                }

                let normals = null
                if (g.normals && g.normals.length)
                    normals = new Float32Array(g.normals)
                else normals = generateFlatNormals(positions)

                const geomSolid = new Geometry(gl, {
                    position: { size: 3, data: positions },
                    normal: { size: 3, data: normals },
                })
                const progSolid = new Program(gl, {
                    vertex: VERT,
                    fragment: FRAG,
                    uniforms: {
                        uKd: { value: kd },
                        uLightDir: { value: lightDir },
                        uLightDir2: { value: lightDir2 },
                        uL1: { value: uL1 },
                        uL2: { value: uL2 },
                        uAmbient: { value: uAmbient },
                    },
                })
                st.meshesSolid.push(
                    new Mesh(gl, { geometry: geomSolid, program: progSolid })
                )

                const wirePos = buildWirePositions(positions)
                const geomWire = new Geometry(gl, {
                    position: { size: 3, data: wirePos },
                })
                const progWire = new Program(gl, {
                    vertex: LINE_VERT,
                    fragment: LINE_FRAG,
                    uniforms: { uColor: { value: kd } },
                })
                st.meshesWire.push(
                    new Mesh(gl, {
                        geometry: geomWire,
                        program: progWire,
                        mode: gl.LINES,
                    })
                )
            }

            setStatus("")
            if (killed) return
        }

        run().catch((e) => {
            console.error(e)
            setStatus(e?.message || "Load error")
        })
        return () => {
            killed = true
        }
    }, [objFile, fbxFile, fitSize])

    // ---------- Color updates / refit ----------
    useEffect(() => {
        const st = sceneRef.current
        if (st.needsRefit && wrapRef.current && st.bs > 0) {
            const rect = wrapRef.current.getBoundingClientRect()
            const dpr = Math.min(window.devicePixelRatio || 1, 2)
            st.renderer.setSize(rect.width * dpr, rect.height * dpr)
            if (canvasRef.current) {
                canvasRef.current.style.width = rect.width + "px"
                canvasRef.current.style.height = rect.height + "px"
            }
            const aspect = Math.max(1, rect.width) / Math.max(1, rect.height)
            const vFov = (st.camera.fov * Math.PI) / 180
            const hFov = 2 * Math.atan(Math.tan(vFov / 2) * aspect)
            const rV = st.bs / Math.sin(vFov / 2)
            const rH = st.bs / Math.sin(hFov / 2)
            st.radius = (1.2 * Math.max(rV, rH)) / (st.fs || 1)
            st.camera.near = Math.max(0.01, st.radius / 100)
            st.camera.far = Math.max(10, st.radius * 10)
            st.camera.perspective({ aspect })
            st.lastW = rect.width
            st.lastH = rect.height
            st.dpr = dpr
            st.needsRefit = false
        }
        if (!st.meshesSolid.length && !st.meshesWire.length) return
        const kd = hexToRGBf(settingsRef.current.color)
        for (const m of st.meshesSolid)
            if (m.program?.uniforms?.uKd) m.program.uniforms.uKd.value = kd
        for (const m of st.meshesWire)
            if (m.program?.uniforms?.uColor)
                m.program.uniforms.uColor.value = kd
    }, [color])

    return (
        <div
            ref={wrapRef}
            style={{
                width: "100%",
                height: "100%",
                position: "relative",
                cursor: "grab",
            }}
        >
            <canvas
                ref={canvasRef}
                style={{
                    display: "block",
                    background: "transparent",
                    width: "100%",
                    height: "100%",
                }}
            />
            {status && (
                <div
                    style={{
                        position: "absolute",
                        left: 8,
                        bottom: 8,
                        padding: "6px 8px",
                        fontSize: 12,
                        background: "rgba(0,0,0,0.6)",
                        color: "#fff",
                        borderRadius: 6,
                    }}
                >
                    {status}
                </div>
            )}
        </div>
    )
}

/* ---------------- Shaders ---------------- */
const VERT = `
precision highp float;
attribute vec3 position;
attribute vec3 normal;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
varying vec3 vNormal;
void main(){
  vNormal = normalize((viewMatrix * vec4(normal, 0.0)).xyz);
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
}
`

const FRAG = `
precision highp float;
varying vec3 vNormal;
uniform vec3 uKd;
uniform vec3 uLightDir;
uniform vec3 uLightDir2;
uniform float uL1;
uniform float uL2;
uniform float uAmbient;
void main(){
  vec3 N = normalize(vNormal);
  float ndl1 = max(dot(N, normalize(uLightDir)), 0.0);
  float ndl2 = max(dot(N, normalize(uLightDir2)), 0.0);
  vec3 color = uKd * (uAmbient + uL1 * ndl1 + uL2 * ndl2);
  gl_FragColor = vec4(color, 1.0);
}
`

const LINE_VERT = `
precision highp float;
attribute vec3 position;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
void main(){
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
}
`
const LINE_FRAG = `
precision highp float;
uniform vec3 uColor;
void main(){ gl_FragColor = vec4(uColor, 1.0); }
`

/* ---------------- Post shaders ---------------- */
const POST_VERT = `
precision highp float;
attribute vec2 position;
varying vec2 vUv;
void main(){
  vUv = position * 0.5 + 0.5;
  gl_Position = vec4(position, 0.0, 1.0);
}
`

const POST_FRAG = `
precision highp float;
uniform sampler2D tScene;
uniform vec2 uResolution, uInvRes;
uniform float uEffects;
uniform float uMode;
uniform float uChromaPx, uChromaRadial;
uniform float uGlowK, uGlowTh, uGlowRad;
uniform float uAsciiCell;
uniform vec3 uAsciiFg, uAsciiBg;
uniform vec3 uSceneBg;
uniform float uSeed;
varying vec2 vUv;

vec3 texSample(vec2 uv){ return texture2D(tScene, uv).rgb; }
float luma(vec3 c){ return dot(c, vec3(0.2126,0.7152,0.0722)); }

vec3 blur9(vec2 uv, vec2 px, float rad){
  vec2 r = px * rad;
  vec3 c = texSample(uv) * 0.227027;
  c += texSample(uv + vec2( 1.384615, 0.0)*r) * 0.316216;
  c += texSample(uv + vec2(-1.384615, 0.0)*r) * 0.316216;
  c += texSample(uv + vec2(0.0,  1.384615)*r) * 0.316216;
  c += texSample(uv + vec2(0.0, -1.384615)*r) * 0.316216;
  return c;
}

vec3 effectChroma(vec2 uv){
  vec2 dir = (uChromaRadial>0.5) ? (uv - 0.5) : vec2(1.0,0.0);
  float d = length(uv - 0.5);
  float k = (uChromaRadial>0.5) ? d : 1.0;
  vec2 off = uInvRes * uChromaPx * k;
  float r = texture2D(tScene, uv + dir* off).r;
  float g = texture2D(tScene, uv).g;
  float b = texture2D(tScene, uv - dir* off).b;
  return vec3(r,g,b);
}

vec3 effectGlow(vec2 uv){
  vec3 base = texSample(uv);
  vec3 blurred = blur9(uv, uInvRes, uGlowRad);
  vec3 glow = max(blurred - vec3(uGlowTh), vec3(0.0));
  return base + glow * uGlowK;
}

float digitMask(int digit, int index){
  if (digit == 0){
    if (index==0 || index==1 || index==2 ||
        index==3 || index==5 ||
        index==6 || index==8 ||
        index==9 || index==11 ||
        index==12 || index==13 || index==14) return 1.0;
    return 0.0;
  } else if (digit == 1){
    if (index==2 || index==5 || index==8 || index==11 || index==14) return 1.0;
    return 0.0;
  } else if (digit == 2){
    if (index==0 || index==1 || index==2 ||
        index==5 ||
        index==6 || index==7 || index==8 ||
        index==9 ||
        index==12 || index==13 || index==14) return 1.0;
    return 0.0;
  } else if (digit == 3){
    if (index==0 || index==1 || index==2 ||
        index==5 ||
        index==6 || index==7 || index==8 ||
        index==11 ||
        index==12 || index==13 || index==14) return 1.0;
    return 0.0;
  } else if (digit == 4){
    if (index==0 || index==2 ||
        index==3 || index==5 ||
        index==6 || index==7 || index==8 ||
        index==11 ||
        index==14) return 1.0;
    return 0.0;
  } else if (digit == 5){
    if (index==0 || index==1 || index==2 ||
        index==3 ||
        index==6 || index==7 || index==8 ||
        index==11 ||
        index==12 || index==13 || index==14) return 1.0;
    return 0.0;
  } else if (digit == 6){
    if (index==0 || index==1 || index==2 ||
        index==3 ||
        index==6 || index==7 || index==8 ||
        index==9 || index==11 ||
        index==12 || index==13 || index==14) return 1.0;
    return 0.0;
  } else if (digit == 7){
    if (index==0 || index==1 || index==2 ||
        index==5 ||
        index==8 ||
        index==11 ||
        index==14) return 1.0;
    return 0.0;
  } else if (digit == 8){
    if (index==0 || index==1 || index==2 ||
        index==3 || index==5 ||
        index==6 || index==7 || index==8 ||
        index==9 || index==11 ||
        index==12 || index==13 || index==14) return 1.0;
    return 0.0;
  } else if (digit == 9){
    if (index==0 || index==1 || index==2 ||
        index==3 || index==5 ||
        index==6 || index==7 || index==8 ||
        index==11 ||
        index==12 || index==13 || index==14) return 1.0;
    return 0.0;
  }
  return 0.0;
}

vec3 effectAscii(vec2 uv){
  float cell = max(4.0, floor(uAsciiCell));
  vec2 pixel = uv * uResolution;
  vec2 grid = floor(pixel / cell);
  vec2 sampleUV = (grid + 0.5) * cell * uInvRes;
  vec3 c = texSample(sampleUV);

  float diffBg = length(c - uSceneBg);
  if (diffBg < 0.02) {
    return c;
  }

  vec2 local = fract(pixel / cell);
  float d = luma(c);
  int level = int(floor(d * 10.0));
  if (level < 0) level = 0;
  if (level > 9) level = 9;

  int digit = level;

  float rnd = fract(sin(dot(grid, vec2(12.9898,78.233)) + uSeed*6.28318) * 43758.5453);
  int rndOffset = int(floor(rnd * 3.0)) - 1;
  digit = digit + rndOffset;
  if (digit < 0) digit = 0;
  if (digit > 9) digit = 9;

  float cols = 3.0;
  float rows = 5.0;
  int cx = int(floor(local.x * cols));
  int cy = int(floor(local.y * rows));
  if (cx < 0) cx = 0;
  if (cx > 2) cx = 2;
  if (cy < 0) cy = 0;
  if (cy > 4) cy = 4;
  int idx = cy * 3 + cx;

  float mask = digitMask(digit, idx);
  return mix(uAsciiBg, uAsciiFg, mask);
}

void main(){
  vec3 col = texSample(vUv);
  if(uEffects>0.5){
    if(uMode<1.5 && uMode>0.5) col = effectChroma(vUv);
    else if(uMode<2.5 && uMode>1.5) col = effectGlow(vUv);
    else if(uMode<3.5 && uMode>2.5) col = effectAscii(vUv);
  }
  gl_FragColor = vec4(col, 1.0);
}
`

/* ---------------- OBJ parser ---------------- */
function parseOBJ(text) {
    const lines = text.split("\n")
    const V = [],
        VT = [],
        VN = []
    const groups = []
    let current = newGroup("")
    for (let raw of lines) {
        const line = raw.trim()
        if (!line || line.startsWith("#")) continue
        const parts = line.split(/\s+/)
        const key = parts[0]
        const rest = parts.slice(1)
        if (key === "v") V.push(rest.map(Number))
        else if (key === "vt") VT.push(rest.map(Number))
        else if (key === "vn") VN.push(rest.map(Number))
        else if (key === "usemtl") {
            if (current.positions.length) groups.push(current)
            current = newGroup(rest.join(" "))
        } else if (key === "f") {
            const verts = rest.map(parseOBJVertex)
            for (let i = 1; i + 1 < verts.length; i++)
                tri(current, verts[0], verts[i], verts[i + 1], V, VT, VN)
        }
    }
    if (current.positions.length) groups.push(current)
    return groups
}
function newGroup(material) {
    return { material: material || "", positions: [], normals: [], uvs: [] }
}
function parseOBJVertex(tok) {
    const parts = tok.split("/")
    const v = parts[0],
        vt = parts[1],
        vn = parts[2]
    return {
        v: parseIndex(v),
        vt: vt ? parseIndex(vt) : null,
        vn: vn ? parseIndex(vn) : null,
    }
}
function parseIndex(s) {
    if (!s) return null
    const i = parseInt(s, 10)
    return Number.isNaN(i) ? null : i
}
function tri(out, a, b, c, V, VT, VN) {
    for (const it of [a, b, c]) {
        const vi = it.v > 0 ? it.v - 1 : V.length + it.v
        const pv = V[vi] || [0, 0, 0]
        out.positions.push(pv[0], pv[1], pv[2])
        if (it.vn != null) {
            const ni = it.vn > 0 ? it.vn - 1 : VN.length + it.vn
            const nv = VN[ni] || [0, 0, 1]
            out.normals.push(nv[0], nv[1], nv[2])
        }
        if (it.vt != null) {
            const ti = it.vt > 0 ? it.vt - 1 : VT.length + it.vt
            const tv = VT[ti] || [0, 0]
            out.uvs.push(tv[0], tv[1])
        }
    }
}
function computeBBox(groups) {
    const min = [Infinity, Infinity, Infinity]
    const max = [-Infinity, -Infinity, -Infinity]
    for (const g of groups) {
        const p = g.positions
        for (let i = 0; i < p.length; i += 3) {
            const x = p[i],
                y = p[i + 1],
                z = p[i + 2]
            if (x < min[0]) min[0] = x
            if (y < min[1]) min[1] = y
            if (z < min[2]) min[2] = z
            if (x > max[0]) max[0] = x
            if (y > max[1]) max[1] = y
            if (z > max[2]) max[2] = z
        }
    }
    return { min, max }
}

/* ---------------- FBX -> groups ---------------- */
async function loadFBXGroups(url) {
    const loader = new FBXLoader()
    const obj = await loader.loadAsync(url)
    obj.updateMatrixWorld(true)

    const groups = []
    const v = new THREE.Vector3()
    const n = new THREE.Vector3()
    const nMat = new THREE.Matrix3()

    obj.traverse((node) => {
        if (node && node.isMesh && node.geometry) {
            const geom = node.geometry
            const posAttr = geom.getAttribute("position")
            if (!posAttr) return

            const normAttr = geom.getAttribute("normal")
            const uvAttr = geom.getAttribute("uv")
            const index = geom.index ? geom.index.array : null

            const positions = []
            const normals = []
            const uvs = []

            nMat.getNormalMatrix(node.matrixWorld)

            const pushVertex = (i) => {
                v.fromBufferAttribute(posAttr, i).applyMatrix4(node.matrixWorld)
                positions.push(v.x, v.y, v.z)

                if (normAttr) {
                    n.fromBufferAttribute(normAttr, i)
                        .applyMatrix3(nMat)
                        .normalize()
                    normals.push(n.x, n.y, n.z)
                }
                if (uvAttr) uvs.push(uvAttr.getX(i), uvAttr.getY(i))
            }

            if (index) {
                for (let i = 0; i < index.length; i += 3) {
                    pushVertex(index[i + 0])
                    pushVertex(index[i + 1])
                    pushVertex(index[i + 2])
                }
            } else {
                for (let i = 0; i < posAttr.count; i += 3) {
                    pushVertex(i + 0)
                    pushVertex(i + 1)
                    pushVertex(i + 2)
                }
            }

            groups.push({ material: "", positions, normals, uvs })
        }
    })

    return groups
}

/* ---------------- Helpers ---------------- */
function hexToRGBf(hex) {
    if (!hex) return [1, 1, 1]
    const s = String(hex).trim()
    if (s[0] === "#") {
        const h = s.slice(1)
        if (h.length === 3) {
            const r = parseInt(h[0] + h[0], 16),
                g = parseInt(h[1] + h[1], 16),
                b = parseInt(h[2] + h[2], 16)
            return [r / 255, g / 255, b / 255]
        }
        if (h.length >= 6) {
            const r = parseInt(h.slice(0, 2), 16),
                g = parseInt(h.slice(2, 4), 16),
                b = parseInt(h.slice(4, 6), 16)
            return [r / 255, g / 255, b / 255]
        }
    }
    const m = s.match(/^rgba?\(([^)]+)\)$/i)
    if (m) {
        const parts = m[1].split(",").map((t) => t.trim())
        const to255 = (v) =>
            String(v).includes("%")
                ? (parseFloat(v) / 100) * 255
                : parseFloat(v)
        const r = to255(parts[0]),
            g = to255(parts[1]),
            b = to255(parts[2])
        return [r / 255, g / 255, b / 255]
    }
    return [1, 1, 1]
}
function clamp(v, a, b) {
    return Math.max(a, Math.min(b, v))
}
function generateFlatNormals(positions) {
    const n = new Float32Array(positions.length)
    for (let i = 0; i < positions.length; i += 9) {
        const ax = positions[i + 0],
            ay = positions[i + 1],
            az = positions[i + 2]
        const bx = positions[i + 3],
            by = positions[i + 4],
            bz = positions[i + 5]
        const cx = positions[i + 6],
            cy = positions[i + 7],
            cz = positions[i + 8]
        const ux = bx - ax,
            uy = by - ay,
            uz = bz - az
        const vx = cx - ax,
            vy = cy - ay,
            vz = cz - az
        let nx = uy * vz - uz * vy,
            ny = uz * vx - ux * vz,
            nz = ux * vy - uy * vx
        const len = Math.hypot(nx, ny, nz) || 1
        nx /= len
        ny /= len
        nz /= len
        n[i + 0] = nx
        n[i + 1] = ny
        n[i + 2] = nz
        n[i + 3] = nx
        n[i + 4] = ny
        n[i + 5] = nz
        n[i + 6] = nx
        n[i + 7] = ny
        n[i + 8] = nz
    }
    return n
}
function buildWirePositions(positions) {
    const triCount = positions.length / 9
    const out = new Float32Array(triCount * 18)
    let o = 0
    for (let i = 0; i < positions.length; i += 9) {
        const a = [positions[i + 0], positions[i + 1], positions[i + 2]]
        const b = [positions[i + 3], positions[i + 4], positions[i + 5]]
        const c = [positions[i + 6], positions[i + 7], positions[i + 8]]
        out[o++] = a[0]
        out[o++] = a[1]
        out[o++] = a[2]
        out[o++] = b[0]
        out[o++] = b[1]
        out[o++] = b[2]
        out[o++] = b[0]
        out[o++] = b[1]
        out[o++] = b[2]
        out[o++] = c[0]
        out[o++] = c[1]
        out[o++] = c[2]
        out[o++] = c[0]
        out[o++] = c[1]
        out[o++] = c[2]
        out[o++] = a[0]
        out[o++] = a[1]
        out[o++] = a[2]
    }
    return out
}
function modeToInt(m) {
    return m === "chroma" ? 1 : m === "glow" ? 2 : m === "ascii" ? 3 : 0
}

// ---------- Framer Controls ----------
addPropertyControls(Import_3D, {
    objFile: {
        type: ControlType.File,
        title: "OBJ",
        allowedFileTypes: [".obj"],
    },
    fbxFile: {
        type: ControlType.File,
        title: "FBX",
        allowedFileTypes: [".fbx"],
    },

    stopMotionInEditor: {
        type: ControlType.Boolean,
        title: "Stop Motion (Editor)",
        defaultValue: false,
    },

    autoRotate: {
        type: ControlType.Boolean,
        title: "Auto Rotate",
        defaultValue: true,
    },

    // ── 3-axis rotation speeds ──
    rotateSpeedX: {
        type: ControlType.Number,
        title: "Speed X °/s",
        defaultValue: 0,
        min: -120,
        max: 120,
        step: 0.5,
        displayStepper: true,
        description:
            "Rotation speed around the X axis (tilt/pitch). Negative reverses direction.",
        hidden: (p) => !p.autoRotate,
    },
    rotateSpeedY: {
        type: ControlType.Number,
        title: "Speed Y °/s",
        defaultValue: 25,
        min: -120,
        max: 120,
        step: 0.5,
        displayStepper: true,
        description:
            "Rotation speed around the Y axis (spin/yaw). Negative reverses direction.",
        hidden: (p) => !p.autoRotate,
    },
    rotateSpeedZ: {
        type: ControlType.Number,
        title: "Speed Z °/s",
        defaultValue: 0,
        min: -120,
        max: 120,
        step: 0.5,
        displayStepper: true,
        description:
            "Rotation speed around the Z axis (roll). Negative reverses direction.",
        hidden: (p) => !p.autoRotate,
    },

    color: { type: ControlType.Color, title: "Color", defaultValue: "#ffffff" },
    fitSize: {
        type: ControlType.Number,
        title: "Fit Size",
        defaultValue: 1,
        min: 0.1,
        max: 10,
        step: 0.1,
    },
    wireframe: {
        type: ControlType.Boolean,
        title: "Wireframe",
        defaultValue: false,
    },

    background: {
        type: ControlType.Color,
        title: "Background",
        defaultValue: "#000000",
    },

    effectsEnabled: {
        type: ControlType.Boolean,
        title: "Effects",
        defaultValue: true,
    },
    effectMode: {
        type: ControlType.Enum,
        title: "Effect",
        options: ["none", "chroma", "glow", "ascii"],
        optionTitles: ["None", "Chroma", "Glow", "ASCII"],
        defaultValue: "glow",
    },
    qualityScale: {
        type: ControlType.Number,
        title: "Quality",
        defaultValue: 1.0,
        min: 0.5,
        max: 1.0,
        step: 0.05,
    },

    chromaOffset: {
        type: ControlType.Number,
        title: "Chroma px",
        defaultValue: 1.25,
        min: 0,
        max: 4,
        step: 0.05,
        hidden: (p) => p.effectMode !== "chroma",
    },
    chromaRadial: {
        type: ControlType.Boolean,
        title: "Radial",
        defaultValue: true,
        hidden: (p) => p.effectMode !== "chroma",
    },

    glowStrength: {
        type: ControlType.Number,
        title: "Glow Strength",
        defaultValue: 0.85,
        min: 0,
        max: 2,
        step: 0.01,
        hidden: (p) => p.effectMode !== "glow",
    },
    glowThreshold: {
        type: ControlType.Number,
        title: "Glow Threshold",
        defaultValue: 0.75,
        min: 0,
        max: 1,
        step: 0.01,
        hidden: (p) => p.effectMode !== "glow",
    },
    glowRadius: {
        type: ControlType.Number,
        title: "Glow Radius(px)",
        defaultValue: 1.5,
        min: 0.5,
        max: 4,
        step: 0.1,
        hidden: (p) => p.effectMode !== "glow",
    },

    asciiCell: {
        type: ControlType.Number,
        title: "ASCII Cell(px)",
        defaultValue: 8,
        min: 4,
        max: 24,
        step: 1,
        hidden: (p) => p.effectMode !== "ascii",
    },
    asciiForeground: {
        type: ControlType.Color,
        title: "ASCII FG",
        defaultValue: "#ffffff",
        hidden: (p) => p.effectMode !== "ascii",
    },
    asciiBackground: {
        type: ControlType.Color,
        title: "ASCII BG",
        defaultValue: "#000000",
        hidden: (p) => p.effectMode !== "ascii",
    },
})
