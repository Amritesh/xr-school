import * as THREE from 'three';
import { createKaleidoscopeMaterial } from '../optics/kaleidoscopeView';
import { ANGLE_IN, ANGLE_OUT, createWorldTag } from '../optics/worldTag';
import type { Shared } from './apparatus';
import { faceOf, PROTRACTOR, protractorFace } from './faces';
import type { Model, Picture, Thing } from './lessonView';
import { BRAILLE, cellAt, COLOURS, DOT_GAP, LAW, PRISM_SIDE } from './setups';

const rad = THREE.MathUtils.degToRad;
const RING = 48;

/** Things for activities 6 to 11 that are clear, change shape or carry a picture, so no model file can hold them. */
export function createExtras(shared: Shared) {
  const { props, shape: common, paint: paints } = shared;
  const owned: { dispose(): void }[] = [];
  const own = <T extends { dispose(): void }>(item: T): T => { owned.push(item); return item; };
  const group = new THREE.Group();

  const flat = (geometry: THREE.BufferGeometry) => { const sharp = geometry.toNonIndexed(); geometry.dispose(); sharp.computeVertexNormals(); return own(sharp); };
  const corner = PRISM_SIDE / Math.sqrt(3);
  const lying = flat(new THREE.CylinderGeometry(corner, corner, 0.12, 3).rotateX(Math.PI / 2).rotateZ(Math.PI / 2));
  const upright = flat(new THREE.CylinderGeometry(corner, corner, 0.24, 3).rotateY(Math.PI / 2).translate(0, 0.12, 0));
  const edges = new Map([lying, upright].map(item => [item, own(new THREE.EdgesGeometry(item))]));
  const crystal = own(new THREE.MeshPhongMaterial({ color: 0xd8f1ff, transparent: true, opacity: 0.3, depthWrite: false, shininess: 90, side: THREE.DoubleSide }));
  const dome = own(new THREE.SphereGeometry(0.1047, 32, 12, 0, Math.PI * 2, 0, rad(55.2)).translate(0, -0.0597, 0).rotateZ(Math.PI / 2));
  // A gloved fingertip that points at the dots, from the child's side.
  const finger = own(new THREE.CapsuleGeometry(0.013, 0.07, 6, 16).translate(0, 0.05, 0).rotateX(rad(48)));
  const glove = own(new THREE.MeshLambertMaterial({ color: 0x7a2cff, emissive: 0x7a2cff, emissiveIntensity: 0.3 }));
  const lens = own(new THREE.SphereGeometry(0.056, 28, 18).scale(0.42, 1, 1));
  const lensPaint = own(new THREE.MeshPhongMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.55, depthWrite: false, shininess: 90 }));
  const tile = own(new THREE.BoxGeometry(0.11, 0.05, 0.075).translate(0, 0.025, 0));
  const letterFace = own(new THREE.PlaneGeometry(0.056, 0.05).rotateX(rad(-55)).translate(0, 0.022 + 0.0097 * Math.cos(rad(35)), 0.0097 * Math.sin(rad(35))));
  const cardFace = own(new THREE.PlaneGeometry(0.146, 0.146).translate(0, 0.1, 0.0046));

  // ---- the iris: a coloured ring whose opening changes
  const iris = own(new THREE.BufferGeometry());
  const places = new THREE.BufferAttribute(new Float32Array((RING + 1) * 2 * 3), 3);
  const shades = new Float32Array((RING + 1) * 2 * 3);
  for (let i = 0; i <= RING; i += 1) {
    new THREE.Color(i % 2 ? '#36C3CF' : '#22A6B5').toArray(shades, i * 6);
    new THREE.Color('#0F5F78').toArray(shades, i * 6 + 3);
  }
  iris.setAttribute('position', places);
  iris.setAttribute('color', new THREE.BufferAttribute(shades, 3));
  iris.setIndex(Array.from({ length: RING }, (_, i) => [i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2]).flat());
  const irisPaint = own(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  const hole = own(new THREE.CircleGeometry(1, 32).rotateY(-Math.PI / 2).translate(0.0015, 0, 0));
  const black = own(new THREE.MeshBasicMaterial({ color: 0x05070f, side: THREE.DoubleSide }));
  const pupils: THREE.Mesh[] = [];
  function setPupil(radius: number) {
    for (let i = 0; i <= RING; i += 1) {
      const [c, s] = [Math.cos((i / RING) * Math.PI * 2), Math.sin((i / RING) * Math.PI * 2)];
      places.setXYZ(i * 2, 0, c * radius, s * radius);
      places.setXYZ(i * 2 + 1, 0, c * 0.084, s * 0.084);
    }
    places.needsUpdate = true;
    iris.computeBoundingSphere();
    for (const pupil of pupils) pupil.scale.set(1, radius, radius);
  }

  /** The object for one of these things, or null when it is an ordinary model. */
  function build({ model, tint, face }: Thing): THREE.Object3D | null {
    const see = (geometry: THREE.BufferGeometry, material: THREE.Material, order = 7) => { const mesh = new THREE.Mesh(geometry, material); mesh.renderOrder = order; return mesh; };
    const clear: Partial<Record<Model, () => THREE.Object3D>> = {
      Prism: () => new THREE.Group().add(see(lying, crystal), new THREE.LineSegments(edges.get(lying), paints.edge)),
      PrismUp: () => new THREE.Group().add(see(upright, crystal), new THREE.LineSegments(edges.get(upright), paints.edge)),
      Cornea: () => see(dome, crystal, 8), Lens: () => see(lens, lensPaint),
      Iris: () => { const pupil = new THREE.Mesh(hole, black); pupils.push(pupil); return new THREE.Group().add(new THREE.Mesh(iris, irisPaint), pupil); },
      Finger: () => new THREE.Mesh(finger, glove),
      ColourTile: () => new THREE.Mesh(tile, own(new THREE.MeshLambertMaterial({ color: tint, emissive: tint, emissiveIntensity: 0.25 }))),
    };
    if (clear[model]) return clear[model]!();
    if (!face) return null;
    const map = faceOf(face);
    if (map) own(map);
    return new THREE.Group().add(new THREE.Mesh(props.shapes[model], props.paint), new THREE.Mesh(model === 'Tile' ? letterFace : cardFace, own(new THREE.MeshBasicMaterial({ map }))));
  }

  // ---- the protractor
  const degrees = protractorFace();
  if (degrees) own(degrees);
  const protractor = new THREE.Mesh(own(new THREE.PlaneGeometry(PROTRACTOR.wide, PROTRACTOR.tall)), own(new THREE.MeshBasicMaterial({ map: degrees, transparent: true, depthWrite: false })));
  protractor.position.set(0, LAW[1] + PROTRACTOR.tall / 2, -0.012);
  protractor.renderOrder = 4;
  const tags = ([['in', ANGLE_IN], ['out', ANGLE_OUT], ['plain', '#FFFFFF']] as const).map(([kind, colour]) => {
    const tag = own(createWorldTag(colour));
    tag.object.scale.set(0.22, 0.055, 1);
    return { kind, tag };
  });

  // ---- colours on a screen
  const bands = new THREE.InstancedMesh(common.paper, own(new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })), COLOURS.length);
  bands.frustumCulled = false;

  // ---- two hinged mirrors: first their glass, then everything seen inside it
  const pair = new THREE.Group();
  const wings = [1, -1].map(side => {
    const wing = new THREE.Group();
    const geometry = own(new THREE.PlaneGeometry(0.286, 0.25).translate(side * 0.155, 0.15, -0.001));
    const [glass, deep] = [new THREE.Mesh(geometry, paints.glass), new THREE.Mesh(geometry, paints.deep)];
    [glass.renderOrder, deep.renderOrder] = [1, 2];
    wing.add(glass, deep);
    pair.add(wing);
    return { side, wing };
  });
  const floor = new THREE.Mesh(own(new THREE.CircleGeometry(0.42, 40).rotateX(-Math.PI / 2)), paints.mirrorDesk);
  const pictures = new THREE.InstancedMesh(props.shapes.Skittle!, paints.mirrored, 6);
  pictures.frustumCulled = false;
  floor.renderOrder = pictures.renderOrder = 3;
  pair.add(floor, pictures);

  // ---- the view into the kaleidoscope
  const view = own(createKaleidoscopeMaterial(COLOURS.map(({ tint }) => tint)));
  const tube = new THREE.Mesh(own(new THREE.CircleGeometry(0.113, 48)), view);
  tube.position.set(0, 0.27 + 0.004 * Math.sin(rad(28)), 0.08 + 0.004 * Math.cos(rad(28)));
  tube.rotation.x = -rad(28);

  // ---- raised dots on the sloping board
  const dots = new THREE.InstancedMesh(own(new THREE.SphereGeometry(0.0085, 14, 10)), own(new THREE.MeshPhongMaterial({ color: 0x1e2a4a, shininess: 60 })), 20);
  dots.frustumCulled = false;

  group.add(protractor, ...tags.map(({ tag }) => tag.object), bands, pair, tube, dots);
  group.traverse(node => { node.raycast = () => undefined; });
  const [matrix, at, spin, size, tint] = [new THREE.Matrix4(), new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3(), new THREE.Color()];
  const up = new THREE.Vector3(0, 1, 0);

  return {
    group, build,
    draw(now: Picture) {
      if (now.pupil !== undefined) setPupil(now.pupil);
      protractor.visible = Boolean(now.protractor);
      for (const { kind, tag } of tags) {
        const shown = now.tags?.find(item => item.kind === kind);
        tag.object.visible = Boolean(shown);
        if (shown) { tag.setText(shown.text); tag.object.position.set(...(shown.at as [number, number, number])); }
      }
      bands.visible = Boolean(now.bands?.hits.length);
      if (now.bands) {
        const { hits, turn, tall, wide } = now.bands;
        spin.setFromAxisAngle(up, rad(turn));
        hits.forEach((hit, i) => {
          at.set(-0.003, 0, 0).applyQuaternion(spin).add(size.set(...(hit.at as [number, number, number])));
          bands.setMatrixAt(i, matrix.compose(at, spin, size.set(1, tall, wide)));
          bands.setColorAt(i, tint.set(hit.tint));
        });
        bands.count = hits.length;
        bands.instanceMatrix.needsUpdate = true;
        if (bands.instanceColor) bands.instanceColor.needsUpdate = true;
      }
      pair.visible = Boolean(now.pair);
      if (now.pair) {
        const { opening, hinge, pictures: seen } = now.pair;
        for (const { side, wing } of wings) { wing.position.set(...(hinge as [number, number, number])); wing.rotation.y = -side * rad(90 - opening / 2); }
        floor.position.set(hinge[0], 0.001, hinge[2]);
        seen.forEach((place, i) => pictures.setMatrixAt(i, matrix.makeTranslation(...(place as [number, number, number]))));
        pictures.count = seen.length;
        pictures.instanceMatrix.needsUpdate = true;
      }
      tube.visible = now.tube !== undefined;
      view.uniforms.turn!.value = rad(now.tube ?? 0) * 1.3;
      dots.visible = Boolean(now.dots);
      if (now.dots) {
        let n = 0;
        now.dots.forEach((letter, i) => BRAILLE[letter]!.forEach(dot => {
          const along = cellAt(i, now.dots!.length) + (dot > 3 ? 0.5 : -0.5) * DOT_GAP;
          const rise = (1 - ((dot - 1) % 3)) * DOT_GAP;
          const [c, s] = [Math.cos(rad(35)), Math.sin(rad(35))];
          dots.setMatrixAt(n, matrix.makeTranslation(along, 0.06 + rise * s + 0.0075 * c, -0.06 - rise * c + 0.0075 * s));
          n += 1;
        }));
        dots.count = n;
        dots.instanceMatrix.needsUpdate = true;
      }
    },
    dispose() { for (const item of [bands, pictures, dots, ...owned]) item.dispose(); },
  };
}
