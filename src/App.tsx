import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Activity, ArrowDownLeft, ArrowUpRight, Box, Check, ChevronDown, ChevronRight, CircleDot, Crosshair, Expand, Layers3, Moon, Move3D, Pause, Play, RotateCcw, Scan, Shrink, Sun } from 'lucide-react';
import { AnatomyScene, CanvasBoundary, JointScene, supportsWebGL } from './Scenes';
import { joints, zeroPose } from './data';
import type { Axis, Joint, Pose } from './data';

function useMedia(query:string) {
  const [matches,setMatches]=useState(()=>window.matchMedia(query).matches);
  useEffect(()=>{const media=window.matchMedia(query);const update=()=>setMatches(media.matches);media.addEventListener('change',update);return()=>media.removeEventListener('change',update);},[query]);
  return matches;
}
export default function App() {
  const [theme,setTheme]=useState<'dark'|'light'>(() => {
    try { return localStorage.getItem('synovia-theme') === 'light' ? 'light' : 'dark'; } catch { return 'dark'; }
  });
  const [selected,setSelected]=useState(joints[0]);
  const reducedMotion=useMedia('(prefers-reduced-motion: reduce)');
  const mobile=useMedia('(max-width: 850px)');
  const [playing,setPlaying]=useState(!reducedMotion),[speed,setSpeed]=useState(1),[mode,setMode]=useState(0);
  const [displayPose,setDisplayPose]=useState<Pose>(zeroPose);
  const pose=useMemo(()=>({current:zeroPose()}),[selected.id]);
  const activeJoint=useRef(selected.id);
  const [arrows,setArrows]=useState(true),[anatomyReset,setAnatomyReset]=useState(0),[jointReset,setJointReset]=useState(0);
  const [anatomyMoved,setAnatomyMoved]=useState(false);
  const [jointMoved,setJointMoved]=useState(false);
  const has3D=supportsWebGL();
  const [mobileView,setMobileView]=useState<'body'|'joint'>(has3D?'body':'joint');
  const [fullscreen,setFullscreen]=useState(false),[fullscreenError,setFullscreenError]=useState('');
  const anatomyElement=useRef<HTMLDivElement>(null);
  const index=joints.findIndex(j=>j.id===selected.id);
  useEffect(()=>{if(reducedMotion)setPlaying(false);},[reducedMotion]);
  useEffect(()=>{
    document.documentElement.dataset.theme=theme;
    try { localStorage.setItem('synovia-theme',theme); } catch { /* storage may be unavailable */ }
  },[theme]);
  useEffect(()=>{const update=()=>setFullscreen(!!document.fullscreenElement && document.fullscreenElement===anatomyElement.current);document.addEventListener('fullscreenchange',update);return()=>document.removeEventListener('fullscreenchange',update);},[]);
  const selectJoint=useCallback((joint:Joint)=>{
    if(document.fullscreenElement===anatomyElement.current && document.fullscreenElement) {
      void document.exitFullscreen().catch(()=>setFullscreenError('Exit fullscreen to see the joint detail.'));
    }
    if(mobile)setMobileView('joint');
    if(joint.id===selected.id)return;
    activeJoint.current=joint.id;
    setSelected(joint);setMode(0);setSpeed(1);pose.current=zeroPose();setDisplayPose(zeroPose());setPlaying(!reducedMotion);setJointReset(n=>n+1);
  },[mobile,selected.id,pose,reducedMotion]);
  function changePose(axis:Axis,value:number){setPlaying(false);pose.current={...pose.current,[axis]:value};setDisplayPose({...pose.current});}
  function resetMotion(){pose.current=zeroPose();setDisplayPose(zeroPose());setPlaying(false);}
  async function toggleFullscreen(){
    try{setFullscreenError('');if(document.fullscreenElement)await document.exitFullscreen();else await anatomyElement.current?.requestFullscreen();}catch{setFullscreenError('Fullscreen is unavailable in this browser.');}
  }
  return <div className="app-shell">
    <header className="topbar">
      <div className="brand"><span className="brand-symbol"><Activity size={21} strokeWidth={1.6}/></span>SYNOVIA<span className="brand-dot">.</span></div>
      <div className="top-section"><span className="top-divider"/>ANATOMY ATLAS <span className="edition">/ 001</span></div>
      <div className="top-right"><button className="theme-toggle" type="button" onClick={()=>setTheme(value=>value==='dark'?'light':'dark')} aria-label={theme==='dark'?'Switch to light theme':'Switch to dark theme'} title={theme==='dark'?'Switch to light theme':'Switch to dark theme'}>{theme==='dark'?<Sun size={14}/>:<Moon size={14}/>}<span>{theme==='dark'?'LIGHT':'DARK'}</span></button><span className="status-dot"/> <span>EXPLORATION LAB</span><span className="version">V.1.0</span></div>
    </header>

    <main>
      <section className="page-heading">
        <div><div className="eyebrow"><span className="tiny-square"/> THE SIX MAJOR TYPES</div><h1>Synovial joints<span>.</span></h1></div>
        <div className="heading-aside"><span>HUMAN ANATOMY</span><p>Structure determines movement.</p><div>Musculoskeletal system</div></div>
      </section>

      {has3D&&<div className="mobile-tabs" role="tablist" aria-label="3D view"><button role="tab" aria-selected={mobileView==='body'} onClick={()=>setMobileView('body')}><Scan size={16}/> Anatomy</button><button role="tab" aria-selected={mobileView==='joint'} onClick={()=>setMobileView('joint')}><Box size={16}/> Joint detail</button></div>}

      <section className={has3D?'atlas':'atlas text-only'}>
        <aside className="joint-navigation" aria-label="Joint types">
          <div className="section-kicker">JOINT INDEX <span>06</span></div>
          <nav>{joints.map((joint,i)=><button key={joint.id} className={`joint-nav ${selected.id===joint.id?'active':''}`} onClick={()=>selectJoint(joint)} aria-pressed={selected.id===joint.id}>
            <span className="nav-number">{String(i+1).padStart(2,'0')}</span><span className="nav-content"><strong>{joint.name.replace(' joint','')}</strong><span>{joint.short} <span className="nav-dot">·</span> {joint.category}</span></span><ChevronRight className="nav-chevron" size={15}/>
          </button>)}</nav>
          <div className="index-bottom"><Layers3 size={23} strokeWidth={1.2}/><span>FORM & FUNCTION</span><p>Articulation in motion.</p><div className="index-ruler"/></div>
        </aside>

        {has3D&&<section className={`anatomy-section ${mobileView==='body'?'mobile-visible':''}`} aria-label="Anatomical location">
          <div className="scene-topline"><span><Crosshair size={14}/> ANATOMICAL MAP</span><span className="micro-tag">3D</span></div>
          <div className="anatomy-stage" ref={anatomyElement}>
            {(!mobile||mobileView==='body')&&<CanvasBoundary>
              <div className="anatomy-watermark">HUMAN<br/>ANATOMY</div>
              <AnatomyScene selected={selected} onSelect={selectJoint} reset={anatomyReset} onViewChanged={setAnatomyMoved}/>
              <div className="orientation"><span>Y</span><div/><b>X</b><i>Z</i></div>
              <div className="anatomy-toolbar">
                <button className="icon-button" title="Reset anatomy view" aria-label="Reset anatomy view" disabled={!anatomyMoved} onClick={()=>setAnatomyReset(n=>n+1)}><RotateCcw size={16}/></button>
                {document.fullscreenEnabled&&<button className="icon-button" title={fullscreen?'Exit fullscreen':'Fullscreen anatomy'} aria-label={fullscreen?'Exit fullscreen':'Fullscreen anatomy'} onClick={toggleFullscreen}>{fullscreen?<Shrink size={16}/>:<Expand size={16}/>}</button>}
              </div>
            </CanvasBoundary>}
            {fullscreenError&&<div className="fullscreen-error" role="status">{fullscreenError}</div>}
          </div>
          <div className="location-strip"><span className="location-pin"><CircleDot size={17}/></span><div><span>SELECTED REGION</span><strong>{selected.short}</strong></div><span className="location-index">{String(index+1).padStart(2,'0')}</span></div>
        </section>}

        <section className={`detail-section ${mobileView==='joint'?'mobile-visible':''}`} aria-label="Selected joint detail">
          <div className="detail-header"><div className="section-kicker"><span className="status-dot"/> JOINT EXPLORER</div><span className="detail-count">{String(index+1).padStart(2,'0')} <span>/ 06</span></span></div>
          <div className="joint-title"><h2>{selected.name}</h2><span className="axis-badge">{selected.category}</span></div>
          <p className="joint-location"><Crosshair size={13}/><span>{selected.location}</span></p>
          {(!mobile||mobileView==='joint')&&<CanvasBoundary>
          <div className="joint-stage" data-testid="joint-stage">
            <div className="stage-registration registration-top"/><div className="stage-registration registration-bottom"/>
            <JointScene joint={selected} pose={pose} playing={playing} speed={speed} mode={mode} onPose={p=>{if(activeJoint.current===selected.id)setDisplayPose(p);}} arrows={arrows} reset={jointReset} onViewChanged={setJointMoved}/>
            <div className="model-badge"><span className={playing?'status-dot':'status-dot paused'}/>{playing?'IN MOTION':'PAUSED'}</div>
            <div className="model-tools">
              <button className={`icon-button ${arrows?'enabled':''}`} aria-label="Show movement arrows" aria-pressed={arrows} title={arrows?'Hide movement arrows':'Show movement arrows'} onClick={()=>setArrows(v=>!v)}><Move3D size={16}/></button>
              <button className="icon-button" aria-label="Reset joint view" title="Reset joint view" disabled={!jointMoved} onClick={()=>setJointReset(n=>n+1)}><RotateCcw size={16}/></button>
            </div>
          </div>
          <div className="motion-controls">
            <div className="playback-row">
              <button className={`play-button ${playing?'is-playing':''}`} onClick={()=>setPlaying(v=>!v)} aria-label={playing?'Pause motion':'Play motion'} title={playing?'Pause motion':'Play motion'}>{playing?<Pause size={17} fill="currentColor"/>:<Play size={17} fill="currentColor"/>}</button>
              <div className="mode-select">
                {selected.modes.length===1 ? <>
                  <span className="mode-label">MOVEMENT</span>
                  <span className="mode-value">{selected.modes[0].name}</span>
                </> : <>
                  <label htmlFor="motion-mode">MOVEMENT</label>
                  <select id="motion-mode" value={mode} onChange={e=>setMode(Number(e.target.value))}>{selected.modes.map((m,i)=><option key={m.name} value={i}>{m.name}</option>)}</select>
                  <ChevronDown size={13}/>
                </>}
              </div>
              <div className="speed-select"><label htmlFor="speed">SPEED</label><select id="speed" value={speed} onChange={e=>setSpeed(Number(e.target.value))}><option value={.5}>0.5×</option><option value={1}>1.0×</option><option value={1.5}>1.5×</option><option value={2}>2.0×</option></select><ChevronDown size={13}/></div>
            </div>
            <div className="range-controls">{(Object.entries(selected.controls) as [Axis,string][]).map(([axis,label])=><div className="range-control" key={axis}><div><label htmlFor={`axis-${axis}`}>{label}</label><output htmlFor={`axis-${axis}`}>{displayPose[axis].toFixed(0)}<span>{selected.id==='plane'?'%':'°'}</span></output></div><input id={`axis-${axis}`} type="range" min={selected.ranges[axis][0]} max={selected.ranges[axis][1]} step="1" value={displayPose[axis]} onChange={e=>changePose(axis,Number(e.target.value))} style={{'--range-progress':`${(displayPose[axis]-selected.ranges[axis][0])/(selected.ranges[axis][1]-selected.ranges[axis][0])*100}%`} as React.CSSProperties}/><div className="range-endpoints"><span>{selected.ranges[axis][0]}{selected.id==='plane'?'%':'°'}</span><span>{selected.ranges[axis][1]}{selected.id==='plane'?'%':'°'}</span></div></div>)}</div>
            <div className="motion-footer"><span><span className="orange-dot"/> {selected.id==='plane'?'Relative displacement':'Illustrative range'}</span><button onClick={resetMotion} title="Pause and reset pose" disabled={!playing&&Object.values(displayPose).every(value=>value===0)}><RotateCcw size={12}/> Reset pose</button></div>
          </div>
          </CanvasBoundary>}
          <div className="joint-description"><div><span className="description-icon"><ArrowDownLeft size={15}/></span><h3>THE MECHANICS</h3></div><p>{selected.description}</p></div>
        </section>
      </section>
      <footer className="atlas-footer"><div className="legend"><span><i className="bone-swatch"/> Bone</span><span><i className="cartilage-swatch"/> Articular surface</span><span><i className="motion-swatch"/> Movement</span></div><span className="footer-note"><Check size={13}/> Educational joint mechanisms</span><a className="model-credit" href={`${import.meta.env.BASE_URL}models/ATTRIBUTION.md`} target="_blank" rel="noreferrer">Skeleton: Z-Anatomy / BodyParts3D · CC BY-SA <ArrowUpRight size={11}/></a></footer>
    </main>
  </div>;
}
