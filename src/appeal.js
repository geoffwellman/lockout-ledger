// Fictional in-game odds, conditional on getting a reply. A priority capsule
// guarantees contact only. The fourth answered DM breaks a run of dead ends.
export function engineerReply(stalls) {
  if (stalls >= 3) return 'escalated';
  const roll = Math.random();
  if (roll < .20) return 'form';
  if (roll < .40) return 'forwarded';
  if (roll < .90) return 'proof';
  return 'escalated';
}

// Only a successfully delivered case can receive a verdict. Never give
// the same rejection twice or reject a collective appeal.
export function reviewVerdict(petition) {
  return petition.stage === 'locked' && Math.random() < .35 ? 'upheld' : 'restored';
}

export const replyText = {
  restored: 'I checked your receipt, logs and the forum thread. The suspension was a mistake. Your access has been restored.',
  upheld: 'Thanks for reaching out. I checked with the team. Unfortunately, there’s nothing more we can do. The suspension stands.',
  form: 'Please submit an appeal using the official form. If you’ve already submitted one, please don’t submit another.',
  forwarded: 'I’ve forwarded this to the relevant team. They don’t have an inbox, but I’ve forwarded it.',
  proof: 'Can you attach the receipt, clean logs and forum thread? I’ve opened a case for you.',
  escalated: 'I’ve taken your case out of the automated queue. Send me the three files directly. I’ll keep the line open.'
};

// Rally individual game actors. No petition data is sent or attached to a
// real-world report, even when the same case appears on multiple placards.
export class Petition {
  stage = 'locked';
  signatures = 0;
  needed = 3;

  begin(queue) {
    this.needed = Math.min(3, queue.filter(actor => !actor.isVip).length);
    this.stage = 'rally';
  }

  nearest({orphans, playerPos}) {
    let target = null;
    let distance = Infinity;
    for (const actor of orphans) {
      if (actor.isVip || actor.signed) continue;
      const d = Math.hypot(actor.pos.x-playerPos.x, actor.pos.z-playerPos.z);
      if (d < distance) {
        target = actor;
        distance = d;
      }
    }
    return {target, close: distance <= 3.35};
  }

  sign(actor) {
    if (this.stage !== 'rally' || !actor || actor.signed || actor.isVip) return;
    actor.signed = true;
    this.signatures++;
    if (this.signatures === this.needed) this.stage = 'filed';
  }
}
