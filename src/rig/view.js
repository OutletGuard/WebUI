import { Vector3 } from 'three'

export function rigView(controls, bounds) {
  const camera = controls.object
  const center = bounds.getCenter(new Vector3())
  const size = bounds.getSize(new Vector3())
  controls.minPolarAngle = 0
  controls.maxPolarAngle = 1.32

  function aim(overhead) {
    // Finish any inertial drag before setting the new target and heading.
    const damping = controls.enableDamping
    controls.enableDamping = false
    controls.update()
    controls.enableDamping = damping
    controls.target.copy(center)
    // Keep the slight azimuth of the original oblique view on the camera,
    // so the board edges are horizontal in plan view.
    if (overhead) camera.position.set(0, 18, 0)
    else camera.position.setFromSphericalCoords(18, Math.atan2(10.25, 15), .08)
    camera.position.add(center)
    camera.zoom = 1
    camera.updateProjectionMatrix()
    controls.update()
  }

  function resize(width, height) {
    // Fit the entire harness, leaving space above and below for the controls.
    const unitsPerPixel = Math.max(
      (size.x + .7) / Math.max(1, width - 24),
      (size.z + .16) / Math.max(1, height - 98),
    )
    camera.right = width * unitsPerPixel / 2
    camera.left = -camera.right
    camera.top = height * unitsPerPixel / 2
    camera.bottom = -camera.top
    camera.updateProjectionMatrix()
  }

  aim(false)
  return { camera, controls, resize, overhead: () => aim(true), reset: () => aim(false) }
}
