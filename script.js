// ---------- shared topology (same random layout every load) ----------
const W=460,H=320,N=60,R=80,G=4;
function rng(a){return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
const rand=rng(7);
const P=[[60,55],[400,55],[60,265],[400,265]];           // 4 gateways first
for(let tries=0;P.length<N+G&&tries<5000;tries++){
  const p=[20+rand()*(W-40),20+rand()*(H-40)];
  if(P.every(q=>Math.hypot(q[0]-p[0],q[1]-p[1])>30))P.push(p);
}
const adj=P.map((p,i)=>P.map((q,j)=>j).filter(j=>j!==i&&Math.hypot(P[j][0]-p[0],P[j][1]-p[1])<R));

// ---------- one mesh (mode = 'rpl' or 'pulse') ----------
class Mesh{
  constructor(mode,cv,pdrEl,mriEl){this.mode=mode;this.ctx=cv.getContext('2d');this.cv=cv;this.pdrEl=pdrEl;this.mriEl=mriEl;this.reset()}
  reset(){
    this.alive=P.map(()=>true);this.dying=P.map(()=>false);this.dieAt={};
    this.p1=[];this.p2=[];this.convergeAt=null;this.hist=[];this.cut=P.map(()=>false);
    this.converge();
  }
  relay(u){return this.alive[u]&&!(this.mode==='pulse'&&this.dying[u])}
  converge(){                                  // rebuild routing tables (breadth-first from gateways)
    const d=P.map(()=>Infinity),q=[];
    for(let g=0;g<G;g++){d[g]=0;q.push(g)}
    while(q.length){
      const u=q.shift();
      for(const v of adj[u]){
        if(!this.alive[v]||d[v]<Infinity)continue;
        d[v]=d[u]+1;
        if(this.relay(v))q.push(v);
      }
    }
    for(let v=G;v<P.length;v++){
      this.p1[v]=this.p2[v]=undefined;
      if(!this.alive[v]||d[v]===Infinity)continue;
      const ok=adj[v].filter(u=>this.relay(u)&&d[u]<Infinity).sort((a,b)=>d[a]-d[b]);
      const up=ok.filter(u=>d[u]<d[v]);
      this.p1[v]=up[0];
      if(this.mode==='pulse')this.p2[v]=ok.find(u=>u!==up[0]&&d[u]<=d[v]);
    }
  }
  kill(i,now){
    if(i<G||!this.alive[i])return;
    this.alive[i]=false;this.dying[i]=false;delete this.dieAt[i];
    if(this.convergeAt===null)this.convergeAt=now+4000;   // network-wide repair takes ~4 s
  }
  drain(list,now){
    for(const i of list){this.dying[i]=true;this.dieAt[i]=now+2500}
    if(this.mode==='pulse')this.converge();               // dying gasp: neighbours re-route BEFORE the node dies
  }
  delivers(v){
    let u=v;
    for(let hop=0;hop<40;hop++){
      if(u<G)return true;
      let n=this.p1[u];
      if(n===undefined||!this.alive[n]){
        n=this.mode==='pulse'?this.p2[u]:undefined;       // instant failover to backup parent
        if(n===undefined||!this.alive[n])return false;
      }
      u=n;
    }
    return false;
  }
  step(now){
    for(const i in this.dieAt)if(now>=this.dieAt[i])this.kill(+i,now);
    if(this.convergeAt!==null&&now>=this.convergeAt){this.converge();this.convergeAt=null}
    let live=0,ok=0;
    for(let v=G;v<P.length;v++){
      this.cut[v]=false;
      if(!this.alive[v])continue;
      live++;
      if(this.delivers(v))ok++;else this.cut[v]=true;
    }
    const pdr=live?ok/live:0;
    this.hist.push([now,pdr]);
    while(this.hist.length&&now-this.hist[0][0]>15000)this.hist.shift();
    const mri=100*this.hist.reduce((s,h)=>s+h[1],0)/this.hist.length;
    this.pdrEl.textContent=Math.round(pdr*100)+'%';
    this.mriEl.textContent=Math.round(mri);
  }
  draw(){
    const c=this.ctx;c.clearRect(0,0,W,H);
    c.lineWidth=1;c.strokeStyle='rgba(16,42,51,.07)';
    for(let i=0;i<P.length;i++)for(const j of adj[i])if(j>i&&this.alive[i]&&this.alive[j]){c.beginPath();c.moveTo(...P[i]);c.lineTo(...P[j]);c.stroke()}
    for(let v=G;v<P.length;v++){                          // parent links
      if(!this.alive[v])continue;
      const a=this.p1[v],b=this.p2[v];
      if(a!==undefined&&this.alive[a]){c.strokeStyle=this.cut[v]?'#E0523A':'#1B6A8A';c.lineWidth=1.6;c.setLineDash([]);c.beginPath();c.moveTo(...P[v]);c.lineTo(...P[a]);c.stroke()}
      if(b!==undefined&&this.alive[b]){c.strokeStyle='rgba(27,106,138,.35)';c.lineWidth=1;c.setLineDash([3,3]);c.beginPath();c.moveTo(...P[v]);c.lineTo(...P[b]);c.stroke();c.setLineDash([])}
    }
    for(let v=0;v<P.length;v++){
      const [x,y]=P[v];
      if(v<G){c.fillStyle='#102A33';c.fillRect(x-7,y-7,14,14);continue}
      if(!this.alive[v]){c.strokeStyle='#8A9CA3';c.lineWidth=2;c.beginPath();c.moveTo(x-4,y-4);c.lineTo(x+4,y+4);c.moveTo(x+4,y-4);c.lineTo(x-4,y+4);c.stroke();continue}
      c.fillStyle=this.dying[v]?'#E9A23B':this.cut[v]?'#E0523A':'#2C9A78';
      c.beginPath();c.arc(x,y,5,0,7);c.fill();
    }
  }
}

// ---------- wire up the page ----------
const $=id=>document.getElementById(id);
const meshes=[
  new Mesh('rpl',$('cRpl'),$('pdrRpl'),$('mriRpl')),
  new Mesh('pulse',$('cPulse'),$('pdrPulse'),$('mriPulse'))
];
const now=()=>performance.now();
const aliveSensors=()=>{const r=[];for(let v=G;v<P.length;v++)if(meshes[0].alive[v]&&!meshes[0].dying[v])r.push(v);return r};
const pick=(arr,k)=>arr.sort(()=>Math.random()-.5).slice(0,k);

$('killRandom').onclick=()=>{const a=aliveSensors(),l=pick(a,Math.ceil(a.length*.1));meshes.forEach(m=>l.forEach(i=>m.kill(i,now())))};
$('drain').onclick=()=>{const l=pick(aliveSensors(),5);meshes.forEach(m=>m.drain(l,now()))};
$('reset').onclick=()=>meshes.forEach(m=>m.reset());

meshes.forEach(m=>m.cv.addEventListener('click',e=>{
  const r=m.cv.getBoundingClientRect(),s=W/r.width;
  const x=(e.clientX-r.left)*s,y=(e.clientY-r.top)*s;
  let best=-1,bd=18;
  for(let v=G;v<P.length;v++){const d=Math.hypot(P[v][0]-x,P[v][1]-y);if(m.alive[v]&&d<bd){bd=d;best=v}}
  if(best>=0)meshes.forEach(k=>k.kill(best,now()));
}));

(function loop(){const t=now();meshes.forEach(m=>{m.step(t);m.draw()});requestAnimationFrame(loop)})();
