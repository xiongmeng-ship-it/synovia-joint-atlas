import { Component, Suspense, useLayoutEffect, useMemo, useRef } from 'react';
import type { ReactNode, MutableRefObject } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { ContactShadows, Html, OrbitControls, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { boneColor, cartilageColor, joints } from './data';
import type { Axis, Joint, Pose } from './data';

type V3 = [number, number, number];
const orange = '#ffa265';
function Material({ color = boneColor, metalness = .18 }: { color?: string; metalness?: number }) {
  return <meshStandardMaterial color={color} roughness={.35} metalness={metalness} />;
}
function Orb({ at = [0,0,0], scale = [1,1,1], radius = .1, color = boneColor }: {at?:V3;scale?:V3;radius?:number;color?:string}) {
  return <mesh position={at} scale={scale}><sphereGeometry args={[radius,28,20]} /><Material color={color}/></mesh>;
}
function Rod({ from, to, radius = .08, color = boneColor, rounded = true }: {from:V3;to:V3;radius?:number;color?:string;rounded?:boolean}) {
  const {mid,length,quaternion} = useMemo(() => {
    const a=new THREE.Vector3(...from), b=new THREE.Vector3(...to), direction=b.clone().sub(a);
    return {mid:a.add(b).multiplyScalar(.5),length:direction.length(),quaternion:new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),direction.normalize())};
  }, [from,to]);
  return <group><mesh position={mid} quaternion={quaternion}><cylinderGeometry args={[radius*.83,radius,length,16]}/><Material color={color}/></mesh>{rounded&&<><Orb at={from} radius={radius*1.18} color={color}/><Orb at={to} radius={radius*1.18} color={color}/></>}</group>;
}
function Curve({ points, radius=.035,color=boneColor }: {points:V3[];radius?:number;color?:string}) {
  const curve=useMemo(()=>new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p))),[points]);
  return <mesh><tubeGeometry args={[curve,40,radius,8,false]}/><Material color={color}/></mesh>;
}
function Slab({ at, scale, color=boneColor }: {at:V3;scale:V3;color?:string}) {
  return <mesh position={at} scale={scale}><boxGeometry/><Material color={color}/></mesh>;
}

function Skeleton() {
  const {scene}=useGLTF(`${import.meta.env.BASE_URL}models/human-skeleton.glb`,`${import.meta.env.BASE_URL}draco/`);
  const model=useMemo(()=>{
    const copy=scene.clone(true);
    const bounds=new THREE.Box3().setFromObject(copy),center=bounds.getCenter(new THREE.Vector3());
    const scale=6.7/(bounds.max.y-bounds.min.y);
    copy.scale.setScalar(scale);
    copy.position.set(-center.x*scale,-3.4-bounds.min.y*scale,-center.z*scale);
    copy.traverse(object=>{if(object instanceof THREE.Mesh){object.castShadow=true;object.receiveShadow=true;}});
    return copy;
  },[scene]);
  return <primitive object={model} dispose={null}/>;
}

let webglSupported:boolean|undefined;
export function supportsWebGL(){
  if(webglSupported!==undefined)return webglSupported;
  try{const context=document.createElement('canvas').getContext('webgl2');webglSupported=!!context;context?.getExtension('WEBGL_lose_context')?.loseContext();}catch{webglSupported=false;}
  return webglSupported;
}
export class CanvasBoundary extends Component<{children:ReactNode}, {failed:boolean}> {
  state={failed:!supportsWebGL()};
  static getDerivedStateFromError(){return {failed:true};}
  render(){return this.state.failed?<div className="canvas-fallback" role="status">3D view unavailable<span>{supportsWebGL()?'The model could not load.':'Your browser needs WebGL.'} Joint labels and descriptions remain available.</span></div>:this.props.children;}
}
function Lights(){return <><ambientLight intensity={1.4}/><directionalLight position={[4,6,7]} intensity={2.8} color="#ffefda"/><directionalLight position={[-4,1,2]} intensity={1.9} color="#91eee2"/><directionalLight position={[0,2,-4]} intensity={3} color="#6dc8bb"/></>;}
function AnatomyLights(){return <>
  <ambientLight intensity={.8}/>
  <directionalLight position={[0,5,7]} intensity={3.1} color="#fff5e6" castShadow shadow-mapSize={[2048,2048]} shadow-camera-left={-4} shadow-camera-right={4} shadow-camera-top={5} shadow-camera-bottom={-4} shadow-camera-near={.5} shadow-camera-far={22} shadow-bias={-.00015} shadow-normalBias={.014}/>
  {[-1,1].map(side=><directionalLight key={side} position={[side*4,1,3]} intensity={1} color="#fff5e6"/>)}
  <directionalLight position={[0,3,-4]} intensity={1.4} color="#fff5e6"/>
</>;}
type ViewProps={reset:number;onViewChanged:(changed:boolean)=>void};
function CameraControls({kind,reset,onViewChanged}:{kind:'body'|'joint';reset:string|number;onViewChanged:ViewProps['onViewChanged']}){
  const camera=useThree(state=>state.camera);
  const controls=useRef<OrbitControlsImpl>(null);
  useLayoutEffect(()=>{
    const orbit=controls.current!;
    const home=kind==='body'?new THREE.Vector3(0,.1,10.2):new THREE.Vector3(4.4,2.8,6.7);
    camera.position.copy(home);
    camera.lookAt(0,0,0);
    orbit.target.set(0,0,0);
    orbit.update();
    let changed=false;
    onViewChanged(false);
    const update=()=>{
      const moved=camera.position.distanceToSquared(home)>1e-6 || orbit.target.lengthSq()>1e-6;
      if(moved!==changed){changed=moved;onViewChanged(moved);}
    };
    orbit.addEventListener('change',update);
    return ()=>orbit.removeEventListener('change',update);
  },[camera,kind,reset,onViewChanged]);
  return <OrbitControls key={reset} ref={controls} makeDefault target={[0,0,0]} enablePan={kind==='body'} panSpeed={.6} minDistance={kind==='body'?3.3:5.7} maxDistance={kind==='body'?14:11} minPolarAngle={.22} maxPolarAngle={Math.PI*.85}/>;
}

export function AnatomyScene({ selected, onSelect, reset, onViewChanged }: {selected:Joint;onSelect:(j:Joint)=>void}&ViewProps) {
  return <Canvas shadows dpr={[1,1.7]} camera={{position:[0,.1,10.2],fov:41}} gl={{antialias:true}} aria-label="Interactive 3D human skeleton">
    <Suspense fallback={<Html center><span className="loading">Loading anatomy...</span></Html>}>
      <AnatomyLights/>
      <group position={[0,.15,0]}><Skeleton/>
        {joints.map((joint,i)=><Html key={joint.id} position={joint.position} center wrapperClass="hotspot-anchor" zIndexRange={[20,20]}>
          <button aria-label={`Locate ${joint.name}`} aria-pressed={selected.id===joint.id} className={`hotspot ${selected.id===joint.id?'selected':''}`} onClick={()=>onSelect(joint)}><span>{String(i+1).padStart(2,'0')}</span><span className="hotspot-tooltip">{joint.name}</span></button>
        </Html>)}
      </group>
      <gridHelper args={[12,24,'#244540','#182b2a']} position={[0,-3.4,0]}/>
      <ContactShadows position={[0,-3.42,0]} opacity={.35} scale={10} blur={2} far={8} color="#000000" resolution={256}/>
      <CameraControls kind="body" reset={reset} onViewChanged={onViewChanged}/>
    </Suspense>
  </Canvas>;
}

function SaddleSurface({upper=false}:{upper?:boolean}) {
  const {surface,shell}=useMemo(()=>{
    const n=36, vertices=[], indices=[];
    // Matching hyperbolic surfaces retain opposing concave/convex directions.
    for(let i=0;i<=n;i++)for(let j=0;j<=n;j++){
      const x=(i/n-.5)*1.55,z=(j/n-.5)*1.4;
      vertices.push(x,.28*(x*x-z*z)+(upper?.075:0),z);
    }
    for(let i=0;i<n;i++)for(let j=0;j<n;j++){
      const a=i*(n+1)+j,b=a+n+1;indices.push(a,b,a+1,b,b+1,a+1);
    }
    const result=new THREE.BufferGeometry();result.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));result.setIndex(indices);result.computeVertexNormals();
    const count=vertices.length/3, shellVertices=[...vertices],shellIndices=[...indices];
    for(let i=0;i<count;i++)shellVertices.push(vertices[i*3],vertices[i*3+1]+(upper?.32:-.32),vertices[i*3+2]);
    for(let i=0;i<indices.length;i+=3)shellIndices.push(indices[i]+count,indices[i+2]+count,indices[i+1]+count);
    const join=(a:number,b:number)=>shellIndices.push(a,b,a+count,b,b+count,a+count);
    for(let i=0;i<n;i++){join(i,i+1);join(n*(n+1)+i,n*(n+1)+i+1);join(i*(n+1),(i+1)*(n+1));join(i*(n+1)+n,(i+1)*(n+1)+n);}
    const body=new THREE.BufferGeometry();body.setAttribute('position',new THREE.Float32BufferAttribute(shellVertices,3));body.setIndex(shellIndices);body.computeVertexNormals();
    return {surface:result,shell:body};
  },[upper]);
  return <group><mesh geometry={shell}><meshStandardMaterial color={boneColor} side={THREE.DoubleSide} roughness={.35} metalness={.15}/></mesh><mesh geometry={surface} position={[0,upper?-.004:.004,0]}><meshStandardMaterial color={cartilageColor} side={THREE.DoubleSide} roughness={.3} metalness={.2}/></mesh></group>;
}

function FixedJoint({id}:{id:Joint['id']}) {
  if(id==='pivot')return <group>
    <mesh rotation={[Math.PI/2,0,0]}><torusGeometry args={[.59,.18,24,64]}/><Material color={cartilageColor}/></mesh>
    <mesh position={[0,0,0]} rotation={[Math.PI/2,0,0]}><torusGeometry args={[.74,.15,24,64]}/><Material/></mesh>
    <Slab at={[1.06,0,0]} scale={[.8,.42,1.03]}/>
    <Rod from={[1.35,-.1,0]} to={[1.35,-1.25,0]} radius={.29} rounded={false}/>
  </group>;
  if(id==='hinge')return <group>
    <Rod from={[0,-1.65,0]} to={[0,-.82,0]} radius={.25} rounded={false}/>
    <Rod from={[-.69,-.7,0]} to={[.69,-.7,0]} radius={.22}/>
    {[-1,1].map(s=><group key={s}><Rod from={[s*.69,-.7,0]} to={[s*.69,0,0]} radius={.2}/><mesh position={[s*.62,0,0]} rotation={[0,0,Math.PI/2]}><cylinderGeometry args={[.53,.53,.12,48]}/><Material color={cartilageColor}/></mesh></group>)}
  </group>;
  if(id==='plane')return <group><Rod from={[0,-1.4,0]} to={[0,-.35,0]} radius={.28} rounded={false}/><Slab at={[0,-.23,0]} scale={[1.75,.27,1.65]}/><Slab at={[0,-.073,0]} scale={[1.77,.06,1.67]} color={cartilageColor}/></group>;
  if(id==='saddle')return <group><Rod from={[0,-1.6,0]} to={[0,-.25,0]} radius={.3} rounded={false}/><SaddleSurface/></group>;
  return <group>
    <Rod from={[0,-1.6,0]} to={[0,-.6,0]} radius={.3} rounded={false}/>
    <mesh scale={id==='condyloid'?[1.3,.85,.87]:[1,1,1]}>
      <sphereGeometry args={[.76,56,32,0,Math.PI*2,Math.PI/2,Math.PI/2]}/><meshStandardMaterial color={boneColor} side={THREE.DoubleSide} roughness={.3}/>
    </mesh>
    <mesh scale={id==='condyloid'?[1.3,.85,.87]:[1,1,1]}>
      <sphereGeometry args={[.718,56,32,0,Math.PI*2,Math.PI/2,Math.PI/2]}/><meshStandardMaterial color={cartilageColor} side={THREE.DoubleSide} roughness={.25}/>
    </mesh>
    <mesh rotation={[Math.PI/2,0,0]} scale={id==='condyloid'?[1.3,.87,1]:[1,1,1]}><torusGeometry args={[.74,.026,12,64]}/><Material color={cartilageColor}/></mesh>
  </group>;
}
function MovingJoint({id}:{id:Joint['id']}) {
  if(id==='pivot')return <group>
    <Rod from={[0,-1.23,0]} to={[0,1.45,0]} radius={.36} rounded={false}/>
    <Slab at={[.28,.84,0]} scale={[.99,.24,.53]}/>
    <Rod from={[0,.53,.366]} to={[0,1.3,.366]} radius={.034} color={orange}/>
    <mesh position={[0,1.48,0]}><cylinderGeometry args={[.3,.3,.025,36]}/><Material color={cartilageColor}/></mesh>
  </group>;
  if(id==='hinge')return <group>
    <mesh rotation={[0,0,Math.PI/2]}><cylinderGeometry args={[.49,.49,1.06,48]}/><Material/></mesh>
    <Rod from={[0,.26,0]} to={[0,1.55,0]} radius={.27} rounded={false}/>
    <Rod from={[0,.55,.275]} to={[0,1.35,.275]} radius={.027} color={orange}/>
  </group>;
  if(id==='plane')return <group><Slab at={[0,.135,0]} scale={[1.4,.22,1.3]}/><Slab at={[0,.003,0]} scale={[1.42,.045,1.32]} color={cartilageColor}/><Rod from={[0,.23,0]} to={[0,1.4,0]} radius={.29} rounded={false}/><Rod from={[0,.65,.3]} to={[0,1.2,.3]} radius={.025} color={orange}/></group>;
  if(id==='saddle')return <group><SaddleSurface upper/><Rod from={[0,.34,0]} to={[0,1.55,0]} radius={.3} rounded={false}/><Rod from={[0,.6,.31]} to={[0,1.35,.31]} radius={.025} color={orange}/></group>;
  return <group><Orb radius={.63} scale={id==='condyloid'?[1.25,.8,.84]:[1,1,1]} color={cartilageColor}/><Rod from={[0,.4,0]} to={[0,1.7,0]} radius={.28} rounded={false}/><Rod from={[0,.75,.29]} to={[0,1.5,.29]} radius={.028} color={orange}/></group>;
}
function MotionArrow({axis,linear=false}:{axis:Axis;linear?:boolean}) {
  const points=useMemo(()=>Array.from({length:42},(_,i)=>{
    const angle=-.65+i/41*1.65;return [Math.cos(angle)*1.2,0,Math.sin(angle)*1.2] as V3;
  }),[]);
  const end=points[points.length-1];
  const rotation:V3=axis==='x'?[0,0,Math.PI/2]:axis==='z'?[Math.PI/2,0,0]:[0,0,0];
  const tangent=new THREE.Vector3(-Math.sin(1),0,Math.cos(1));
  const quaternion=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),tangent);
  if(linear)return <group position={[0,-.15,1.12]} rotation={axis==='z'?[0,Math.PI/2,0]:[0,0,0]}><Rod from={[-.85,0,0]} to={[.85,0,0]} radius={.017} color={orange} rounded={false}/>{[-1,1].map(s=><mesh key={s} position={[s*.9,0,0]} rotation={[0,0,-s*Math.PI/2]}><coneGeometry args={[.075,.19,16]}/><Material color={orange}/></mesh>)}</group>;
  return <group rotation={rotation}><Curve points={points} radius={.018} color={orange}/><mesh position={end} quaternion={quaternion}><coneGeometry args={[.082,.22,16]}/><Material color={orange}/></mesh></group>;
}

type MechanismProps={joint:Joint;pose:MutableRefObject<Pose>;playing:boolean;speed:number;mode:number;onPose:(p:Pose)=>void;arrows:boolean};
function JointMechanism({joint,pose,playing,speed,mode,onPose,arrows}:MechanismProps) {
  const pivotX=useRef<THREE.Group>(null),pivotY=useRef<THREE.Group>(null),pivotZ=useRef<THREE.Group>(null),slide=useRef<THREE.Group>(null);
  const phase=useRef(0),lastPlaying=useRef(false),startPose=useRef<Pose>({...pose.current}),report=useRef(0);
  const saddlePoint=useMemo(()=>new THREE.Vector3(),[]),saddleRotation=useMemo(()=>new THREE.Euler(),[]);
  useFrame((_,delta)=>{
    // Blend from the current manual pose so resuming never snaps to an animation endpoint.
    if(playing&&!lastPlaying.current){startPose.current={...pose.current};phase.current=0;}
    lastPlaying.current=playing;
    if(playing){
      phase.current+=Math.min(delta,.05)*speed;
      const blend=THREE.MathUtils.smoothstep(phase.current,0,.7);
      for(const axis of ['x','y','z'] as Axis[]){
        const [min,max]=joint.ranges[axis],active=joint.modes[mode].axes.includes(axis);
        const target=active?(min+max)/2+Math.sin(phase.current*1.3+(axis==='z'&&joint.modes[mode].axes.length>1?Math.PI/2:0))*(max-min)/2:0;
        pose.current[axis]=THREE.MathUtils.lerp(startPose.current[axis],target,blend);
      }
    }
    const p=pose.current,rad=Math.PI/180;
    if(pivotX.current)pivotX.current.rotation.x=joint.id==='plane'?0:p.x*rad;
    if(pivotY.current)pivotY.current.rotation.y=joint.id==='plane'?0:p.y*rad;
    if(pivotZ.current)pivotZ.current.rotation.z=joint.id==='plane'?0:p.z*rad;
    let saddleLift=0;
    if(joint.id==='saddle'){
      // Keep the moving saddle in contact without intersecting the lower surface.
      saddleRotation.set(p.x*rad,0,p.z*rad);
      for(let i=0;i<=12;i++)for(let j=0;j<=12;j++){
        const x=(i/12-.5)*1.55,z=(j/12-.5)*1.4;
        saddlePoint.set(x,.28*(x*x-z*z)+.075,z).applyEuler(saddleRotation);
        if(Math.abs(saddlePoint.x)<=.775&&Math.abs(saddlePoint.z)<=.7)saddleLift=Math.max(saddleLift,.28*(saddlePoint.x**2-saddlePoint.z**2)-saddlePoint.y+.035);
      }
    }
    if(slide.current)slide.current.position.set(joint.id==='plane'?p.x/100:0,saddleLift,joint.id==='plane'?p.z/100:0);
    report.current+=delta;
    if(playing&&report.current>.1){onPose({...p});report.current=0;}
  });
  return <group>
    <FixedJoint id={joint.id}/>
    <group ref={slide}><group ref={pivotX}><group ref={pivotY}><group ref={pivotZ}><MovingJoint id={joint.id}/></group></group></group></group>
    {arrows&&joint.modes[mode].axes.map(axis=><MotionArrow key={axis} axis={axis} linear={joint.id==='plane'}/>)}
  </group>;
}
export function JointScene(props:MechanismProps&ViewProps) {
  return <Canvas dpr={[1,1.8]} camera={{position:[4.4,2.8,6.7],fov:39}} gl={{antialias:true}} aria-label={`Interactive 3D ${props.joint.name}`}>
    <Lights/>
    <Suspense fallback={<Html center><span className="loading">Loading joint...</span></Html>}>
      <JointMechanism key={`${props.joint.id}-${props.mode}`} {...props}/>
      <gridHelper args={[10,20,'#263d38','#182724']} position={[0,-1.95,0]}/>
      <ContactShadows position={[0,-1.94,0]} opacity={.45} scale={8} blur={2.5} far={5} resolution={256}/>
      <CameraControls kind="joint" reset={`${props.joint.id}-${props.reset}`} onViewChanged={props.onViewChanged}/>
    </Suspense>
  </Canvas>;
}
