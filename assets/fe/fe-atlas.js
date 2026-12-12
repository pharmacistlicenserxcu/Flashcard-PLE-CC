// Pixel atlas. Map coordinates are in the same 320 × 200 space as the route overlay.
window.FEAtlas = (() => {
  const road = [[43,139],[84,111],[62,70],[112,44],[142,84],[133,145],[185,161],[210,110],[215,50],[271,86]];
  function paint(canvas, tower, count, cleared) {
    const c = canvas.getContext('2d');
    let seed = 478;
    const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const box = (x,y,w,h,color) => {
      c.fillStyle = color;
      c.fillRect(Math.round(x),Math.round(y),w,h);
    };
    function peak(x,y,h,shade,light) {
      for (let i=0;i<h;i++) {
        const r = Math.floor(i*.82), ridge = Math.floor(i*.23+rand()*3);
        box(x-r,y-h+i,2*r+1,1,shade);
        box(x-r,y-h+i,r+ridge,1,i<h*.23 ? '#fff4cc' : light);
      }
    }
    if (tower) {
      for (let y=0;y<200;y++) box(0,y,320,1,`hsl(${221-y*.18} 50% ${30+Math.floor(y/6)*2}%)`);
      for (let i=0;i<110;i++) box(rand()*320,rand()*90,1,1,'#ffedc3');
      c.fillStyle='#fff3cf'; c.beginPath(); c.arc(245,41,19,0,Math.PI*2); c.fill();
      for(let i=0;i<35;i++) box(rand()*320,rand()*130,12+Math.floor(rand()*36),2,'#f9f0da42');
      for(let i=0;i<18;i++) peak(rand()*320,185,40+rand()*85,'#455286','#8d92b1');
      for(let i=0;i<25;i++) peak(rand()*320,211,30+rand()*60,'#242f57','#47547d');
      function keep(x,y,w,h) {
        box(x-2,y-1,w+4,h+2,'#182040');
        for(let i=0;i<h;i+=3) for(let j=0;j<w;j+=5){
          const v = Math.round((36+31*Math.sin(j/w*4)+rand()*10)/4)*4;
          box(x+j,y+i,5,3,`hsl(227 24% ${v}%)`);
          box(x+j,y+i,4,1,'#fff6db42');
          box(x+j,y+i,1,3,'#16133144');
        }
        for(let j=3;j<w;j+=7) for(let i=5;i<h-5;i+=14) {
          box(x+j,y+i,3,6,'#151831'); box(x+j+1,y+i+1,1,4,rand()>.42?'#ffd069':'#6886bc');
        }
        box(x-3,y-2,w+6,4,'#242037'); box(x-2,y-2,w+4,1,'#f2daaa');
        for(let j=-2;j<w;j+=6) box(x+j,y-6,4,5,'#aaa1a3');
      }
      for(const x of [69,225,98,196]){
        const y=x===69||x===225?128:80;
        keep(x,y,25,200-y);
        for(let i=0;i<38;i++) {
          const r=Math.floor(i*.47);
          box(x+12-r,y-43+i,2*r+1,1,'#192151');
          box(x+12-r,y-43+i,r,1,'#2566ac');
        }
        box(x+12,y-55,1,14,'#fff0b5'); box(x+13,y-54,11,6,'#dc3943');
      }
      keep(125,21,70,180);
      box(159,1,1,15,'#ffe1a4'); box(160,2,15,7,'#ec3343');
      for(let i=0;i<count;i++){
        const y=189-i*17;
        box(122,y+6,76,3,'#242036');box(121,y+5,78,1,'#ecce98');
        box(153,y-6,14,12,'#292039');box(155,y-8,10,2,'#292039');
        box(155,y-5,10,11,cleared[i+1]?'#ffd569':'#653831');
      }
      return;
    }
    const sin=Math.sin, cos=Math.cos;
    for(let y=0;y<200;y++) for(let x=0;x<320;x++) {
      const terrain=sin(x/17+y/18)+cos(y/13-x/14)+sin(x/5)*cos(y/6)*.55+rand()*.35;
      const z=1-((x-155)/143)**2-((y-103)/88)**2+terrain*.12;
      const color=z<-.17?'#245679':z<-.07?'#307a99':z<-.025?'#54a5af':z<0?'#cce9cb':
        z<.06?'#f3da91':z<.12?'#ceae6a':x<102&&y>112?'#e7c574':
        terrain>1.5?'#72924e':terrain>.5?'#90ad62':terrain>-.45?'#b0bf72':'#d3c87b';
      box(x,y,1,1,color);
      if(z<-.1&&rand()<.012) box(x-3,y,3,1,'#79bac3');
      if(z>.06&&rand()<.11) box(x,y,1,1,'#67452128');
    }
    for(let y=36;y<185;y++) {
      const x=172+sin(y/25)*15+sin(y/9)*4;
      box(x,y,5,1,'#edd390');box(x+1,y,3,1,'#4c9eae');
    }
    for(const [x,y] of [[86,89],[122,125],[237,84],[191,68],[209,149],[72,58]]) {
      for(let i=0;i<58;i++) {
        const a=x+rand()*34-17,b=y+Math.floor(i/4);
        box(a,b,5,3,'#315b44');box(a+1,b-2,3,4,'#47814c');box(a+1,b-2,2,2,'#97ba61');
      }
    }
    for(const [x,y] of [[115,70],[158,49],[243,126],[90,147],[201,90]])
      for(let i=0;i<6;i++) peak(x+rand()*29-15,y+i*2,12+rand()*17,'#745748','#b68b59');
    function path(color,width,dash) {
      c.beginPath(); c.setLineDash(dash); c.strokeStyle=color;c.lineWidth=width;
      road.forEach(([x,y])=>c.lineTo(x,y));c.stroke();
    }
    path('#624322',3,[]);path('#fff3bb',1.6,[]);path('#bf733a',1,[2,3]);
    for(const [x,y] of road){
      box(x-9,y-7,19,9,'#45322d');
      for(const j of [-8,-2,4]){
        box(x+j,y-10,5,10,'#493537');box(x+j+1,y-9,3,8,'#fff0bd');
        box(x+j+2,y-7,1,3,'#51413a');box(x+j-1,y-11,7,2,'#963833');
        box(x+j+1,y-13,3,2,'#db5043');
      }
    }
  }

  function open(title,body,catalog,state,travel) {
    const unit=state.units.find(u=>u.id===state.activeUnitId);
    const {hero,cls}=FEProgression.resolveCatalogHeroAndClass(catalog,unit);
    const here=state.mode==='replay'?state.replayChapter:state.chapter;
    let tower=state.mode==='tower', chapter=here, floor=state.towerFloor||1;
    const hour=new Date().getHours();
    let phase=hour<6||hour>=19?2:hour>=16?1:0;
    title.innerHTML='<img class="fe-btn-icon fe-pixel" src="assets/fe/ui/icons/map.png" alt=""> World Map';
    body.innerHTML=`
      <div class="atlas-nav">
        <button>แผนที่โลก</button><button>หอคอย</button>
        <select aria-label="ช่วงบท"></select><button title="เปลี่ยนแสงบนแผนที่"></button>
      </div>
      <div class="atlas-layout">
        <div class="atlas-land"><canvas width="320" height="200" class="fe-pixel"></canvas>
          <div class="atlas-route"></div>
          <div class="atlas-token"><canvas class="fe-pixel" width="64" height="52"></canvas></div>
        </div>
        <section class="atlas-info">
          <div class="atlas-party"><img class="fe-pixel" alt=""><b></b></div>
          <div class="atlas-step"><button aria-label="ก่อนหน้า">◀</button><strong></strong><button aria-label="ถัดไป">▶</button></div>
          <h3></h3><img class="atlas-view fe-pixel" alt=""><p></p>
          <button class="atlas-go"></button><button class="atlas-home">กลับบท ${state.chapter}</button>
        </section>
      </div>`;
    const get=q=>body.querySelector(q);
    get('.atlas-party img').src=FEEngine.resolveFeRepoUrl(hero.portrait);
    get('.atlas-party b').textContent=hero.name+' · Lv '+unit.lv;
    const land=get('.atlas-land'), route=get('.atlas-route'), token=get('.atlas-token');
    FEEngine.registerIdleCanvas(token.firstChild,cls.id,cls.moveType,unit.variantIdx||0);
    const [world,keep,clock]=body.querySelectorAll('.atlas-nav button');
    const regions=get('.atlas-nav select');
    for(let i=1;i<=state.chapter;i+=road.length){
      regions.add(new Option('Ch. '+i+'–'+Math.min(i+road.length-1,state.chapter),i));
    }
    regions.onchange=()=>select(Number(regions.value));
    const [prev,next]=body.querySelectorAll('.atlas-step button');
    const go=get('.atlas-go'), home=get('.atlas-home');
    function lighting(){
      clock.textContent=['☀ กลางวัน','◒ ยามเย็น','☾ กลางคืน'][phase];
      land.dataset.phase=phase;
    }
    clock.onclick=()=>{phase=(phase+1)%3;lighting()};
    lighting();
    let drawn='', index=0;
    function render(){
      const n=tower?floor:chapter, page=tower?0:Math.floor((n-1)/road.length);
      const positions=tower?catalog.towerFloors.map((_,i)=>[160,189-i*17]):road;
      const start=page*road.length+1, limit=tower?positions.length:state.chapter;
      regions.hidden=tower||regions.length===1;
      regions.value=String(start);
      const key=tower+'-'+page;
      const dest=n-start;
      const coords=i=>({left:positions[i][0]/3.2+'%',top:positions[i][1]/2+'%'});
      if(drawn!==key){
        drawn=key;
        land.classList.toggle('tower',tower);
        paint(land.firstChild,tower,positions.length,state.clearedFloors||{});
        if (route.contains(document.activeElement)) world.focus();
        route.replaceChildren();
        positions.forEach((xy,i)=>{
          const num=start+i, node=document.createElement('button');
          const passed=tower?state.clearedFloors?.[num]:num<state.chapter;
          node.textContent=(passed?'✓ ':'')+(tower?'F':'')+num;
          node.setAttribute('aria-label',(tower?'ชั้น ':'บท ')+num+(passed?' ผ่านแล้ว':''));
          node.title=tower?catalog.towerFloors[i].name:FEProgression.pickBiomeForChapter(catalog,num).name;
          node.disabled=num>limit;
          node.classList.toggle('passed',!!passed);
          Object.assign(node.style,coords(i));
          node.onclick=()=>select(num);
          route.append(node);
        });
        index=dest;
      }
      for(const a of token.getAnimations()) a.cancel();
      if(index!==dest&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
        const frames=Array.from({length:Math.abs(index-dest)+1},(_,i)=>coords(index+i*Math.sign(dest-index)));
        token.firstChild.animate([{transform:'translateY(0)'},{transform:'translateY(-5%)'},{transform:'translateY(0)'}],
          {duration:145,iterations:Math.ceil(Math.min(1450,frames.length*170)/145)});
        token.animate(frames,{duration:Math.min(1450,frames.length*170),easing:'ease-in-out'});
      }
      index=dest;
      Object.assign(token.style,coords(dest));
      [...route.children].forEach((b,i)=>b.setAttribute('aria-pressed',i===dest));
      world.setAttribute('aria-pressed',!tower);keep.setAttribute('aria-pressed',tower);
      prev.disabled=n<=1;next.disabled=n>=limit;
      const fl=catalog.towerFloors[floor-1];
      const biome=tower?catalog.biomes.find(b=>b.id===fl.biome):FEProgression.pickBiomeForChapter(catalog,n);
      const active=tower?state.mode==='tower'&&floor===state.towerFloor:state.mode!=='tower'&&chapter===here;
      get('.atlas-step strong').textContent=tower?'Floor '+floor:'Chapter '+chapter;
      get('.atlas-info h3').textContent=biome.name;
      get('.atlas-view').src=biome.bg;
      get('.atlas-info p').textContent=tower?
        `แนะนำ Lv ${fl.recommendedLv} · ${fl.waves} รอบ · ${150*floor}G`:
        chapter===state.chapter?`รอบ ${state.wave} / ${state.maxWaves}`:'ผ่านแล้ว · ฝึกซ้ำเพื่อเก็บ EXP และเงิน';
      go.textContent=active?'เล่นต่อ':tower?'เข้าชั้น '+floor:chapter===state.chapter?'เดินทางต่อ':'เล่นบทนี้ซ้ำ';
      go.onclick=()=>active?FEUI.closeModal():travel(tower?'tower':chapter===state.chapter?'chapter':'replay',n);
      home.hidden=!tower&&chapter===state.chapter;
      home.onclick=()=>{tower=false;chapter=state.chapter;render()};
    }
    function select(n){
      if(tower) floor=n; else chapter=n;
      window.FEAudio?.play('cursor');
      render();
    }
    world.onclick=()=>{tower=false;render()};
    keep.onclick=()=>{tower=true;render()};
    prev.onclick=()=>select((tower?floor:chapter)-1);
    next.onclick=()=>select((tower?floor:chapter)+1);
    body.onkeydown=e=>{
      if(!body.contains(land)) return;
      if(e.target===regions) return;
      if(['ArrowRight','ArrowUp','ArrowLeft','ArrowDown'].includes(e.key)){
        e.preventDefault();
        (['ArrowRight','ArrowUp'].includes(e.key)?next:prev).click();
      }
    };
    render();
  }
  return {open};
})();
