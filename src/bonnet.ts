import { Vector3, type Object3D } from 'three'

// GLB metadata uses Y-up coordinates. Both halves pivot about the transverse axle.
// The caller assigns each assembly's current exploded position before this operation.
export function articulateHood(root: Object3D, open: number) {
  const hinge = new Vector3().fromArray(root.userData.hinge)
  root.rotation.z = (-Math.PI * root.userData.openDegrees * open) / 180
  if (open) root.position.copy(hinge).sub(hinge.clone().applyQuaternion(root.quaternion))
  if (!root.userData.strutBase) return
  // Rotate each rigid strut half about its own pivot. The two rods telescope
  // without stretching. Both sides share the same axis in the side elevation.
  const base = new Vector3().fromArray(root.userData.strutBase)
  const tip = new Vector3().fromArray(root.userData.strutTip)
  const end = tip.clone().applyQuaternion(root.quaternion).add(root.position)
  const rest = tip.clone().sub(base)
  const angle = open ? Math.atan2(end.y - base.y, end.x - base.x) - Math.atan2(rest.y, rest.x) : 0
  for (const mesh of root.children) {
    const sleeve = mesh.name === '471_stay'
    if (!sleeve && mesh.name !== '471_piston') continue
    mesh.rotation.z = angle - root.rotation.z
    const pivot = sleeve ? base : tip
    mesh.position.copy(pivot).sub(pivot.clone().applyQuaternion(mesh.quaternion))
    if (sleeve && open)
      mesh.position.add(
        base.clone().sub(root.position).applyQuaternion(root.quaternion.clone().invert()).sub(base),
      )
  }
}
