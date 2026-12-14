'use client';

import { useEffect, useRef, useState } from 'react';
import { Minus, Plus, RotateCcw } from 'lucide-react';
import * as T from 'three';
import { GLTFLoader, MeshoptDecoder, type KTX2Loader } from 'three-stdlib';
import { furnitureCompression, furnitureTextureDecoder } from '../workspace/lib/furniture-compression';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { curtainDrawScale, curtainIsOpen, type CurtainAsset } from '../workspace/lib/curtain-placement';
import styles from './AssetLibrary.module.css';

const swatches = [
  ['Ivory', '#e6ddca'], ['Sand', '#c7a887'], ['Terracotta', '#b45839'],
  ['Olive', '#657049'], ['Ocean', '#32556a'], ['Plum', '#703e54'], ['Charcoal', '#393837'],
];

type Action = 'in' | 'out' | 'reset' | 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown';

function disposeModel(model: T.Object3D) {
  model.traverse(node => {
    if (!(node instanceof T.Mesh)) return;
    node.geometry.dispose();
    for (const material of [node.material].flat()) material.dispose();
  });
}

export default function SofaViewer({ url, name, poster, curtain }: { url: string; name: string; poster?: string; curtain?: CurtainAsset }) {
  const [curtainOpen, setCurtainOpen] = useState<boolean>();
  const draw = useRef<(scale: number) => void>(() => {});
  const [hasFabric, setHasFabric] = useState(false);
  const [color, setColor] = useState<string | null>(null);
  const tint = useRef<(hex: string | null) => void>(() => {});
  function choose(hex: string | null) {
    setColor(hex);
    tint.current(hex);
  }
  const canvas = useRef<HTMLCanvasElement>(null);
  const move = useRef<(action: Action) => void>(() => {});
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    const el = canvas.current!;
    let renderer: T.WebGLRenderer;
    try { renderer = new T.WebGLRenderer({ canvas: el, antialias: true, alpha: true }); }
    catch { setState('error'); return; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    const scene = new T.Scene();
    const camera = new T.PerspectiveCamera(32, 1, .01, 60);
    const controls = new OrbitControls(camera, el);
    controls.enablePan = false;
    const sky = new T.HemisphereLight(0xfffbf6, 0xbcb2a7, 1.7);
    const key = new T.DirectionalLight(0xfff6eb, 2.1);
    key.position.set(3, 5, -4);
    const rim = new T.DirectionalLight(0xffffff, 1.65);
    rim.position.set(-3, 3, 2);
    scene.add(sky, key, rim);
    let active = true;
    let model: T.Group | undefined;
    let radius = 1;
    const render = () => { if (active && model) renderer.render(scene, camera); };
    controls.addEventListener('change', render);

    function fit() {
      const { clientWidth: w, clientHeight: h } = el;
      if (!w || !h || !model) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      const distance = radius * 1.06 / Math.sin(Math.atan(Math.tan(camera.fov * Math.PI / 360) * Math.min(camera.aspect, 1)));
      camera.position.set(.42, .31, -1).setLength(distance);
      controls.minDistance = radius * .74;
      controls.maxDistance = distance * 2;
      controls.update();
      render();
    }
    move.current = action => {
      if (action === 'reset') return fit();
      const p = new T.Spherical().setFromVector3(camera.position);
      if (action === 'in') p.radius /= 1.22;
      if (action === 'out') p.radius *= 1.22;
      if (action === 'ArrowLeft') p.theta -= .18;
      if (action === 'ArrowRight') p.theta += .18;
      if (action === 'ArrowUp') p.phi -= .14;
      if (action === 'ArrowDown') p.phi += .14;
      camera.position.setFromSpherical(p.makeSafe());
      controls.update();
    };
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    const variant = furnitureCompression(url);
    const loader = new GLTFLoader().setMeshoptDecoder(typeof MeshoptDecoder === 'function' ? MeshoptDecoder() : MeshoptDecoder);
    let decoder: KTX2Loader | undefined;
    if (variant?.ktx2) {
      decoder = furnitureTextureDecoder(renderer);
      loader.setKTX2Loader(decoder);
    }
    const loading = variant ? loader.loadAsync(variant.url).catch(error => {
      if (!active) throw error;
      return loader.loadAsync(url);
    }) : loader.loadAsync(url);
    loading.finally(() => decoder?.dispose()).then(({ scene: object }) => {
      if (!active) return disposeModel(object);
      model = object;
      const fabrics = new Map<T.MeshStandardMaterial, T.Color>();
      object.traverse(node => {
        if (!(node instanceof T.Mesh)) return;
        for (const material of [node.material].flat()) {
          if (material.isMeshStandardMaterial && /^(upholstery|cushions|flax)$/i.test(material.name)) {
            fabrics.set(material, material.color.clone());
          }
        }
      });
      setHasFabric(fabrics.size > 0);
      tint.current = hex => {
        for (const [material, original] of fabrics) {
          if (!hex) material.color.copy(original);
          else {
            material.color.set(hex);
            if (material.name === 'Cushions') material.color.lerp(new T.Color(0xffffff), .08);
            if (material.name === 'Flax') material.color.multiplyScalar(.7);
          }
        }
        render();
      };
      const box = new T.Box3().setFromObject(object);
      object.position.sub(box.getCenter(new T.Vector3()));
      radius = box.getBoundingSphere(new T.Sphere()).radius;
      scene.add(object);
      draw.current = scale => {
        object.traverse(node => {
          const side = node.userData.curtain_side;
          if (side !== -1 && side !== 1) return;
          node.scale.x = scale;
          node.position.x = side * .84 * (1 - scale);
        });
        render();
      };
      fit();
      setState('ready');
    }).catch(() => { if (active) setState('error'); });
    return () => {
      active = false;
      tint.current = () => {};
      draw.current = () => {};
      observer.disconnect();
      controls.dispose();
      if (model) disposeModel(model);
      renderer.dispose();
    };
  }, [url]);

  return <>
    <div className={styles.viewer} style={{ backgroundImage: state !== 'ready' && poster ? 'url(' + poster + ')' : undefined }}>
      <canvas ref={canvas} aria-label={name + ' in 3D. Use arrow keys to rotate, plus and minus to zoom, Home to reset.'}
        tabIndex={state === 'ready' ? 0 : -1} onKeyDown={e => {
          const action = ({ '+': 'in', '=': 'in', '-': 'out', Home: 'reset' } as Record<string, Action>)[e.key]
            ?? (e.key.startsWith('Arrow') ? e.key as Action : undefined);
          if (action) { e.preventDefault(); move.current(action); }
        }} />
    </div>
    <div className={styles.viewerTools}>
      <span role="status">{state === 'ready' ? 'Drag to rotate · Scroll or pinch to zoom' : state === 'error' ? '3D unavailable. Showing the studio preview.' : 'Loading 3D…'}</span>
      {state === 'ready' && <>
        <button aria-label="Zoom out" onClick={() => move.current('out')}><Minus size={18} /></button>
        <button aria-label="Zoom in" onClick={() => move.current('in')}><Plus size={18} /></button>
        <button aria-label="Reset view" onClick={() => move.current('reset')}><RotateCcw size={18} /></button>
        {curtain && <button onClick={() => {
          const next = !curtainIsOpen(curtain, curtainOpen);
          setCurtainOpen(next);
          draw.current(curtainDrawScale(curtain, next));
        }}>{curtainIsOpen(curtain, curtainOpen) ? 'Close curtains' : 'Open curtains'}</button>}
      </>}
    </div>
    {state === 'ready' && hasFabric && <div className={styles.colors} role="group" aria-label="Upholstery color">
      <div><strong>Upholstery</strong><span>{color?.toUpperCase() ?? 'Original finish'}</span>
        <button disabled={!color} onClick={() => choose(null)}>Restore original</button>
      </div>
      <div>{swatches.map(([label, hex]) => <button key={hex} title={label} aria-label={label}
        aria-pressed={hex === color} onClick={() => choose(hex)}><span style={{ backgroundColor: hex }} /></button>)}
        <label>Custom<input type="color" aria-label="Custom upholstery color" value={color ?? '#c7a887'}
          onChange={event => choose(event.currentTarget.value)} /></label>
      </div>
    </div>}
  </>;
}
