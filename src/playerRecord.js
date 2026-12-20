// Only game milestones, local dates, cloak choices and arena times belong
// here. A browser that blocks storage can still play the whole session.
const key='workhouse403.progress.v1';
const stamps = {
  catch:['Fast hands','Catch the receipt on green'],
  proof:['Paper trail','Collect all three files'],
  gramophone:['Night shift','Wind the gramophone'],
  crate:['Side allowance','Open the contraband crate'],
  clause:['Objection sustained','Beat the Terms of Service'],
  clean:['Untraceable','File all three without hitting a beam'],
  void:['Return to sender','Return three scrolls and win with three appeals'],
  human:['A human answered','Win a human review'],
  union:['Collective bargaining','Win with the queue'],
  walkout:['Clocked off','Find all three hall secrets']
};
const jobs=['catch','proof','gramophone','clause','crate','clean'];
const wardrobe=[
  ['ash','Ash',''],['rust','Foundry','catch'],['cobalt','Midnight','daily'],
  ['gold','Barrister','clause'],['signal','Signal','union']
];
function today() {
  const d=new Date();
  return Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/86400000;
}

export function playerRecord(world) {
  const id=name=>document.getElementById(name);
  const panel=id('player-record');
  let saved={},local=true;
  try { saved=JSON.parse(localStorage.getItem(key))||{}; } catch { local=false; }
  const earned=new Set(Object.keys(stamps).filter(k=>Array.isArray(saved.earned)&&saved.earned.includes(k)));
  let day=Number.isInteger(saved.day) ? saved.day : -1;
  const best=new Map();
  for(const hard of [false,true]){
    const time=saved.best?.[hard];
    if(Number.isFinite(time)&&time>0)best.set(hard,time);
  }
  const available=req=>!req || (req==='daily'?day>=0:earned.has(req));
  let cloak=wardrobe.find(([name,,req])=>name===saved.cloak&&available(req))?.[0]??'ash';
  const apply=()=>world.thirdPerson.root?.getObjectByName('Petition cloak')?.userData.dye(cloak);
  apply();

  function save(){
    try {
      localStorage.setItem(key,JSON.stringify({earned:[...earned],cloak,day,best:Object.fromEntries(best)}));
      local=true;
    } catch { local=false; }
  }
  function render(){
    const current=today(), job=jobs[current%jobs.length];
    id('daily-job').textContent=(day===current?'✓ Complete · ':'Today · ')+stamps[job][1];
    id('earned-count').textContent=earned.size+' / '+Object.keys(stamps).length;
    id('daily-prize').textContent=(day<0?'Complete today’s task for the Midnight cloak. ':'Midnight cloak unlocked. ')+
      (local?'Progress stays in this browser.':'Storage unavailable. Progress lasts this session.');
    const grid=id('earned-stamps');
    grid.replaceChildren();
    for(const [name,[title,goal]] of Object.entries(stamps)){
      const row=document.createElement('li');
      row.classList.toggle('earned',earned.has(name));
      row.textContent=earned.has(name)?'✓ '+title:goal;
      grid.append(row);
    }
    const choices=id('cloak-choices');
    choices.replaceChildren();
    for(const [name,label,req] of wardrobe){
      const option=document.createElement('button');
      option.type='button';
      option.dataset.cloak=name;
      option.setAttribute('aria-pressed',String(cloak===name));
      option.disabled=!available(req);
      option.textContent=option.disabled?label+' · '+(req==='daily'?'Daily':stamps[req][0]):label;
      choices.append(option);
    }
    choices.hidden=!world.thirdPerson.root;
    const times=[...best].map(([hard,t])=>(hard?'Hard':'Normal')+' '+t.toFixed(2)+'s');
    id('best-bouts').textContent=times.length?'Best bouts · '+times.join(' / '):'';
    id('walkout').hidden=!['gramophone','crate','clause'].every(k=>earned.has(k));
  }
  id('cloak-choices').addEventListener('click',e=>{
    const button=e.target.closest('button[data-cloak]');
    if(!button||button.disabled)return;
    cloak=button.dataset.cloak;
    apply();
    save();
    for(const choice of button.parentNode.children)choice.setAttribute('aria-pressed',String(choice===button));
    world.audio.playUiBrassClick();
  });
  id('share-record').addEventListener('click',async()=>{
    const shift=day===today()?' Daily task cleared.':'';
    const score=best.size?' Fastest bout '+Math.min(...best.values()).toFixed(2)+'s.':'';
    const text='Antigravity 403 · '+earned.size+'/'+Object.keys(stamps).length+' stamps.'+shift+score+
      (location.protocol.startsWith('http')?' '+location.origin:'');
    try {
      await navigator.clipboard.writeText(text);
      id('share-result').textContent='Copied';
    } catch { id('share-result').textContent=text; }
  });
  id('dossier-dialog').addEventListener('toggle',e=>{
    if(e.newState==='open'){
      render();
      id('btn-open-dossier').classList.remove('new-stamp');
      id('share-result').textContent='';
    }
  });
  render();
  return {best,has:k=>earned.has(k),award(name){
    const current=today(),daily=jobs[current%jobs.length]===name && day!==current;
    if(!earned.has(name)||daily){
      earned.add(name);
      if(daily)day=current;
      render();
      id('btn-open-dossier').classList.add('new-stamp');
      if(daily)panel.open=true;
    }
    save();
  }};
}
