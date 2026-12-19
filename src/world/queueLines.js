import recorded from '../audio/queueTakes.json' with {type:'json'};
// Fictional dialogue by costume. Keep this out of the case and sharing data.
export const scripts = [
  {
    role: 'Auditor',
    lines: [
      'I can hear the billing cycle. Shh. There it is again.',
      'I refreshed so fast I got tomorrow’s invoice.',
      'Count the rivets. Go on. Four hundred and THREE.',
      'Stop blinking. They bill per blink.'
    ],
    signed: 'Signed. Quick, countersign before it renews.'
  },
  {
    role: 'Patch',
    lines: [
      'It went green. For ONE FRAME. You saw it, right?',
      'I slept eight hours. In parallel.',
      'The hold music stopped. I can still hear it.',
      'Two hundred OK. Two hundred OK. Sorry. Practising.'
    ],
    signed: 'I signed at three a.m. It’s still three a.m.'
  },
  {
    role: 'Carrier',
    lines: [
      'Don’t move. I’ve nearly got the spinner cornered.',
      'Put the semicolon back. He knows.',
      'I cleared the cache. Now I remember everything.',
      'Shh. The rate limit hunts by sound.'
    ],
    signed: 'I signed in pencil. We might need to roll back.'
  },
  {
    role: 'Clerk',
    lines: [
      'I opened a ticket about my ticket. Now they’re nesting.',
      'The queue moved! No. Earth rotated.',
      'My appeal came back in my handwriting. I typed it.',
      'Don’t fold that. That’s load-bearing paperwork.'
    ],
    signed: 'One signature. Three copies. Eat the original.'
  },
  {
    role: 'Elder',
    lines: [
      'I was thirty when they told me to try again later.',
      'My bowl just updated. It holds less now.',
      'They said I had a lifetime subscription. I think they’re waiting me out.',
      'I remember when the queue had a front.'
    ],
    signed: 'Give me the pen, dear. I’ve outlived three appeals.'
  },
  {
    role: 'Night shift',
    lines: [
      'Wait. The hold music just asked me to hold.',
      'I heard a human breathe. Then they muted him.',
      'They closed my ticket while I was still typing it.',
      'That little click? That’s another month on the card.'
    ],
    signed: 'Count me in. I’ll put the whole queue on speaker.'
  }
];

// The short cuts start and end in pauses in the original studio takes.
// Use the same performer for a role on both sides of the hall.
const takes = [
  [
    ['plea_act2',1.04,3.25,'I pay two hundred dollars a month for AI Ultra!'],
    ['plea_act4',1.17,2.67,'Just one Hydrogen or Neon call…']
  ],
  [
    ['whisper_1',0,4.8,'Day six on AI Ultra… not a single human reply…'],
    ['whisper_3',0,4.91,'Unless you have ten thousand followers on X, nobody ever reads your appeal…']
  ],
  [
    ['whisper_2',0,2.96,'I only used the official IDE…'],
    ['whisper_2',3.01,2.24,'Locked out of Neon mid-build…']
  ],
  [
    ['plea_vip_clout',1.19,4.01,'Do you have any idea how many followers I have on X?!'],
    ['plea_vip_clout',0,1.18,'Excuse me, Sir…']
  ]
];

// Short lead-ins for an inspected file while its full take is unavailable.
const asides=[
  ['plea_act2',0,1.02,'Please, Sir!'],
  ['whisper_1',2.53,2.31,'Not a single human reply…'],
  takes[2][1],
  takes[3][1]
];

export function queueClipId(variant,index){
  return 'queue_'+variant+'_'+index;
}
const cursors = scripts.map(({lines}) => Math.floor(Math.random()*lines.length));
const takeIndex = scripts.map(()=>0);
export function queueLine(variant, signing, greeting=false) {
  const {role, lines, signed} = scripts[variant];
  const index=signing ? lines.length : cursors[variant]%lines.length;
  const id=queueClipId(variant,index);
  if(greeting && takes[variant] && !recorded.includes(id)){
    const choices=takes[variant];
    const [clip,offset,duration,line]=choices[takeIndex[variant]++%choices.length];
    return {role,line,clip,offset,duration};
  }
  if(!signing)cursors[variant]++;
  const line=signing ? signed : lines[index];
  if(!signing && asides[variant] && !recorded.includes(id)){
    const [clip,offset,duration,intro]=asides[variant];
    return {role,line:intro,clip,offset,duration,followUp:line};
  }
  return {role,line,clip:recorded.includes(id) ? id : null,offset:0,duration:0};
}

// Existing studio takes, paired by meaning. Start on either side of the
// aisle, but let the line with the setup go first.
const exchanges=[
  [[0,1],[5,3]], // Tomorrow’s invoice / another charge
  [[1,2],[3,0]], // Hold music / ticket about a ticket
  [[4,1],[2,1]], // Bowl updated / put the semicolon back
  [[1,1],[2,2]], // Sleeping in parallel / clearing the cache
  [[0,3],[2,3]], // Billed per blink / rate limit hunts by sound
  [[0,0],[5,3]], // The billing cycle / another month on the card
  [[4,3],[3,1]], // The front of the queue / Earth rotated
  [[1,0],[3,1]], // You saw it, right? / No, Earth rotated
  [[1,3],[2,3]], // Practising aloud / the rate limit hunts by sound
  [[0,2],[2,3]], // Counting rivets / Shh
  [[4,0],[2,0]]  // Try again later / spinner cornered
];
export function exchange(a,b){
  const va=a.voice??a.variant,vb=b.voice??b.variant;
  const matches=exchanges.filter(([[v],[w]])=>(v===va && w===vb)||(v===vb && w===va));
  if(matches.length){
    const index=a.exchangeIndex??Math.round((a.phase??0)/1.7);
    a.exchangeIndex=b.exchangeIndex=index+1;
    const [[first,i],[last,j]]=matches[index%matches.length];
    const take=(voice,index)=>({role:scripts[voice].role,line:scripts[voice].lines[index],
      clip:queueClipId(voice,index),offset:0,duration:0});
    return {first:first===va?a:b,second:first===va?b:a,opening:take(first,i),reply:take(last,j)};
  }
}
