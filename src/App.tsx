import { useState, useEffect, useRef } from "react";

const SUPABASE_URL = "https://xivairsxhdzignniithm.supabase.co";
const SUPABASE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhpdmFpcnN4aGR6aWdubmlpdGhtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODA0ODE0MzYsImV4cCI6MjA5NjA1NzQzNn0.C6oVIr2LVd_M3-O4tXeTis50ZA_sQ1UR5VpLQ90nrUk";
const APP_TITLE = "BIAS 기록관리 시스템";
const APP_SUBTITLE = "경찰 순환식 체력시험";
const PASS_TIME_SEC = 280.9; // 4:40.9까지 PASS
const HALF_PASS_TIME_SEC = 190;
type MType="full"|"half";
const typeOf=(h:any):MType=>h?.measure_type==="half"?"half":"full";
const lapsOf=(t:MType)=>t==="half"?3:6;
const passSecOf=(t:MType)=>t==="half"?HALF_PASS_TIME_SEC:PASS_TIME_SEC;
const obstacleStdSecOf=(t:MType)=>t==="half"?80:160;
// 하프 측정(장애물 3랩)을 선택할 수 있게 켤 학원 코드 (BIAS 앱은 "bias")
const HALF_ACADEMIES:string[]=["bias"];
const classRank=(s:string)=>/^[A-Za-z]/.test(s)?0:1;
// BIAS앱 지점 (2026-12-02). 학생·반·기록에 branch. 기존 데이터는 모두 의정부.
const BRANCHES=["의정부","안양"] as const;
type Branch=typeof BRANCHES[number];
const brOf=(x:any):string=>x?.branch||"의정부";
const byClassName=(a:string,b:string)=>classRank(a)-classRank(b)||a.localeCompare(b,"ko",{numeric:true});

const PC = {
  primary:"#1a73e8", primaryLight:"#e8f0fe", primaryDark:"#1557b0",
  success:"#34a853", successLight:"#e6f4ea",
  danger:"#ea4335", dangerLight:"#fce8e6",
  bg:"#f8f9fa", white:"#ffffff",
  border:"#e0e0e0", borderLight:"#f1f3f4",
  text:"#202124", textSub:"#5f6368", textLight:"#9aa0a6",
};

const INOUT_COURSES = [
  { id:"hurdle",     name:"장대허들",     icon:"🚧", defaultTime:25 },
  { id:"resistance", name:"밀고당기기",   icon:"💪", defaultTime:30 },
  { id:"rescue",     name:"구조하기",     icon:"🤝", defaultTime:30 },
  { id:"trigger",    name:"방아쇠당기기", icon:"🎯", defaultTime:20 },
];

function pad(n:number){ return String(n).padStart(2,"0"); }
function r1(n:number){ return Math.round(n*10)/10; }
function secToMMSS(s:number){ const t=Math.round(s*10); const n=Math.floor(t/10); const d=t%10; return `${pad(Math.floor(n/60))}:${pad(n%60)}${d?"."+d:""}`; }
function secToDisplay(s:number){ const t=Math.round(s*10); if(t<=0)return"0초"; const n=Math.floor(t/10); const f=t%10?"."+(t%10):""; return n>=60?`${Math.floor(n/60)}분 ${pad(n%60)}${f}초`:`${n}${f}초`; }
function todayISO(){ return new Date().toISOString().split("T")[0]; }
function isoToKR(iso:string){ if(!iso)return""; const[y,m,d]=iso.split("-"); return `${y}.${m}.${d}`; }
function toSec(m:string,s:string){ return r1((Number(m)||0)*60+(Number(s)||0)); }
function secToMS(s:number){ const v=r1(s); const m=Math.floor(v/60); return { m:String(m), s:String(r1(v-m*60)) }; }

const H:Record<string,string> = { "Content-Type":"application/json", apikey:SUPABASE_KEY, Authorization:`Bearer ${SUPABASE_KEY}` };
const SAFE_COLS:Record<string,string>={
  students:"id,created_at,name,status,class_name,source,academy_code,branch",
  academies:"id,code,name,created_at",
};
async function dbGet(t:string,q=""){ const r=await fetch(`${SUPABASE_URL}/rest/v1/${t}?select=${SAFE_COLS[t]||"*"}&${q}`,{headers:{...H,Accept:"application/json"}}); return r.json(); }
async function dbGetAll(t:string,q=""){
  const out:any[]=[];
  for(let off=0;;off+=1000){
    const r=await dbGet(t,`${q}&limit=1000&offset=${off}`);
    if(!Array.isArray(r)) return off===0?r:out;
    out.push(...r);
    if(r.length<1000) break;
  }
  return out;
}
async function dbRpc(fn:string,args:any){
  const r=await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`,{method:"POST",headers:H,body:JSON.stringify(args)});
  const data=await r.json();
  if(!r.ok) throw new Error(data?.message||JSON.stringify(data));
  return data;
}
async function dbPost(t:string,b:any){
  const r=await fetch(`${SUPABASE_URL}/rest/v1/${t}`,{method:"POST",headers:{...H,Prefer:"return=representation"},body:JSON.stringify(b)});
  const data=await r.json();
  if(!r.ok) throw new Error(JSON.stringify(data));
  return data;
}
async function dbPatch(t:string,id:string,b:any){
  const r=await fetch(`${SUPABASE_URL}/rest/v1/${t}?id=eq.${id}`,{method:"PATCH",headers:{...H,Prefer:"return=representation"},body:JSON.stringify(b)});
  const data=await r.json();
  if(!r.ok) throw new Error(JSON.stringify(data));
  return data;
}
async function dbDelete(t:string,id:string){
  const r=await fetch(`${SUPABASE_URL}/rest/v1/${t}?id=eq.${id}`,{method:"DELETE",headers:H});
  if(!r.ok){ const data=await r.json(); throw new Error(JSON.stringify(data)); }
}

function getSeenAt(name:string){ return localStorage.getItem(`seen_comment_${name}`)||""; }
function setSeenAt(name:string){ localStorage.setItem(`seen_comment_${name}`,new Date().toISOString()); }
function hasNewComment(records:any[], name:string){
  const seen=getSeenAt(name);
  return records.some(r=>r.admin_comment&&r.comment_updated_at&&(!seen||r.comment_updated_at>seen));
}

function dBdg(diff0:number|null){ if(diff0===null)return null; const diff=r1(diff0); if(diff>0)return{bg:PC.dangerLight,fg:PC.danger,txt:`+${diff}초 초과`}; if(diff<0)return{bg:PC.successLight,fg:PC.success,txt:`${Math.abs(diff)}초 단축`}; return{bg:PC.borderLight,fg:PC.textSub,txt:"기준"}; }
function cBdg(d0:number|null){ if(d0===null)return null; const d=r1(d0); if(d<0)return{bg:PC.successLight,fg:PC.success,txt:`▼${Math.abs(d)}초`}; if(d>0)return{bg:PC.dangerLight,fg:PC.danger,txt:`▲${d}초`}; return{bg:PC.borderLight,fg:PC.textSub,txt:"→"}; }
function Bdg({bg,fg,txt}:{bg:string,fg:string,txt:string}){ return <span style={{background:bg,color:fg,borderRadius:20,padding:"3px 9px",fontSize:12,fontWeight:600,whiteSpace:"nowrap"}}>{txt}</span>; }

const card:any={background:PC.white,border:`1px solid ${PC.border}`,borderRadius:12,padding:"1rem 1.25rem",marginBottom:10,boxShadow:"0 1px 3px rgba(0,0,0,0.06)"};
const inSt:any={borderRadius:8,border:`1px solid ${PC.border}`,padding:"10px 12px",fontSize:14,color:PC.text,background:PC.white,width:"100%",boxSizing:"border-box"};
const passTag=(p:boolean):any=>({background:p?PC.successLight:PC.dangerLight,color:p?PC.success:PC.danger,borderRadius:20,padding:"6px 18px",fontSize:13,fontWeight:700});
const btnPrimary:any={background:PC.primary,color:PC.white,border:"none",borderRadius:10,padding:"12px",fontSize:15,fontWeight:700,cursor:"pointer",width:"100%"};
const hdrSt:any={background:PC.white,borderBottom:`1px solid ${PC.border}`,padding:"0 1.25rem",position:"sticky",top:0,zIndex:10};

const RATING_KEYS=[
  {key:"i_obstacle",label:"장애물"},
  {key:"i_hurdle",label:"장대허들"},
  {key:"i_resistance",label:"밀고당기기"},
  {key:"i_rescue",label:"구조하기"},
  {key:"i_trigger",label:"방아쇠"},
];

function MSInput({mVal,sVal,onM,onS}:{mVal:string,sVal:string,onM:any,onS:any}){
  const st:any={width:48,borderRadius:8,border:`1px solid ${PC.border}`,padding:"7px 4px",fontSize:13,color:PC.text,textAlign:"center",background:PC.white};
  return(
    <div style={{display:"flex",gap:3,alignItems:"center"}}>
      <input type="number" min={0} placeholder="분" value={mVal} onChange={onM} style={st}/>
      <span style={{fontSize:12,color:PC.textSub}}>분</span>
      <input type="number" min={0} max={59.9} step={0.1} placeholder="초" value={sVal} onChange={onS} style={st}/>
      <span style={{fontSize:12,color:PC.textSub}}>초</span>
    </div>
  );
}

// ── 스톱워치 ──
const STOPWATCH_ACADEMIES:string[]=["bias"];
type SwStep={label:string,kind:"lap"|"in"|"out",lap?:number,course?:string,alsoIn?:boolean};
const swSteps=(t:MType):SwStep[]=>{
  const n=lapsOf(t);
  return [
    ...Array.from({length:n-1},(_,i)=>({label:`${i+1}R 통과`,kind:"lap" as const,lap:i})),
    {label:`${n}R 통과 / 장대허들 IN`,kind:"lap" as const,lap:n-1,course:"hurdle",alsoIn:true},
    ...INOUT_COURSES.flatMap(c=>c.id==="hurdle"
      ?[{label:`${c.name} OUT`,kind:"out" as const,course:c.id}]
      :[
        {label:`${c.name} IN`,kind:"in" as const,course:c.id},
        {label:`${c.name} OUT`,kind:"out" as const,course:c.id},
      ]),
  ];
};
function swFmt(ms:number){
  const t=Math.max(0,Math.floor(ms/100));
  return `${Math.floor(t/600)}:${pad(Math.floor((t%600)/10))}.${t%10}`;
}

function Stopwatch({steps,onCapture,onUndo,onReset,onStart}:{steps:SwStep[],onCapture:(idx:number,sec:number)=>void,onUndo:(idx:number)=>void,onReset:()=>void,onStart?:()=>void}){
  const [startAt,setStartAt]=useState<number|null>(null);
  const [now,setNow]=useState(0);
  const [caps,setCaps]=useState<number[]>([]);
  const done=caps.length>=steps.length;

  useEffect(()=>{
    if(startAt===null||done)return;
    const id=setInterval(()=>setNow(Date.now()),50);
    return()=>clearInterval(id);
  },[startAt,done]);

  useEffect(()=>{
    if(startAt===null||done)return;
    let lock:any=null;
    try{(navigator as any).wakeLock?.request("screen").then((l:any)=>{lock=l;}).catch(()=>{});}catch{}
    return()=>{try{lock?.release();}catch{}};
  },[startAt,done]);

  const elapsed=startAt===null?0:(done?caps[caps.length-1]:Math.max(0,now-startAt));
  const nextStep=steps[caps.length];

  function start(){const t=Date.now();setStartAt(t);setNow(t);setCaps([]);onStart?.();}
  function tap(){
    if(startAt===null||done)return;
    const ms=Date.now()-startAt;
    try{navigator.vibrate?.(30);}catch{}
    const idx=caps.length;
    setCaps(c=>[...c,ms]);
    onCapture(idx,Math.round(ms/100)/10);
  }
  function undo(){
    if(!caps.length)return;
    const idx=caps.length-1;
    setCaps(c=>c.slice(0,-1));
    onUndo(idx);
  }
  function reset(){
    if(startAt!==null&&caps.length>0&&!confirm("측정을 처음부터 다시 할까요?"))return;
    setStartAt(null);setCaps([]);setNow(0);onReset();
  }

  const bigBtn:any={width:"100%",height:92,borderRadius:16,border:"none",background:PC.primary,color:PC.white,fontSize:22,fontWeight:800,cursor:"pointer",touchAction:"manipulation",WebkitTapHighlightColor:"transparent"};
  const subBtn:any={flex:1,padding:"10px",borderRadius:10,border:`1px solid ${PC.border}`,background:PC.white,color:PC.text,fontSize:14,fontWeight:600,cursor:"pointer",touchAction:"manipulation"};

  return(
    <div style={{...card,border:`2px solid ${PC.primary}`}}>
      <div style={{textAlign:"center",fontSize:46,fontWeight:800,letterSpacing:-1,fontVariantNumeric:"tabular-nums",color:PC.text,lineHeight:1.1}}>{swFmt(elapsed)}</div>
      <div style={{textAlign:"center",fontSize:12,color:PC.textSub,margin:"4px 0 12px"}}>
        {startAt===null?"버튼을 누르면 시간이 흐르기 시작해요":done?"측정 완료 — 시간이 칸에 입력됐어요":`${caps.length} / ${steps.length} 기록됨 · 다음은 "${nextStep.label}"`}
      </div>
      {startAt===null
        ?<button onClick={start} style={bigBtn}>▶ 측정 시작</button>
        :done
          ?<div style={{textAlign:"center",fontSize:15,fontWeight:700,color:PC.success,padding:"14px 0"}}>✅ 총 {swFmt(caps[caps.length-1])}</div>
          :<button onClick={tap} style={bigBtn}>{nextStep.label}</button>}
      <div style={{display:"flex",gap:8,marginTop:10}}>
        <button onClick={undo} disabled={!caps.length} style={{...subBtn,opacity:caps.length?1:0.4}}>↩︎ 직전 취소</button>
        <button onClick={reset} style={subBtn}>⟲ 처음부터</button>
      </div>
      {caps.length>0&&(
        <div style={{display:"flex",flexWrap:"wrap",gap:6,marginTop:12}}>
          {caps.map((ms,i)=>(
            <span key={i} style={{fontSize:11,background:PC.borderLight,color:PC.textSub,borderRadius:20,padding:"3px 9px"}}>{steps[i].label} {swFmt(ms)}</span>
          ))}
        </div>
      )}
    </div>
  );
}

/* ── 음성 받아쓰기 (OpenAI, Supabase 함수 transcribe 경유) ── */
async function transcribeAudio(blob:Blob,fileName:string,pw:string):Promise<string>{
  const fd=new FormData();
  fd.append("pw",pw);
  fd.append("file",blob,fileName);
  const r=await fetch(`${SUPABASE_URL}/functions/v1/transcribe`,{method:"POST",headers:{apikey:SUPABASE_KEY,Authorization:`Bearer ${SUPABASE_KEY}`},body:fd});
  const j=await r.json().catch(()=>({}));
  if(!r.ok)throw new Error(j.error||`HTTP ${r.status}`);
  return j.text||"";
}
const recMime=()=>{
  const MR:any=(window as any).MediaRecorder;
  if(!MR)return "";
  return ["audio/webm","audio/mp4","audio/ogg"].find(t=>MR.isTypeSupported?.(t))||"";
};
const extOf=(mime:string)=>mime.includes("mp4")?"m4a":mime.includes("ogg")?"ogg":"webm";
// 말이 없는 구간에서 흔히 나오는 헛소리(외국 문자·인사말)는 버림
const VOICE_JUNK=[/시청해\s*주셔서\s*감사합니다/,/구독(과|하고)?\s*좋아요/,/^감사합니다[.!]?$/,/MBC\s*뉴스/];
const cleanVoice=(t:string)=>{const v=(t||"").trim();if(!/[가-힣A-Za-z0-9]/.test(v))return "";if(VOICE_JUNK.some(r=>r.test(v)))return "";return v;};
// "[1R] 내용" 줄을 구간 이름표 + 내용으로 보여줌 (이름표 없는 예전 메모도 그대로 표시)
function VoiceMemoView({text}:{text:string}){
  const lines=text.split("\n").map(l=>l.trim()).filter(Boolean);
  return(
    <div style={{display:"flex",flexDirection:"column",gap:4,marginTop:4}}>
      {lines.map((l,i)=>{const m=l.match(/^\[([^\]]+)\]\s*(.*)$/);return(
        <div key={i} style={{display:"flex",gap:6,alignItems:"flex-start",fontSize:12,lineHeight:1.5}}>
          {m&&<span style={{flexShrink:0,fontSize:11,fontWeight:700,background:PC.primaryLight,color:PC.primaryDark,borderRadius:6,padding:"1px 7px"}}>{m[1]}</span>}
          <span style={{color:PC.text,whiteSpace:"pre-wrap"}}>{m?m[2]:l}</span>
        </div>
      );})}
    </div>
  );
}

function MeasureModal({studentName,source,academyCode,withLocation,halfEnabled,voicePw,extra,onClose,onSaved}:{studentName:string,source:"bias"|"external"|"trial",academyCode:string,withLocation:boolean,halfEnabled?:boolean,voicePw?:string,extra?:Record<string,any>,onClose:()=>void,onSaved:(rec:any)=>void}){
  const [mtype,setMtype]=useState<MType>("full");
  const steps=swSteps(mtype);
  const nL=lapsOf(mtype);
  const [caps,setCaps]=useState<(number|null)[]>(Array(swSteps("full").length).fill(null));
  const switchType=(t:MType)=>{voiceDiscard();setMtype(t);setCaps(Array(swSteps(t).length).fill(null));};

  // ── 코치 음성 녹음 → 구간별 받아쓰기 (voicePw 있을 때만) ──
  // 스톱워치에서 바퀴(1R…)·코스 OUT을 누를 때마다 녹음을 끊어, 구간마다 따로 받아씀.
  // 결과 형식: "[1R] 내용\n[장대허들] 내용 ..." (records.coach_voice 한 칸에 저장)
  type VPart={blob:Blob,name:string,text:string|null,err:boolean,p:Promise<void>};
  type VSeg={idx:number,label:string,parts:VPart[],merged:VSeg[],ready:Promise<void>,settled:boolean};
  const voiceOn=!!voicePw;
  const [voiceWant,setVoiceWant]=useState(true);
  const [vState,setVState]=useState<"idle"|"nomic"|"rec"|"busy"|"done"|"error">("idle");
  const [vText,setVText]=useState("");
  const [vErr,setVErr]=useState("");
  const [vSec,setVSec]=useState(0);
  const [vLive,setVLive]=useState<{label:string,text:string|null,err:boolean}[]>([]);
  const streamRef=useRef<MediaStream|null>(null);
  const mrRef=useRef<any>(null);
  const vTimer=useRef<any>(null);
  const segsRef=useRef<VSeg[]>([]);
  const carryRef=useRef<VSeg[]>([]);
  const stopRef=useRef<Promise<string|null>|null>(null);
  const vGen=useRef(0); // 녹음을 버릴 때마다 증가 → 이전 녹음의 늦은 결과는 무시

  const isSplit=(st:SwStep)=>st.kind==="lap"||st.kind==="out";
  const segLabelOf=(st:SwStep)=>st.kind==="lap"?`${(st.lap??0)+1}R`:(INOUT_COURSES.find(c=>c.id===st.course)?.name||"");
  const allParts=(sg:VSeg):VPart[]=>[...sg.merged.flatMap(allParts),...sg.parts];
  const segSettled=(sg:VSeg):boolean=>sg.settled&&sg.merged.every(segSettled);
  const awaitSeg=async(sg:VSeg):Promise<void>=>{await sg.ready;await Promise.all(sg.merged.map(awaitSeg));await Promise.all(sg.parts.map(x=>x.p));};
  const segText=(sg:VSeg)=>allParts(sg).map(x=>x.text||"").filter(Boolean).join(" ");
  const buildText=()=>segsRef.current.map(sg=>{const t=segText(sg);return t?`[${sg.label}] ${t}`:"";}).filter(Boolean).join("\n");
  const anyErr=()=>segsRef.current.some(sg=>allParts(sg).some(x=>x.err));

  function refreshLive(){
    setVLive(segsRef.current.map(sg=>{
      const ps=allParts(sg);
      const pending=!segSettled(sg)||ps.some(x=>x.text===null&&!x.err);
      return {label:sg.label,text:pending?null:segText(sg),err:ps.some(x=>x.err)};
    }));
  }
  function transcribePart(part:VPart,gen:number){
    part.err=false;part.text=null;
    part.p=transcribeAudio(part.blob,part.name,voicePw!)
      .then(t=>{part.text=cleanVoice(t);},()=>{part.err=true;})
      .then(()=>{if(gen===vGen.current)refreshLive();});
    return part.p;
  }
  function startRecorder(){
    const stream=streamRef.current;if(!stream)return;
    const mime=recMime();
    const mr:any=new MediaRecorder(stream,mime?{mimeType:mime}:undefined);
    mr._chunks=[] as Blob[];mr._mime=mime;
    mr.ondataavailable=(e:any)=>{if(e.data.size)mr._chunks.push(e.data);};
    mr.start(1000);mrRef.current=mr;
  }
  // 지금 녹음기를 멈추고 그 소리를 받아쓰기 시작. next=true면 다음 구간 녹음을 바로 이어서 시작.
  function cutRecorder(next:boolean):Promise<VPart|null>{
    const mr=mrRef.current;const gen=vGen.current;
    if(!mr||mr.state!=="recording")return Promise.resolve(null);
    const done=new Promise<VPart|null>(res=>{
      mr.onstop=()=>{
        if(gen!==vGen.current||!mr._chunks.length){res(null);return;}
        const type=mr.mimeType||mr._mime||"audio/webm";
        const part:VPart={blob:new Blob(mr._chunks,{type}),name:`coach.${extOf(type)}`,text:null,err:false,p:Promise.resolve()};
        transcribePart(part,gen);
        res(part);
      };
    });
    mr.stop();
    if(next)startRecorder();else mrRef.current=null;
    return done;
  }
  function closeSeg(idx:number,label:string,next:boolean){
    const sg:VSeg={idx,label,parts:[],merged:carryRef.current,ready:Promise.resolve(),settled:false};
    carryRef.current=[];
    segsRef.current.push(sg);
    sg.ready=cutRecorder(next).then(part=>{if(part)sg.parts.push(part);sg.settled=true;refreshLive();});
    refreshLive();
  }
  function voiceOnCapture(idx:number){
    const st=steps[idx];
    if(!mrRef.current||!st||!isSplit(st))return;
    closeSeg(idx,segLabelOf(st),true);
  }
  function voiceOnUndo(idx:number){
    const i=segsRef.current.findIndex(sg=>sg.idx===idx);
    if(i<0||!mrRef.current)return;
    const [sg]=segsRef.current.splice(i,1);
    carryRef.current.push(sg); // 취소된 구간 소리는 다음 구간에 합침
    refreshLive();
  }
  async function voiceStart(){
    if(!voiceOn||!voiceWant)return;
    voiceDiscard();
    const gen=vGen.current;
    try{
      const stream=await navigator.mediaDevices.getUserMedia({audio:true});
      if(gen!==vGen.current){stream.getTracks().forEach(t=>t.stop());return;}
      streamRef.current=stream;startRecorder();
      setVSec(0);setVState("rec");
      vTimer.current=setInterval(()=>setVSec(x=>x+1),1000);
    }catch{
      setVErr("마이크를 쓸 수 없어요. 브라우저에서 마이크를 허용해 주세요. (기록 측정은 그대로 돼요)");
      setVState("nomic");
    }
  }
  function finish(gen:number):Promise<string|null>{
    return (async()=>{
      await Promise.all(segsRef.current.map(awaitSeg));
      if(gen!==vGen.current)return "";
      const text=buildText();
      setVText(text);
      if(anyErr()){setVErr("일부 구간 받아쓰기에 실패했어요.");setVState("error");return null;}
      setVState("done");return text;
    })();
  }
  function voiceStop():Promise<string|null>{
    if(stopRef.current)return stopRef.current;
    const gen=vGen.current;
    if(mrRef.current){
      const n=caps.filter(v=>v!==null).length;
      const st=steps.slice(n).find(isSplit);
      closeSeg(-1,st?segLabelOf(st):"측정 후",false);
    }
    clearInterval(vTimer.current);
    setVState("busy");
    stopRef.current=finish(gen).finally(()=>{streamRef.current?.getTracks().forEach(t=>t.stop());streamRef.current=null;});
    return stopRef.current;
  }
  function voiceRetry(){
    const gen=vGen.current;
    segsRef.current.forEach(sg=>allParts(sg).forEach(x=>{if(x.err)transcribePart(x,gen);}));
    setVState("busy");refreshLive();
    stopRef.current=finish(gen);
  }
  function voiceDiscard(){
    vGen.current++;
    const mr=mrRef.current;mrRef.current=null;
    if(mr&&mr.state==="recording"){mr.onstop=null;mr.stop();}
    streamRef.current?.getTracks().forEach(t=>t.stop());streamRef.current=null;
    clearInterval(vTimer.current);
    segsRef.current=[];carryRef.current=[];stopRef.current=null;
    setVState("idle");setVText("");setVErr("");setVLive([]);
  }
  useEffect(()=>()=>{vGen.current++;const mr=mrRef.current;if(mr&&mr.state==="recording"){mr.onstop=null;mr.stop();}streamRef.current?.getTracks().forEach(t=>t.stop());clearInterval(vTimer.current);},[]);
  const [recDate,setRecDate]=useState(todayISO());
  const [locs,setLocs]=useState<string[]>([]);
  const [loc,setLoc]=useState("");
  const [saving,setSaving]=useState(false);
  const fbOn=source!=="external"; // 측정하면서 피드백 적기 (BIAS·무료 측정) → records.admin_comment(원장님 코멘트)로 저장
  const [fb,setFb]=useState("");

  useEffect(()=>{
    if(!withLocation)return;
    dbGet("locations",`academy_code=eq.${encodeURIComponent(academyCode)}&order=created_at.asc`)
      .then((r:any)=>setLocs(Array.isArray(r)?r.map((x:any)=>x.name):[]));
  },[]);

  const sec=(i:number)=>caps[i]??0;
  const lapSecs=Array.from({length:nL},(_,i)=>sec(i));
  const capturedCount=caps.filter(v=>v!==null).length;

  function close(){
    if((capturedCount>0||vState==="rec"||fb.trim())&&!confirm("측정한 기록이 저장되지 않았어요. 닫을까요?"))return;
    voiceDiscard();
    onClose();
  }

  async function save(){
    if(lapSecs[nL-1]<=0)return;
    const io:Record<string,{in:number,out:number}>={};
    INOUT_COURSES.forEach((c,ci)=>{io[c.id]={in:sec(nL-1+ci*2),out:sec(nL+ci*2)};});
    const inout_times=Object.fromEntries(INOUT_COURSES.map(c=>[c.id,{in:io[c.id].in,out:io[c.id].out,elapsed:io[c.id].out>io[c.id].in?r1(io[c.id].out-io[c.id].in):0}]));
    const obsTotal=lapSecs[nL-1];
    const pairs:[number,number][]=[[obsTotal,io.hurdle.in],[io.hurdle.out,io.resistance.in],[io.resistance.out,io.rescue.in],[io.rescue.out,io.trigger.in]];
    let move=0;
    pairs.forEach(([a,b])=>{if(a>0&&b>0)move+=Math.max(0,b-a);});
    const coursesSum=obsTotal+INOUT_COURSES.reduce((s,c)=>s+inout_times[c.id].elapsed,0);
    const finalTime=r1(io.trigger.out>0?io.trigger.out:coursesSum+move);
    const body:any={
      student_name:studentName,
      record_date:recDate,
      date:isoToKR(recDate),
      obstacle_laps:lapSecs,
      inout_times,
      total_time:r1(finalTime),
      total_sec:r1(finalTime),
      move_time:r1(move),
      passed:finalTime<=passSecOf(mtype),
      measure_type:mtype,
      ratings:{_by:"coach"},
      memo:"",
      source,
      academy_code:academyCode,
    };
    if(withLocation&&loc)body.location=loc;
    if(extra)Object.assign(body,extra); // 무료 측정: guest_id
    if(fbOn&&fb.trim()){body.admin_comment=fb.trim();body.comment_updated_at=new Date().toISOString();}
    setSaving(true);
    let voice:string|null=vText;
    const failMsg="코치 음성 중 일부 구간 받아쓰기에 실패했어요. 받아쓴 부분만 저장할까요?\n(취소하면 '다시 받아쓰기'를 눌러볼 수 있어요)";
    if(vState==="rec"||vState==="busy"){
      voice=await voiceStop();
      if(voice===null){if(!confirm(failMsg)){setSaving(false);return;}voice=buildText();}
    }else if(vState==="error"&&!confirm(failMsg)){setSaving(false);return;}
    if(voice?.trim())body.coach_voice=voice.trim();
    try{
      const result=await dbPost("records",body);
      onSaved({...body,...(result?.[0]||{}),id:result?.[0]?.id||Date.now()});
      onClose();
    }catch(e:any){
      alert("저장 실패: "+e.message);
      setSaving(false);
    }
  }

  return(
    <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.55)",zIndex:1000,overflowY:"auto",display:"flex",justifyContent:"center",padding:"20px 12px"}}>
      <div style={{background:PC.bg,borderRadius:16,width:"100%",maxWidth:460,padding:"16px 14px",alignSelf:"flex-start"}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:12}}>
          <span style={{fontSize:16,fontWeight:800,color:PC.text}}>⏱️ {studentName} 측정</span>
          <button onClick={close} style={{background:"none",border:"none",fontSize:22,cursor:"pointer",color:PC.textSub}}>✕</button>
        </div>
        <div style={{...card,display:"flex",justifyContent:"space-between",alignItems:"center"}}>
          <span style={{fontSize:14,fontWeight:600,color:PC.text}}>📅 측정 날짜</span>
          <input type="date" value={recDate} onChange={e=>setRecDate(e.target.value)} style={{border:`1px solid ${PC.border}`,borderRadius:8,padding:"7px 10px",fontSize:14,color:PC.text,background:PC.white}}/>
        </div>
        {halfEnabled&&(
          <div style={{display:"flex",gap:8,marginBottom:10}}>
            {([["full","FULL (6바퀴)"],["half","하프 (3바퀴)"]] as [MType,string][]).map(([v,label])=>(
              <button key={v} onClick={()=>mtype!==v&&(capturedCount===0||confirm("측정 종류를 바꾸면 지금까지 측정한 값이 지워져요. 바꿀까요?"))&&switchType(v)} style={{flex:1,padding:"10px 8px",borderRadius:10,border:`1.5px solid ${mtype===v?PC.primary:PC.border}`,background:mtype===v?PC.primaryLight:PC.white,color:mtype===v?PC.primaryDark:PC.textSub,fontSize:14,fontWeight:mtype===v?700:500,cursor:"pointer"}}>{label}</button>
            ))}
          </div>
        )}
        <Stopwatch
          key={mtype}
          steps={steps}
          onCapture={(idx,s)=>{setCaps(p=>p.map((v,i)=>i===idx?s:v));voiceOnCapture(idx);}}
          onUndo={idx=>{setCaps(p=>p.map((v,i)=>i===idx?null:v));voiceOnUndo(idx);}}
          onReset={()=>{voiceDiscard();setCaps(Array(steps.length).fill(null));}}
          onStart={voiceStart}
        />
        {voiceOn&&(
          <div style={card}>
            {vState==="idle"&&(
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                <span style={{fontSize:13,fontWeight:700,color:PC.text}}>🎙️ 측정하면서 코치 말 녹음 <span style={{fontWeight:400,color:PC.textSub}}>(구간별)</span></span>
                <button onClick={()=>setVoiceWant(w=>!w)} style={{fontSize:12,fontWeight:700,padding:"5px 12px",borderRadius:20,border:"none",cursor:"pointer",background:voiceWant?PC.primary:PC.borderLight,color:voiceWant?PC.white:PC.textSub}}>{voiceWant?"켜짐":"꺼짐"}</button>
              </div>
            )}
            {vState==="nomic"&&<div style={{fontSize:12,color:PC.danger}}>{vErr}</div>}
            {vState==="rec"&&(
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8}}>
                <span style={{fontSize:13,fontWeight:700,color:PC.danger}}>● 녹음 중 {Math.floor(vSec/60)}:{String(vSec%60).padStart(2,"0")}</span>
                <button onClick={()=>voiceStop()} style={{fontSize:12,fontWeight:700,padding:"6px 12px",borderRadius:8,border:`1px solid ${PC.border}`,background:PC.white,color:PC.text,cursor:"pointer"}}>■ 녹음 끝내기</button>
              </div>
            )}
            {vState==="busy"&&<div style={{fontSize:13,color:PC.textSub}}>🎙️ 남은 구간 받아쓰는 중…</div>}
            {(vState==="rec"||vState==="busy")&&vLive.length>0&&(
              <div style={{display:"flex",flexDirection:"column",gap:4,marginTop:8}}>
                {vLive.map((sg,i)=>(
                  <div key={i} style={{display:"flex",gap:6,alignItems:"flex-start",fontSize:12,lineHeight:1.5}}>
                    <span style={{flexShrink:0,fontSize:11,fontWeight:700,background:PC.primaryLight,color:PC.primaryDark,borderRadius:6,padding:"1px 7px"}}>{sg.label}</span>
                    <span style={{color:sg.err?PC.danger:sg.text===null?PC.textLight:sg.text?PC.text:PC.textLight}}>{sg.err?"받아쓰기 실패":sg.text===null?"받아쓰는 중…":(sg.text||"(말 없음)")}</span>
                  </div>
                ))}
              </div>
            )}
            {(vState==="done"||vState==="error")&&(
              <div>
                {vState==="error"&&(
                  <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,marginBottom:6}}>
                    <span style={{fontSize:12,color:PC.danger}}>{vErr}</span>
                    <button onClick={voiceRetry} style={{fontSize:12,fontWeight:700,padding:"6px 10px",borderRadius:8,border:`1px solid ${PC.border}`,background:PC.white,color:PC.text,cursor:"pointer",whiteSpace:"nowrap"}}>다시 받아쓰기</button>
                  </div>
                )}
                <div style={{fontSize:13,fontWeight:700,color:PC.text,marginBottom:6}}>🗣️ 코치 음성 메모 <span style={{fontWeight:400,color:PC.textSub}}>— 학생에게 보여요 · 고칠 수 있어요</span></div>
                <textarea value={vText} onChange={e=>setVText(e.target.value)} rows={Math.min(10,Math.max(4,vText.split("\n").length+1))} placeholder="(알아들은 말이 없어요)" style={{width:"100%",boxSizing:"border-box",border:`1px solid ${PC.border}`,borderRadius:8,padding:8,fontSize:14,lineHeight:1.5,color:PC.text,background:PC.white,resize:"vertical"}}/>
                <div style={{fontSize:11,color:PC.textLight,marginTop:4}}>[1R] 같은 구간 이름표는 그대로 두고 내용만 고치세요.</div>
              </div>
            )}
          </div>
        )}
        {fbOn&&(
          <div style={card}>
            <div style={{fontSize:13,fontWeight:700,color:PC.text,marginBottom:6}}>💬 피드백 <span style={{fontWeight:400,color:PC.textSub}}>— 저장하면 학생에게 원장님 코멘트로 보여요 (선택)</span></div>
            <textarea value={fb} onChange={e=>setFb(e.target.value)} rows={3} placeholder="예) 2바퀴부터 페이스 떨어짐, 구조 더미 끌 때 자세 낮게" style={{width:"100%",boxSizing:"border-box",border:`1px solid ${PC.border}`,borderRadius:8,padding:8,fontSize:16,lineHeight:1.5,color:PC.text,background:PC.white,resize:"vertical",fontFamily:"inherit"}}/>
          </div>
        )}
        {withLocation&&locs.length>0&&(
          <div style={card}>
            <div style={{fontSize:13,fontWeight:700,color:PC.text,marginBottom:8}}>📍 측정 장소 <span style={{fontWeight:400,color:PC.textSub}}>(선택)</span></div>
            <div style={{display:"flex",flexWrap:"wrap",gap:6}}>
              {locs.map(l=>(
                <button key={l} onClick={()=>setLoc(loc===l?"":l)} style={{fontSize:13,padding:"6px 12px",borderRadius:20,border:`1.5px solid ${loc===l?PC.primary:PC.border}`,background:loc===l?PC.primary:PC.white,color:loc===l?PC.white:PC.text,cursor:"pointer",fontWeight:loc===l?700:400}}>{l}</button>
              ))}
            </div>
          </div>
        )}
        <button onClick={save} disabled={saving||lapSecs[nL-1]<=0} style={{...btnPrimary,width:"100%",opacity:saving||lapSecs[nL-1]<=0?0.45:1}}>
          {saving?(vState==="busy"?"받아쓰는 중...":"저장 중..."):lapSecs[nL-1]<=0?`${nL}R까지 측정하면 저장할 수 있어요`:"기록 저장"}
        </button>
      </div>
    </div>
  );
}

// ── 체감 난이도 · 느낀점 입력 (코치가 입력한 기록용) ──
function RatingModal({data,onClose,onSave}:{data:any,onClose:()=>void,onSave:(u:any)=>void}){
  const items=[
    {key:"condition",label:"그날 나의 컨디션은?"},
    {key:"i_obstacle",label:"장애물달리기 체감 강도는?"},
    {key:"i_hurdle",label:"장대허들 체감 강도는?"},
    {key:"i_resistance",label:"밀고당기기 체감 강도는?"},
    {key:"i_rescue",label:"구조하기 체감 강도는?"},
    {key:"i_trigger",label:"방아쇠당기기 체감 강도는?"},
  ];
  const bgs=["#e6f4ea","#e6f4ea","#fef7e0","#fce8e6","#fce8e6"];
  const fgs=["#34a853","#34a853","#f29900","#ea4335","#c5221f"];
  const [ratings,setRatings]=useState<Record<string,any>>(data.ratings||{});
  const [memo,setMemo]=useState(data.memo||"");
  const [saving,setSaving]=useState(false);
  async function save(){
    setSaving(true);
    try{
      await dbPatch("records",data.id,{ratings,memo});
      onSave({...data,ratings,memo});
      onClose();
    }catch(e:any){
      alert("저장 실패: "+e.message);
      setSaving(false);
    }
  }
  return(
    <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.55)",zIndex:1000,overflowY:"auto",display:"flex",justifyContent:"center",padding:"20px 12px"}} onClick={e=>e.stopPropagation()}>
      <div style={{background:PC.bg,borderRadius:16,width:"100%",maxWidth:460,padding:"16px 14px",alignSelf:"flex-start"}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:4}}>
          <span style={{fontSize:16,fontWeight:800,color:PC.text}}>📝 체감 난이도 · 느낀점</span>
          <button onClick={onClose} style={{background:"none",border:"none",fontSize:22,cursor:"pointer",color:PC.textSub}}>✕</button>
        </div>
        <div style={{fontSize:12,color:PC.textSub,marginBottom:12}}>{data.date||data.record_date} 측정 기록에 남겨요. 1(매우 힘듦) ~ 5(매우 좋음)</div>
        <div style={card}>
          {items.map(item=>(
            <div key={item.key} style={{marginBottom:12}}>
              <div style={{fontSize:13,color:PC.textSub,marginBottom:6,fontWeight:500}}>{item.label}</div>
              <div style={{display:"flex",gap:6}}>
                {[1,2,3,4,5].map(n=>{const active=ratings[item.key]===n;return(
                  <button key={n} onClick={()=>setRatings(p=>({...p,[item.key]:active?null:n}))} style={{width:44,height:44,borderRadius:10,border:active?"none":`1px solid ${PC.border}`,background:active?bgs[n-1]:PC.white,color:active?fgs[n-1]:PC.textSub,fontSize:14,fontWeight:active?700:400,cursor:"pointer"}}>{n}</button>
                );})}
              </div>
            </div>
          ))}
          <label style={{fontSize:13,color:PC.textSub,marginBottom:4,display:"block",fontWeight:500}}>느낀 점 · 특이사항</label>
          <textarea rows={3} placeholder="자유롭게 입력하세요" value={memo} onChange={e=>setMemo(e.target.value)} style={{...inSt,resize:"vertical" as const,fontSize:13}}/>
        </div>
        <button onClick={save} disabled={saving} style={{...btnPrimary,width:"100%"}}>{saving?"저장 중...":"저장"}</button>
      </div>
    </div>
  );
}

// ── 수정 모달 ──
function EditModal({h, onClose, onSave}:{h:any, onClose:()=>void, onSave:(updated:any)=>void}){
  const nL=lapsOf(typeOf(h));
  const initLaps=(obs:number[])=>{
    const arr=Array(6).fill(null).map(()=>({m:"",s:""}));
    (obs||[]).forEach((cum,i)=>{ const ms=secToMS(cum); arr[i]={m:ms.m,s:ms.s}; });
    return arr;
  };
  const initInout=(it:any)=>{
    const base=Object.fromEntries(INOUT_COURSES.map(c=>[c.id,{inM:"",inS:"",outM:"",outS:""}]));
    if(!it) return base;
    INOUT_COURSES.forEach(c=>{
      const d=it[c.id];
      if(!d) return;
      if(typeof d==="object"){
        const inMs=secToMS(d.in||0); const outMs=secToMS(d.out||0);
        base[c.id]={inM:inMs.m,inS:inMs.s,outM:outMs.m,outS:outMs.s};
      }
    });
    return base;
  };

  const [laps,setLaps]=useState<{m:string,s:string}[]>(initLaps(h.obstacle_laps||[]));
  const [inout,setInout]=useState<Record<string,{inM:string,inS:string,outM:string,outS:string}>>(initInout(h.inout_times));
  const [memo,setMemo]=useState(h.memo||"");
  const [ratings,setRatings]=useState<Record<string,number|null>>(h.ratings||{});
  const [saving,setSaving]=useState(false);
  const initDateISO=(d:string)=>{ if(!d)return todayISO(); if(d.includes("."))return d.replace(/\./g,"-"); return d; };
  const [recDateEdit,setRecDateEdit]=useState(initDateISO(h.record_date||h.date||""));

  const updateLap=(i:number,field:"m"|"s",v:string)=>setLaps(prev=>prev.map((l,idx)=>idx===i?{...l,[field]:v}:l));
  const updateInout=(id:string,field:string,v:string)=>setInout(p=>({...p,[id]:{...p[id],[field]:v}}));
  const lapSecs=laps.map(l=>toSec(l.m,l.s));
  const getInoutSec=(id:string)=>{ const {inM,inS,outM,outS}=inout[id]; const i=toSec(inM,inS),o=toSec(outM,outS); return o>i?r1(o-i):0; };

  const getMoveTimes=()=>{
    const moves:number[]=[];
    const obsOut=lapSecs[nL-1];
    const hIn=toSec(inout.hurdle.inM,inout.hurdle.inS); if(obsOut>0&&hIn>0)moves.push(Math.max(0,hIn-obsOut));
    const hOut=toSec(inout.hurdle.outM,inout.hurdle.outS); const rIn=toSec(inout.resistance.inM,inout.resistance.inS); if(hOut>0&&rIn>0)moves.push(Math.max(0,rIn-hOut));
    const rOut=toSec(inout.resistance.outM,inout.resistance.outS); const scIn=toSec(inout.rescue.inM,inout.rescue.inS); if(rOut>0&&scIn>0)moves.push(Math.max(0,scIn-rOut));
    const scOut=toSec(inout.rescue.outM,inout.rescue.outS); const tIn=toSec(inout.trigger.inM,inout.trigger.inS); if(scOut>0&&tIn>0)moves.push(Math.max(0,tIn-scOut));
    return moves;
  };
  const moveTimes=getMoveTimes();
  const totalMoveTime=moveTimes.reduce((s,v)=>s+v,0);
  const triggerOut=toSec(inout.trigger.outM,inout.trigger.outS);
  const obstacleTotalSec=lapSecs[nL-1]||0;
  const inoutSum=INOUT_COURSES.reduce((s,c)=>s+getInoutSec(c.id),0);
  const finalTime=triggerOut>0?triggerOut:obstacleTotalSec+inoutSum+totalMoveTime;

  const ratingItems=[
    {key:"condition",label:"오늘 나의 컨디션은?"},
    {key:"i_obstacle",label:"장애물달리기 체감 강도는?"},
    {key:"i_hurdle",label:"장대허들 체감 강도는?"},
    {key:"i_resistance",label:"밀고당기기 체감 강도는?"},
    {key:"i_rescue",label:"구조하기 체감 강도는?"},
    {key:"i_trigger",label:"방아쇠당기기 체감 강도는?"},
  ];
  const rBgs=["#e6f4ea","#e6f4ea","#fef7e0","#fce8e6","#fce8e6"];
  const rFgs=["#34a853","#34a853","#f29900","#ea4335","#c5221f"];
  const rLbls=["매우 힘듦","힘듦","보통","좋음","매우 좋음"];

  async function handleSave(){
    setSaving(true);
    const inout_times=Object.fromEntries(INOUT_COURSES.map(c=>[c.id,{
      in:toSec(inout[c.id].inM,inout[c.id].inS),
      out:toSec(inout[c.id].outM,inout[c.id].outS),
      elapsed:r1(getInoutSec(c.id)),
    }]));
    const body={
      obstacle_laps:lapSecs.slice(0,nL),
      inout_times,
      total_time:r1(finalTime),
      total_sec:r1(finalTime),
      move_time:r1(totalMoveTime||0),
      passed:finalTime<=passSecOf(typeOf(h)),
      ratings,
      memo,
      record_date:recDateEdit,
      date:isoToKR(recDateEdit),
    };
    try{
      await dbPatch("records",h.id,body);
      onSave({...h,...body});
    } catch(e:any){
      alert("수정 실패: "+e.message);
    }
    setSaving(false);
  }

  return(
    <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.5)",zIndex:100,display:"flex",alignItems:"flex-start",justifyContent:"center",overflowY:"auto",padding:"1rem"}}>
      <div style={{background:PC.white,borderRadius:16,width:"100%",maxWidth:480,padding:"1.5rem",marginTop:"1rem",marginBottom:"1rem"}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:16}}>
          <span style={{fontSize:16,fontWeight:800,color:PC.text}}>✏️ 기록 수정</span>
          <button onClick={onClose} style={{background:"none",border:"none",fontSize:20,cursor:"pointer",color:PC.textSub}}>✕</button>
        </div>
        <div style={{...card,display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:12}}>
          <span style={{fontSize:14,fontWeight:600,color:PC.text}}>📅 측정 날짜</span>
          <input type="date" value={recDateEdit} onChange={e=>setRecDateEdit(e.target.value)} style={{border:`1px solid ${PC.border}`,borderRadius:8,padding:"7px 10px",fontSize:14,color:PC.text,background:PC.white,cursor:"pointer"}}/>
        </div>

        {/* 장애물 6랩 */}
        <div style={{...card,marginBottom:10}}>
          <div style={{fontWeight:700,fontSize:14,color:PC.text,marginBottom:10}}>🏃 장애물달리기 (누적시간)</div>
          {laps.slice(0,nL).map((l,i)=>{
            const cumSec=lapSecs[i];
            const prevSec=i>0?lapSecs[i-1]:0;
            const interval=cumSec>0&&(i===0||prevSec>0)?cumSec-prevSec:null;
            return(
              <div key={i} style={{display:"flex",alignItems:"center",gap:10,marginBottom:8}}>
                <span style={{fontSize:13,fontWeight:600,color:PC.primary,width:28,flexShrink:0}}>{i+1}R</span>
                <MSInput mVal={l.m} sVal={l.s} onM={(e:any)=>updateLap(i,"m",e.target.value)} onS={(e:any)=>updateLap(i,"s",e.target.value)}/>
                {cumSec>0&&<span style={{fontSize:12,color:PC.textSub}}>{secToDisplay(cumSec)}</span>}
                {interval!==null&&<span style={{fontSize:12,background:PC.primaryLight,color:PC.primaryDark,borderRadius:20,padding:"2px 8px"}}>구간 {secToDisplay(interval)}</span>}
              </div>
            );
          })}
        </div>

        {/* IN/OUT */}
        {INOUT_COURSES.map(c=>{
          const sec=getInoutSec(c.id);
          const diff=sec>0?sec-c.defaultTime:null;
          const db=dBdg(diff);
          const io=inout[c.id];
          const inSec=toSec(io.inM,io.inS);
          const outSec=toSec(io.outM,io.outS);
          return(
            <div key={c.id} style={{...card,marginBottom:10}}>
              <div style={{display:"flex",justifyContent:"space-between",marginBottom:10}}>
                <span style={{fontWeight:700,fontSize:14}}>{c.icon} {c.name}</span>
                <span style={{fontSize:12,color:PC.textSub,background:PC.borderLight,borderRadius:20,padding:"3px 10px"}}>기준 {secToDisplay(c.defaultTime)}</span>
              </div>
              <div style={{display:"flex",flexDirection:"column",gap:8}}>
                <div style={{display:"flex",alignItems:"center",gap:10}}>
                  <span style={{fontSize:13,color:PC.textSub,width:32,flexShrink:0}}>IN</span>
                  <MSInput mVal={io.inM} sVal={io.inS} onM={(e:any)=>updateInout(c.id,"inM",e.target.value)} onS={(e:any)=>updateInout(c.id,"inS",e.target.value)}/>
                  {inSec>0&&<span style={{fontSize:12,color:PC.textSub}}>{secToDisplay(inSec)}</span>}
                </div>
                <div style={{display:"flex",alignItems:"center",gap:10}}>
                  <span style={{fontSize:13,color:PC.textSub,width:32,flexShrink:0}}>OUT</span>
                  <MSInput mVal={io.outM} sVal={io.outS} onM={(e:any)=>updateInout(c.id,"outM",e.target.value)} onS={(e:any)=>updateInout(c.id,"outS",e.target.value)}/>
                  {outSec>0&&<span style={{fontSize:12,color:PC.textSub}}>{secToDisplay(outSec)}</span>}
                </div>
              </div>
              {sec>0&&(
                <div style={{marginTop:8,background:PC.borderLight,borderRadius:8,padding:"8px 12px",display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                  <span style={{fontSize:13,color:PC.textSub}}>소요시간</span>
                  <div style={{display:"flex",gap:8,alignItems:"center"}}>
                    <span style={{fontWeight:700,fontSize:14}}>{secToDisplay(sec)}</span>
                    {db&&<Bdg {...db}/>}
                  </div>
                </div>
              )}
            </div>
          );
        })}

        {/* 총시간 미리보기 */}
        {finalTime>0&&(
          <div style={{background:PC.primaryLight,borderRadius:10,padding:"12px 16px",display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:12}}>
            <span style={{fontWeight:700,color:PC.primaryDark}}>수정 후 총시간</span>
            <div style={{display:"flex",gap:8,alignItems:"center"}}>
              <span style={{fontSize:20,fontWeight:800,color:PC.primaryDark}}>{secToMMSS(finalTime)}</span>
              <span style={passTag(finalTime<=passSecOf(typeOf(h)))}>{finalTime<=passSecOf(typeOf(h))?"PASS":"FAIL"}</span>
            </div>
          </div>
        )}

        {/* 특이사항 */}
        <div style={{...card,marginBottom:12}}>
          <div style={{fontSize:14,fontWeight:700,color:PC.text,marginBottom:12}}>측정 시 특이사항</div>
          {ratingItems.map(item=>(
            <div key={item.key} style={{marginBottom:12}}>
              <div style={{fontSize:13,color:PC.textSub,marginBottom:6,fontWeight:500}}>{item.label}</div>
              <div style={{display:"flex",gap:6,alignItems:"center"}}>
                {[1,2,3,4,5].map(n=>{const active=ratings[item.key]===n;return(
                  <button key={n} onClick={()=>setRatings(p=>({...p,[item.key]:active?null:n}))} style={{width:40,height:40,borderRadius:10,border:active?"none":`1px solid ${PC.border}`,background:active?rBgs[n-1]:PC.white,color:active?rFgs[n-1]:PC.textSub,fontSize:13,fontWeight:active?700:400,cursor:"pointer"}}>{n}</button>
                );})}
                {ratings[item.key]&&<span style={{fontSize:12,color:PC.textSub,marginLeft:4}}>{rLbls[(ratings[item.key]||1)-1]}</span>}
              </div>
            </div>
          ))}
          <label style={{fontSize:13,color:PC.textSub,marginBottom:4,display:"block",fontWeight:500}}>기타 특이사항</label>
          <textarea rows={3} placeholder="자유롭게 입력하세요" value={memo} onChange={e=>setMemo(e.target.value)} style={{...inSt,resize:"vertical" as const,fontSize:13}}/>
        </div>

        <div style={{display:"flex",gap:8}}>
          <button onClick={onClose} style={{flex:1,padding:"12px",borderRadius:10,border:`1px solid ${PC.border}`,background:PC.white,color:PC.textSub,fontSize:15,fontWeight:700,cursor:"pointer"}}>취소</button>
          <button onClick={handleSave} disabled={saving} style={{...btnPrimary,flex:2}}>{saving?"저장 중...":"수정 저장"}</button>
        </div>
      </div>
    </div>
  );
}

function AdminCommentBox({data,onSave}:{data:any,onSave:(updated:any)=>void}){
  const [open,setOpen]=useState(false);
  const [text,setText]=useState(data.admin_comment||"");
  const [saving,setSaving]=useState(false);
  async function save(){
    setSaving(true);
    try{
      const now=new Date().toISOString();
      await dbPatch("records",data.id,{admin_comment:text,comment_updated_at:now});
      onSave({...data,admin_comment:text,comment_updated_at:now});
      setOpen(false);
    } catch(e:any){alert("저장 실패: "+e.message);}
    setSaving(false);
  }
  return(
    <div style={{marginTop:8,paddingTop:8,borderTop:`1px solid ${PC.borderLight}`}}>
      {!open?(
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
          {data.admin_comment
            ?<span style={{fontSize:12,color:PC.primaryDark,fontWeight:600,flex:1}}>💬 {data.admin_comment}</span>
            :<span style={{fontSize:12,color:PC.textLight}}>코멘트 없음</span>}
          <button onClick={()=>{setText(data.admin_comment||"");setOpen(true);}} style={{background:PC.primaryLight,border:"none",borderRadius:8,padding:"4px 10px",fontSize:12,color:PC.primaryDark,cursor:"pointer",fontWeight:600,marginLeft:8,whiteSpace:"nowrap"}}>{data.admin_comment?"✏️ 수정":"💬 코멘트"}</button>
        </div>
      ):(
        <div>
          <textarea rows={2} value={text} onChange={e=>setText(e.target.value)} placeholder="원장님 코멘트 입력..." style={{...inSt,fontSize:13,resize:"vertical" as const,marginBottom:6}}/>
          <div style={{display:"flex",gap:6}}>
            <button onClick={()=>setOpen(false)} style={{flex:1,padding:"7px",borderRadius:8,border:`1px solid ${PC.border}`,background:PC.white,color:PC.textSub,fontSize:13,cursor:"pointer"}}>취소</button>
            <button onClick={save} disabled={saving} style={{flex:2,padding:"7px",borderRadius:8,border:"none",background:PC.primary,color:PC.white,fontSize:13,fontWeight:700,cursor:"pointer"}}>{saving?"저장 중...":"저장"}</button>
          </div>
        </div>
      )}
    </div>
  );
}

// ── 코치 음성 메모 수정 (관리자) ──
function CoachVoiceBox({data,onSave}:{data:any,onSave:(updated:any)=>void}){
  const [open,setOpen]=useState(false);
  const [text,setText]=useState(data.coach_voice||"");
  const [saving,setSaving]=useState(false);
  async function save(){
    setSaving(true);
    try{
      const v=text.trim()||null;
      await dbPatch("records",data.id,{coach_voice:v});
      onSave({...data,coach_voice:v});
      setOpen(false);
    }catch(e:any){alert("저장 실패: "+e.message);}
    setSaving(false);
  }
  return(
    <div style={{marginTop:6,paddingTop:6,borderTop:`1px solid ${PC.borderLight}`}}>
      {!open?(
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start"}}>
          {data.coach_voice
            ?<div style={{flex:1,textAlign:"left"}}><b style={{fontSize:12,color:PC.text}}>🗣️ 코치 음성 메모</b><VoiceMemoView text={data.coach_voice}/></div>
            :<span style={{fontSize:12,color:PC.textLight,flex:1}}>🗣️ 코치 음성 메모 없음</span>}
          <button onClick={()=>{setText(data.coach_voice||"");setOpen(true);}} style={{background:PC.primaryLight,border:"none",borderRadius:8,padding:"4px 10px",fontSize:12,color:PC.primaryDark,cursor:"pointer",fontWeight:600,marginLeft:8,whiteSpace:"nowrap"}}>{data.coach_voice?"✏️ 수정":"+ 추가"}</button>
        </div>
      ):(
        <div>
          <div style={{fontSize:12,fontWeight:700,color:PC.text,marginBottom:4}}>🗣️ 코치 음성 메모 <span style={{fontWeight:400,color:PC.textSub}}>(비우고 저장하면 삭제)</span></div>
          <textarea rows={Math.min(10,Math.max(3,text.split("\n").length+1))} value={text} onChange={e=>setText(e.target.value)} placeholder="코치 음성 메모" style={{...inSt,fontSize:13,resize:"vertical" as const,marginBottom:6}}/>
          <div style={{display:"flex",gap:6}}>
            <button onClick={()=>setOpen(false)} style={{flex:1,padding:"7px",borderRadius:8,border:`1px solid ${PC.border}`,background:PC.white,color:PC.textSub,fontSize:13,cursor:"pointer"}}>취소</button>
            <button onClick={save} disabled={saving} style={{flex:2,padding:"7px",borderRadius:8,border:"none",background:PC.primary,color:PC.white,fontSize:13,fontWeight:700,cursor:"pointer"}}>{saving?"저장 중...":"저장"}</button>
          </div>
        </div>
      )}
    </div>
  );
}

// ── 심박 (시계 앱 심박 캡처 → 1초 단위 심박, 구간별 그래프) ──
// 저장 형식 records.hr = {v:1, bpm:[시계 시간 0초부터 1초 단위], off:스톱워치 0초일 때의 시계 시간(초), avg, max, dur}
// 역치는 캡처 속 시계 영역(시계 주인 기준)이 아니라 이번 측정 최고 심박(5초 평균)의 95%로 추정
let HR_PW="";
const HR_THR_PCT=0.95; // 역치 = 측정 중 최고(5초 평균, 순간 튐 제외)의 95%
type HrData={v:1,bpm:number[],off:number,avg:number,max:number,dur:number};
type HrSeg={label:string,short:string,a:number,b:number,kind:"lap"|"course"|"move"};
const HR_SHORT:Record<string,string>={hurdle:"허들",resistance:"밀당",rescue:"구조",trigger:"방아쇠"};
const fmtMS=(s:number)=>{const n=Math.round(Math.abs(s));return `${s<0?"-":""}${Math.floor(n/60)}:${pad(n%60)}`;};
const parseMS=(t:string)=>{const m=(t||"").trim().match(/^(\d{1,2}):(\d{2})$/);return m?Number(m[1])*60+Number(m[2]):NaN;};

async function hrReadNumbers(file:File,pw:string):Promise<{avg:number|null,max:number|null,end:string|null}>{
  const fd=new FormData(); fd.append("pw",pw); fd.append("file",file,file.name||"hr.png");
  const r=await fetch(`${SUPABASE_URL}/functions/v1/hrread`,{method:"POST",headers:{apikey:SUPABASE_KEY,Authorization:`Bearer ${SUPABASE_KEY}`},body:fd});
  const j=await r.json().catch(()=>({})); if(!r.ok)throw new Error(j.error||`HTTP ${r.status}`); return j;
}
async function hrLoadImage(file:File):Promise<ImageData>{
  const url=URL.createObjectURL(file);
  try{
    const img=new Image();
    await new Promise((res,rej)=>{img.onload=res;img.onerror=rej;img.src=url;});
    const c=document.createElement("canvas"); c.width=img.naturalWidth; c.height=img.naturalHeight;
    const ctx=c.getContext("2d")!; ctx.drawImage(img,0,0);
    return ctx.getImageData(0,0,c.width,c.height);
  }finally{URL.revokeObjectURL(url);}
}
// 빨간 기운이 넓게 깔린 줄 묶음 = 심박 그래프 영역 → 그 안에서 열마다 가장 위 빨간 점 = 심박 선
// 흰 배경(빨간 선+분홍 칠)과 검은 배경(빨간 면) 시계 앱 화면 모두 지원
function hrTrace(img:ImageData):{xs:number[],ys:number[]}|null{
  const {width:W,height:H,data:d}=img;
  const isRed=(i:number)=>d[i]>120&&d[i]-Math.max(d[i+1],d[i+2])>=40;
  const isPink=isRed;
  let best:[number,number]|null=null,cur:[number,number]|null=null;
  const longer=(a:[number,number]|null,b:[number,number]|null)=>!a?b:!b?a:(a[1]-a[0]>=b[1]-b[0]?a:b);
  for(let y=0;y<H;y++){
    let c=0; for(let x=0;x<W;x+=2)if(isPink((y*W+x)*4))c++;
    if(c>W*0.025){cur=cur?[cur[0],y]:[y,y];}
    else{best=longer(best,cur);cur=null;}
  }
  best=longer(best,cur);
  if(!best||best[1]-best[0]<H*0.03)return null;
  const y0=Math.max(0,best[0]-Math.round((best[1]-best[0])*0.6)),y1=best[1];
  const tops:number[]=Array(W).fill(-1);
  for(let x=0;x<W;x++)for(let y=y0;y<=y1;y++)if(isRed((y*W+x)*4)){tops[x]=y;break;}
  let bs=-1,bl=0,s=-1,last=-10;
  for(let x=0;x<W;x++){
    if(tops[x]<0)continue;
    if(x-last>3)s=x;
    last=x;
    if(x-s+1>bl){bl=x-s+1;bs=s;}
  }
  if(bl<W*0.3)return null;
  const xs:number[]=[],ys:number[]=[];
  for(let x=bs;x<bs+bl;x++)if(tops[x]>=0){xs.push(x);ys.push(tops[x]);}
  return {xs,ys};
}
// 최대(가장 위 점)와 평균(선의 평균 높이) 두 값으로 높이→심박 환산, 가로는 0초~그래프 끝 시간
function hrSeries(t:{xs:number[],ys:number[]},avg:number,max:number,dur:number):number[]{
  const ymin=Math.min(...t.ys); const ybar=t.ys.reduce((a,b)=>a+b,0)/t.ys.length;
  const B=ybar>ymin?(max-avg)/(ybar-ymin):0; const A=max+B*ymin;
  const x0=t.xs[0],x1=t.xs[t.xs.length-1]; const out:number[]=[]; let j=0;
  for(let s=0;s<=dur;s++){
    const fx=x0+(x1-x0)*s/dur;
    while(j<t.xs.length-1&&t.xs[j+1]<=fx)j++;
    const k=j<t.xs.length-1&&Math.abs(t.xs[j+1]-fx)<Math.abs(t.xs[j]-fx)?j+1:j;
    out.push(Math.round(A-B*t.ys[k]));
  }
  return out;
}
// 심박이 10초 사이 15 이상 오르기 시작하는 지점 = 출발 (기록 길이를 넘지 않게)
function hrAutoOff(bpm:number[],total:number){
  let t=bpm.findIndex((v,i)=>i+10<bpm.length&&bpm[i+10]-v>=15);
  if(t<0)t=0;
  return Math.max(0,Math.min(t,bpm.length-1-Math.ceil(total)));
}
function hrSegs(h:any):HrSeg[]{
  const segs:HrSeg[]=[]; let p=0;
  (h.obstacle_laps||[]).forEach((v:number,i:number)=>{if(v>p){segs.push({label:`${i+1}R`,short:`${i+1}R`,a:p,b:v,kind:"lap"});p=v;}});
  INOUT_COURSES.forEach(c=>{
    const d=h.inout_times?.[c.id];
    if(!d||typeof d!=="object"||!(d.out>d.in)||d.in<p-0.5)return;
    if(d.in>p+0.5)segs.push({label:"이동",short:"",a:p,b:d.in,kind:"move"});
    segs.push({label:c.name,short:HR_SHORT[c.id],a:d.in,b:d.out,kind:"course"}); p=d.out;
  });
  return segs;
}
function hrAnalyze(hr:HrData,h:any){
  const total=Number(h.total_sec||h.total_time||0);
  const at=(rt:number)=>{const i=Math.round(hr.off+rt);return i>=0&&i<hr.bpm.length?hr.bpm[i]:null;};
  const segs=hrSegs(h);
  const segOf=(rt:number)=>segs.find(s=>rt>=s.a&&rt<s.b)?.label||(rt>=total?"완주 후":"");
  let peak=0,sPeak=0;
  for(let rt=0;rt<=total+30;rt++){
    const v=at(rt); if(v===null)continue; if(v>peak)peak=v;
    const w=[-2,-1,0,1,2].map(d=>at(rt+d)).filter((x):x is number=>x!==null);
    const m=w.reduce((a,b)=>a+b,0)/w.length; if(m>sPeak)sPeak=m;
  }
  const thr=Math.round(sPeak*HR_THR_PCT);
  const start=at(0);
  let firstUp:number|null=null,above=0,covered=0,sum=0;
  const drops:{a:number,b:number,min:number}[]=[]; let dA:number|null=null,dMin=999;
  for(let rt=0;rt<=Math.floor(total);rt++){
    const v=at(rt); if(v===null)continue; covered++; sum+=v;
    if(v>=thr){above++; if(firstUp===null)firstUp=rt;}
    if(firstUp!==null&&v<thr){if(dA===null){dA=rt;dMin=v;}else dMin=Math.min(dMin,v);}
    else if(dA!==null){if(rt-dA>=5)drops.push({a:dA,b:rt,min:dMin});dA=null;}
  }
  if(dA!==null&&Math.floor(total)-dA>=5)drops.push({a:dA,b:Math.floor(total),min:dMin});
  const segStats=segs.filter(s=>s.kind!=="move").map(s=>{
    const vs:number[]=[]; for(let rt=Math.ceil(s.a);rt<s.b;rt++){const v=at(rt);if(v!==null)vs.push(v);}
    return {...s,avg:vs.length?Math.round(vs.reduce((a,b)=>a+b,0)/vs.length):null,max:vs.length?Math.max(...vs):null,above:vs.filter(v=>v>=thr).length};
  });
  const e0=at(total),e1=at(total+60);
  const avg=covered?Math.round(sum/covered):null; // 측정 구간(출발~완주) 평균
  return {total,segs,segOf,peak,avg,thr,start,firstUp,above,covered,drops,segStats,recovery:e0!==null&&e1!==null?e0-e1:null};
}
function HrChart({hr,h}:{hr:HrData,h:any}){
  const a=hrAnalyze(hr,h); const total=a.total;
  const tA=-Math.min(15,hr.off), tB=Math.min(hr.bpm.length-1-hr.off,total+60);
  if(tB<=tA+5)return null;
  const pts:{t:number,v:number}[]=[]; for(let t=Math.ceil(tA);t<=tB;t++){const i=Math.round(hr.off+t);if(i>=0&&i<hr.bpm.length)pts.push({t,v:hr.bpm[i]});}
  const vs=pts.map(p=>p.v); const lo=Math.floor((Math.min(...vs)-5)/10)*10, hi=Math.ceil((Math.max(...vs)+3)/10)*10;
  const W=320,H=150,L=26,R=6,T=16,B=18;
  const X=(t:number)=>L+(t-tA)/(tB-tA)*(W-L-R), Y=(v:number)=>T+(hi-v)/(hi-lo)*(H-T-B);
  const line=pts.map((p,i)=>`${i?"L":"M"}${X(p.t).toFixed(1)},${Y(p.v).toFixed(1)}`).join("");
  const area=`${line}L${X(pts[pts.length-1].t).toFixed(1)},${H-B}L${X(pts[0].t).toFixed(1)},${H-B}Z`;
  const ticks:number[]=[]; for(let t=0;t<=tB;t+=60)if(t>=tA)ticks.push(t);
  const yt:number[]=[]; for(let v=lo;v<=hi;v+=hi-lo>60?20:10)yt.push(v);
  return(
    <svg width="100%" viewBox={`0 0 ${W} ${H}`} style={{display:"block"}}>
      <defs><linearGradient id="hrfill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#ea4335" stopOpacity={0.28}/><stop offset="100%" stopColor="#ea4335" stopOpacity={0.03}/></linearGradient></defs>
      {a.segs.map((s,i)=>{const x1=X(Math.max(s.a,tA)),x2=X(Math.min(s.b,tB));if(x2<=x1)return null;
        const fill=s.kind==="move"?"#ffffff":s.kind==="course"?(i%2?"#fff4e5":"#fde9cc"):(i%2?"#eef4fe":"#dfeafd");
        return(<g key={i}><rect x={x1} y={T} width={x2-x1} height={H-T-B} fill={fill}/>{s.short&&x2-x1>=9&&<text x={(x1+x2)/2} y={T-4} textAnchor="middle" fontSize={x2-x1<16?6:7} fill={PC.textSub}>{s.short}</text>}</g>);})}
      {yt.map(v=><g key={v}><line x1={L} x2={W-R} y1={Y(v)} y2={Y(v)} stroke={PC.borderLight} strokeWidth={0.6}/><text x={L-3} y={Y(v)+2.5} textAnchor="end" fontSize={7} fill={PC.textLight}>{v}</text></g>)}
      <path d={area} fill="url(#hrfill)"/>
      <path d={line} fill="none" stroke="#ea4335" strokeWidth={1.4} strokeLinejoin="round"/>
      {a.avg!==null&&<><line x1={L} x2={W-R} y1={Y(a.avg)} y2={Y(a.avg)} stroke={PC.textSub} strokeDasharray="1,2" strokeWidth={1}/><text x={L+3} y={Y(a.avg)+(a.avg>a.thr-6?9:-3)} fontSize={7} fill={PC.textSub} stroke="#ffffff" strokeWidth={2.5} paintOrder="stroke">평균 {a.avg}</text></>}
      <line x1={L} x2={W-R} y1={Y(a.thr)} y2={Y(a.thr)} stroke="#b06000" strokeDasharray="4,3" strokeWidth={1}/>
      <text x={W-R-2} y={Y(a.thr)-3} textAnchor="end" fontSize={7} fill="#b06000" fontWeight={700} stroke="#ffffff" strokeWidth={2.5} paintOrder="stroke">역치 {a.thr}</text>
      {[0,total].map((t,i)=>t>=tA&&t<=tB&&<line key={i} x1={X(t)} x2={X(t)} y1={T} y2={H-B} stroke={PC.text} strokeWidth={0.8} strokeDasharray={i?"2,2":undefined}/>)}
      {total<=tB&&<text x={X(total)>W-R-20?X(total)-2:X(total)+2} y={H-B-3} textAnchor={X(total)>W-R-20?"end":"start"} fontSize={7} fill={PC.text} stroke="#fff" strokeWidth={2} paintOrder="stroke">완주</text>}
      {ticks.map(t=><text key={t} x={X(t)} y={H-5} textAnchor="middle" fontSize={7} fill={PC.textLight}>{fmtMS(t)}</text>)}
    </svg>
  );
}
function HrView({hr,h}:{hr:HrData,h:any}){
  const a=hrAnalyze(hr,h);
  const chip=(bg:string,fg:string)=>({fontSize:12,background:bg,color:fg,borderRadius:8,padding:"6px 9px",lineHeight:1.45}) as any;
  const pct=a.covered?Math.round(a.above/a.covered*100):0;
  return(
    <div style={{textAlign:"left"}}>
      <HrChart hr={hr} h={h}/>
      <div style={{display:"flex",gap:6,flexWrap:"wrap",margin:"6px 0"}}>
        <span style={{fontSize:11,background:PC.borderLight,color:PC.textSub,borderRadius:6,padding:"2px 7px"}}>평균 <b style={{color:PC.text}}>{a.avg??"-"}</b></span>
        <span style={{fontSize:11,background:PC.borderLight,color:PC.textSub,borderRadius:6,padding:"2px 7px"}}>최고 <b style={{color:PC.text}}>{a.peak}</b></span>
        <span style={{fontSize:11,background:"#fef7e0",color:"#b06000",borderRadius:6,padding:"2px 7px"}}>역치(추정) {a.thr} = 최고의 {Math.round(HR_THR_PCT*100)}%</span>
      </div>
      <div style={{display:"flex",flexDirection:"column",gap:5}}>
        <div style={chip("#fce8e6","#a50e0e")}>⬆️ <b>상승</b> {a.firstUp===null?`역치(${a.thr})에 닿지 않았어요`:<>출발 {a.start??"-"} → <b>{a.firstUp}초</b> 만에 역치 도달 <span style={{color:PC.textSub}}>({a.segOf(a.firstUp)})</span></>}</div>
        <div style={chip("#fef7e0","#7a4500")}>🔥 <b>역치 유지</b> {fmtMS(a.above)} <span style={{color:PC.textSub}}>(측정 시간의 {pct}%)</span></div>
        <div style={chip(PC.primaryLight,PC.primaryDark)}>⬇️ <b>하락</b> {a.drops.length===0?(a.firstUp===null?"-":"역치 아래로 떨어진 구간 없음"):a.drops.map((d,i)=><span key={i}>{i?" · ":""}{a.segOf(d.a)} {fmtMS(d.a)}~{fmtMS(d.b)} (최저 {d.min})</span>)}</div>
        {a.recovery!==null&&<div style={chip(PC.successLight,"#137333")}>💚 <b>회복</b> 완주 후 1분 동안 {a.recovery}bpm 떨어짐</div>}
      </div>
      {a.segStats.length>0&&(
        <div style={{marginTop:8,display:"grid",gridTemplateColumns:"auto 1fr 1fr 1fr",fontSize:11,rowGap:2,columnGap:8}}>
          <span style={{color:PC.textLight}}>구간</span><span style={{color:PC.textLight,textAlign:"right"}}>평균</span><span style={{color:PC.textLight,textAlign:"right"}}>최고</span><span style={{color:PC.textLight,textAlign:"right"}}>역치↑</span>
          {a.segStats.map((s,i)=>[
            <span key={i+"l"} style={{color:PC.text,fontWeight:600}}>{s.label}</span>,
            <span key={i+"a"} style={{textAlign:"right",color:PC.text}}>{s.avg??"-"}</span>,
            <span key={i+"m"} style={{textAlign:"right",color:s.max!==null&&s.max>=a.thr?"#b06000":PC.text}}>{s.max??"-"}</span>,
            <span key={i+"u"} style={{textAlign:"right",color:PC.textSub}}>{s.avg===null?"-":`${s.above}초`}</span>,
          ])}
        </div>
      )}
    </div>
  );
}
// 시작점 맞추기용: 시계 캡처와 같은 시간축(시계 0:00~끝)으로 그리고, 누른 곳 = 출발
function HrAlignChart({bpm,off,setOff,h}:{bpm:number[],off:number,setOff:(n:number)=>void,h:any}){
  const total=Number(h.total_sec||h.total_time||0); const dur=bpm.length-1;
  const segs=hrSegs(h);
  const lo=Math.floor((Math.min(...bpm)-5)/10)*10, hi=Math.ceil((Math.max(...bpm)+3)/10)*10;
  const W=320,H=170,L=26,R=6,T=16,B=18;
  const X=(t:number)=>L+t/dur*(W-L-R), Y=(v:number)=>T+(hi-v)/(hi-lo)*(H-T-B);
  const line=bpm.map((v,i)=>`${i?"L":"M"}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join("");
  const area=`${line}L${X(dur).toFixed(1)},${H-B}L${X(0).toFixed(1)},${H-B}Z`;
  const step=dur>420?120:60; const ticks:number[]=[]; for(let t=0;t<=dur;t+=step/2)ticks.push(t);
  const yt:number[]=[]; for(let v=lo;v<=hi;v+=hi-lo>60?20:10)yt.push(v);
  // 끌면 측정 상자 전체가 같이 이동, 끌지 않고 톡 누르면 그 자리가 출발
  const drag=useRef<{x:number,off:number,t:number,moved:boolean}|null>(null);
  const clamp=(v:number)=>Math.max(0,Math.min(dur,Math.round(v)));
  const tAt=(e:any)=>{const r=e.currentTarget.getBoundingClientRect();return ((e.clientX-r.left)/r.width*W-L)/(W-L-R)*dur;};
  const fx=X(off), ex=X(Math.min(dur,off+total)), over=off+total>dur;
  return(
    <svg width="100%" viewBox={`0 0 ${W} ${H}`} style={{display:"block",touchAction:"pan-y",cursor:"grab",userSelect:"none"}}
      onPointerDown={e=>{drag.current={x:e.clientX,off,t:tAt(e),moved:false};(e.currentTarget as any).setPointerCapture?.(e.pointerId);}}
      onPointerMove={e=>{const d=drag.current;if(!d)return;const r=e.currentTarget.getBoundingClientRect();const dx=e.clientX-d.x;if(Math.abs(dx)>4)d.moved=true;if(d.moved)setOff(clamp(d.off+dx/r.width*W/(W-L-R)*dur));}}
      onPointerUp={()=>{const d=drag.current;if(d&&!d.moved)setOff(clamp(d.t));drag.current=null;}} onPointerCancel={()=>{drag.current=null;}}>
      <defs><linearGradient id="hrfill2" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#ea4335" stopOpacity={0.28}/><stop offset="100%" stopColor="#ea4335" stopOpacity={0.03}/></linearGradient></defs>
      {segs.map((sg,i)=>{const x1=X(Math.min(dur,off+sg.a)),x2=X(Math.min(dur,off+sg.b));if(x2<=x1)return null;
        const fill=sg.kind==="move"?"#ffffff":sg.kind==="course"?(i%2?"#fff4e5":"#fde9cc"):(i%2?"#eef4fe":"#dfeafd");
        return(<g key={i}><rect x={x1} y={T} width={x2-x1} height={H-T-B} fill={fill}/>{sg.short&&x2-x1>=9&&<text x={(x1+x2)/2} y={T-4} textAnchor="middle" fontSize={x2-x1<16?6:7} fill={PC.textSub}>{sg.short}</text>}</g>);})}
      {yt.map(v=><g key={v}><line x1={L} x2={W-R} y1={Y(v)} y2={Y(v)} stroke={PC.borderLight} strokeWidth={0.6}/><text x={L-3} y={Y(v)+2.5} textAnchor="end" fontSize={7} fill={PC.textLight}>{v}</text></g>)}
      <path d={area} fill="url(#hrfill2)"/>
      <path d={line} fill="none" stroke="#ea4335" strokeWidth={1.4} strokeLinejoin="round"/>
      {fx>L&&<rect x={L} y={T} width={fx-L} height={H-T-B} fill="#ffffff" opacity={0.6}/>}
      {!over&&ex<W-R&&<rect x={ex} y={T} width={W-R-ex} height={H-T-B} fill="#ffffff" opacity={0.6}/>}
      <rect x={fx} y={T} width={Math.max(1,ex-fx)} height={H-T-B} fill="none" stroke={PC.primary} strokeWidth={1.5} rx={2}/>
      <text x={(fx+ex)/2} y={H-B-5} textAnchor="middle" fontSize={8} fontWeight={700} fill={PC.primaryDark} stroke="#fff" strokeWidth={2.5} paintOrder="stroke">측정 {fmtMS(total)}{over?" (캡처보다 김)":""}</text>
      {!over&&<text x={ex>W-R-20?ex-2:ex+2} y={T+9} textAnchor={ex>W-R-20?"end":"start"} fontSize={7} fill={PC.primaryDark} stroke="#fff" strokeWidth={2} paintOrder="stroke">완주 {fmtMS(off+total)}</text>}
      <line x1={fx} x2={fx} y1={T-2} y2={H-B} stroke={PC.primary} strokeWidth={2}/>
      <circle cx={fx} cy={Y(bpm[off])} r={3.5} fill={PC.primary} stroke="#fff" strokeWidth={1.5}/>
      <text x={fx<W-70?fx+4:fx-4} y={T+20} textAnchor={fx<W-70?"start":"end"} fontSize={8} fontWeight={700} fill={PC.primary} stroke="#fff" strokeWidth={2.5} paintOrder="stroke">출발 {fmtMS(off)}</text>
      {ticks.map(t=><g key={t}><line x1={X(t)} x2={X(t)} y1={H-B} y2={H-B+3} stroke={PC.textLight} strokeWidth={0.6}/>{t%step===0&&<text x={X(t)} y={H-5} textAnchor="middle" fontSize={7} fill={PC.textLight}>{fmtMS(t)}</text>}</g>)}
    </svg>
  );
}
// 관리자: 캡처 올리기 → 숫자 확인 → 시작점 맞추기 → 저장
function HrBox({data,onSave}:{data:any,onSave:(updated:any)=>void}){
  const hr:HrData|null=data.hr&&Array.isArray(data.hr.bpm)?data.hr:null;
  const total=Number(data.total_sec||data.total_time||0);
  const [mode,setMode]=useState<"view"|"edit">("view");
  const [trace,setTrace]=useState<{xs:number[],ys:number[]}|null>(null);
  const [avg,setAvg]=useState(""); const [max,setMax]=useState(""); const [end,setEnd]=useState("");
  const [off,setOff]=useState(0);
  const [busy,setBusy]=useState(""); const [err,setErr]=useState(""); const [saving,setSaving]=useState(false);
  const fileRef=useRef<HTMLInputElement>(null);
  const nAvg=Number(avg),nMax=Number(max),dur=parseMS(end);
  const numsOk=nAvg>40&&nMax>nAvg&&nMax<240&&dur>=30;
  const bpm:number[]|null=trace?(numsOk?hrSeries(trace,nAvg,nMax,dur):null):(hr?hr.bpm:null);
  const draft:HrData|null=bpm?{v:1,bpm,off,avg:trace?nAvg:hr!.avg,max:trace?nMax:hr!.max,dur:trace?dur:hr!.dur}:null;
  const lastAuto=useRef("");
  useEffect(()=>{ // 숫자가 바뀌면 시작점 자동으로 다시 잡기
    if(!trace||!bpm)return; const k=`${avg}|${max}|${end}`; if(lastAuto.current===k)return; lastAuto.current=k; setOff(0); // 시계를 측정 시작과 같이 켬 → 출발 = 시계 0:00
  },[trace,avg,max,end]);
  async function pick(f:File){
    setErr("");setBusy("캡처 읽는 중…");setMode("edit");setTrace(null);lastAuto.current="";
    const [img,nums]=await Promise.allSettled([hrLoadImage(f).then(hrTrace),hrReadNumbers(f,HR_PW)]);
    setBusy("");
    const t=img.status==="fulfilled"?img.value:null;
    if(!t){setErr("캡처에서 심박 그래프를 찾지 못했어요. 시계 앱의 심박수 그래프가 보이게 캡처해 주세요.");setMode(hr?"view":"edit");return;}
    if(nums.status==="fulfilled"){setAvg(nums.value.avg?String(nums.value.avg):"");setMax(nums.value.max?String(nums.value.max):"");setEnd(nums.value.end||"");}
    else{setAvg("");setMax("");setEnd("");setErr("숫자를 자동으로 못 읽었어요. 평균·최대·그래프 끝 시간을 직접 넣어주세요.");}
    setTrace(t);
  }
  async function save(){
    if(!draft)return; setSaving(true);
    try{ await dbPatch("records",data.id,{hr:draft}); onSave({...data,hr:draft}); setMode("view"); setTrace(null); }
    catch(e:any){alert("저장 실패: "+e.message);}
    setSaving(false);
  }
  async function remove(){
    if(!confirm("이 기록의 심박 그래프를 지울까요?"))return;
    try{ await dbPatch("records",data.id,{hr:null}); onSave({...data,hr:null}); }catch(e:any){alert("삭제 실패: "+e.message);}
  }
  const sBtn:any={background:PC.borderLight,border:"none",borderRadius:8,padding:"4px 10px",fontSize:12,color:PC.textSub,cursor:"pointer",fontWeight:600,whiteSpace:"nowrap"};
  const numIn:any={...inSt,padding:"6px 8px",fontSize:13,textAlign:"center"};
  const maxOff=draft?Math.max(0,draft.bpm.length-1):0;
  const [offTxt,setOffTxt]=useState("");
  useEffect(()=>{setOffTxt(fmtMS(off));},[off]);
  function applyOffTxt(){const v=parseMS(offTxt.includes(":")?offTxt:`0:${offTxt.padStart(2,"0")}`);if(isFinite(v))setOff(Math.max(0,Math.min(maxOff,v)));else setOffTxt(fmtMS(off));}
  return(
    <div style={{marginTop:8,paddingTop:8,borderTop:`1px solid ${PC.borderLight}`}}>
      <input ref={fileRef} type="file" accept="image/*" style={{display:"none"}} onChange={e=>{const f=e.target.files?.[0];e.target.value="";if(f)pick(f);}}/>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:hr||mode==="edit"?6:0}}>
        <b style={{fontSize:12,color:PC.text}}>❤️ 심박</b>
        {mode==="view"&&(hr
          ?<div style={{display:"flex",gap:4}}><button style={sBtn} onClick={()=>{setTrace(null);setOff(hr.off);setErr("");setMode("edit");}}>시작점 조정</button><button style={sBtn} onClick={()=>fileRef.current?.click()}>다시 올리기</button><button style={sBtn} onClick={remove}>삭제</button></div>
          :<button onClick={()=>fileRef.current?.click()} style={{...sBtn,background:"#fce8e6",color:"#a50e0e"}}>❤️ 심박 캡처 올리기</button>)}
      </div>
      {err&&<div style={{fontSize:12,color:PC.danger,marginBottom:6}}>{err}</div>}
      {mode==="view"&&hr&&<HrView hr={hr} h={data}/>}
      {mode==="edit"&&(
        <div>
          {busy&&<div style={{fontSize:13,color:PC.textSub}}>{busy}</div>}
          {trace&&(
            <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:6,marginBottom:6}}>
              <label style={{fontSize:11,color:PC.textSub}}>평균<input inputMode="numeric" value={avg} onChange={e=>setAvg(e.target.value.replace(/\D/g,""))} style={numIn}/></label>
              <label style={{fontSize:11,color:PC.textSub}}>최대<input inputMode="numeric" value={max} onChange={e=>setMax(e.target.value.replace(/\D/g,""))} style={numIn}/></label>
              <label style={{fontSize:11,color:PC.textSub}}>그래프 끝 시간<input value={end} placeholder="4:48" onChange={e=>setEnd(e.target.value)} style={numIn}/></label>
            </div>
          )}
          {trace&&!numsOk&&<div style={{fontSize:12,color:PC.danger,marginBottom:6}}>평균·최대·끝 시간(분:초)을 확인해 주세요.</div>}
          {draft&&(
            <>
              <div style={{fontSize:12,fontWeight:700,color:PC.text,margin:"2px 0 2px"}}>출발 지점 정하기</div>
              <div style={{fontSize:12,color:PC.textSub,marginBottom:4,lineHeight:1.5}}>파란 상자 = 이번 측정({fmtMS(total)}). 출발은 시계 0:00으로 맞춰져 있어요. 어긋났을 때만 상자를 끌어서 옮기세요.</div>
              <HrAlignChart bpm={draft.bpm} off={off} setOff={setOff} h={data}/>
              <div style={{display:"flex",alignItems:"center",gap:6,marginTop:6,flexWrap:"wrap"}}>
                <span style={{fontSize:12,color:PC.text,fontWeight:700}}>출발 = 시계</span>
                <input value={offTxt} onChange={e=>setOffTxt(e.target.value)} onBlur={applyOffTxt} onKeyDown={e=>{if(e.key==="Enter")applyOffTxt();}} placeholder="1:15" style={{...numIn,width:64}}/>
                <span style={{fontSize:12,color:PC.textSub}}>심박 {draft.bpm[off]}</span>
              </div>
              <div style={{display:"flex",gap:4,marginTop:6}}>
                {[-5,-1,1,5].map(d=><button key={d} style={{...sBtn,flex:1,padding:"7px 0"}} onClick={()=>setOff(o=>Math.max(0,Math.min(maxOff,o+d)))}>{d<0?`◀ ${-d}초`:`${d}초 ▶`}</button>)}
                <button style={{...sBtn,flex:1,padding:"7px 0"}} onClick={()=>draft&&setOff(hrAutoOff(draft.bpm,total))}>자동</button>
              </div>
              <div style={{fontSize:12,fontWeight:700,color:PC.text,margin:"10px 0 2px"}}>미리보기</div>
              <HrChart hr={draft} h={data}/>
            </>
          )}
          {!busy&&(
            <div style={{display:"flex",gap:6,marginTop:8}}>
              <button onClick={()=>{setMode("view");setTrace(null);setErr("");}} style={{flex:1,padding:"7px",borderRadius:8,border:`1px solid ${PC.border}`,background:PC.white,color:PC.textSub,fontSize:13,cursor:"pointer"}}>취소</button>
              <button onClick={save} disabled={!draft||saving} style={{flex:2,padding:"7px",borderRadius:8,border:"none",background:draft?PC.primary:PC.border,color:PC.white,fontSize:13,fontWeight:700,cursor:draft?"pointer":"default"}}>{saving?"저장 중...":"저장"}</button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ── 심박 사진 한꺼번에 올리기: 그래프 길이(시계 0:00~끝) ≈ 측정 시간인 그날 기록을 찾아 자동으로 짝 짓기 ──
// 캡처에 시각이 안 나와서 사진 고른 순서 = 측정 순서로 맞춤. 출발점은 0초(off=0) 고정. 저장된 376건 중 85%가 그래프 길이-측정 시간 ±1초.
type HrItem={key:number,file:File,url:string,status:"wait"|"ok"|"fail",msg?:string,trace?:{xs:number[],ys:number[]},avg?:number,max?:number,dur?:number,recId:string,diff?:number,amb?:boolean,show?:boolean};
const hrTotal=(r:any)=>Number(r.total_sec||r.total_time||0);
const localISO=()=>{const d=new Date();return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().split("T")[0];};
const hhmm=(iso:string)=>{try{return new Date(iso).toLocaleTimeString("ko-KR",{hour:"2-digit",minute:"2-digit",hour12:false});}catch{return "";}};
// 사진 고른 순서 = 측정 순서. 순서는 절대 뒤바꾸지 않고(순서 유지 정렬), 캡처 안 찍은 기록은 그래프 길이로 찾아서 건너뜀.
// 시계를 늦게 멈추면 그래프만 길어짐(출발은 0:00 그대로) → 길면 너그럽게, 짧으면 엄하게
// 비용: 짝 = hrGapCost(그래프 길이 − 측정 시간) / 사진 남김 = 15 / 기록 건너뜀 = 0.5
const hrGapCost=(d:number)=>d>=0?(d<=400?d*0.1:INF_GAP):(d>=-35?-d:INF_GAP);
const INF_GAP=1e6;
function hrMatch(items:HrItem[],recs:any[]):Record<number,{id:string,diff:number,amb:boolean}>{
  const ok=items.filter(it=>it.status==="ok"&&it.dur); const n=ok.length,m=recs.length;
  const SKIP_P=15,SKIP_R=0.5,INF=1e9;
  const dp:number[][]=Array.from({length:n+1},()=>Array(m+1).fill(INF)); const bk:number[][]=Array.from({length:n+1},()=>Array(m+1).fill(0));
  dp[0][0]=0;
  for(let a=0;a<=n;a++)for(let b=0;b<=m;b++){
    const v=dp[a][b]; if(v>=INF)continue;
    if(b<m&&v+SKIP_R<dp[a][b+1]){dp[a][b+1]=v+SKIP_R;bk[a][b+1]=1;}
    if(a<n&&v+SKIP_P<dp[a+1][b]){dp[a+1][b]=v+SKIP_P;bk[a+1][b]=2;}
    if(a<n&&b<m){const c=hrGapCost(ok[a].dur!-hrTotal(recs[b]));if(c<INF_GAP&&v+c<dp[a+1][b+1]){dp[a+1][b+1]=v+c;bk[a+1][b+1]=3;}}
  }
  const out:Record<number,{id:string,diff:number,amb:boolean}>={};
  let a=n,b=m;
  const byRec:Record<number,number>={};
  while(a>0||b>0){const t=bk[a][b]; if(t===3){out[ok[a-1].key]={id:recs[b-1].id,diff:ok[a-1].dur!-hrTotal(recs[b-1]),amb:false};byRec[b-1]=ok[a-1].key;a--;b--;} else if(t===2)a--; else b--;}
  // 중간에 건너뛴 기록이 있으면 그 앞뒤 사진은 "늦게 멈춤"인지 "캡처 빠짐"인지 길이만으론 애매 → 확인 표시
  const idx=Object.keys(byRec).map(Number);
  if(idx.length){const lo=Math.min(...idx),hi=Math.max(...idx);
    for(let u=lo+1;u<hi;u++)if(byRec[u]===undefined)[u-1,u+1].forEach(w=>{if(byRec[w]!==undefined)out[byRec[w]].amb=true;});}
  return out;
}
function HrBatchModal({records,onClose,onSaved}:{records:any[],onClose:()=>void,onSaved:(r:any)=>void}){
  const [date,setDate]=useState(localISO());
  const [items,setItems]=useState<HrItem[]>([]);
  const [reading,setReading]=useState(false); const [saving,setSaving]=useState(false); const [done,setDone]=useState(0);
  const fileRef=useRef<HTMLInputElement>(null);
  const dayRecs=records.filter(r=>r.record_date===date&&(r.academy_code||"bias")==="bias"&&r.ratings?._by==="coach").sort((a,b)=>String(a.created_at).localeCompare(String(b.created_at)));
  const cands=dayRecs.filter(r=>!r.hr);
  const hadHr=dayRecs.length-cands.length;
  useEffect(()=>()=>{items.forEach(it=>URL.revokeObjectURL(it.url));},[]);
  async function readOne(f:File):Promise<Partial<HrItem>>{
    const [img,nums]=await Promise.allSettled([hrLoadImage(f).then(hrTrace),hrReadNumbers(f,HR_PW)]);
    const t=img.status==="fulfilled"?img.value:null;
    if(!t)return {status:"fail",msg:"그래프를 못 찾았어요"};
    if(nums.status!=="fulfilled")return {status:"fail",msg:"숫자를 못 읽었어요"};
    const {avg,max,end}=nums.value; const dur=parseMS(end||"");
    if(!(avg&&max&&max>avg&&dur>=30))return {status:"fail",msg:"평균·최대·끝 시간을 못 읽었어요"};
    return {status:"ok",trace:t,avg,max,dur};
  }
  async function pick(files:File[]){
    if(!files.length)return;
    const base=Date.now();
    const list:HrItem[]=files.map((f,i)=>({key:base+i,file:f,url:URL.createObjectURL(f),status:"wait",recId:""}));
    setItems(list); setReading(true); setDone(0);
    const res:HrItem[]=[...list]; let next=0,cnt=0;
    await Promise.all([0,1,2].map(async()=>{
      while(next<res.length){const i=next++; const r=await readOne(res[i].file).catch(()=>({status:"fail" as const,msg:"읽기 실패"})); res[i]={...res[i],...r}; cnt++; setDone(cnt);}
    }));
    const m=hrMatch(res,cands);
    setItems(res.map(it=>m[it.key]?{...it,recId:m[it.key].id,diff:m[it.key].diff,amb:m[it.key].amb}:it));
    setReading(false);
  }
  function choose(key:number,id:string){
    setItems(prev=>{
      const me=prev.find(x=>x.key===key)!;
      return prev.map(x=>{
        if(x.key===key){const r=cands.find(c=>c.id===id);return {...x,recId:id,diff:r&&x.dur?x.dur-hrTotal(r):undefined,amb:false};}
        if(id&&x.recId===id){const r=cands.find(c=>c.id===me.recId);return {...x,recId:me.recId,diff:r&&x.dur?x.dur-hrTotal(r):undefined,amb:false};} // 이미 다른 사진이 고른 기록이면 서로 바꾸기
        return x;
      });
    });
  }
  const ready=items.filter(it=>it.status==="ok"&&it.recId);
  async function saveAll(){
    if(!ready.length)return; setSaving(true); let ok=0; const fails:string[]=[];
    for(const it of ready){
      const rec=cands.find(c=>c.id===it.recId); if(!rec)continue;
      const hr:HrData={v:1,bpm:hrSeries(it.trace!,it.avg!,it.max!,it.dur!),off:0,avg:it.avg!,max:it.max!,dur:it.dur!};
      try{await dbPatch("records",rec.id,{hr});onSaved({...rec,hr});ok++;}catch{fails.push(rec.student_name);}
    }
    setSaving(false);
    alert(`${ok}건 저장했어요.${fails.length?`\n저장 실패: ${fails.join(", ")}`:""}`);
    if(!fails.length)onClose();
  }
  const sel:any={...inSt,padding:"6px 8px",fontSize:13};
  const badge=(bg:string,fg:string,t:string)=><span style={{fontSize:11,fontWeight:700,background:bg,color:fg,borderRadius:6,padding:"2px 6px",whiteSpace:"nowrap"}}>{t}</span>;
  const failN=items.filter(it=>it.status==="fail").length, noMatch=items.filter(it=>it.status==="ok"&&!it.recId).length;
  return(
    <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.45)",zIndex:1000,display:"flex",alignItems:"flex-start",justifyContent:"center",paddingTop:40,overflowY:"auto"}} onClick={()=>{if(!reading&&!saving)onClose();}}>
      <div style={{background:PC.white,borderRadius:16,width:"min(680px,94vw)",padding:"1.25rem",margin:"0 1rem 2rem",textAlign:"left"}} onClick={e=>e.stopPropagation()}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:10}}>
          <span style={{fontWeight:700,fontSize:15,color:PC.text}}>❤️ 심박 사진 한꺼번에 올리기</span>
          {!reading&&!saving&&<button onClick={onClose} style={{background:"none",border:"none",fontSize:20,cursor:"pointer",color:PC.textSub}}>✕</button>}
        </div>
        <div style={{display:"flex",gap:8,alignItems:"center",marginBottom:6}}>
          <span style={{fontSize:13,color:PC.textSub,whiteSpace:"nowrap"}}>측정 날짜</span>
          <input type="date" value={date} disabled={reading||saving} onChange={e=>{setDate(e.target.value);setItems([]);}} style={{...inSt,padding:"6px 8px",fontSize:13,width:"auto"}}/>
        </div>
        <div style={{fontSize:12,color:PC.textSub,marginBottom:10,lineHeight:1.5}}>
          이날 측정 기록 <b style={{color:PC.text}}>{dayRecs.length}건</b> 중 심박 없는 <b style={{color:PC.text}}>{cands.length}건</b>에 넣어요{hadHr?` (이미 있는 ${hadHr}건은 제외)`:""}.<br/>
          <b style={{color:PC.text}}>측정한 순서대로</b> 사진을 고르면 그 순서대로 넣어요. 캡처가 빠진 사람은 그래프 길이로 찾아서 건너뛰어요. 출발점은 시계 0:00이라 시계를 늦게 멈춰도 괜찮아요.
        </div>
        <input ref={fileRef} type="file" accept="image/*" multiple style={{display:"none"}} onChange={e=>{const fs=Array.from(e.target.files||[]);e.target.value="";pick(fs);}}/>
        {!reading&&!saving&&<button disabled={!cands.length} onClick={()=>fileRef.current?.click()} style={{width:"100%",padding:"11px",borderRadius:10,border:"none",background:cands.length?"#fce8e6":PC.borderLight,color:cands.length?"#a50e0e":PC.textLight,fontSize:14,fontWeight:700,cursor:cands.length?"pointer":"default",marginBottom:10}}>{items.length?"사진 다시 고르기":"📷 심박 캡처 여러 장 고르기"}</button>}
        {reading&&<div style={{fontSize:13,color:PC.textSub,marginBottom:10}}>캡처 읽는 중… {done}/{items.length}</div>}
        {!reading&&items.length>0&&(
          <div style={{fontSize:12,color:PC.textSub,marginBottom:8}}>
            짝 지음 <b style={{color:PC.text}}>{ready.length}</b> · 확인 필요 <b style={{color:"#b06000"}}>{ready.filter(it=>{const g=Math.round(it.diff??0);return g<-3||g>90||it.amb;}).length}</b>{noMatch?<> · 맞는 기록 없음 <b style={{color:PC.danger}}>{noMatch}</b></>:null}{failN?<> · 읽기 실패 <b style={{color:PC.danger}}>{failN}</b></>:null}
          </div>
        )}
        <div style={{display:"flex",flexDirection:"column",gap:8}}>
          {items.map(it=>{
            const rec=cands.find(c=>c.id===it.recId);
            const gd=Math.round(it.diff??0); const warn=!!it.recId&&(gd<-3||gd>90||!!it.amb);
            return(
              <div key={it.key} style={{border:`1px solid ${warn?"#f6c26b":PC.border}`,borderRadius:10,padding:8,background:warn?"#fffaf0":PC.white}}>
                <div style={{display:"flex",gap:8,alignItems:"flex-start"}}>
                  <span style={{fontSize:12,fontWeight:700,color:PC.textSub,minWidth:18,paddingTop:2}}>{items.indexOf(it)+1}</span>
                  <img src={it.url} alt="" style={{width:52,height:72,objectFit:"cover",borderRadius:6,border:`1px solid ${PC.borderLight}`,flexShrink:0}}/>
                  <div style={{flex:1,minWidth:0}}>
                    {it.status==="wait"&&<div style={{fontSize:12,color:PC.textSub}}>읽는 중…</div>}
                    {it.status==="fail"&&<div style={{fontSize:12,color:PC.danger}}>{it.msg} — 이 사진은 학생 기록에서 따로 올려주세요.</div>}
                    {it.status==="ok"&&(<>
                      <div style={{fontSize:12,color:PC.textSub,marginBottom:4}}>그래프 <b style={{color:PC.text}}>{fmtMS(it.dur!)}</b> · 평균 {it.avg} · 최대 {it.max}</div>
                      <select value={it.recId} disabled={reading||saving} onChange={e=>choose(it.key,e.target.value)} style={sel}>
                        <option value="">— 넣지 않음 —</option>
                        {cands.map(c=>{const d=it.dur!-hrTotal(c);return <option key={c.id} value={c.id}>{c.student_name}{c.source==="trial"?"(무료)":""} · {fmtMS(hrTotal(c))} · {hhmm(c.created_at)} ({Math.round(d)>0?"+":""}{Math.round(d)}초)</option>;})}
                      </select>
                      <div style={{display:"flex",gap:4,alignItems:"center",marginTop:4,flexWrap:"wrap"}}>
                        {!it.recId?badge(PC.borderLight,PC.danger,"맞는 기록 없음 — 직접 골라주세요")
                          :warn&&it.amb?badge("#fef7e0","#b06000","앞뒤에 건너뛴 사람 있음 · 순서 확인")
                          :warn?badge("#fef7e0","#b06000",gd<0?`그래프가 ${-gd}초 짧음 · 확인`:`시계 ${gd}초 늦게 멈춤 · 확인`)
                          :badge(PC.successLight,"#137333",gd>3?`✓ 시계 ${gd}초 늦게 멈춤`:`✓ ${Math.abs(gd)}초 차이`)}
                        {rec&&<button onClick={()=>setItems(p=>p.map(x=>x.key===it.key?{...x,show:!x.show}:x))} style={{fontSize:11,border:"none",background:"none",color:PC.primary,cursor:"pointer",padding:"2px 4px"}}>{it.show?"그래프 닫기":"그래프 보기"}</button>}
                      </div>
                    </>)}
                  </div>
                </div>
                {it.show&&rec&&it.status==="ok"&&<div style={{marginTop:6}}><HrChart hr={{v:1,bpm:hrSeries(it.trace!,it.avg!,it.max!,it.dur!),off:0,avg:it.avg!,max:it.max!,dur:it.dur!}} h={rec}/></div>}
              </div>
            );
          })}
        </div>
        {!reading&&items.length>0&&(
          <button onClick={saveAll} disabled={!ready.length||saving} style={{width:"100%",marginTop:12,padding:"12px",borderRadius:10,border:"none",background:ready.length?PC.primary:PC.border,color:PC.white,fontSize:14,fontWeight:700,cursor:ready.length?"pointer":"default"}}>{saving?"저장 중...":`${ready.length}건 저장`}</button>
        )}
      </div>
    </div>
  );
}

function RecordCard({h,prev,onUpdate,isAdmin}:{h:any,prev:any,onUpdate?:(updated:any)=>void,isAdmin?:boolean}){
  const [editing,setEditing]=useState(false);
  const [ratingOpen,setRatingOpen]=useState(false);
  const [data,setData]=useState(h);
  const chg=prev?(data.total_time||data.total_sec||0)-(prev.total_time||prev.total_sec||0):null;
  const cb=cBdg(chg);
  const r=data.ratings||{};
  const hasR=r.condition||r.i_obstacle||r.i_hurdle||r.i_resistance||r.i_rescue||r.i_trigger;
  const obs:number[]=data.obstacle_laps||[];
  const getElapsed=(id:string)=>{
    const d=data.inout_times?.[id];
    if(!d)return data.times?.[id]||0;
    if(typeof d==="object")return d.elapsed||0;
    return d;
  };
  const handleSaved=(updated:any)=>{
    setData(updated);
    setEditing(false);
    onUpdate&&onUpdate(updated);
  };
  return(
    <>
      {editing&&<EditModal h={data} onClose={()=>setEditing(false)} onSave={handleSaved}/>}
      <div style={card}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8}}>
          <div>
            <span style={{fontSize:13,color:PC.textSub,fontWeight:500}}>📅 {data.date||data.record_date}</span>
            {data.location&&<div style={{fontSize:12,color:PC.textSub,marginTop:2}}>📍 {data.location}</div>}
          </div>
          <div style={{display:"flex",gap:6,alignItems:"center",flexWrap:"wrap",justifyContent:"flex-end"}}>
            <span style={{fontWeight:700,color:PC.text}}>{secToMMSS(data.total_time||data.total_sec||0)}</span>
            {typeOf(data)==="half"&&<span style={{fontSize:11,fontWeight:700,background:"#fef7e0",color:"#b06000",borderRadius:20,padding:"3px 9px"}}>하프</span>}<span style={passTag((data.total_time||data.total_sec||0)<=passSecOf(typeOf(data)))}>{(data.total_time||data.total_sec||0)<=passSecOf(typeOf(data))?"PASS":"FAIL"}</span>
            {cb&&<Bdg {...cb}/>}
            <button onClick={()=>setEditing(true)} style={{background:PC.borderLight,border:"none",borderRadius:8,padding:"4px 10px",fontSize:12,color:PC.textSub,cursor:"pointer",fontWeight:600}}>✏️ 수정</button>
          </div>
        </div>
        {obs.length>0&&obs[obs.length-1]>0&&(()=>{
          const intervals=obs.map((v:number,i:number)=>i===0?v:v-obs[i-1]);
          const maxVal=Math.max(...intervals);
          const avg=r1(obs[obs.length-1]/obs.length);
          const overpace=obs[0]>0&&(avg-obs[0])>=3;
          const W=280,H=52,pad=18,gap=(W-pad*2)/5;
          const pts=intervals.map((v:number,i:number)=>({x:pad+gap*i,y:maxVal>0?H-(v/maxVal)*(H-10):H}));
          const polyline=pts.map(p=>`${p.x},${p.y}`).join(" ");
          return(
            <div style={{marginBottom:8}}>
              <div style={{fontSize:12,fontWeight:600,color:PC.textSub,marginBottom:4}}>🏃 장애물달리기</div>
              <svg width="100%" viewBox={`0 0 ${W} ${H+22}`} style={{display:"block",marginBottom:6}}>
                {maxVal>0&&<line x1={pad} x2={W-pad} y1={H-(avg/maxVal)*(H-10)} y2={H-(avg/maxVal)*(H-10)} stroke={PC.textLight} strokeDasharray="3,2" strokeWidth={1}/>}
                {maxVal>0&&<text x={W-pad+2} y={H-(avg/maxVal)*(H-10)+3} fontSize={7} fill={PC.textLight}>평균</text>}
                <polyline points={polyline} fill="none" stroke={PC.primary} strokeWidth={1.5} strokeLinejoin="round"/>
                {pts.map((p,i)=>{
                  const isOver=i===0&&(avg-intervals[i])>=3;
                  return(
                    <g key={i}>
                      <circle cx={p.x} cy={p.y} r={3.5} fill={isOver?"#f59e0b":PC.primary}/>
                      <text x={p.x} y={Math.max(p.y-6,8)} textAnchor="middle" fontSize={7} fill={PC.textSub}>{secToDisplay(intervals[i])}</text>
                      <text x={p.x} y={H+14} textAnchor="middle" fontSize={8} fill={PC.textSub}>{i+1}R</text>
                    </g>
                  );
                })}
              </svg>
              <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
                {obs.map((lap:number,i:number)=>{
                  const prev_lap=i>0?obs[i-1]:0;
                  const interval=lap-prev_lap;
                  return(<span key={i} style={{fontSize:11,background:PC.borderLight,borderRadius:6,padding:"2px 7px",color:PC.textSub}}>{i+1}R {secToDisplay(interval)} <span style={{color:PC.textLight}}>({secToDisplay(lap)})</span></span>);
                })}
                <span style={{fontSize:11,background:overpace?"#fff3cd":PC.primaryLight,borderRadius:6,padding:"2px 7px",color:overpace?"#856404":PC.primaryDark,fontWeight:600}}>평균 {secToDisplay(avg)}/랩{overpace?" ⚠️ 오버페이스":""}</span>
              </div>
            </div>
          );
        })()}
        <div style={{display:"flex",gap:8,flexWrap:"wrap",marginBottom:6}}>
          {INOUT_COURSES.map(c=>{
            const t=getElapsed(c.id);
            if(!t)return null;
            const diff=t-c.defaultTime;
            const db=dBdg(diff);
            return(<span key={c.id} style={{fontSize:12,display:"flex",alignItems:"center",gap:4}}>{c.icon} <span style={{color:PC.textSub}}>{secToDisplay(t)}</span>{db&&diff!==0&&<span style={{color:db.fg}}>({diff>0?`+${r1(diff)}`:r1(diff)}초)</span>}</span>);
          })}
        </div>
        {(data.move_time||0)>0&&<div style={{fontSize:12,color:PC.textSub,marginTop:4}}>이동시간 {secToDisplay(data.move_time)}</div>}
        {isAdmin&&HR_PW&&(data.academy_code||"bias")==="bias"&&(data.hr||data.ratings?._by==="coach")&&<HrBox data={data} onSave={d=>{setData(d);onUpdate&&onUpdate(d);}}/>}
        {!isAdmin&&data.hr?.bpm&&<div style={{marginTop:8,paddingTop:8,borderTop:`1px solid ${PC.borderLight}`}}><b style={{fontSize:12,color:PC.text}}>❤️ 심박</b><HrView hr={data.hr} h={data}/></div>}
        {hasR&&(
          <div style={{marginTop:8,paddingTop:8,borderTop:`1px solid ${PC.borderLight}`,display:"flex",gap:6,flexWrap:"wrap"}}>
            {r.condition&&<span style={{fontSize:12,background:PC.primaryLight,color:PC.primaryDark,borderRadius:20,padding:"3px 10px"}}>컨디션 {r.condition}/5</span>}
            {RATING_KEYS.map(({key,label})=>r[key]?<span key={key} style={{fontSize:12,background:PC.borderLight,color:PC.textSub,borderRadius:20,padding:"3px 10px"}}>{label} {r[key]}/5</span>:null)}
          </div>
        )}
        {isAdmin&&(data.coach_voice||data.ratings?._by==="coach")&&<CoachVoiceBox data={data} onSave={d=>{setData(d);onUpdate&&onUpdate(d);}}/>}
        {!isAdmin&&data.coach_voice&&<div style={{marginTop:6,paddingTop:6,borderTop:`1px solid ${PC.borderLight}`,textAlign:"left"}}><b style={{fontSize:12,color:PC.text}}>🗣️ 코치 음성 메모</b><VoiceMemoView text={data.coach_voice}/></div>}
        {data.memo&&<div style={{fontSize:12,color:PC.textSub,marginTop:6,paddingTop:6,borderTop:`1px solid ${PC.borderLight}`}}>📝 {data.memo}</div>}
        {!isAdmin&&data.ratings?._by==="coach"&&!hasR&&!data.memo&&(
          <button onClick={e=>{e.stopPropagation();setRatingOpen(true);}} style={{width:"100%",marginTop:8,padding:"9px 12px",borderRadius:8,border:`1px dashed ${PC.primary}`,background:PC.primaryLight,color:PC.primaryDark,fontSize:13,fontWeight:700,cursor:"pointer"}}>📝 체감 난이도 · 느낀점 남기기</button>
        )}
        {ratingOpen&&<RatingModal data={data} onClose={()=>setRatingOpen(false)} onSave={u=>{setData(u);onUpdate&&onUpdate(u);}}/>}
        {isAdmin&&<AdminCommentBox data={data} onSave={d=>{setData(d);onUpdate&&onUpdate(d);}}/>}
        {!isAdmin&&data.admin_comment&&<div style={{marginTop:8,paddingTop:8,borderTop:`1px solid ${PC.borderLight}`,fontSize:12,color:PC.primaryDark,fontWeight:600}}>💬 원장님: {data.admin_comment}</div>}
      </div>
    </>
  );
}

function HistoryList({records,onUpdate,isAdmin}:{records:any[],onUpdate?:(updated:any)=>void,isAdmin?:boolean}){
  const hasHalf=records.some(r=>typeOf(r)==="half");
  const hasFull=records.some(r=>typeOf(r)==="full");
  const [ht,setHt]=useState<MType>("full");
  const curType:MType=hasHalf&&hasFull?ht:(hasHalf?"half":"full");
  const sorted=[...records.filter(r=>typeOf(r)===curType)].sort((a,b)=>{
    const da=(a.date||a.record_date||"").replace(/\./g,"-");
    const db2=(b.date||b.record_date||"").replace(/\./g,"-");
    if(db2>da)return 1; if(db2<da)return -1; return 0;
  });
  const [cmp,setCmp]=useState(false);
  const getTotal=(h:any)=>h.total_time||h.total_sec||0;
  const getElapsed=(h:any,id:string)=>{ const d=h.inout_times?.[id]; if(!d)return h.times?.[id]||0; if(typeof d==="object")return d.elapsed||0; return d; };
  return(
    <div>
      {hasHalf&&hasFull&&(
        <div style={{display:"flex",gap:8,marginBottom:10}}>
          {([["full","FULL"],["half","하프"]] as [MType,string][]).map(([v,label])=>(
            <button key={v} onClick={()=>setHt(v)} style={{flex:1,padding:"8px",borderRadius:10,border:`1.5px solid ${curType===v?PC.primary:PC.border}`,background:curType===v?PC.primaryLight:PC.white,color:curType===v?PC.primaryDark:PC.textSub,fontSize:13,fontWeight:curType===v?700:500,cursor:"pointer"}}>{label} ({records.filter(r=>typeOf(r)===v).length})</button>
          ))}
        </div>
      )}
      {sorted.length>=2&&(
        <button onClick={()=>setCmp(v=>!v)} style={{padding:"7px 16px",fontSize:13,fontWeight:600,borderRadius:20,border:`1.5px solid ${PC.primary}`,background:cmp?PC.primary:PC.white,color:cmp?PC.white:PC.primary,cursor:"pointer",marginBottom:14}}>
          {cmp?"▼ 비교 닫기":"📊 기록 비교 보기"}
        </button>
      )}
      {cmp&&sorted.length>=2&&(
        <div style={{...card,overflowX:"auto",marginBottom:14}}>
          <table style={{width:"100%",borderCollapse:"collapse",fontSize:12}}>
            <thead>
              <tr>
                <th style={{textAlign:"left",padding:"6px 8px",color:PC.textSub,fontWeight:600,borderBottom:`1px solid ${PC.border}`}}>항목</th>
                {sorted.map((h,i)=><th key={i} style={{textAlign:"right",padding:"6px 8px",color:PC.textSub,fontWeight:600,borderBottom:`1px solid ${PC.border}`,whiteSpace:"nowrap"}}>{h.date||h.record_date}</th>)}
              </tr>
            </thead>
            <tbody>
              <tr>
                <td style={{padding:"6px 8px",color:PC.textSub,whiteSpace:"nowrap"}}>🏃 장애물(총)</td>
                {sorted.map((h,i)=>{ const val=h.obstacle_laps?.at(-1)||h.times?.obstacle||0; const prev=sorted[i+1]; const prevVal=prev?(prev.obstacle_laps?.at(-1)||prev.times?.obstacle||0):null; const cb=cBdg(prevVal!==null?val-prevVal:null); return <td key={i} style={{textAlign:"right",padding:"6px 8px",whiteSpace:"nowrap"}}>{val?secToDisplay(val):"-"}{cb&&val?<span style={{marginLeft:3,fontSize:11,color:cb.fg}}>{cb.txt}</span>:null}</td>; })}
              </tr>
              {INOUT_COURSES.map(c=>(
                <tr key={c.id}>
                  <td style={{padding:"6px 8px",color:PC.textSub,whiteSpace:"nowrap"}}>{c.icon} {c.name}</td>
                  {sorted.map((h,i)=>{ const val=getElapsed(h,c.id); const prev=sorted[i+1]; const prevVal=prev?getElapsed(prev,c.id):null; const cb=cBdg(prevVal!==null?val-prevVal:null); return <td key={i} style={{textAlign:"right",padding:"6px 8px",whiteSpace:"nowrap"}}>{val?secToDisplay(val):"-"}{cb&&val?<span style={{marginLeft:3,fontSize:11,color:cb.fg}}>{cb.txt}</span>:null}</td>; })}
                </tr>
              ))}
              <tr style={{borderTop:`1px solid ${PC.border}`}}>
                <td style={{padding:"8px",fontWeight:700,fontSize:13}}>이동시간</td>
                {sorted.map((h,i)=>{ const cb=cBdg(sorted[i+1]?(h.move_time||0)-(sorted[i+1].move_time||0):null); return <td key={i} style={{textAlign:"right",padding:"8px",whiteSpace:"nowrap"}}>{(h.move_time||0)>0?secToDisplay(h.move_time):"-"}{cb&&(h.move_time||0)>0?<span style={{marginLeft:3,fontSize:11,color:cb.fg}}>{cb.txt}</span>:null}</td>; })}
              </tr>
              <tr style={{borderTop:`1px solid ${PC.border}`}}>
                <td style={{padding:"8px",fontWeight:700,fontSize:13,color:PC.text}}>총시간</td>
                {sorted.map((h,i)=>{ const t=getTotal(h); const cb=cBdg(sorted[i+1]?t-getTotal(sorted[i+1]):null); return <td key={i} style={{textAlign:"right",padding:"8px",fontWeight:700,whiteSpace:"nowrap"}}><span style={{color:t<=passSecOf(curType)?PC.success:PC.danger}}>{secToMMSS(t)}</span>{cb&&<span style={{marginLeft:3,fontSize:11,color:cb.fg}}>{cb.txt}</span>}</td>; })}
              </tr>
            </tbody>
          </table>
        </div>
      )}
      {sorted.map((h,i)=><RecordCard key={h.id||i} h={h} prev={sorted[i+1]||null} onUpdate={onUpdate} isAdmin={isAdmin}/>)}
    </div>
  );
}

const LogoBox=({size=36,fs=18}:{size?:number,fs?:number})=>(
  <div style={{width:size,height:size,background:PC.primary,borderRadius:size*0.28,display:"flex",alignItems:"center",justifyContent:"center",fontSize:fs}}>🚔</div>
);

// ── 홈 화면 앱(PWA) 설치 안내 ── 로그인 화면에만 보인다. 이미 앱으로 열었거나 PC면 안 보인다.
let deferredInstall:any=null;
if(typeof window!=="undefined"){
  window.addEventListener("beforeinstallprompt",(e:any)=>{e.preventDefault();deferredInstall=e;window.dispatchEvent(new Event("bias-install-ready"));});
}
function InstallHint(){
  const [, force]=useState(0);
  const [hidden,setHidden]=useState(()=>{try{return localStorage.getItem("bias_install_hint_off")==="1";}catch{return false;}});
  const [open,setOpen]=useState(false);
  useEffect(()=>{
    const re=()=>force(x=>x+1);
    const done=()=>{deferredInstall=null;setHidden(true);};
    window.addEventListener("bias-install-ready",re);window.addEventListener("appinstalled",done);
    return()=>{window.removeEventListener("bias-install-ready",re);window.removeEventListener("appinstalled",done);};
  },[]);
  const ua=navigator.userAgent||"";
  const standalone=window.matchMedia?.("(display-mode: standalone)").matches||(navigator as any).standalone===true;
  const ios=/iPhone|iPad|iPod/.test(ua)||(/Macintosh/.test(ua)&&navigator.maxTouchPoints>1);
  const android=/Android/.test(ua);
  const inApp=/KAKAOTALK|NAVER|Instagram|FBAN|FBAV|Line\//i.test(ua);
  if(standalone||hidden||(!ios&&!android))return null;
  const off=()=>{try{localStorage.setItem("bias_install_hint_off","1");}catch{}setHidden(true);};
  const install=async()=>{const p=deferredInstall;if(!p)return;p.prompt();try{await p.userChoice;}catch{}deferredInstall=null;force(x=>x+1);};
  const box={marginTop:16,padding:"12px 14px",background:"rgba(255,255,255,0.08)",border:"1px solid rgba(255,255,255,0.16)",borderRadius:12,color:"#fff",fontSize:13,lineHeight:1.6,textAlign:"left"} as const;
  return(
    <div style={box}>
      <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:8}}>
        <b style={{fontSize:14}}>📲 홈 화면에 앱으로 추가하기</b>
        <button onClick={off} style={{background:"none",border:"none",color:"rgba(255,255,255,0.55)",fontSize:12,cursor:"pointer",padding:4}}>다시 보지 않기</button>
      </div>
      {inApp?(
        <p style={{margin:"6px 0 0",color:"rgba(255,255,255,0.8)"}}>카카오톡 등 앱 안에서 열린 화면에서는 추가가 안 돼요. 오른쪽 위(또는 아래) 메뉴에서 <b>{ios?"Safari로 열기":"다른 브라우저로 열기(크롬)"}</b>를 누른 뒤 다시 해 주세요.</p>
      ):android&&deferredInstall?(
        <button onClick={install} style={{marginTop:8,width:"100%",padding:"10px",borderRadius:8,border:"none",background:"#3b82f6",color:"#fff",fontSize:14,fontWeight:700,cursor:"pointer"}}>앱 설치하기</button>
      ):(
        <>
          {!open&&<button onClick={()=>setOpen(true)} style={{marginTop:6,background:"none",border:"none",color:"#93c5fd",fontSize:13,cursor:"pointer",padding:0}}>방법 보기 ›</button>}
          {open&&(ios?(
            <ol style={{margin:"6px 0 0",paddingLeft:18,color:"rgba(255,255,255,0.85)"}}>
              <li><b>Safari</b>로 이 화면을 열어요</li>
              <li>아래쪽 <b>공유 버튼</b>(네모에 위 화살표 ⬆︎)을 눌러요</li>
              <li><b>홈 화면에 추가</b> → 오른쪽 위 <b>추가</b></li>
              <li>홈 화면의 <b>BIAS 기록</b> 아이콘으로 열고, 처음 한 번 로그인해요</li>
            </ol>
          ):(
            <ol style={{margin:"6px 0 0",paddingLeft:18,color:"rgba(255,255,255,0.85)"}}>
              <li><b>크롬</b>으로 이 화면을 열어요</li>
              <li>오른쪽 위 <b>점 3개(⋮)</b> 메뉴를 눌러요</li>
              <li><b>앱 설치</b> 또는 <b>홈 화면에 추가</b>를 눌러요</li>
            </ol>
          ))}
        </>
      )}
    </div>
  );
}

// ── 앱 일시정지 화면 (관리자가 켜면 학생에게 오류처럼 보임) ──
// 숨은 입구: "오류 코드" 줄을 5번 누르면 로그인 화면이 열림 (원장님 마스터 로그인용)
function PausedScreen({onSecret}:{onSecret:(ownerPw:string)=>void}){
  const n=useRef(0);const tm=useRef<any>(null);
  const [ask,setAsk]=useState(false);const [pw,setPw]=useState("");const [bad,setBad]=useState(false);const [busy,setBusy]=useState(false);
  const tap=()=>{n.current++;clearTimeout(tm.current);tm.current=setTimeout(()=>{n.current=0;},2500);if(n.current>=5){n.current=0;setAsk(true);}};
  const go=async()=>{
    if(!pw||busy)return;setBusy(true);setBad(false);
    let ok=false;try{ok=(await dbRpc("owner_check",{p_owner:pw}))===true;}catch{}
    setBusy(false);
    if(ok)onSecret(pw);else{setBad(true);setPw("");}
  };
  return(
    <div style={{fontFamily:"-apple-system,'Apple SD Gothic Neo',sans-serif",minHeight:"100vh",background:"#f5f6f8",display:"flex",alignItems:"center",justifyContent:"center",padding:"2rem 1.25rem"}}>
      <div style={{width:"100%",maxWidth:380,textAlign:"center"}}>
        <svg width="64" height="64" viewBox="0 0 64 64" aria-hidden="true" style={{marginBottom:18}}>
          <circle cx="32" cy="32" r="30" fill="#e8eaee"/>
          <path d="M32 17v20" stroke="#8a919e" strokeWidth="5" strokeLinecap="round"/>
          <circle cx="32" cy="46" r="3.2" fill="#8a919e"/>
        </svg>
        <h1 style={{fontSize:20,fontWeight:700,color:"#2b2f36",margin:"0 0 10px"}}>일시적인 오류가 발생했습니다</h1>
        <p style={{fontSize:14,lineHeight:1.6,color:"#6b7280",margin:"0 0 22px"}}>서버에 연결할 수 없습니다.<br/>잠시 후 다시 시도해 주세요.</p>
        <button onClick={()=>window.location.reload()} style={{fontSize:15,fontWeight:600,color:"#2b2f36",background:"#fff",border:"1px solid #d5d9e0",borderRadius:10,padding:"11px 28px",cursor:"pointer"}}>다시 시도</button>
        <p onClick={tap} style={{fontSize:12,color:"#a0a6b1",marginTop:28,userSelect:"none",cursor:"default"}}>오류 코드: 503 Service Unavailable</p>
        {ask&&<div style={{display:"flex",gap:6,justifyContent:"center",marginTop:8}}>
          <input type="password" autoFocus value={pw} onChange={e=>{setPw(e.target.value);setBad(false);}} onKeyDown={e=>e.key==="Enter"&&go()} placeholder={bad?"다시 입력":""} style={{width:150,fontSize:16,padding:"7px 10px",border:`1px solid ${bad?"#e0a0a0":"#d5d9e0"}`,borderRadius:8,background:"#fff",color:"#2b2f36"}}/>
          <button onClick={go} disabled={busy} style={{fontSize:13,padding:"7px 12px",border:"1px solid #d5d9e0",borderRadius:8,background:"#fff",color:"#6b7280",cursor:"pointer"}}>확인</button>
        </div>}
      </div>
    </div>
  );
}

// ── 원장 전용 비밀번호 입력/만들기 (일시정지 켜기·끄기용) ──
function OwnerPwModal({mode,onSubmit,onClose}:{mode:"create"|"enter",onSubmit:(pw:string)=>Promise<string|null>,onClose:()=>void}){
  const [a,setA]=useState("");const [b,setB]=useState("");const [err,setErr]=useState("");const [busy,setBusy]=useState(false);
  const go=async()=>{
    if(busy)return;
    if(mode==="create"){ if(a.length<4){setErr("4자 이상으로 정해 주세요");return;} if(a!==b){setErr("두 번 입력한 비밀번호가 달라요");return;} }
    else if(!a){setErr("비밀번호를 입력하세요");return;}
    setBusy(true);setErr("");
    const e=await onSubmit(a);
    setBusy(false);
    if(e){setErr(e);if(mode==="enter")setA("");}
  };
  return(
    <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.5)",zIndex:1100,display:"flex",alignItems:"center",justifyContent:"center",padding:16}}>
      <div style={{background:PC.white,borderRadius:16,width:"100%",maxWidth:360,padding:"18px 16px"}}>
        <div style={{fontSize:16,fontWeight:800,color:PC.text,marginBottom:6}}>🔒 원장 전용 비밀번호</div>
        <p style={{fontSize:13,color:PC.textSub,margin:"0 0 12px",lineHeight:1.5}}>{mode==="create"
          ?<>처음 한 번만 정해요. 앞으로 <b>일시정지 켜기·끄기</b>와 <b>일시정지 중 입장</b>은 이 비밀번호로만 돼요. 마스터 비밀번호와 다르게, 다른 선생님께 알려주지 않은 걸로 정해 주세요.</>
          :<>일시정지를 바꾸려면 원장 전용 비밀번호가 필요해요.</>}</p>
        <input type="password" autoFocus value={a} onChange={e=>{setA(e.target.value);setErr("");}} onKeyDown={e=>e.key==="Enter"&&(mode==="enter"?go():undefined)} placeholder={mode==="create"?"새 비밀번호 (4자 이상)":"원장 전용 비밀번호"} style={{...inSt,marginBottom:8}}/>
        {mode==="create"&&<input type="password" value={b} onChange={e=>{setB(e.target.value);setErr("");}} onKeyDown={e=>e.key==="Enter"&&go()} placeholder="한 번 더 입력" style={{...inSt,marginBottom:8}}/>}
        {err&&<p style={{fontSize:13,color:PC.danger,margin:"0 0 8px"}}>{err}</p>}
        <div style={{display:"flex",gap:8}}>
          <button onClick={onClose} style={{flex:1,padding:"11px",borderRadius:10,border:`1px solid ${PC.border}`,background:PC.white,color:PC.textSub,fontSize:14,cursor:"pointer"}}>취소</button>
          <button onClick={go} disabled={busy} style={{flex:2,padding:"11px",borderRadius:10,border:"none",background:PC.primary,color:PC.white,fontSize:14,fontWeight:700,cursor:"pointer",opacity:busy?0.6:1}}>{busy?"확인 중...":mode==="create"?"비밀번호 정하기":"확인"}</button>
        </div>
      </div>
    </div>
  );
}

// ── 무료 측정 기록 조회(공용 링크 ?find) ── 이름 + 전화번호 뒷자리 4자리 → 인스타 캡처용 기록지
const IS_LOOKUP=typeof window!=="undefined"&&new URLSearchParams(window.location.search).has("find");
const TRIAL_LINK=()=>`${window.location.origin}/?find`;
const cumOf=(v:any)=>typeof v==="number"?v:Number(v?.cumulative||0);
function TrialSheet({r}:{r:any}){
  const t=Number(r.total_sec||r.total_time||0); const mt=typeOf(r); const pass=t<=passSecOf(mt);
  const cums=(r.obstacle_laps||[]).map(cumOf).filter((v:number)=>v>0);
  const laps=cums.map((v:number,i:number)=>r1(v-(i?cums[i-1]:0)));
  const lapMax=Math.max(1,...laps);
  const courses=INOUT_COURSES.map(c=>{const d=r.inout_times?.[c.id];const e=d&&typeof d==="object"?(Number(d.elapsed)||(d.out>d.in?r1(d.out-d.in):0)):0;return {...c,e};}).filter(c=>c.e>0);
  const hr:HrData|null=r.hr&&Array.isArray(r.hr.bpm)?r.hr:null;
  const ha=hr?hrAnalyze(hr,r):null;
  const dateTxt=(r.record_date||"").replace(/-/g,".")||r.date||"";
  const navy="#0f2044";
  return(
    <div style={{background:PC.white,borderRadius:18,overflow:"hidden",boxShadow:"0 6px 24px rgba(0,0,0,0.25)",textAlign:"left"}}>
      <div style={{background:navy,color:PC.white,padding:"16px 18px 18px"}}>
        <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:12}}>
          <LogoBox size={30} fs={15}/>
          <div><div style={{fontSize:13,fontWeight:800,letterSpacing:0.2}}>BIAS 체력학원</div><div style={{fontSize:11,opacity:0.75}}>경찰 순환식 체력 측정 기록</div></div>
        </div>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-end"}}>
          <div><div style={{fontSize:20,fontWeight:800}}>{r.student_name}</div><div style={{fontSize:12,opacity:0.75,marginTop:2}}>{dateTxt}{mt==="half"?" · 하프(3바퀴)":""}</div></div>
          <div style={{textAlign:"right"}}>
            <div style={{fontSize:40,fontWeight:900,lineHeight:1,fontVariantNumeric:"tabular-nums"}}>{secToMMSS(t)}</div>
            <div style={{marginTop:6,display:"inline-block",fontSize:12,fontWeight:800,padding:"3px 10px",borderRadius:20,background:pass?"#34a853":"#ea4335",color:PC.white}}>{pass?"합격권 PASS":"FAIL"}</div>
          </div>
        </div>
        <div style={{fontSize:11,opacity:0.6,marginTop:8,textAlign:"right"}}>합격 기준 {secToMMSS(passSecOf(mt))} 이내</div>
      </div>
      <div style={{padding:"14px 18px 16px"}}>
        {laps.length>0&&(<>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"baseline",marginBottom:6}}><b style={{fontSize:13,color:PC.text}}>🏃 장애물 달리기 {laps.length}바퀴</b><span style={{fontSize:13,fontWeight:700,color:PC.text}}>{secToMMSS(cums[cums.length-1])}</span></div>
          <div style={{display:"grid",gridTemplateColumns:`repeat(${laps.length},1fr)`,gap:4,alignItems:"end",height:64,marginBottom:2}}>
            {laps.map((v:number,i:number)=><div key={i} style={{display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"flex-end",height:"100%"}}><span style={{fontSize:10,color:PC.textSub,marginBottom:2}}>{v}</span><div style={{width:"70%",height:`${Math.max(12,v/lapMax*44)}px`,background:PC.primary,borderRadius:"4px 4px 0 0",opacity:0.55+0.45*(v/lapMax)}}/></div>)}
          </div>
          <div style={{display:"grid",gridTemplateColumns:`repeat(${laps.length},1fr)`,gap:4,marginBottom:12}}>{laps.map((_:number,i:number)=><span key={i} style={{fontSize:10,color:PC.textLight,textAlign:"center"}}>{i+1}R</span>)}</div>
        </>)}
        {courses.length>0&&(
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:6,marginBottom:10}}>
            {courses.map(c=><div key={c.id} style={{background:PC.bg,borderRadius:10,padding:"8px 10px"}}><div style={{fontSize:11,color:PC.textSub}}>{c.icon} {c.name}</div><div style={{fontSize:17,fontWeight:800,color:PC.text}}>{r1(c.e)}초</div></div>)}
          </div>
        )}
        {Number(r.move_time)>0&&<div style={{fontSize:12,color:PC.textSub,marginBottom:10}}>코스 사이 이동 합계 <b style={{color:PC.text}}>{r1(Number(r.move_time))}초</b></div>}
        {hr&&ha&&(
          <div style={{marginBottom:10}}>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"baseline",marginBottom:2}}><b style={{fontSize:13,color:PC.text}}>❤️ 심박수</b><span style={{fontSize:12,color:PC.textSub}}>평균 <b style={{color:PC.text}}>{ha.avg??"-"}</b> · 최고 <b style={{color:PC.text}}>{ha.peak}</b> bpm</span></div>
            <HrChart hr={hr} h={r}/>
          </div>
        )}
        {r.admin_comment&&<div style={{background:"#fef7e0",borderRadius:10,padding:"9px 11px",fontSize:13,color:"#5f4100",lineHeight:1.5,marginBottom:10,whiteSpace:"pre-wrap"}}><b>원장님 한마디</b><br/>{r.admin_comment}</div>}
        <div style={{fontSize:11,color:PC.textLight,textAlign:"center"}}>BIAS 체력학원 · 순환식 무료 측정</div>
      </div>
    </div>
  );
}
function TrialLookup(){
  const [name,setName]=useState(""); const [p4,setP4]=useState("");
  const [busy,setBusy]=useState(false); const [err,setErr]=useState("");
  const [recs,setRecs]=useState<any[]|null>(null); const [sel,setSel]=useState(0);
  async function find(){
    if(!name.trim()||!/^\d{4}$/.test(p4)){setErr("이름과 전화번호 뒷자리 4자리를 입력해 주세요.");return;}
    setBusy(true);setErr("");
    try{const r=await dbRpc("trial_lookup",{p_name:name.trim(),p_phone4:p4});const list=Array.isArray(r)?r:[];
      if(!list.length){setErr("기록을 찾지 못했어요. 이름과 뒷자리를 다시 확인해 주세요.");setRecs(null);}else{setRecs(list);setSel(0);}}
    catch{setErr("잠시 후 다시 시도해 주세요.");}
    setBusy(false);
  }
  const inp:any={...inSt,fontSize:16};
  return(
    <div style={{fontFamily:"'Apple SD Gothic Neo',sans-serif",minHeight:"100vh",background:"#0f2044",padding:"1.5rem 1rem 2.5rem"}}>
      <div style={{maxWidth:420,margin:"0 auto"}}>
        {!recs?(
          <>
            <div style={{textAlign:"center",color:PC.white,margin:"2.5rem 0 1.5rem"}}>
              <div style={{display:"flex",justifyContent:"center",marginBottom:12}}><LogoBox size={52} fs={26}/></div>
              <div style={{fontSize:20,fontWeight:800}}>순환식 체력 측정 기록 조회</div>
              <div style={{fontSize:13,opacity:0.7,marginTop:4}}>BIAS 체력학원 무료 측정</div>
            </div>
            <div style={{background:PC.white,borderRadius:14,padding:"1.25rem"}}>
              <label style={{fontSize:13,color:PC.textSub}}>이름</label>
              <input value={name} onChange={e=>setName(e.target.value)} placeholder="홍길동" style={{...inp,margin:"4px 0 12px"}}/>
              <label style={{fontSize:13,color:PC.textSub}}>전화번호 뒷자리 4자리</label>
              <input value={p4} inputMode="numeric" maxLength={4} onChange={e=>setP4(e.target.value.replace(/\D/g,"").slice(0,4))} onKeyDown={e=>{if(e.key==="Enter")find();}} placeholder="1234" style={{...inp,margin:"4px 0 14px",letterSpacing:4}}/>
              {err&&<div style={{fontSize:13,color:PC.danger,marginBottom:10}}>{err}</div>}
              <button onClick={find} disabled={busy} style={{width:"100%",padding:"13px",borderRadius:10,border:"none",background:PC.primary,color:PC.white,fontSize:15,fontWeight:700,cursor:"pointer"}}>{busy?"찾는 중…":"기록 보기"}</button>
            </div>
          </>
        ):(
          <>
            {recs.length>1&&(
              <div style={{display:"flex",gap:6,overflowX:"auto",marginBottom:10,paddingBottom:2}}>
                {recs.map((r,i)=><button key={r.id} onClick={()=>setSel(i)} style={{flexShrink:0,padding:"6px 12px",borderRadius:20,border:"none",background:i===sel?PC.white:"rgba(255,255,255,0.15)",color:i===sel?"#0f2044":PC.white,fontSize:13,fontWeight:i===sel?700:500,cursor:"pointer"}}>{(r.record_date||"").slice(5).replace("-",".")} · {secToMMSS(Number(r.total_sec||r.total_time||0))}</button>)}
              </div>
            )}
            <TrialSheet r={recs[sel]}/>
            <div style={{textAlign:"center",color:PC.white,opacity:0.7,fontSize:12,margin:"12px 0"}}>화면을 캡처해서 인스타에 올려보세요 📸</div>
            <button onClick={()=>{setRecs(null);setErr("");}} style={{display:"block",margin:"0 auto",padding:"8px 16px",borderRadius:20,border:"1px solid rgba(255,255,255,0.4)",background:"none",color:PC.white,fontSize:13,cursor:"pointer"}}>다른 이름으로 조회</button>
          </>
        )}
      </div>
    </div>
  );
}

export default function App(){ return IS_LOOKUP?<TrialLookup/>:<MainApp/>; }
function MainApp(){
  const [screen,setScreen]=useState("login");
  const [user,setUser]=useState<any>(null);
  const [loginName,setLoginName]=useState("");
  const [loginPw,setLoginPw]=useState("");
  const [loginErr,setLoginErr]=useState("");
  const [suggestName,setSuggestName]=useState("");
  const [loading,setLoading]=useState(false);
  const [tab,setTab]=useState("record");
  const [submitted,setSubmitted]=useState<any>(null);
  const [recDate,setRecDate]=useState(todayISO());
  const [myHist,setMyHist]=useState<any[]>([]);
  const [allHist,setAllHist]=useState<any[]>([]);
  const [hrBatch,setHrBatch]=useState(false);
  const [allStudents,setAllStudents]=useState<any[]>([]);
  const [adminStu,setAdminStu]=useState("");
  const [adminSearch,setAdminSearch]=useState("");
  const [adminTab,setAdminTab]=useState<"records"|"classes"|"external"|"academy"|"trial">("records");
  // 무료 측정(체험) 학생: 이름 + 뒷자리 4자리, 기록은 records(source='trial', guest_id)
  const [trialGuests,setTrialGuests]=useState<any[]>([]);
  const [trialHist,setTrialHist]=useState<any[]>([]);
  const [trialLoaded,setTrialLoaded]=useState(false);
  const [trialSel,setTrialSel]=useState("");
  const [trialName,setTrialName]=useState(""); const [trialP4,setTrialP4]=useState("");
  const [trialSearch,setTrialSearch]=useState("");
  const [trialMeasure,setTrialMeasure]=useState<any>(null);
  const [trialSaved,setTrialSaved]=useState<any>(null);
  const [extStudents,setExtStudents]=useState<any[]>([]);
  const [extHist,setExtHist]=useState<any[]>([]);
  const [extStu,setExtStu]=useState("");
  const [extSearch,setExtSearch]=useState("");
  const [extLoaded,setExtLoaded]=useState(false);
  const [academies,setAcademies]=useState<any[]>([]);
  const [selAcademy,setSelAcademy]=useState("");
  const [extLocFilter,setExtLocFilter]=useState("");
  const [classSearch,setClassSearch]=useState("");
  const [classRows,setClassRows]=useState<{name:string,branch:string}[]>([]);
  const [adminBranch,setAdminBranch]=useState<"전체"|Branch>("전체");
  const classBranch:Branch=adminBranch==="안양"?"안양":"의정부";
  const classes=classRows.filter(c=>c.branch===classBranch).map(c=>c.name).sort(byClassName);
  const [moveMode,setMoveMode]=useState(false);
  const [moveSel,setMoveSel]=useState<string[]>([]);
  const [signupBranch,setSignupBranch]=useState<""|Branch>("");
  const [needBranch,setNeedBranch]=useState(false);
  const [dragStudentId,setDragStudentId]=useState<string|null>(null);
  const [dragOverClass,setDragOverClass]=useState<string|null>(null);
  const [classViewStu,setClassViewStu]=useState<string|null>(null);
  const [masterPw,setMasterPw]=useState("");
  const adm=(fn:string,args:any)=>dbRpc(fn,{p_code:"",p_pw:masterPw,...args});
  const [paused,setPaused]=useState(false);   // 앱 일시정지 (DB app_settings.bias_paused)
  const [pauseBypass,setPauseBypass]=useState(false); // 숨은 입구로 로그인 화면 연 상태
  const [ownerPw,setOwnerPw]=useState("");             // 원장 전용 비밀번호 (확인된 경우만, 메모리에만)
  const [ownerModal,setOwnerModal]=useState<null|"create"|"enter">(null);
  useEffect(()=>{
    const chk=()=>dbRpc("app_paused",{}).then(r=>setPaused(r===true)).catch(()=>{});
    chk();const t=setInterval(chk,60000);
    return ()=>clearInterval(t);
  },[]);
  const doPause=async(owner:string)=>{
    const next=!paused;
    if(!confirm(next?"앱을 일시정지할까요?\n\n학생과 다른 관리자에게는 '일시적인 오류' 화면만 보이고, 로그인·가입이 막혀요.\n(원장 전용 비밀번호를 아는 원장님만 들어올 수 있어요)":"앱을 다시 열까요?\n학생과 다른 관리자가 바로 다시 쓸 수 있어요."))return;
    try{ const r=await adm("admin_set_paused",{p_paused:next,p_owner:owner}); setPaused(r===true); }
    catch(e:any){ alert("바꾸지 못했어요: "+e.message); }
  };
  // 일시정지 버튼은 숨겨져 있음 — 관리자 화면 로고를 5번 연속 탭 → 원장 전용 비밀번호 → 버튼 나타남
  const logoTap=useRef<{n:number,t:number}>({n:0,t:0});
  const onLogoTap=async()=>{
    if(ownerPw)return;
    const now=Date.now(); const c=logoTap.current;
    c.n=now-c.t<1500?c.n+1:1; c.t=now;
    if(c.n<5)return;
    c.n=0;
    let has=true;try{has=(await dbRpc("owner_has_pw",{}))===true;}catch{}
    setOwnerModal(has?"enter":"create");
  };
  const submitOwner=async(pw:string):Promise<string|null>=>{
    try{
      if(ownerModal==="create"){ await dbRpc("owner_set_pw",{p_master:masterPw,p_new:pw}); }
      else if((await dbRpc("owner_check",{p_owner:pw}))!==true) return "비밀번호가 틀렸어요";
    }catch(e:any){ return String(e.message).includes("already")?"이미 정해진 비밀번호가 있어요. 새로고침 후 다시 해 주세요.":"오류: "+e.message; }
    setOwnerPw(pw);setOwnerModal(null);
    return null;
  };
  const moveStudentToClass=async(studentId:string,className:string|null)=>{
    await adm("admin_set_class",{p_id:studentId,p_class:className});
    setAllStudents(prev=>prev.map(s=>s.id===studentId?{...s,class_name:className}:s));
  };

  const [mtype,setMtype]=useState<MType>("full");
  const nL=lapsOf(mtype);
  const [laps,setLaps]=useState<{m:string,s:string}[]>(Array(6).fill(null).map(()=>({m:"",s:""})));
  const updateLap=(i:number,field:"m"|"s",v:string)=>setLaps(prev=>prev.map((l,idx)=>idx===i?{...l,[field]:v}:l));
  const lapSecs=laps.map(l=>toSec(l.m,l.s));
  const obstacleTotalSec=lapSecs[nL-1]||0;

  const [inout,setInout]=useState<Record<string,{inM:string,inS:string,outM:string,outS:string}>>(
    Object.fromEntries(INOUT_COURSES.map(c=>[c.id,{inM:"",inS:"",outM:"",outS:""}]))
  );
  const updateInout=(id:string,field:string,v:string)=>setInout(p=>({...p,[id]:{...p[id],[field]:v}}));
  const getInoutSec=(id:string)=>{ const {inM,inS,outM,outS}=inout[id]; const i=toSec(inM,inS),o=toSec(outM,outS); return o>i?r1(o-i):0; };
  const [swMode,setSwMode]=useState(false);
  const [measureFor,setMeasureFor]=useState<string|null>(null);
  const swCapture=(idx:number,sec:number)=>{
    const st=swSteps(mtype)[idx]; const t=secToMS(sec);
    if(st.kind==="lap") setLaps(p=>p.map((l,i)=>i===st.lap?{m:t.m,s:t.s}:l));
    else setInout(p=>({...p,[st.course!]:{...p[st.course!],...(st.kind==="in"?{inM:t.m,inS:t.s}:{outM:t.m,outS:t.s})}}));
    if(st.alsoIn) setInout(p=>({...p,[st.course!]:{...p[st.course!],inM:t.m,inS:t.s}}));
  };
  const swUndo=(idx:number)=>{
    const st=swSteps(mtype)[idx];
    if(st.kind==="lap") setLaps(p=>p.map((l,i)=>i===st.lap?{m:"",s:""}:l));
    else setInout(p=>({...p,[st.course!]:{...p[st.course!],...(st.kind==="in"?{inM:"",inS:""}:{outM:"",outS:""})}}));
    if(st.alsoIn) setInout(p=>({...p,[st.course!]:{...p[st.course!],inM:"",inS:""}}));
  };
  const swReset=()=>{
    setLaps(Array(6).fill(null).map(()=>({m:"",s:""})));
    setInout(Object.fromEntries(INOUT_COURSES.map(c=>[c.id,{inM:"",inS:"",outM:"",outS:""}])));
  };

  const inoutSum=INOUT_COURSES.reduce((s,c)=>s+getInoutSec(c.id),0);
  const coursesSum=obstacleTotalSec+inoutSum;

  const getMoveTimes=()=>{
    const moves:number[]=[];
    const obsOut=obstacleTotalSec;
    const hIn=toSec(inout.hurdle.inM,inout.hurdle.inS); if(obsOut>0&&hIn>0)moves.push(Math.max(0,hIn-obsOut));
    const hOut=toSec(inout.hurdle.outM,inout.hurdle.outS); const rIn=toSec(inout.resistance.inM,inout.resistance.inS); if(hOut>0&&rIn>0)moves.push(Math.max(0,rIn-hOut));
    const rOut=toSec(inout.resistance.outM,inout.resistance.outS); const scIn=toSec(inout.rescue.inM,inout.rescue.inS); if(rOut>0&&scIn>0)moves.push(Math.max(0,scIn-rOut));
    const scOut=toSec(inout.rescue.outM,inout.rescue.outS); const tIn=toSec(inout.trigger.inM,inout.trigger.inS); if(scOut>0&&tIn>0)moves.push(Math.max(0,tIn-scOut));
    return moves;
  };
  const moveTimes=getMoveTimes();
  const totalMoveTime=moveTimes.reduce((s,v)=>s+v,0);
  const triggerOut=toSec(inout.trigger.outM,inout.trigger.outS);
  const finalTime=triggerOut>0?triggerOut:coursesSum+totalMoveTime;
  const moveTime=totalMoveTime>0?totalMoveTime:null;
  const allFilled=lapSecs[nL-1]>0;

  const [ratings,setRatings]=useState<Record<string,number|null>>({});
  const [memo,setMemo]=useState("");
  const ratingItems=[
    {key:"condition",label:"오늘 나의 컨디션은?"},
    {key:"i_obstacle",label:"장애물달리기 체감 강도는?"},
    {key:"i_hurdle",label:"장대허들 체감 강도는?"},
    {key:"i_resistance",label:"밀고당기기 체감 강도는?"},
    {key:"i_rescue",label:"구조하기 체감 강도는?"},
    {key:"i_trigger",label:"방아쇠당기기 체감 강도는?"},
  ];
  const rBgs=["#e6f4ea","#e6f4ea","#fef7e0","#fce8e6","#fce8e6"];
  const rFgs=["#34a853","#34a853","#f29900","#ea4335","#c5221f"];
  const rLbls=["매우 힘듦","힘듦","보통","좋음","매우 좋음"];

  // 새로고침: 화면은 그대로 두고 데이터만 다시 불러옴(로그인·선택한 학생 유지) — 홈 화면 앱엔 브라우저 새로고침이 없어서
  const [refreshing,setRefreshing]=useState(false);
  async function loadTrial(){
    try{
      const [gs,rs]=await Promise.all([adm("admin_trial_guests",{}),dbGetAll("records","source=eq.trial&order=created_at.desc,id.asc")]);
      setTrialGuests(Array.isArray(gs)?gs:[]); setTrialHist(Array.isArray(rs)?rs:[]); setTrialLoaded(true);
    }catch(e:any){alert("무료 측정 불러오기 실패: "+(e?.message||e));}
  }
  async function refreshData(){
    if(refreshing)return; setRefreshing(true);
    try{
      if(user?.isAdmin){
        const [rows,stus,cls]=await Promise.all([
          dbGetAll("records","source=eq.bias&order=created_at.desc,id.asc"),
          dbGet("students","source=eq.bias&order=created_at.desc"),
          dbGet("classes","academy_code=eq.bias&order=created_at.asc"),
        ]);
        if(Array.isArray(rows))setAllHist(rows);
        if(Array.isArray(stus))setAllStudents(stus);
        if(Array.isArray(cls))setClassRows(cls.map((c:any)=>({name:c.name,branch:brOf(c)})));
        if(trialLoaded)await loadTrial();
        if(extLoaded){
          const [es,er,ac]=await Promise.all([
            dbGet("students","source=eq.external&order=created_at.desc"),
            dbGetAll("records","source=eq.external&order=created_at.desc,id.asc"),
            dbGet("academies","order=created_at.asc"),
          ]);
          if(Array.isArray(es))setExtStudents(es);
          if(Array.isArray(er))setExtHist(er);
          if(Array.isArray(ac))setAcademies(ac);
        }
      }else if(user?.name){
        const all=await dbGet("records",`student_name=eq.${encodeURIComponent(user.name)}&source=eq.bias&order=created_at.desc`);
        if(Array.isArray(all))setMyHist(all);
      }
    }catch(e:any){alert("새로고침 실패: "+(e?.message||e));}
    setRefreshing(false);
  }
  const refreshBtn=<button onClick={refreshData} disabled={refreshing} title="새로고침" aria-label="새로고침" style={{fontSize:17,lineHeight:1,color:PC.textSub,background:PC.white,border:`1px solid ${PC.border}`,borderRadius:8,padding:"6px 10px",cursor:refreshing?"default":"pointer",opacity:refreshing?0.5:1}}><span style={{display:"inline-block",animation:refreshing?"bias-spin 0.8s linear infinite":undefined}}>↻</span><style>{"@keyframes bias-spin{to{transform:rotate(360deg)}}"}</style></button>;

  async function handleLogin(){
    if(!loginName.trim()||!loginPw.trim()){setLoginErr("이름과 비밀번호를 입력하세요");return;}
    setLoading(true);setLoginErr("");setSuggestName("");
    let isMaster=false;
    try{ isMaster=!!(await dbRpc("master_login",{p_pw:loginPw,p_owner:ownerPw||null})); }catch{}
    if(isMaster){
      setMasterPw(loginPw);HR_PW=loginPw;
      setUser({name:"원장님",isAdmin:true});
      const [rows,stus]=await Promise.all([
        dbGetAll("records","source=eq.bias&order=created_at.desc,id.asc"),
        dbGet("students","source=eq.bias&order=created_at.desc"),
      ]);
      setAllHist(Array.isArray(rows)?rows:[]);
      setAllStudents(Array.isArray(stus)?stus:[]);
      const cls=await dbGet("classes","academy_code=eq.bias&order=created_at.asc");
      const crow:{name:string,branch:string}[]=Array.isArray(cls)?cls.map((c:any)=>({name:c.name,branch:brOf(c)})):[];
      const names:string[]=crow.filter(c=>c.branch==="의정부").map(c=>c.name);
      try{
        const local:string[]=JSON.parse(localStorage.getItem("bias_classes")||"[]");
        let allOk=true;
        for(const n of local){
          if(names.includes(n))continue;
          try{ await dbRpc("admin_class_add",{p_code:"",p_pw:loginPw,p_name:n,p_branch:"의정부"}); names.push(n); crow.push({name:n,branch:"의정부"}); }catch{ allOk=false; }
        }
        if(allOk)localStorage.removeItem("bias_classes");
      }catch{}
      setClassRows(crow);
      setScreen("admin");setLoading(false);return;
    }
    try{
      const res=await dbRpc("student_login",{p_name:loginName.trim(),p_pw:loginPw,p_source:"bias"});
      if(res.paused){setPaused(true);setPauseBypass(false);setLoading(false);return;}
      if(res.found){
        if(!res.ok){
          const base=loginName.trim();
          for(let i=2;i<=99;i++){const c=base+i;const taken=await dbRpc("student_name_taken",{p_name:c,p_source:"bias"});if(!taken){setSuggestName(c);break;}}
          setLoginErr("비밀번호가 틀렸어요");setLoading(false);return;
        }
        if(res.status==="pending"){setLoginErr("승인 대기 중입니다. 원장님께 문의하세요.");setLoading(false);return;}
      } else {
        if(!signupBranch){setNeedBranch(true);setLoading(false);return;}
        const created=await dbRpc("student_signup",{p_name:loginName.trim(),p_pw:loginPw,p_source:"bias",p_branch:signupBranch});
        if(created.paused){setPaused(true);setPauseBypass(false);setLoading(false);return;}
        if(!created.ok){setLoginErr("이미 사용 중인 이름이에요. 다시 로그인해주세요.");setLoading(false);return;}
        setNeedBranch(false);setSignupBranch("");
        setLoginErr(`✅ ${created.branch||signupBranch}점 가입 신청이 완료됐습니다. 원장님 승인 후 이용 가능합니다.`);
        setLoading(false);return;
      }
      setUser({name:loginName.trim(),password:loginPw,branch:res.branch||"의정부"});
      const all=await dbGet("records",`student_name=eq.${encodeURIComponent(loginName.trim())}&source=eq.bias&order=created_at.desc`);
      setMyHist(Array.isArray(all)?all:[]);
      setScreen("record");setTab("record");
    } catch(e:any){
      setLoginErr("오류: "+e.message);
    }
    setLoading(false);
  }

  async function handleSignupSuggest(){
    if(!signupBranch){setLoginErr("다니는 지점을 먼저 골라 주세요");return;}
    setLoading(true);setLoginErr("");
    try{
      const created=await dbRpc("student_signup",{p_name:suggestName,p_pw:loginPw,p_source:"bias",p_branch:signupBranch});
      if(created.paused){setPaused(true);setPauseBypass(false);setLoading(false);return;}
      if(!created.ok){setLoginErr("이미 사용 중인 이름이에요. 다른 이름으로 시도해주세요.");setLoading(false);return;}
      setSuggestName("");setSignupBranch("");
      setLoginErr(`✅ '${suggestName}'(${created.branch||signupBranch}점)으로 가입 신청 완료. 원장님 승인 후 이용 가능합니다.`);
    }catch(e:any){setLoginErr("오류: "+e.message);}
    setLoading(false);
  }

  async function handleSubmit(){
    if(!allFilled||!user)return;
    setLoading(true);
    const inout_times=Object.fromEntries(INOUT_COURSES.map(c=>[c.id,{
      in:toSec(inout[c.id].inM,inout[c.id].inS),
      out:toSec(inout[c.id].outM,inout[c.id].outS),
      elapsed:r1(getInoutSec(c.id)),
    }]));
    const body={
      student_name:user.name,
      record_date:recDate,
      date:isoToKR(recDate),
      obstacle_laps:lapSecs.slice(0,nL),
      inout_times,
      total_time:r1(finalTime),
      total_sec:r1(finalTime),
      move_time:r1(moveTime||0),
      passed:finalTime<=passSecOf(mtype),
      measure_type:mtype,
      ratings,
      memo,
      source:"bias",
      academy_code:"bias",
    };
    try{
      const result=await dbPost("records",body);
      const newEntry={...body,...(result?.[0]||{}),id:result?.[0]?.id||Date.now()};
      setMyHist(h=>[newEntry,...h]);
      setSubmitted(newEntry);
    } catch(e:any){
      alert("저장 실패: "+e.message);
    }
    setLoading(false);
  }

  function resetForm(){
    setLaps(Array(6).fill(null).map(()=>({m:"",s:""})));
    setInout(Object.fromEntries(INOUT_COURSES.map(c=>[c.id,{inM:"",inS:"",outM:"",outS:""}])));
    setRatings({});setMemo("");setSubmitted(null);setRecDate(todayISO());
  }

  // 기록 수정 후 상태 업데이트
  const handleMyHistUpdate=(updated:any)=>{
    setMyHist(prev=>prev.map(r=>r.id===updated.id?updated:r));
  };
  const handleAllHistUpdate=(updated:any)=>{
    setAllHist(prev=>prev.map(r=>r.id===updated.id?updated:r));
  };

  const inBranch=(x:any)=>adminBranch==="전체"||brOf(x)===adminBranch;
  const approvedStudents=allStudents.filter(s=>(s.status==="approved"||!s.status)&&inBranch(s)).sort((a,b)=>{
    const la=allHist.filter(r=>r.student_name===a.name).map(r=>r.created_at).sort().pop()||"";
    const lb=allHist.filter(r=>r.student_name===b.name).map(r=>r.created_at).sort().pop()||"";
    return lb.localeCompare(la);
  });
  const pendingStudents=allStudents.filter(s=>s.status==="pending"&&inBranch(s));
  const branchHist=adminBranch==="전체"?allHist:allHist.filter(r=>brOf(r)===adminBranch);
  const setStudentsBranch=async(ids:string[],br:Branch)=>{
    if(!ids.length)return false;
    await adm("admin_set_branch",{p_ids:ids,p_branch:br});
    setAllStudents(prev=>prev.map(s=>ids.includes(s.id)?{...s,branch:br,class_name:brOf(s)===br?s.class_name:null}:s));
    return true;
  };
  const branchPick=(dark:boolean)=>(
    <div style={{display:"flex",gap:8,marginTop:8}}>
      {BRANCHES.map(b=>(
        <button key={b} type="button" onClick={()=>{setSignupBranch(b);setLoginErr("");}}
          style={{flex:1,padding:"10px 8px",borderRadius:10,fontSize:14,fontWeight:700,cursor:"pointer",
            border:`1.5px solid ${signupBranch===b?PC.primary:dark?"rgba(255,255,255,0.3)":PC.border}`,
            background:signupBranch===b?PC.primary:dark?"transparent":PC.white,
            color:signupBranch===b?PC.white:dark?"#fff":PC.text}}>{signupBranch===b?"✓ ":""}{b}점</button>
      ))}
    </div>
  );
  const stuNames=approvedStudents.map(s=>s.name);
  const activeStu=adminStu||stuNames[0]||"";

  if(paused&&!(user?.isAdmin&&ownerPw)&&!pauseBypass) return <PausedScreen onSecret={pw=>{setOwnerPw(pw);setPauseBypass(true);setScreen("login");setUser(null);}}/>;

  if(screen==="login") return(
    <div style={{fontFamily:"'Apple SD Gothic Neo',sans-serif",minHeight:"100vh",background:"#0f2044",display:"flex",alignItems:"center",justifyContent:"center",padding:"2rem 1rem"}}>
      <div style={{width:"100%",maxWidth:420}}>
        <div style={{textAlign:"center",marginBottom:32}}>
          <div style={{display:"flex",justifyContent:"center",marginBottom:16}}><LogoBox size={72} fs={32}/></div>
          <h1 style={{fontSize:22,fontWeight:800,color:"#ffffff",margin:"0 0 6px"}}>{APP_TITLE}</h1>
          <p style={{fontSize:14,color:"rgba(255,255,255,0.7)",margin:0}}>{APP_SUBTITLE}</p>
        </div>
        <div style={{...card,padding:"1.5rem"}}>
          <div style={{fontSize:13,color:PC.textSub,textAlign:"center",marginBottom:16,background:PC.borderLight,borderRadius:8,padding:"8px"}}>
            처음 오신 분은 가입 신청 후 <b>원장님 승인</b> 이후 이용 가능해요
          </div>
          <label style={{fontSize:13,color:PC.textSub,marginBottom:4,display:"block",fontWeight:500}}>이름</label>
          <input style={{...inSt,marginBottom:12}} placeholder="이름 입력" value={loginName} onChange={e=>{setLoginName(e.target.value);setSuggestName("");setNeedBranch(false);setSignupBranch("");}}/>
          <label style={{fontSize:13,color:PC.textSub,marginBottom:4,display:"block",fontWeight:500}}>비밀번호</label>
          <input type="password" style={inSt} placeholder="비밀번호 입력" value={loginPw} onChange={e=>setLoginPw(e.target.value)} onKeyDown={e=>e.key==="Enter"&&handleLogin()}/>
          {needBranch&&<div style={{marginTop:12,padding:"12px",background:PC.primaryLight,borderRadius:10}}>
            <p style={{fontSize:13,color:PC.text,margin:0,fontWeight:600}}>처음 오셨네요! 다니는 지점을 골라 주세요</p>
            {branchPick(false)}
          </div>}
          {loginErr&&<p style={{fontSize:13,color:loginErr.startsWith("✅")?PC.success:PC.danger,marginTop:8,marginBottom:0}}>{loginErr}</p>}
          {suggestName&&<div style={{marginTop:10,padding:"10px 12px",background:"rgba(255,255,255,0.06)",borderRadius:8,border:"1px solid rgba(255,255,255,0.14)"}}>
            <p style={{fontSize:12,color:PC.textSub,margin:"0 0 4px"}}>혹시 처음 오신 동명이인이신가요? 다니는 지점을 고르고 가입해 주세요</p>
            {branchPick(false)}
            <button onClick={handleSignupSuggest} disabled={loading||!signupBranch} style={{fontSize:13,background:"#3b82f6",color:"#fff",border:"none",borderRadius:6,padding:"7px 14px",cursor:"pointer",fontWeight:600,marginTop:8,opacity:signupBranch?1:0.45}}>'{suggestName}'으로 새로 가입하기</button>
          </div>}
        </div>
        <button onClick={handleLogin} disabled={loading||(needBranch&&!signupBranch)} style={{...btnPrimary,marginTop:8,opacity:needBranch&&!signupBranch?0.5:1}}>{loading?"확인 중...":needBranch?(signupBranch?`${signupBranch}점으로 가입 신청`:"지점을 고르면 가입 신청돼요"):"로그인 / 가입"}</button>
        <p style={{fontSize:12,color:PC.textLight,textAlign:"center",marginTop:16}}>원장님은 마스터 비밀번호로 로그인하세요</p>
        <InstallHint/>
      </div>
    </div>
  );

  if(screen==="admin") return(
    <div style={{fontFamily:"'Apple SD Gothic Neo',sans-serif",minHeight:"100vh",background:PC.bg,paddingBottom:"2rem"}}>
      <div style={hdrSt}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",paddingTop:"1rem",paddingBottom:"0.75rem"}}>
          <div style={{display:"flex",alignItems:"center",gap:10}}>
            <div onClick={onLogoTap} style={{cursor:"default",userSelect:"none",WebkitUserSelect:"none"}}><LogoBox/></div>
            <div><div style={{fontSize:15,fontWeight:800,color:PC.text}}>{APP_TITLE}</div><div style={{fontSize:12,color:PC.textSub}}>관리자</div></div>
          </div>
          <div style={{display:"flex",gap:6}}>
            {refreshBtn}
            {ownerPw&&<button onClick={()=>doPause(ownerPw)} style={{fontSize:13,fontWeight:700,color:paused?PC.white:PC.textSub,background:paused?PC.danger:PC.white,border:`1px solid ${paused?PC.danger:PC.border}`,borderRadius:8,padding:"6px 10px",cursor:"pointer",whiteSpace:"nowrap"}}>{paused?"▶ 다시 열기":"⏸ 일시정지"}</button>}
            <button onClick={()=>{setScreen("login");setUser(null);setLoginName("");setLoginPw("");setMasterPw("");HR_PW="";setMoveMode(false);setMoveSel([]);setAdminBranch("전체");setPauseBypass(false);setOwnerPw("");setTrialLoaded(false);setTrialGuests([]);setTrialHist([]);setTrialSel("");setTrialSaved(null);}} style={{fontSize:13,color:PC.textSub,background:PC.white,border:`1px solid ${PC.border}`,borderRadius:8,padding:"6px 12px",cursor:"pointer",whiteSpace:"nowrap"}}>로그아웃</button>
          </div>
        </div>
      </div>
      {paused&&<div style={{background:PC.danger,color:PC.white,fontSize:13,fontWeight:600,padding:"8px 1.25rem",textAlign:"center"}}>⏸ 앱 일시정지 중 — 학생·다른 관리자에게는 오류 화면이 보여요. 다시 열려면 오른쪽 위 [▶ 다시 열기]</div>}
      {ownerModal&&<OwnerPwModal mode={ownerModal} onSubmit={submitOwner} onClose={()=>setOwnerModal(null)}/>}
      {/* 관리자 탭 */}
      <div style={{display:"flex",gap:0,padding:"0 1.25rem",borderBottom:`1px solid ${PC.border}`,background:PC.white,overflowX:"auto",WebkitOverflowScrolling:"touch"}}>
        {(["records","classes","trial","external","academy"] as const).map(t=>(
          <button key={t} onClick={async()=>{
            setAdminTab(t);setMoveMode(false);setMoveSel([]);
            if(t==="classes"&&adminBranch==="전체")setAdminBranch("의정부");
            if(t==="external"||t==="academy"){setExtStu("");setExtSearch("");setExtLocFilter("");}
            if(t==="trial"&&!trialLoaded)loadTrial();
            if((t==="external"||t==="academy")&&!extLoaded){
              const [stus,recs,acads]=await Promise.all([
                dbGet("students","source=eq.external&order=created_at.desc"),
                dbGetAll("records","source=eq.external&order=created_at.desc,id.asc"),
                dbGet("academies","order=created_at.asc"),
              ]);
              setExtStudents(Array.isArray(stus)?stus:[]);
              setExtHist(Array.isArray(recs)?recs:[]);
              setAcademies(Array.isArray(acads)?acads:[]);
              setExtLoaded(true);
            }
          }}
            style={{padding:"10px 14px",whiteSpace:"nowrap",flexShrink:0,border:"none",background:"none",fontSize:13,fontWeight:adminTab===t?700:400,color:adminTab===t?PC.primary:PC.textSub,borderBottom:adminTab===t?`2px solid ${PC.primary}`:"2px solid transparent",cursor:"pointer",marginBottom:-1}}>
            {t==="records"?"📋 전체 기록":t==="classes"?"🏫 반 관리":t==="trial"?"🆓 무료 측정":t==="external"?"🌐 공개 회원":"🏢 학원 전용"}
          </button>
        ))}
      </div>
      <div style={{padding:"1.25rem"}}>
        {/* 통계 */}
        {adminTab!=="external"&&adminTab!=="academy"&&adminTab!=="trial"&&(
          <div style={{display:"flex",gap:6,marginBottom:10}}>
            {((adminTab==="classes"?BRANCHES:["전체",...BRANCHES]) as ("전체"|Branch)[]).map(b=>{
              const n=allStudents.filter(s=>(s.status==="approved"||!s.status)&&(b==="전체"||brOf(s)===b)).length;
              const pend=allStudents.filter(s=>s.status==="pending"&&(b==="전체"||brOf(s)===b)).length;
              const on=adminBranch===b;
              return <button key={b} onClick={()=>{setAdminBranch(b);setAdminStu("");setMoveSel([]);}}
                style={{flex:1,padding:"9px 6px",borderRadius:10,border:`1.5px solid ${on?PC.primary:PC.border}`,background:on?PC.primary:PC.white,color:on?PC.white:PC.text,fontSize:14,fontWeight:on?700:500,cursor:"pointer"}}>
                {b==="전체"?"전체":`${b}점`} <span style={{fontSize:12,opacity:0.8}}>{n}</span>
                {pend>0&&<span style={{marginLeft:4,fontSize:11,fontWeight:700,padding:"1px 6px",borderRadius:10,background:PC.danger,color:PC.white}}>대기 {pend}</span>}</button>;
            })}
          </div>
        )}
        {adminTab!=="external"&&adminTab!=="academy"&&adminTab!=="trial"&&(
          <div style={{...card,display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:12}}>
            <span style={{fontSize:13,color:PC.textSub}}>승인 <b style={{color:PC.text}}>{approvedStudents.length}명</b> · 기록 <b style={{color:PC.text}}>{branchHist.length}개</b></span>
            {pendingStudents.length>0&&<span style={{background:PC.danger,color:PC.white,borderRadius:20,padding:"3px 10px",fontSize:12,fontWeight:700}}>대기 {pendingStudents.length}명</span>}
          </div>
        )}

        {/* 외부 회원 탭 */}
        {(adminTab==="external"||adminTab==="academy")&&(()=>{
          const isAcademyTab=adminTab==="academy";
          const academyList=academies.filter((a:any)=>a.code!=="bias");
          const curAcademy=academyList.find((a:any)=>a.code===selAcademy)||academyList[0];
          const approvedAll=extStudents.filter(s=>s.status==="approved"||!s.status);
          const approved=isAcademyTab
            ?approvedAll.filter(s=>curAcademy&&s.academy_code===curAcademy.code)
            :approvedAll.filter(s=>(s.academy_code||"bias")==="bias");
          const recsOf=(s:any)=>extHist.filter(h=>h.student_name===s.name&&(h.academy_code||"bias")===(s.academy_code||"bias"));
          const latestRec=(s:any)=>{const r=recsOf(s);return r.length?r[0].created_at||"":"";}
          const allLocs=[...new Set(approved.flatMap(s=>recsOf(s)).map((h:any)=>h.location).filter(Boolean))].sort() as string[];
          const locFiltered=extLocFilter?approved.filter(s=>recsOf(s).some(h=>h.location===extLocFilter)):approved;
          const sortedStudents=[...locFiltered].sort((a,b)=>latestRec(b).localeCompare(latestRec(a)));
          const filtered=sortedStudents.filter(s=>s.name.includes(extSearch));
          const activeS=filtered.find(s=>s.id===extStu)||filtered[0];
          const activeName=activeS?.name||"";
          return(
            <div>
              <div style={{...card,display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:12}}>
                <span style={{fontSize:13,color:PC.textSub}}>{isAcademyTab?(curAcademy?.name||"학원 전용"):"공개 회원"} <b style={{color:PC.text}}>{approved.length}명</b>{extLocFilter&&<span style={{color:PC.primary}}> · {extLocFilter} {filtered.length}명</span>}</span>
                <button onClick={async()=>{
                  const [stus,recs,acads]=await Promise.all([
                    dbGet("students","source=eq.external&order=created_at.desc"),
                    dbGetAll("records","source=eq.external&order=created_at.desc,id.asc"),
                    dbGet("academies","order=created_at.asc"),
                  ]);
                  setExtStudents(Array.isArray(stus)?stus:[]);
                  setExtHist(Array.isArray(recs)?recs:[]);
                  setAcademies(Array.isArray(acads)?acads:[]);
                }} style={{fontSize:12,padding:"4px 10px",borderRadius:8,border:`1px solid ${PC.border}`,background:PC.white,cursor:"pointer",color:PC.textSub}}>새로고침</button>
              </div>
              {isAcademyTab&&extLoaded&&academyList.length>0&&(
                <div style={{display:"flex",gap:6,flexWrap:"wrap",marginBottom:12}}>
                  {academyList.map((a:any)=>(
                    <button key={a.code} onClick={()=>{setSelAcademy(a.code);setExtStu("");setExtSearch("");setExtLocFilter("");}}
                      style={{fontSize:13,padding:"6px 14px",borderRadius:20,border:`1.5px solid ${curAcademy?.code===a.code?PC.primary:PC.border}`,background:curAcademy?.code===a.code?PC.primary:PC.white,color:curAcademy?.code===a.code?PC.white:PC.text,fontWeight:curAcademy?.code===a.code?700:500,cursor:"pointer"}}>
                      🏢 {a.name}
                    </button>
                  ))}
                </div>
              )}
              {!extLoaded
                ?<div style={{textAlign:"center",color:PC.textSub,padding:"2rem 0"}}>불러오는 중...</div>
                :isAcademyTab&&academyList.length===0
                  ?<div style={{textAlign:"center",color:PC.textSub,padding:"2rem 0",fontSize:14}}>전용 링크 학원이 아직 없습니다.</div>
                :approved.length===0
                  ?<div style={{textAlign:"center",color:PC.textSub,padding:"2rem 0",fontSize:14}}>{isAcademyTab?"이 학원에 가입한 회원이 없습니다.":"공개 가입 회원이 없습니다."}</div>
                  :<>
                    {allLocs.length>0&&(
                      <div style={{display:"flex",gap:6,flexWrap:"wrap",marginBottom:10}}>
                        <button onClick={()=>{setExtLocFilter("");setExtStu("");}} style={{fontSize:12,padding:"5px 12px",borderRadius:20,border:`1.5px solid ${!extLocFilter?PC.primary:PC.border}`,background:!extLocFilter?PC.primary:PC.white,color:!extLocFilter?PC.white:PC.textSub,cursor:"pointer",fontWeight:!extLocFilter?700:400}}>전체</button>
                        {allLocs.map(loc=>(
                          <button key={loc} onClick={()=>{setExtLocFilter(extLocFilter===loc?"":loc);setExtStu("");}} style={{fontSize:12,padding:"5px 12px",borderRadius:20,border:`1.5px solid ${extLocFilter===loc?PC.primary:PC.border}`,background:extLocFilter===loc?PC.primary:PC.white,color:extLocFilter===loc?PC.white:PC.text,cursor:"pointer",fontWeight:extLocFilter===loc?700:400}}>
                            📍 {loc}
                          </button>
                        ))}
                      </div>
                    )}
                    <div style={{position:"relative",marginBottom:8}}>
                      <span style={{position:"absolute",left:12,top:"50%",transform:"translateY(-50%)",fontSize:15,pointerEvents:"none"}}>🔍</span>
                      <input placeholder="이름으로 검색..." value={extSearch}
                        onChange={e=>{setExtSearch(e.target.value);setExtStu("");}}
                        style={{...inSt,paddingLeft:36}}/>
                      {extSearch&&<button onClick={()=>{setExtSearch("");setExtStu("");}} style={{position:"absolute",right:10,top:"50%",transform:"translateY(-50%)",background:"none",border:"none",fontSize:16,cursor:"pointer",color:PC.textSub}}>✕</button>}
                    </div>
                    <div style={{display:"flex",gap:6,flexWrap:"wrap",marginBottom:12}}>
                      {filtered.map((s:any)=>(
                        <div key={s.id} style={{display:"flex",alignItems:"center",gap:2}}>
                          <button onClick={()=>setExtStu(s.id)}
                            style={{padding:"6px 12px",borderRadius:20,border:`1.5px solid ${activeS?.id===s.id?PC.primary:PC.border}`,background:activeS?.id===s.id?PC.primary:PC.white,color:activeS?.id===s.id?PC.white:PC.text,fontSize:13,fontWeight:activeS?.id===s.id?700:400,cursor:"pointer"}}>
                            {s.name}
                          </button>
                          <button onClick={async()=>{
                            if(!confirm(`${s.name}님을 탈퇴시킬까요?\n기록은 유지됩니다.`))return;
                            await adm("admin_delete_student",{p_id:s.id});
                            setExtStudents(prev=>prev.filter(x=>x.id!==s.id));
                            if(extStu===s.id)setExtStu("");
                          }} style={{padding:"3px 6px",borderRadius:8,border:"none",background:"none",color:PC.textLight,fontSize:13,cursor:"pointer"}} title="탈퇴">🗑️</button>
                        </div>
                      ))}
                    </div>
                    {activeName&&<HistoryList records={recsOf(activeS)} onUpdate={u=>setExtHist(prev=>prev.map(r=>r.id===u.id?u:r))} isAdmin={true}/>}
                  </>
              }
            </div>
          );
        })()}

        {/* 반 관리 탭 */}
        {adminTab==="classes"&&(()=>{
          const allBoxes=[...classes,"__미배정__"];
          return(
            <div>
              <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:14,flexWrap:"wrap"}}>
                <button onClick={()=>{
                  const name=prompt(`${classBranch}점에 새 반 이름을 입력하세요:`);
                  if(!name||!name.trim())return;
                  const nm=name.trim();
                  if(classes.includes(nm)){alert("이미 있는 반 이름입니다.");return;}
                  adm("admin_class_add",{p_name:nm,p_branch:classBranch}).then((ok:boolean)=>{if(ok)setClassRows(prev=>[...prev,{name:nm,branch:classBranch}]);else alert("이미 있는 반 이름입니다.");}).catch((e:any)=>alert("반 추가 실패: "+e.message));
                }} style={{padding:"7px 16px",borderRadius:20,border:`1.5px solid ${PC.primary}`,background:PC.white,color:PC.primary,fontSize:13,fontWeight:700,cursor:"pointer"}}>+ 반 추가</button>
                <input
                  type="text"
                  placeholder="🔍 학생 이름 검색..."
                  value={classSearch}
                  onChange={e=>setClassSearch(e.target.value)}
                  style={{padding:"7px 12px",borderRadius:20,border:`1.5px solid ${PC.border}`,fontSize:13,outline:"none",flex:1,minWidth:160,color:PC.text,background:PC.white}}
                />
                {classSearch&&<button onClick={()=>setClassSearch("")} style={{padding:"4px 8px",borderRadius:12,border:"none",background:PC.borderLight,color:PC.textSub,fontSize:12,cursor:"pointer"}}>✕</button>}
                <span style={{fontSize:12,color:PC.textSub}}>학생 칩을 드래그해서 반으로 옮기세요</span>
              </div>
              <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(200px,1fr))",gap:12}}>
                {allBoxes.map(cls=>{
                  const isUnassigned=cls==="__미배정__";
                  const label=isUnassigned?"미배정":cls;
                  const students=approvedStudents.filter((s:any)=>isUnassigned?(s.class_name==null||s.class_name===""):s.class_name===cls);
                  const isOver=dragOverClass===cls;
                  return(
                    <div key={cls}
                      onDragOver={e=>{e.preventDefault();setDragOverClass(cls);}}
                      onDragLeave={()=>setDragOverClass(null)}
                      onDrop={async()=>{
                        if(!dragStudentId)return;
                        await moveStudentToClass(dragStudentId,isUnassigned?null:cls);
                        setDragStudentId(null);setDragOverClass(null);
                      }}
                      style={{background:isOver?PC.primaryLight:PC.white,border:`2px solid ${isOver?PC.primary:isUnassigned?"#d1d5db":PC.border}`,borderRadius:12,padding:"12px",minHeight:120,transition:"all 0.15s"}}>
                      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:10}}>
                        <span style={{fontSize:13,fontWeight:700,color:isUnassigned?PC.textSub:PC.text}}>{label} <span style={{fontWeight:400,color:PC.textLight}}>({students.length}명)</span></span>
                        {!isUnassigned&&(
                          <div style={{display:"flex",gap:4}}>
                            <button onClick={()=>{
                              const newName=prompt("반 이름 수정:",cls);
                              if(!newName||!newName.trim()||newName.trim()===cls)return;
                              if(classes.includes(newName.trim())){alert("이미 있는 반 이름입니다.");return;}
                              const nn=newName.trim();
                              adm("admin_class_rename",{p_old:cls,p_new:nn,p_branch:classBranch}).then((ok:boolean)=>{
                                if(!ok){alert("반 이름을 바꾸지 못했어요.");return;}
                                setClassRows(prev=>prev.map(c=>c.branch===classBranch&&c.name===cls?{...c,name:nn}:c));
                                setAllStudents(prev=>prev.map(s=>brOf(s)===classBranch&&s.class_name===cls?{...s,class_name:nn}:s));
                              }).catch((e:any)=>alert("반 이름 변경 실패: "+e.message));
                            }} style={{fontSize:11,padding:"2px 6px",borderRadius:6,border:`1px solid ${PC.border}`,background:"none",cursor:"pointer",color:PC.textSub}}>수정</button>
                            {students.length===0&&<button onClick={()=>{
                              if(!confirm(`${classBranch}점 "${cls}" 반을 삭제할까요?`))return;
                              adm("admin_class_delete",{p_name:cls,p_branch:classBranch}).then(()=>setClassRows(prev=>prev.filter(c=>!(c.branch===classBranch&&c.name===cls)))).catch((e:any)=>alert("반 삭제 실패: "+e.message));
                            }} style={{fontSize:11,padding:"2px 6px",borderRadius:6,border:`1px solid ${PC.border}`,background:"none",cursor:"pointer",color:PC.danger}}>삭제</button>}
                          </div>
                        )}
                      </div>
                      <div style={{display:"flex",flexWrap:"wrap",gap:5}}>
                        {students.map((s:any)=>{
                          const matched=classSearch.trim()&&s.name.includes(classSearch.trim());
                          const dimmed=classSearch.trim()&&!matched;
                          return(
                            <div key={s.id} draggable
                              onDragStart={e=>{e.dataTransfer.effectAllowed="move";setDragStudentId(s.id);}}
                              onDragEnd={()=>{setDragStudentId(null);setDragOverClass(null);}}
                              onClick={()=>setClassViewStu(prev=>prev===s.name?null:s.name)}
                              style={{fontSize:12,padding:"4px 10px",borderRadius:20,background:matched?"#fef08a":classViewStu===s.name?PC.primary:PC.borderLight,color:matched?"#713f12":classViewStu===s.name?PC.white:PC.text,cursor:"pointer",userSelect:"none",border:`1px solid ${matched?"#eab308":classViewStu===s.name?PC.primary:PC.border}`,opacity:dimmed?0.25:dragStudentId===s.id?0.4:1,fontWeight:matched?700:400,transition:"opacity 0.15s"}}>
                              {s.name}
                            </div>
                          );
                        })}
                        {students.length===0&&<span style={{fontSize:12,color:PC.textLight,padding:"4px 0"}}>여기에 드롭하세요</span>}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}

        {/* 승인 대기 섹션 */}
        {adminTab==="records"&&pendingStudents.length>0&&(
          <div style={{...card,border:`1.5px solid ${PC.danger}30`,marginBottom:14}}>
            <div style={{fontWeight:700,fontSize:14,color:PC.danger,marginBottom:10}}>⏳ 승인 대기 중</div>
            {pendingStudents.map((s:any)=>(
              <div key={s.id} style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"8px 0",borderBottom:`1px solid ${PC.borderLight}`}}>
                <span style={{fontSize:14,fontWeight:600,color:PC.text,display:"flex",alignItems:"center",gap:6}}>{s.name}
                  <button title="눌러서 지점 변경" onClick={async()=>{
                    const to:Branch=brOf(s)==="안양"?"의정부":"안양";
                    if(!confirm(`${s.name}님 지점을 ${to}점으로 바꿀까요?`))return;
                    try{await setStudentsBranch([s.id],to);}catch(e:any){alert("지점 변경 실패: "+e.message);}
                  }} style={{fontSize:11,padding:"2px 8px",borderRadius:12,border:`1px solid ${PC.border}`,background:brOf(s)==="안양"?"#fef3c7":PC.borderLight,color:PC.textSub,cursor:"pointer",fontWeight:600}}>{brOf(s)}점 ⇄</button>
                </span>
                <div style={{display:"flex",gap:6}}>
                  <button onClick={async()=>{
                    await adm("admin_set_status",{p_id:s.id,p_status:"approved"});
                    setAllStudents(prev=>prev.map(x=>x.id===s.id?{...x,status:"approved"}:x));
                  }} style={{padding:"5px 12px",borderRadius:8,border:"none",background:PC.success,color:PC.white,fontSize:13,fontWeight:700,cursor:"pointer"}}>✓ 승인</button>
                  <button onClick={async()=>{
                    if(!confirm(`${s.name}님의 가입을 거절할까요?`))return;
                    await adm("admin_delete_student",{p_id:s.id});
                    setAllStudents(prev=>prev.filter(x=>x.id!==s.id));
                  }} style={{padding:"5px 12px",borderRadius:8,border:"none",background:PC.dangerLight,color:PC.danger,fontSize:13,fontWeight:700,cursor:"pointer"}}>✕ 거절</button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* 승인된 회원 목록 */}
        {adminTab==="trial"&&(()=>{
          const copyLink=async()=>{
            const msg=`[BIAS 체력학원] 순환식 무료 측정 기록이 나왔어요!\n아래 링크에서 이름과 전화번호 뒷자리 4자리로 조회하세요.\n${TRIAL_LINK()}`;
            try{await navigator.clipboard.writeText(msg);alert("조회 링크 문자를 복사했어요. 문자에 붙여넣기 하세요.");}
            catch{prompt("아래 내용을 복사하세요",msg);}
          };
          const startMeasure=async()=>{
            const nm=trialName.trim();
            if(!nm||!/^\d{4}$/.test(trialP4)){alert("이름과 전화번호 뒷자리 4자리를 입력하세요.");return;}
            try{
              const id=await adm("admin_trial_guest",{p_name:nm,p_phone4:trialP4});
              const g={id,name:nm,phone4:trialP4};
              setTrialGuests(p=>p.some(x=>x.id===id)?p:[{...g,created_at:new Date().toISOString()},...p]);
              setTrialSel(id);setTrialMeasure(g);
            }catch(e:any){alert("등록 실패: "+e.message);}
          };
          const cnt=(id:string)=>trialHist.filter(r=>r.guest_id===id).length;
          const list=trialGuests.filter(g=>!trialSearch||g.name.includes(trialSearch)||g.phone4.includes(trialSearch));
          const selG=trialGuests.find(g=>g.id===trialSel);
          const small:any={...inSt,padding:"10px 12px"};
          return(
            <>
              <div style={{...card,marginBottom:12}}>
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8}}>
                  <b style={{fontSize:14,color:PC.text}}>🆓 새로 측정</b>
                  <button onClick={copyLink} style={{fontSize:12,padding:"5px 10px",borderRadius:20,border:`1px solid ${PC.border}`,background:PC.white,color:PC.primary,fontWeight:700,cursor:"pointer"}}>🔗 조회 링크 복사</button>
                </div>
                <div style={{display:"flex",gap:6}}>
                  <input value={trialName} onChange={e=>setTrialName(e.target.value)} placeholder="이름" style={{...small,flex:3}}/>
                  <input value={trialP4} inputMode="numeric" maxLength={4} onChange={e=>setTrialP4(e.target.value.replace(/\D/g,"").slice(0,4))} placeholder="뒷자리 4" style={{...small,flex:2,letterSpacing:2}}/>
                </div>
                <button onClick={startMeasure} style={{width:"100%",marginTop:8,padding:"12px",borderRadius:10,border:"none",background:PC.primary,color:PC.white,fontSize:14,fontWeight:700,cursor:"pointer"}}>⏱️ 측정하기</button>
                <div style={{fontSize:12,color:PC.textSub,marginTop:6}}>가입 없이 바로 측정해요. 무료 측정 기록은 정식 학생 기록·합격률과 따로 관리돼요.</div>
              </div>
              {trialSaved&&(
                <div style={{...card,border:`1.5px solid ${PC.success}`,background:PC.successLight,display:"flex",justifyContent:"space-between",alignItems:"center",gap:8}}>
                  <span style={{fontSize:13,color:"#137333"}}>✅ <b>{trialSaved.name}</b> 기록 저장됨 · 링크를 문자로 보내주세요</span>
                  <button onClick={()=>{copyLink();setTrialSaved(null);}} style={{flexShrink:0,fontSize:12,padding:"6px 10px",borderRadius:8,border:"none",background:PC.success,color:PC.white,fontWeight:700,cursor:"pointer"}}>링크 복사</button>
                </div>
              )}
              <div style={{position:"relative",marginBottom:8}}>
                <span style={{position:"absolute",left:12,top:"50%",transform:"translateY(-50%)",fontSize:15,pointerEvents:"none"}}>🔍</span>
                <input placeholder="이름·뒷자리로 검색..." value={trialSearch} onChange={e=>setTrialSearch(e.target.value)} style={{...inSt,paddingLeft:36}}/>
              </div>
              {!trialLoaded?<div style={{textAlign:"center",color:PC.textSub,padding:"1.5rem 0",fontSize:14}}>불러오는 중…</div>
              :list.length===0?<div style={{textAlign:"center",color:PC.textSub,padding:"1.5rem 0",fontSize:14}}>{trialSearch?"검색 결과가 없어요.":"아직 무료 측정한 사람이 없어요."}</div>
              :<div style={{display:"flex",gap:6,flexWrap:"wrap",marginBottom:12}}>
                {list.map(g=>{const on=g.id===trialSel;return(
                  <button key={g.id} onClick={()=>setTrialSel(g.id)} style={{padding:"6px 12px",borderRadius:20,border:`1.5px solid ${on?PC.primary:PC.border}`,background:on?PC.primary:PC.white,color:on?PC.white:PC.text,fontSize:13,fontWeight:on?700:400,cursor:"pointer"}}>
                    {g.name}<span style={{fontSize:11,marginLeft:4,opacity:0.75}}>{g.phone4}</span>{cnt(g.id)>0&&<span style={{fontSize:11,marginLeft:4,opacity:0.75}}>· {cnt(g.id)}회</span>}
                  </button>);})}
              </div>}
              {selG&&(<>
                <button onClick={()=>setTrialMeasure(selG)} style={{width:"100%",padding:"11px",borderRadius:10,border:`1.5px solid ${PC.primary}`,background:PC.white,color:PC.primary,fontSize:14,fontWeight:700,cursor:"pointer",marginBottom:10}}>⏱️ {selG.name}({selG.phone4}) 다시 측정하기</button>
                {cnt(selG.id)===0?<div style={{textAlign:"center",color:PC.textSub,padding:"1rem 0",fontSize:13}}>아직 기록이 없어요.</div>
                :<HistoryList records={trialHist.filter(r=>r.guest_id===selG.id)} onUpdate={u=>setTrialHist(p=>p.map(x=>x.id===u.id?u:x))} isAdmin={true}/>}
              </>)}
              {trialMeasure&&<MeasureModal studentName={trialMeasure.name} source="trial" academyCode="bias" withLocation={false} halfEnabled={HALF_ACADEMIES.includes("bias")} voicePw={masterPw} extra={{guest_id:trialMeasure.id}} onClose={()=>setTrialMeasure(null)} onSaved={rec=>{setTrialHist(p=>[rec,...p]);setTrialSaved(trialMeasure);setTrialSel(trialMeasure.id);}}/>}
            </>
          );
        })()}
        {adminTab==="records"&&(()=>{
          const filteredStudents=approvedStudents.filter(s=>s.name.includes(adminSearch));
          const activeName=filteredStudents.find(s=>s.name===activeStu)?activeStu:(filteredStudents[0]?.name||"");
          const doMove=async(to:Branch)=>{
            const ids=moveSel.filter(id=>allStudents.find(s=>s.id===id&&brOf(s)!==to));
            if(!ids.length){alert(`선택한 학생이 모두 이미 ${to}점이에요.`);return;}
            if(!confirm(`${ids.length}명을 ${to}점으로 옮길까요?\n\n· 반은 미배정이 돼요 (${to}점 반에 다시 넣어 주세요)\n· 지금까지의 기록은 원래 지점 기록으로 남아요`))return;
            try{await setStudentsBranch(ids,to);setMoveSel([]);setMoveMode(false);alert(`${ids.length}명을 ${to}점으로 옮겼어요.`);}
            catch(e:any){alert("지점 이동 실패: "+e.message);}
          };
          return(
            <>
              <div style={{display:"flex",justifyContent:"flex-end",gap:6,marginBottom:8}}>
                {masterPw&&HR_PW&&!moveMode&&<button onClick={()=>setHrBatch(true)}
                  style={{fontSize:13,padding:"6px 12px",borderRadius:20,border:"1.5px solid #f4b6b0",background:"#fce8e6",color:"#a50e0e",cursor:"pointer",fontWeight:600}}>❤️ 심박 사진 한꺼번에</button>}
                <button onClick={()=>{setMoveMode(m=>!m);setMoveSel([]);}}
                  style={{fontSize:13,padding:"6px 12px",borderRadius:20,border:`1.5px solid ${moveMode?PC.danger:PC.border}`,background:PC.white,color:moveMode?PC.danger:PC.textSub,cursor:"pointer",fontWeight:600}}>
                  {moveMode?"지점 이동 취소":"🔁 지점 이동"}</button>
              </div>
              {moveMode&&(
                <div style={{...card,border:`1.5px solid ${PC.primary}`,marginBottom:10,position:"sticky",top:8,zIndex:5}}>
                  <div style={{fontSize:13,color:PC.text,marginBottom:8}}>옮길 학생 이름을 눌러 고르세요 · <b>{moveSel.length}명 선택</b>
                    {filteredStudents.length>0&&<button onClick={()=>setMoveSel(filteredStudents.map(s=>s.id))} style={{marginLeft:8,fontSize:12,border:"none",background:"none",color:PC.primary,cursor:"pointer",padding:0}}>보이는 학생 모두 선택</button>}
                    {moveSel.length>0&&<button onClick={()=>setMoveSel([])} style={{marginLeft:8,fontSize:12,border:"none",background:"none",color:PC.textSub,cursor:"pointer",padding:0}}>선택 해제</button>}
                  </div>
                  <div style={{display:"flex",gap:8}}>
                    {BRANCHES.map(b=>(
                      <button key={b} disabled={!moveSel.length} onClick={()=>doMove(b)}
                        style={{flex:1,padding:"10px",borderRadius:8,border:"none",background:moveSel.length?PC.primary:PC.borderLight,color:moveSel.length?PC.white:PC.textLight,fontSize:14,fontWeight:700,cursor:moveSel.length?"pointer":"default"}}>{b}점으로 이동</button>
                    ))}
                  </div>
                </div>
              )}
              <div style={{position:"relative",marginBottom:8}}>
                <span style={{position:"absolute",left:12,top:"50%",transform:"translateY(-50%)",fontSize:15,pointerEvents:"none"}}>🔍</span>
                <input placeholder="이름으로 검색..." value={adminSearch}
                  onChange={e=>{setAdminSearch(e.target.value);setAdminStu("");}}
                  style={{...inSt,paddingLeft:36}}/>
                {adminSearch&&<button onClick={()=>{setAdminSearch("");setAdminStu("");}} style={{position:"absolute",right:10,top:"50%",transform:"translateY(-50%)",background:"none",border:"none",fontSize:16,cursor:"pointer",color:PC.textSub}}>✕</button>}
              </div>
              {filteredStudents.length===0
                ?<div style={{textAlign:"center",color:PC.textSub,padding:"2rem 0",fontSize:14}}>{adminSearch?`"${adminSearch}" 검색 결과가 없습니다.`:"아직 승인된 회원이 없습니다."}</div>
                :<>
                  <div style={{display:"flex",gap:6,flexWrap:"wrap",marginBottom:12}}>
                    {filteredStudents.map((s:any)=>(
                      <div key={s.id} style={{display:"flex",alignItems:"center",gap:2}}>
                        {moveMode?(()=>{const sel=moveSel.includes(s.id);return(
                          <button onClick={()=>setMoveSel(p=>sel?p.filter(x=>x!==s.id):[...p,s.id])}
                            style={{padding:"6px 12px",borderRadius:20,border:`1.5px solid ${sel?"#f59e0b":PC.border}`,background:sel?"#fef3c7":PC.white,color:PC.text,fontSize:13,fontWeight:sel?700:400,cursor:"pointer"}}>
                            {sel?"✓ ":""}{s.name}{adminBranch==="전체"&&<span style={{fontSize:10,marginLeft:4,color:PC.textSub}}>{brOf(s)}</span>}
                          </button>);})():(<>
                        <button onClick={()=>setAdminStu(s.name)}
                          style={{padding:"6px 12px",borderRadius:20,border:`1.5px solid ${activeName===s.name?PC.primary:PC.border}`,background:activeName===s.name?PC.primary:PC.white,color:activeName===s.name?PC.white:PC.text,fontSize:13,fontWeight:activeName===s.name?700:400,cursor:"pointer"}}>
                          {s.name}{adminBranch==="전체"&&brOf(s)==="안양"&&<span style={{fontSize:10,marginLeft:4,padding:"1px 5px",borderRadius:8,background:"#fef3c7",color:"#92400e",fontWeight:700}}>안양</span>}
                        </button>
                        <button onClick={async()=>{
                          const newPw=prompt(`${s.name}님의 새 비밀번호를 입력하세요:`);
                          if(!newPw||!newPw.trim())return;
                          await adm("admin_reset_password",{p_id:s.id,p_new:newPw.trim()});
                          alert(`${s.name}님 비밀번호가 변경됐습니다.`);
                        }} style={{padding:"3px 6px",borderRadius:8,border:"none",background:"none",color:PC.textSub,fontSize:13,cursor:"pointer"}} title="비밀번호 초기화">🔑</button>
                        <button onClick={async()=>{
                          if(!confirm(`${s.name}님을 탈퇴시킬까요?\n기록은 유지됩니다.`))return;
                          await adm("admin_delete_student",{p_id:s.id});
                          setAllStudents(prev=>prev.filter(x=>x.id!==s.id));
                          if(adminStu===s.name)setAdminStu("");
                        }} style={{padding:"3px 6px",borderRadius:8,border:"none",background:"none",color:PC.textLight,fontSize:13,cursor:"pointer"}} title="탈퇴">🗑️</button>
                        </>)}
                      </div>
                    ))}
                  </div>
                  {activeName&&!moveMode&&STOPWATCH_ACADEMIES.includes("bias")&&(
                    <button onClick={()=>setMeasureFor(activeName)} style={{width:"100%",padding:"12px",borderRadius:10,border:"none",background:PC.primary,color:PC.white,fontSize:14,fontWeight:700,cursor:"pointer",marginBottom:10}}>⏱️ {activeName} 측정하기</button>
                  )}
                  {measureFor&&<MeasureModal studentName={measureFor} source="bias" academyCode="bias" withLocation={false} halfEnabled={HALF_ACADEMIES.includes("bias")} voicePw={masterPw} onClose={()=>setMeasureFor(null)} onSaved={rec=>setAllHist(prev=>[rec,...prev])}/>}
                  {activeName&&!moveMode&&<HistoryList records={allHist.filter(h=>h.student_name===activeName)} onUpdate={handleAllHistUpdate} isAdmin={true}/>}
                </>
              }
            </>
          );
        })()}
      </div>
      {hrBatch&&<HrBatchModal records={[...allHist,...trialHist]} onClose={()=>setHrBatch(false)} onSaved={r=>{handleAllHistUpdate(r);setTrialHist(p=>p.map(x=>x.id===r.id?r:x));}}/>}
      {classViewStu&&(
        <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.45)",zIndex:1000,display:"flex",alignItems:"flex-start",justifyContent:"center",paddingTop:60,overflowY:"auto"}}
          onClick={()=>setClassViewStu(null)}>
          <div style={{background:PC.white,borderRadius:16,width:"min(680px,94vw)",maxHeight:"80vh",overflowY:"auto",padding:"1.25rem",margin:"0 1rem 2rem"}}
            onClick={e=>e.stopPropagation()}>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:12}}>
              <span style={{fontWeight:700,fontSize:15,color:PC.text}}>{classViewStu}님 기록</span>
              <button onClick={()=>setClassViewStu(null)} style={{background:"none",border:"none",fontSize:20,cursor:"pointer",color:PC.textSub}}>✕</button>
            </div>
            <HistoryList records={allHist.filter(h=>h.student_name===classViewStu)} onUpdate={handleAllHistUpdate} isAdmin={true}/>
          </div>
        </div>
      )}
    </div>
  );

  return(
    <div style={{fontFamily:"'Apple SD Gothic Neo',sans-serif",minHeight:"100vh",background:PC.bg,paddingBottom:"2rem"}}>
      <div style={hdrSt}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",paddingTop:"1rem",paddingBottom:"0.5rem"}}>
          <div style={{display:"flex",alignItems:"center",gap:10}}>
            <LogoBox/>
            <div><div style={{fontSize:15,fontWeight:800,color:PC.text}}>{APP_TITLE}</div><div style={{fontSize:12,color:PC.textSub}}>{user?.name}님{user?.branch?` · ${user.branch}점`:""}</div></div>
          </div>
          <div style={{display:"flex",gap:6}}>
            {refreshBtn}
            <button onClick={()=>{setScreen("login");setLoginName("");setLoginPw("");resetForm();}} style={{fontSize:13,color:PC.textSub,background:PC.white,border:`1px solid ${PC.border}`,borderRadius:8,padding:"6px 12px",cursor:"pointer",whiteSpace:"nowrap"}}>로그아웃</button>
          </div>
        </div>
        <div style={{display:"flex",gap:0,borderBottom:`1px solid ${PC.border}`}}>
          {[["record","기록입력"],["history","내 기록"]].map(([k,v])=>(
            <button key={k} style={{padding:"10px 20px",fontSize:14,fontWeight:tab===k?700:400,border:"none",background:"none",cursor:"pointer",color:tab===k?PC.primary:PC.textSub,borderBottom:tab===k?`2px solid ${PC.primary}`:"2px solid transparent",marginBottom:-1,position:"relative"}}
              onClick={()=>{setTab(k);if(k==="history"){dbGet("records",`student_name=eq.${encodeURIComponent(user.name)}&source=eq.bias&order=created_at.desc`).then((r:any[])=>{const rows=Array.isArray(r)?r:[];setMyHist(rows);if(hasNewComment(rows,user.name)){}setTimeout(()=>setSeenAt(user.name),500);});}}}>
              {v}
              {k==="history"&&hasNewComment(myHist,user.name)&&<span style={{position:"absolute",top:8,right:6,width:8,height:8,borderRadius:"50%",background:PC.danger,display:"inline-block"}}/>}
            </button>
          ))}
        </div>
      </div>

      <div style={{padding:"1.25rem"}}>
        {tab==="record"&&(!submitted?(
          <>
            {HALF_ACADEMIES.includes("bias")&&(
              <div style={{display:"flex",gap:8,marginBottom:10}}>
                {([["full","FULL (6바퀴)"],["half","하프 (3바퀴)"]] as [MType,string][]).map(([v,label])=>(
                  <button key={v} onClick={()=>{if(v===mtype)return;setMtype(v);swReset();}} style={{flex:1,padding:"10px 8px",borderRadius:10,border:`1.5px solid ${mtype===v?PC.primary:PC.border}`,background:mtype===v?PC.primaryLight:PC.white,color:mtype===v?PC.primaryDark:PC.textSub,fontSize:14,fontWeight:mtype===v?700:500,cursor:"pointer"}}>{label}</button>
                ))}
              </div>
            )}
            {STOPWATCH_ACADEMIES.includes("bias")&&(
              <>
                <div style={{display:"flex",gap:8,marginBottom:10}}>
                  {([[false,"✍️ 직접 입력"],[true,"⏱️ 스톱워치로 입력"]] as [boolean,string][]).map(([v,label])=>(
                    <button key={label} onClick={()=>setSwMode(v)} style={{flex:1,padding:"10px 8px",borderRadius:10,border:`1.5px solid ${swMode===v?PC.primary:PC.border}`,background:swMode===v?PC.primaryLight:PC.white,color:swMode===v?PC.primaryDark:PC.textSub,fontSize:14,fontWeight:swMode===v?700:500,cursor:"pointer"}}>{label}</button>
                  ))}
                </div>
                {swMode&&<Stopwatch key={mtype} steps={swSteps(mtype)} onCapture={swCapture} onUndo={swUndo} onReset={swReset}/>}
              </>
            )}
            <div style={{...card,display:"flex",justifyContent:"space-between",alignItems:"center"}}>
              <span style={{fontSize:14,fontWeight:600,color:PC.text}}>📅 측정 날짜</span>
              <input type="date" value={recDate} onChange={e=>setRecDate(e.target.value)} style={{border:`1px solid ${PC.border}`,borderRadius:8,padding:"7px 10px",fontSize:14,color:PC.text,background:PC.white,cursor:"pointer"}}/>
            </div>
            <div style={card}>
              <div style={{display:"flex",justifyContent:"space-between",marginBottom:12}}>
                <span style={{fontWeight:700,fontSize:14,color:PC.text}}>🏃 장애물달리기</span>
                <span style={{fontSize:12,color:PC.textSub,background:PC.borderLight,borderRadius:20,padding:"3px 10px"}}>기준 {secToDisplay(obstacleStdSecOf(mtype))}</span>
              </div>
              <div style={{fontSize:12,color:PC.textSub,marginBottom:10}}>각 바퀴 통과 시 누적 시간을 입력하세요</div>
              {laps.slice(0,nL).map((l,i)=>{
                const cumSec=lapSecs[i];
                const prevSec=i>0?lapSecs[i-1]:0;
                const interval=cumSec>0&&(i===0||prevSec>0)?cumSec-prevSec:null;
                return(
                  <div key={i} style={{display:"flex",alignItems:"center",gap:10,marginBottom:8}}>
                    <span style={{fontSize:13,fontWeight:600,color:PC.primary,width:28,flexShrink:0}}>{i+1}R</span>
                    <MSInput mVal={l.m} sVal={l.s} onM={(e:any)=>updateLap(i,"m",e.target.value)} onS={(e:any)=>updateLap(i,"s",e.target.value)}/>
                    {cumSec>0&&<span style={{fontSize:12,color:PC.textSub,whiteSpace:"nowrap"}}>{secToDisplay(cumSec)}</span>}
                    {interval!==null&&<span style={{fontSize:12,background:PC.primaryLight,color:PC.primaryDark,borderRadius:20,padding:"2px 8px",whiteSpace:"nowrap"}}>구간 {secToDisplay(interval)}</span>}
                  </div>
                );
              })}
              {obstacleTotalSec>0&&(
                <div style={{marginTop:8,background:PC.borderLight,borderRadius:8,padding:"8px 12px"}}>
                  <div style={{display:"flex",justifyContent:"space-between"}}>
                    <span style={{fontSize:13,color:PC.textSub}}>장애물 총시간</span>
                    <span style={{fontWeight:700,fontSize:14,color:PC.text}}>{secToDisplay(obstacleTotalSec)}</span>
                  </div>
                  <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginTop:4}}>
                    <span style={{fontSize:12,color:PC.textSub}}>랩 평균</span>
                    <div style={{display:"flex",gap:6,alignItems:"center"}}>
                      <span style={{fontSize:13,color:PC.textSub}}>{secToDisplay(r1(obstacleTotalSec/nL))}/랩</span>
                      {lapSecs[0]>0&&(r1(obstacleTotalSec/nL)-lapSecs[0])>=3&&(
                        <span style={{fontSize:11,background:"#fff3cd",color:"#856404",borderRadius:20,padding:"2px 8px",fontWeight:600}}>⚠️ 오버페이스</span>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
            {INOUT_COURSES.map((c,ci)=>{
              const sec=getInoutSec(c.id);
              const diff=sec>0?sec-c.defaultTime:null;
              const db=dBdg(diff);
              const io=inout[c.id];
              const inSec=toSec(io.inM,io.inS);
              const outSec=toSec(io.outM,io.outS);
              const moveSec=moveTimes[ci];
              return(
                <div key={c.id}>
                  {moveSec>0&&<div style={{textAlign:"center",fontSize:12,color:PC.textSub,padding:"2px 0 6px"}}>🚶 이동 {secToDisplay(moveSec)}</div>}
                  <div style={card}>
                    <div style={{display:"flex",justifyContent:"space-between",marginBottom:10}}>
                      <span style={{fontWeight:700,fontSize:14,color:PC.text}}>{c.icon} {c.name}</span>
                      <span style={{fontSize:12,color:PC.textSub,background:PC.borderLight,borderRadius:20,padding:"3px 10px"}}>기준 {secToDisplay(c.defaultTime)}</span>
                    </div>
                    <div style={{display:"flex",flexDirection:"column",gap:8}}>
                      <div style={{display:"flex",alignItems:"center",gap:10}}>
                        <span style={{fontSize:13,color:PC.textSub,width:32,flexShrink:0}}>IN</span>
                        <MSInput mVal={io.inM} sVal={io.inS} onM={(e:any)=>updateInout(c.id,"inM",e.target.value)} onS={(e:any)=>updateInout(c.id,"inS",e.target.value)}/>
                        {inSec>0&&<span style={{fontSize:12,color:PC.textSub}}>{secToDisplay(inSec)}</span>}
                      </div>
                      <div style={{display:"flex",alignItems:"center",gap:10}}>
                        <span style={{fontSize:13,color:PC.textSub,width:32,flexShrink:0}}>OUT</span>
                        <MSInput mVal={io.outM} sVal={io.outS} onM={(e:any)=>updateInout(c.id,"outM",e.target.value)} onS={(e:any)=>updateInout(c.id,"outS",e.target.value)}/>
                        {outSec>0&&<span style={{fontSize:12,color:PC.textSub}}>{secToDisplay(outSec)}</span>}
                      </div>
                    </div>
                    {sec>0&&(
                      <div style={{marginTop:8,background:PC.borderLight,borderRadius:8,padding:"8px 12px",display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                        <span style={{fontSize:13,color:PC.textSub}}>소요시간</span>
                        <div style={{display:"flex",gap:8,alignItems:"center"}}>
                          <span style={{fontWeight:700,fontSize:14}}>{secToDisplay(sec)}</span>
                          {db&&<Bdg {...db}/>}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
            <div style={card}>
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:10}}>
                <span style={{fontWeight:700,fontSize:14,color:PC.text}}>종목 합산</span>
                <span style={{fontSize:18,fontWeight:800,color:PC.primaryDark}}>{coursesSum>0?secToDisplay(coursesSum):"--"}</span>
              </div>
              {moveTimes.length>0&&(
                <div style={{marginBottom:10}}>
                  <div style={{fontSize:12,color:PC.textSub,marginBottom:6}}>구간별 이동시간</div>
                  {moveTimes.map((t,i)=>{
                    const labels=["장애물→장대허들","장대허들→밀고당기기","밀고당기기→구조하기","구조하기→방아쇠"];
                    return(<div key={i} style={{display:"flex",justifyContent:"space-between",fontSize:12,color:PC.textSub,marginBottom:4}}><span>{labels[i]}</span><span style={{fontWeight:500,color:PC.text}}>{secToDisplay(t)}</span></div>);
                  })}
                  <div style={{display:"flex",justifyContent:"space-between",fontSize:13,fontWeight:600,marginTop:6,paddingTop:6,borderTop:`1px solid ${PC.borderLight}`}}>
                    <span style={{color:PC.textSub}}>이동시간 합계</span><span>{secToDisplay(totalMoveTime)}</span>
                  </div>
                </div>
              )}
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",paddingTop:10,borderTop:`1px solid ${PC.borderLight}`,background:PC.primaryLight,margin:"0 -1.25rem -1rem",padding:"10px 1.25rem 1rem",borderRadius:"0 0 12px 12px"}}>
                <span style={{fontWeight:700,fontSize:14,color:PC.primaryDark}}>총시간 (방아쇠 OUT)</span>
                <span style={{fontSize:20,fontWeight:800,color:PC.primaryDark}}>{finalTime>0?secToMMSS(finalTime):"--:--"}</span>
              </div>
            </div>
            <div style={card}>
              <div style={{fontSize:14,fontWeight:700,color:PC.text,marginBottom:16}}>측정 시 특이사항</div>
              {ratingItems.map(item=>(
                <div key={item.key} style={{marginBottom:16}}>
                  <div style={{fontSize:13,color:PC.textSub,marginBottom:8,fontWeight:500}}>{item.label}</div>
                  <div style={{display:"flex",gap:6,alignItems:"center"}}>
                    {[1,2,3,4,5].map(n=>{const active=ratings[item.key]===n;return(
                      <button key={n} onClick={()=>setRatings(p=>({...p,[item.key]:active?null:n}))} style={{width:44,height:44,borderRadius:10,border:active?"none":`1px solid ${PC.border}`,background:active?rBgs[n-1]:PC.white,color:active?rFgs[n-1]:PC.textSub,fontSize:14,fontWeight:active?700:400,cursor:"pointer"}}>{n}</button>
                    );})}
                    {ratings[item.key]&&<span style={{fontSize:12,color:PC.textSub,marginLeft:4}}>{rLbls[(ratings[item.key]||1)-1]}</span>}
                  </div>
                </div>
              ))}
              <label style={{fontSize:13,color:PC.textSub,marginBottom:4,display:"block",fontWeight:500}}>기타 특이사항</label>
              <textarea rows={3} placeholder="자유롭게 입력하세요" value={memo} onChange={e=>setMemo(e.target.value)} style={{...inSt,resize:"vertical" as const,fontSize:13}}/>
            </div>
            <button onClick={handleSubmit} disabled={!allFilled||loading} style={btnPrimary}>{loading?"저장 중...":"기록 저장"}</button>
          </>
        ):(()=>{
          const st=typeOf(submitted);
          const passSec=passSecOf(st);
          const pass=finalTime<=passSec;
          const prev=myHist.filter(r=>typeOf(r)===st)[1]||null;
          const tcb=cBdg(prev?submitted.total_time-prev.total_time:null);
          const obs:number[]=submitted.obstacle_laps||[];
          return(
            <div>
              <div style={{...card,textAlign:"center",background:pass?PC.successLight:PC.dangerLight,border:`1px solid ${pass?PC.success:PC.danger}30`}}>
                <div style={{fontSize:14,color:PC.textSub,marginBottom:6}}>{submitted.student_name}님 · {submitted.date||submitted.record_date}</div>
                <div style={{fontSize:44,fontWeight:800,letterSpacing:-1,marginBottom:4,color:pass?PC.success:PC.danger}}>{secToMMSS(submitted.total_time)}</div>
                <div style={{display:"flex",gap:8,justifyContent:"center",flexWrap:"wrap"}}>
                  {st==="half"&&<span style={{fontSize:12,fontWeight:700,background:"#fef7e0",color:"#b06000",borderRadius:20,padding:"4px 10px"}}>하프 측정</span>}
                  <span style={passTag(pass)}>{pass?"✓ PASS":"✗ FAIL"} — {pass?`기준보다 ${r1(passSec-submitted.total_time)}초 빠름`:`기준보다 ${r1(submitted.total_time-passSec)}초 초과`}</span>
                  {tcb&&<Bdg {...tcb}/>}
                </div>
              </div>
              {obs.length>0&&(()=>{
                const avgSec=r1(obs[obs.length-1]/obs.length);
                const isOverpace=avgSec>0&&obs[0]>0&&(avgSec-obs[0])>=3;
                return(
                  <div style={card}>
                    <div style={{fontWeight:700,fontSize:14,color:PC.text,marginBottom:10}}>🏃 장애물달리기 랩 기록</div>
                    {(()=>{
                      const intervals=obs.map((v:number,i:number)=>i===0?v:v-obs[i-1]);
                      const maxVal=Math.max(...intervals);
                      const W=280,H=60,pad=18,gap=(W-pad*2)/5;
                      const pts=intervals.map((v:number,i:number)=>({x:pad+gap*i,y:maxVal>0?H-(v/maxVal)*(H-10):H}));
                      const polyline=pts.map((p:{x:number,y:number})=>`${p.x},${p.y}`).join(" ");
                      return(
                        <svg width="100%" viewBox={`0 0 ${W} ${H+24}`} style={{display:"block",marginBottom:12}}>
                          {maxVal>0&&<line x1={pad} x2={W-pad} y1={H-(avgSec/maxVal)*(H-10)} y2={H-(avgSec/maxVal)*(H-10)} stroke={PC.textLight} strokeDasharray="3,2" strokeWidth={1}/>}
                          {maxVal>0&&<text x={W-pad+2} y={H-(avgSec/maxVal)*(H-10)+3} fontSize={7} fill={PC.textLight}>평균</text>}
                          <polyline points={polyline} fill="none" stroke={PC.primary} strokeWidth={2} strokeLinejoin="round"/>
                          {pts.map((p:{x:number,y:number},i:number)=>{
                            const isOver=i===0&&(avgSec-intervals[i])>=3;
                            return(
                              <g key={i}>
                                <circle cx={p.x} cy={p.y} r={4} fill={isOver?"#f59e0b":PC.primary}/>
                                <text x={p.x} y={Math.max(p.y-7,9)} textAnchor="middle" fontSize={8} fill={PC.textSub}>{secToDisplay(intervals[i])}</text>
                                <text x={p.x} y={H+16} textAnchor="middle" fontSize={9} fill={PC.textSub}>{i+1}R</text>
                              </g>
                            );
                          })}
                        </svg>
                      );
                    })()}
                    {obs.map((cum:number,i:number)=>{
                      const p=i>0?obs[i-1]:0; const interval=cum-p;
                      return(<div key={i} style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:6}}><span style={{fontSize:13,fontWeight:600,color:PC.primary}}>{i+1}R</span><div style={{display:"flex",gap:8}}><span style={{fontSize:13}}>구간 {secToDisplay(interval)}</span><span style={{fontSize:12,color:PC.textSub}}>누적 {secToDisplay(cum)}</span></div></div>);
                    })}
                    <div style={{marginTop:8,borderTop:`1px solid ${PC.border||"#e5e7eb"}`,paddingTop:8,display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                      <span style={{fontSize:13,color:PC.textSub}}>랩 평균</span>
                      <div style={{display:"flex",gap:6,alignItems:"center"}}>
                        <span style={{fontSize:13,fontWeight:600,color:PC.text}}>{secToDisplay(avgSec)}/랩</span>
                        {isOverpace&&<span style={{fontSize:11,background:"#fff3cd",color:"#856404",borderRadius:20,padding:"2px 8px",fontWeight:600}}>⚠️ 오버페이스</span>}
                      </div>
                    </div>
                  </div>
                );
              })()}
              <div style={{fontSize:11,fontWeight:700,color:PC.textSub,margin:"16px 0 8px",textTransform:"uppercase" as const,letterSpacing:"0.6px"}}>코스별 결과</div>
              {INOUT_COURSES.map(c=>{
                const sec=submitted.inout_times?.[c.id]?.elapsed||0;
                const diff=sec-c.defaultTime;
                const db=dBdg(diff);
                return(
                  <div key={c.id} style={{...card,padding:"0.85rem 1.25rem"}}>
                    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                      <span style={{fontSize:14}}>{c.icon} {c.name}</span>
                      <div style={{display:"flex",gap:6,alignItems:"center"}}>
                        <span style={{fontSize:14,fontWeight:700}}>{secToDisplay(sec)}</span>
                        {db&&<Bdg {...db}/>}
                      </div>
                    </div>
                    <div style={{marginTop:8,height:5,borderRadius:3,background:PC.borderLight,overflow:"hidden"}}>
                      <div style={{height:"100%",borderRadius:3,width:`${Math.min(100,(c.defaultTime/Math.max(sec,1))*100)}%`,background:diff>0?PC.danger:PC.success,transition:"width 0.4s"}}/>
                    </div>
                    <div style={{display:"flex",justifyContent:"space-between",fontSize:11,color:PC.textSub,marginTop:3}}>
                      <span>기준 {secToDisplay(c.defaultTime)}</span>
                      <span>{diff===0?"기준과 동일":diff>0?`${r1(diff)}초 느림`:`${r1(Math.abs(diff))}초 빠름`}</span>
                    </div>
                  </div>
                );
              })}
              <button onClick={resetForm} style={{...btnPrimary,marginTop:4}}>새 기록 입력</button>
            </div>
          );
        })())}
        {tab==="history"&&(
          myHist.length===0
            ?<div style={{textAlign:"center",padding:"3rem 0",color:PC.textSub,fontSize:14}}>아직 저장된 기록이 없습니다.</div>
            :<>
              {hasNewComment(myHist,user.name)&&(
                <div style={{background:"#fff3cd",border:"1px solid #ffc107",borderRadius:10,padding:"12px 16px",marginBottom:12,display:"flex",alignItems:"center",gap:10}}>
                  <span style={{fontSize:18}}>💬</span>
                  <div>
                    <div style={{fontWeight:700,fontSize:14,color:"#856404"}}>원장님의 새 코멘트가 있습니다!</div>
                    <div style={{fontSize:12,color:"#856404",marginTop:2}}>아래 기록에서 확인하세요</div>
                  </div>
                </div>
              )}
              <HistoryList records={myHist} onUpdate={handleMyHistUpdate}/>
            </>
        )}
      </div>
    </div>
  );
}
