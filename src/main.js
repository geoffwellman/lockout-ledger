import { reportByline, reportPlatform } from './reportSource.js';
import { gramophone } from './audio/gramophone.js';
import { burnTime, appealAt } from './world/receiptFlight.js';
import { playerRecord } from './playerRecord.js';
import { queueLine } from './world/queueLines.js';
import { engineerReply, Petition, replyText, reviewVerdict } from './appeal.js';
import { createSideQuest } from './side/controller.js';
import { cloutQuips, cloutRank, cloutRanks } from './cloutQuips.js';
import { once, track, watchGame } from './telemetry.js';
import { RETURN_TRAVEL } from './world/pneumatic.js';
import { CRATE_COOLDOWN, PRESSURE, pressureAt } from './world/clockwork.js';
import { WorkhouseAssets } from './world/workhouseAssets.js';
import { WorkhouseAudio } from './audio/workhouseAudio.js';
import { WorkhouseWorld } from './world/workhouseWorld.js';

const ACT4_EXCUSES = [
  {
    code: '403 APPEAL_QUOTA_EXHAUSTED',
    headline: '“SINGLE APPEAL LIMIT!”',
    sub: 'Your plea to restore Hydrogen, Carbon & Neon has been closed without human contact.'
  },
  {
    code: '403 NEON_QUOTA_ZERO',
    headline: '“NEON IS FOR THE WORTHY!”',
    sub: 'Ticket #403-9981 remains in the Parish Queue. Estimated SLA: 48–72 business years.'
  },
  {
    code: '403 REGEX_VERDICT_FINAL',
    headline: '“COMPUTER SAYS NO.”',
    sub: 'An undisclosed heuristic flagged your stock IDE install. Which heuristic? Classified.'
  },
  {
    code: '403 BILLING_HEALTHY_ACCESS_ZERO',
    headline: '“SUBSCRIPTION RENEWED!”',
    sub: 'Good news: your monthly AI Ultra invoice succeeded. Bad news: Hydrogen, Carbon & Neon stay locked.'
  },
  {
    code: '403 FORUM_CONSOLIDATION',
    headline: '“MERGED INTO #198824!”',
    sub: 'Your request for your access back has been appended to Post #425 in Topic #198824.'
  }
];

// ==================== MODERN WEB GUIDANCE DIALOG & COPY HELPERS ====================
let lastCopyMessage = '';
const copyTimers = new WeakMap();

function setupModernWebGuidancePrimitives() {
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
      let pressedOutside = false;
      const isOutside = (e) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      dialog.addEventListener('pointerdown', (e) => {
        pressedOutside = e.target === dialog && isOutside(e);
      });
      dialog.addEventListener('pointerup', (e) => {
        if (pressedOutside && e.target === dialog && isOutside(e)) dialog.close();
        pressedOutside = false;
      });
    }
  }

  if (!('commandForElement' in HTMLButtonElement.prototype)) {
    document.addEventListener('click', (e) => {
      const btn = e.target.closest('button[command="show-modal"]');
      if (!btn) return;
      const dialog = document.getElementById(btn.getAttribute('commandfor'));
      if (dialog && !dialog.open) {
        if (document.pointerLockElement) document.exitPointerLock();
        dialog.showModal();
      }
    });
  }

  function legacyCopy(text) {
    const previousFocus = document.activeElement;
    const field = Object.assign(document.createElement('textarea'), { value: text });
    field.setAttribute('readonly', '');
    field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0';
    document.body.append(field);
    field.select();
    try {
      return document.execCommand('copy');
    } finally {
      field.remove();
      previousFocus?.focus({ preventScroll: true });
    }
  }

  function reportCopy(button, ok) {
    const tip = button.nextElementSibling;
    clearTimeout(copyTimers.get(button));
    button.removeAttribute('data-copied');
    button.removeAttribute('data-failed');
    let message = ok ? 'Copied' : 'Copy failed';
    if (message === lastCopyMessage) message += '\u00A0';
    lastCopyMessage = message;
    if (tip) tip.textContent = '';
    void button.offsetWidth;
    button.setAttribute(ok ? 'data-copied' : 'data-failed', '');
    if (tip) requestAnimationFrame(() => (tip.textContent = message));
    copyTimers.set(
      button,
      setTimeout(() => {
        button.removeAttribute('data-copied');
        button.removeAttribute('data-failed');
        if (tip) tip.textContent = '';
      }, 2200)
    );
  }

  async function executeCopy(button, target) {
    const text = target.matches('input, textarea') ? target.value : target.innerText.trim();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      reportCopy(button, true);
    } catch {
      reportCopy(button, legacyCopy(text));
    }
  }

  if ('CommandEvent' in window) {
    document.addEventListener(
      'command',
      (event) => {
        if (event.command.startsWith('--copy')) executeCopy(event.source, event.target);
      },
      true
    );
  } else {
    document.addEventListener('click', (event) => {
      if (event.defaultPrevented) return;
      const button = event.target.closest('button[command^="--copy"]');
      if (!button) return;
      const target = document.getElementById(button.getAttribute('commandfor'));
      if (target) executeCopy(button, target);
    });
  }
}

// ==================== LOAD LIVE FORUM + MONID X SUSPENSIONS ====================
async function fetchSuspensionCorpus() {
  try {
    const r = await fetch('/api/cases', { cache: 'no-store', signal: AbortSignal.timeout(4500) });
    if (r.ok) {
      const data = await r.json();
      if (Array.isArray(data?.cases)) return data;
    }
  } catch {}

  try {
    const fallback = await fetch('/suspensions.json');
    if (fallback.ok) return await fallback.json();
  } catch {}

  return { cases: [], meta: { total: 0 } };
}

// ==================== MAIN WORKHOUSE 403 CONTROLLER ====================
async function boot() {
  once('visit');
  setupModernWebGuidancePrimitives();

  const canvas = document.getElementById('workhouse-canvas');
  const gateOverlay = document.getElementById('gate-overlay');
  const intakeForm = document.getElementById('intake-form');
  const btnSubmitEnter = document.getElementById('btn-submit-enter');
  const btnEnter = document.getElementById('btn-enter-workhouse');
  const handleInput = document.getElementById('in-handle');
  const avatarPreview = document.getElementById('intake-avatar-img');

  const loadingBar = document.getElementById('loading-bar');
  const loadingStatus = document.getElementById('loading-status');
  const loadingPct = document.getElementById('loading-pct');

  const hudAct = document.getElementById('hud-act-label');
  const hudDenials = document.getElementById('hud-denials');
  const hudWait = document.getElementById('hud-wait');
  const hudObjective = document.getElementById('hud-objective');
  const shardChecklist = document.getElementById('shard-checklist');
  const receiptMeter = document.getElementById('receipt-meter');
  receiptMeter.max = burnTime;
  const shardCountEl = document.getElementById('shard-count');

  const stampBanner = document.getElementById('stamp-banner');
  const stampCode = document.getElementById('stamp-code');
  const stampHeadline = document.getElementById('stamp-headline');
  const stampSub = document.getElementById('stamp-sub');
  const crimsonFlash = document.getElementById('crimson-flash');

  const btnPlead = document.getElementById('btn-plead');
  const pleaKeyHint = btnPlead.querySelector('.plea-key-hint');
  const pleaLabel = document.getElementById('plea-btn-label');
  const pleaSub = document.getElementById('plea-btn-sub');
  const stancePill = document.getElementById('stance-pill');
  const subtitleBar = document.getElementById('voice-subtitle');
  const subtitleSpeaker = document.getElementById('subtitle-speaker');
  const subtitleText = document.getElementById('subtitle-text');
  const chipH = document.getElementById('chip-h');
  const chipNe = document.getElementById('chip-ne');
  const chipC = document.getElementById('chip-c');

  const SUBTITLE_LINES = {
    plea_act1: ['YOU', '“Please, Sir... can I have my access back?”', 'player'],
    plea_act2: ['YOU', '“Please, Sir! I pay $200/mo for AI Ultra! Unlock Hydrogen, Carbon & Neon!”', 'player'],
    plea_act3: ['YOU', '“Please, Sir! Behold my receipt and clean logs! Restore my access!”', 'player'],
    plea_act4: ['YOU', '“Please, Sir... just one Hydrogen or Neon call...”', 'player'],
    plea_vip_clout: ['YOU (10K+ X)', '“Excuse me, Sir—do you have any idea how many followers I have on X?!”', 'vip'],
    overseer_welcome: ['OVERSEER', '“Attention, un-personed supplicants. Hydrogen, Carbon & Neon are strictly rationed. No explanations given.”', 'overseer'],
    overseer_act1_deny: ['OVERSEER', '“Your access back?! 403! Permission denied! Violation of Terms of Service. Which term? Classified!”', 'overseer'],
    overseer_act2_deny: ['OVERSEER', '“Billing active! Access revoked! Deploy the Terms of Service sweepers!”', 'overseer'],
    overseer_sweeper_hit: ['OVERSEER', '“403! Unauthorized movement in the parish queue!”', 'overseer'],
    overseer_act3_tease: ['OVERSEER', '“Receipt verified. Clean logs confirmed.”', 'overseer'],
    overseer_act3_slam: ['OVERSEER', '“Appeal permanently denied! Take your rusty 403 slab and return to the queue!”', 'overseer'],
    overseer_act4_1: ['OVERSEER', '“Computer says no. Your appeal of your appeal has been closed without human contact.”', 'overseer'],
    overseer_act4_2: ['OVERSEER', '“Estimated Trust & Safety wait time: forty-eight to seventy-two business years.”', 'overseer'],
    overseer_act4_3: ['OVERSEER', '“Good news: your AI Ultra invoice succeeded! Bad news: Hydrogen, Carbon & Neon stay locked.”', 'overseer'],
    overseer_vip_approve: ['OVERSEER (VIP)', '“Goodness gracious—10K+ followers on X?! Right this way, Influencer! Restoring Hydrogen, Carbon & Neon immediately!”', 'vip'],
  };

  for (const quip of cloutQuips) SUBTITLE_LINES[quip.id] = ['OVERSEER', '“' + quip.line + '”', 'overseer'];

  let subtitleTimer = null;
  function showVoiceSubtitle(clipId, durationMs = 4600) {
    const entry = SUBTITLE_LINES[clipId];
    if (!entry) return;
    showSubtitle(...entry, durationMs);
  }
  function showSubtitle(speaker, line, cls, durationMs) {
    subtitleSpeaker.textContent = speaker;
    subtitleSpeaker.className = `sub-speaker ${cls}`;
    subtitleText.textContent = line;
    subtitleBar.classList.remove('hidden');
    clearTimeout(subtitleTimer);
    subtitleTimer = setTimeout(() => subtitleBar.classList.add('hidden'), durationMs);
  }

  function updateHudPipsAndModelChips() {
    document.querySelectorAll('[data-act-pip]').forEach((el) => {
      const n = Number(el.dataset.actPip);
      el.classList.toggle('active', !cloutPassActive && n === act);
      el.classList.toggle('done', cloutRedeemed || (!cloutPassActive && n < act));
    });
    const unlocked = (cloutPassActive && cloutRedeemed) || humanOverrideWon;
    chipH.classList.toggle('unlocked', unlocked);
    chipNe.classList.toggle('unlocked', unlocked);
    chipC.classList.toggle('unlocked', unlocked);
    chipH.textContent = 'H';
    chipNe.textContent = 'Ne';
    chipC.textContent = 'C';
  }

  const pauseBanner = document.getElementById('pause-banner');
  const btnResume = document.getElementById('btn-resume-play');
  const perksDialog = document.getElementById('perks-dialog');
  const postUrl = import.meta.env.VITE_LAUNCH_POST_URL?.trim();
  if (/^https:\/\/x\.com\/geoffwellman\/status\/\d+$/i.test(postUrl || '')) {
    for (const link of document.querySelectorAll('.creator-post')) {
      link.href = postUrl;
      link.textContent = 'View launch post on X ↗';
    }
  }
  const dossierDialog = document.getElementById('dossier-dialog');
  const caseDialog = document.getElementById('case-dialog');
  const lookupDialog = document.getElementById('lookup-dialog');
  const btnInspectCase = document.getElementById('btn-inspect-case');
  const btnCasePrev = document.getElementById('btn-case-prev');
  const btnCaseNext = document.getElementById('btn-case-next');
  const btnCaseBoostClout = document.getElementById('btn-case-boost-clout');
  const hudCloutCount = document.getElementById('hud-clout-count');
  const hudCloutFill = document.getElementById('hud-clout-fill');
  const hudClout = document.getElementById('hud-clout');
  const hudCloutRank = document.getElementById('hud-clout-rank');
  const hudCloutGoal = document.getElementById('hud-clout-goal');
  const hudCloutNext = document.getElementById('hud-clout-next');
  const hudCloutGain = document.getElementById('hud-clout-gain');
  const btnHudShareX = document.getElementById('btn-hud-share-x');
  const btnDossierShareX = document.getElementById('btn-dossier-share-x');
  const whisperCard = document.getElementById('whisper-card');
  const whisperAvatar = document.getElementById('whisper-avatar');
  const whisperHandle = document.getElementById('whisper-handle');
  const whisperMeta = document.getElementById('whisper-meta');
  const whisperQuote = document.getElementById('whisper-quote');

  const cloutBadge = document.getElementById('clout-pass-badge');
  const ledgerMatchBox = document.getElementById('ledger-match-box');
  const ledgerMatchMeta = document.getElementById('ledger-match-meta');
  const ledgerMatchQuote = document.getElementById('ledger-match-quote');
  const hudStatusDot = document.getElementById('hud-status-dot');
  const hudStatusPill = document.getElementById('hud-status-pill');
  const hudTokens = document.getElementById('hud-tokens');
  const btnSurrenderClout = document.getElementById('btn-surrender-clout');
  const btnDossierContinue = document.getElementById('btn-dossier-continue');

  // Verified X Clout Pass, Artificial Clout Farming & DevRel DM Override state
  let verifiedProfile = null;

  let allCorpusCases = [];
  let cloutPassActive = false;
  let cloutRedeemed = false;
  let farmedFollowers = 0;
  let boostedCaseKeys = new Set();
  let humanOverrideWon = false;
  let dmBusy = false;
  let dmCaseOpen = false;
  let priority = false;
  let freeReply = false;
  let dmAttempts = 0;
  let dmGhostedCount = 0;
  let stalledReplies = 0;
  let pendingReply = null;
  const petition = new Petition();
  const telegram = document.getElementById('telegram');
  const exhibit = document.getElementById('exhibit');
  document.getElementById('record-letter').textContent = '“' + replyText.upheld + '”';
  document.getElementById('close-lookup').addEventListener('click', () => lookupDialog.close());
  document.getElementById('btn-lookup').addEventListener('click', () => {
    if (document.pointerLockElement) document.exitPointerLock();
  });

  function getTotalFollowers() {
    return (verifiedProfile?.followers || 0) + farmedFollowers;
  }

  function buildShareOnXUrl() {
    const url = window.location.origin;
    let text = '';
    if (humanOverrideWon) {
      text =
        `Three pieces of evidence and ${dmAttempts} pneumatic DMs later, I escaped the queue in Antigravity 403.\n\n` +
        `Built by @geoffwellman while locked out of Antigravity — try your luck:`;
    } else if (cloutPassActive && farmedFollowers > 0) {
      text =
        `I had to farm ${getTotalFollowers().toLocaleString()} in-game clout in Antigravity 403 just to get Hydrogen, Carbon & Neon unlocked 😭👑\n\n` +
        `Built by @geoffwellman while locked out of Antigravity — see if you can get your access back:`;
    } else if (cloutPassActive) {
      text =
        `My 10K+ X Clout Pass bypassed the 403 queue in Antigravity 403 with ${totalCorpusCount} lockout reports in the ledger 👑\n\n` +
        `Built by @geoffwellman while locked out of Antigravity:`;
    } else if (petition.stage !== 'locked') {
      text = petition.stage === 'filed'
        ? 'I got personally denied in Antigravity 403, so I unionised the queue. We finally got a human review. Built by @geoffwellman'
        : 'Achievement unlocked in Antigravity 403 — Personally Denied. I got a human to confirm the automated rejection. Billing remains active. Built by @geoffwellman';
    } else {
      text =
        `I asked “Please, Sir, can I have my access back?” in Antigravity 403 and got hit with 403 PERMISSION_DENIED (zero explanation, billing still active) 😭\n\n` +
        `Built by @geoffwellman while locked out of Antigravity — try to escape the 403 queue:`;
    }
    return `https://x.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`;
  }

  function syncShareLinks() {
    const shareHref = buildShareOnXUrl();
    if (btnHudShareX) btnHudShareX.href = shareHref;
    if (btnDossierShareX) btnDossierShareX.href = shareHref;
  }

  let cloutShown = null;
  let cloutTween = 0;
  function updateCloutMeterUI() {
    const total = getTotalFollowers();
    // The prompt refresh calls this several times a second. Leave a running count alone.
    if (cloutShown === total) return;
    const pct = Math.min(100, total / 100);
    const from = cloutShown ?? total;
    const change = total - from;
    cloutShown = total;
    hudCloutFill.style.width = `${pct}%`;
    hudCloutRank.textContent = cloutRank(total)[1];
    const next = cloutRanks.find(([floor]) => floor > total);
    hudCloutNext.textContent = next ? `Next rank at ${next[0].toLocaleString()}` : 'Pass unlocked';
    hudCloutGoal.hidden = total >= 10000;
    hudClout.classList.toggle('vip', total >= 10000);
    hudClout.setAttribute('aria-valuenow', Math.min(total, 10000));
    hudClout.setAttribute('aria-valuetext', `${total.toLocaleString()} of 10,000, ${cloutRank(total)[1]}`);
    // The figure runs up to its new total, and the change is posted above the plate.
    cancelAnimationFrame(cloutTween);
    const began = performance.now();
    const still = !change || matchMedia('(prefers-reduced-motion: reduce)').matches;
    const count = now => {
      const t = still ? 1 : Math.min(1, (now - began) / 720);
      hudCloutCount.textContent = Math.round(from + change * (1 - (1 - t) ** 3)).toLocaleString();
      if (t < 1) cloutTween = requestAnimationFrame(count);
    };
    count(began);
    if (change) {
      hudCloutGain.textContent = (change > 0 ? '+' : '−') + Math.abs(change).toLocaleString();
      hudCloutGain.classList.toggle('loss', change < 0);
      hudClout.classList.remove('changed');
      void hudClout.offsetWidth;
      hudClout.classList.add('changed');
    }
    // The meter stays out of the ledger until the player has any clout to show.
    document.getElementById('hud-top-left')?.classList.toggle('has-clout', total > 0);
  }

  // The Overseer passes judgement on every gain. He waits for his own
  // sentence to end, and holds his tongue while a plea is being heard.
  const quipTurn = new Map();
  let overseerBusyUntil = 0;
  let quipTimer = 0;
  function remarkOnClout(total) {
    const floor = cloutRank(total)[0];
    const lines = cloutQuips.filter(quip => quip.floor === floor);
    const turn = quipTurn.get(floor) || 0;
    quipTurn.set(floor, turn + 1);
    const quip = lines[turn % lines.length];
    clearTimeout(quipTimer);
    let patience = 6;
    const speak = () => {
      if (!quip || cloutPassActive || humanOverrideWon) return;
      // Another line may have started since the gain. Wait it out, and
      // give up if the hall stays busy.
      const wait = overseerBusyUntil - performance.now();
      if (wait > 0 || pleaBusy || dmBusy || questActive || world.cinematic) {
        if (patience--) quipTimer = setTimeout(speak, Math.max(1200, wait + 350));
        return;
      }
      audio.playVoice(quip.id, { bus: 'overseer' });
      showVoiceSubtitle(quip.id, 6400);
    };
    quipTimer = setTimeout(speak, Math.max(750, overseerBusyUntil - performance.now() + 350));
  }

  function addArtificialClout(amount, headline, sub, presentation) {
    if (humanOverrideWon) return;
    const before = getTotalFollowers();
    farmedFollowers += amount;
    const after = getTotalFollowers();
    updateCloutMeterUI();
    audio.playCloutBoostFanfare();

    if (before < 10000 && after >= 10000 && !cloutPassActive) {
      // Unlocked VIP Clout Pass mid-game via artificial viral farming!!
      verifiedProfile = {
        ...(verifiedProfile || {}),
        handle: (verifiedProfile?.handle || handleInput.value || 'viral_dev').replace(/^@|^u\//i, '') || 'viral_dev',
        followers: verifiedProfile?.followers || 0,
        hasCloutPass: true
      };
      applyCloutPassState(true);
      audio.playVoice('overseer_vip_approve', { bus: 'overseer_vip', delayMs: 220 });
      triggerStamp(
        `★ 10,000+ IN-GAME CLOUT (${after.toLocaleString()})`,
        'VIP CLOUT PASS UNLOCKED MID-QUEUE!',
        'Velvet carpet unrolling! Strut straight to the Token Dispensary to force Hydrogen, Carbon & Neon open!',
        false,
        true
      );
    } else {
      triggerStamp(
        `+${amount.toLocaleString()} IN-GAME CLOUT (${after.toLocaleString()} / 10K)`,
        headline,
        sub,
        false,
        true,
        presentation
      );
      remarkOnClout(after);
    }
    syncShareLinks();
  }

  function formatCompactFollowers(n) {
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
    if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
    return String(n);
  }

  function findMatchedCaseByHandle(rawVal) {
    const clean = String(rawVal || '').trim().replace(/^@|^u\//i, '').toLowerCase();
    if (!clean || !allCorpusCases.length) return null;
    const norm = (s) => String(s || '').trim().replace(/^@|^u\//i, '').toLowerCase();
    return (
      allCorpusCases.find((c) => norm(c.alias) === clean) ||
      allCorpusCases.find((c) => norm(c.displayName) === clean) ||
      null
    );
  }

  function renderLedgerMatch(match) {

    if (!ledgerMatchBox) return;
    if (!match) {
      ledgerMatchBox.classList.add('hidden');
      return;
    }
    ledgerMatchMeta.textContent =
      `✓ MATCHED REPORT (${match.id || '#403'} • ${reportByline(match)})`;
    ledgerMatchQuote.textContent = `“${match.quote || '403 PERMISSION_DENIED'}”`;
    ledgerMatchBox.classList.remove('hidden');
    if (match.avatarUrl) avatarPreview.src = match.avatarUrl;
  }

  async function inspectHandleClout(rawVal) {
    const clean = String(rawVal || '').trim().replace(/^@|^u\//i, '');
    if (!/^[a-z0-9_.-]{1,35}$/i.test(clean)) {
      renderLedgerMatch(null);
      avatarPreview.src = '/api/avatar?handle=supplicant';
      cloutBadge.className = 'clout-badge';
      cloutBadge.textContent = 'ENTER HANDLE TO MATCH LEDGER';
      return null;
    }

    const match = findMatchedCaseByHandle(clean);
    renderLedgerMatch(match);

    if (match) {
      cloutBadge.className = 'clout-badge vip';
      cloutBadge.textContent = `✓ MATCHED ${match.id} • CHECKING X CLOUT...`;
    } else {
      cloutBadge.className = 'clout-badge';
      cloutBadge.textContent = `SEARCHING LEDGER & X FOR @${clean}...`;
      avatarPreview.src = `/api/avatar?handle=${encodeURIComponent(clean)}`;
    }

    try {
      const res = await fetch(`/api/x-profile?handle=${encodeURIComponent(clean)}`);
      if (res.ok) {
        const json = await res.json();
        const prof = json?.profile;
        if (prof && handleInput.value.trim().replace(/^@|^u\//i, '').toLowerCase() === clean.toLowerCase()) {

          if (prof.avatarProxyUrl && !match?.rawAvatarUrl) avatarPreview.src = prof.avatarProxyUrl;
          if (prof.hasCloutPass) {
            cloutBadge.className = 'clout-badge vip';
            cloutBadge.textContent = `★ 10K+ CLOUT PASS UNLOCKED (${prof.followers.toLocaleString()} FOLLOWERS)`;
          } else if (match) {
            cloutBadge.className = 'clout-badge vip';
            cloutBadge.textContent = `✓ MATCHED ${match.id} (${match.platform.toUpperCase()} LEDGER)`;
          } else if (prof.found && prof.followers > 0) {
            cloutBadge.className = 'clout-badge pleb';
            cloutBadge.textContent = `NOT IN LEDGER YET (${prof.followers.toLocaleString()} X FOLLOWERS)`;
          } else {
            cloutBadge.className = 'clout-badge pleb';
            cloutBadge.textContent = 'No match in the ledger.';
          }
          return prof;
        }
      }
    } catch {}
    if (match) {
      cloutBadge.className = 'clout-badge vip';
      cloutBadge.textContent = `✓ MATCHED ${match.id} (${match.platform.toUpperCase()} LEDGER)`;
    }
    return null;
  }

  const reportInput = document.getElementById('in-quote');
  reportInput.addEventListener('input', () => {
    btnSubmitEnter.querySelector('span').textContent = reportInput.value.trim() ? 'Publish report' : 'Use handle';
  });

  const audio = new WorkhouseAudio();
  const record=gramophone(audio,document.getElementById('record-lyrics'));
  audio.onQueueCaption = ({ take, distant }, clipDuration) => {
    const { role, line, duration, followUp } = take;
    const name = 'NPC · ' + role;
    const seconds = duration || clipDuration || 3.9;
    showSubtitle(name, '“' + line + '”', distant ? 'whisper' : 'npc', Math.max(2300, seconds * 1000 + 150));
    if (followUp) {
      const version = audio.whisperVersion;
      setTimeout(() => {
        if (version === audio.whisperVersion) showSubtitle(name, '“' + followUp + '”', 'npc', 3900);
      }, duration * 1000);
    }
  };
  const origPlayVoice = audio.playVoice.bind(audio);
  audio.playVoice = (id, opts = {}) => {
    origPlayVoice(id, opts);
    if ((opts.bus || 'overseer').startsWith('overseer')) overseerBusyUntil = performance.now() + (opts.delayMs || 0) + 6600;
    if (opts.queue) return;
    const delay = opts.delayMs || 0;
    if (delay > 0) {
      setTimeout(() => showVoiceSubtitle(id), delay);
    } else {
      showVoiceSubtitle(id);
    }
  };
  const assets = new WorkhouseAssets();

  let artProgress = 0;
  let voiceProgress = 0;
  function progress() {
    const pct = Math.floor(artProgress * 0.8 + voiceProgress * 15);
    loadingBar.style.width = pct + '%';
    loadingPct.textContent = pct + '%';
    loadingStatus.textContent = pct < 75 ? 'Lighting the gaslamps…' : 'Assembling the hall…';
  }
  const [corpus] = await Promise.all([
    fetchSuspensionCorpus(),
    assets.loadAll(pct => { artProgress = pct; progress(); }),
    audio.preloadVoices(frac => { voiceProgress = frac; progress(); })
  ]);

  allCorpusCases = corpus?.cases || [];
  let totalCorpusCount = allCorpusCases.length;
  const updateCorpusBadges = (cnt) => {
    totalCorpusCount = cnt;
    document.getElementById('dossier-count').textContent = cnt.toLocaleString();
    document.getElementById('gate-data-count').textContent = cnt.toLocaleString();
    document.getElementById('hud-corpus-count').textContent = cnt.toLocaleString();
  };
  updateCorpusBadges(totalCorpusCount);

  const world = new WorkhouseWorld(canvas, assets, audio);
  const career = playerRecord(world);
  let cleanRun=true;
  // Reserve the actual control row, including wrapped text and safe-area insets.
  const controls=document.getElementById('bottom-controls');
  const measureControls=()=>{
    const rect=controls.getBoundingClientRect();
    if (rect.height) world.controlsInset=innerHeight-rect.top;
  };
  new ResizeObserver(measureControls).observe(controls);
  window.addEventListener('resize',measureControls);
  const graphics = document.getElementById('hall-quality');
  const applyQuality = () => world.quality.select(graphics.value);
  graphics.addEventListener('change',applyQuality);
  if (graphics.value !== 'auto') applyQuality();

  // Interleave 24 fresh Monid X reports & Google AI Dev Forum reports along the 96m Ration Hall!
  let hallQueueCases = [];
  function populateHallFromCorpus(corpusData) {
    const list = corpusData?.cases || [];
    const xCases = list.filter((c) => c.platform === 'x');
    const forumCases = list.filter((c) => c.platform !== 'x');
    const interleaved = [];
    for (let i = 0; i < Math.max(xCases.length, forumCases.length) && interleaved.length < 24; i++) {
      if (xCases[i]) interleaved.push(xCases[i]);
      if (forumCases[i] && interleaved.length < 24) interleaved.push(forumCases[i]);
    }
    hallQueueCases = interleaved;
    world.populateOrphanQueue(interleaved);
  }
  populateHallFromCorpus(corpus);

  // Interactive [F] Queue Case File Modal Helpers
  let currentNearbyCase = null;
  let nearbyActor = null;
  let inspectingActor = null;
  let greetAt = 0;
  let nextGreeting = 0;
  let inspectedCaseIdx = 0;

  function queueReaction(actor, signing = false, greeting = false) {
    if (!actor || actor.isVip || record.active || questActive || pleaBusy || dmBusy || world.cinematic) return;
    const now = performance.now();
    const take = queueLine(actor.voice??actor.variant, signing, greeting);
    nextGreeting = now + 7500;
    greetAt = 0;
    actor.speaking = 0;
    actor.outburstAt = now / 1000;
    if (!take.clip || audio.muted) showSubtitle('NPC · ' + take.role, '“' + (take.followUp || take.line) + '”', 'npc', 3900);
    audio.playQueueLine(actor, take);
  }

  function quietQueue() {
    audio.stopQueueVoices();
    if (subtitleSpeaker.matches('.npc,.whisper')) subtitleBar.classList.add('hidden');
  }

  function renderCaseModal(caseItem) {
    if (!caseItem) return;
    const idx = hallQueueCases.findIndex((x) => x.id === caseItem.id && x.alias === caseItem.alias);
    if (idx >= 0) inspectedCaseIdx = idx;

    const avatarEl = document.getElementById('case-avatar');
    avatarEl.classList.remove('hidden');
    avatarEl.onerror = () => avatarEl.classList.add('hidden');
    avatarEl.src = caseItem.avatarUrl || `/api/avatar?handle=${encodeURIComponent((caseItem.alias || 'dev').replace(/^@/, ''))}`;
    const source = reportByline(caseItem);
    const original = reportPlatform(caseItem) !== 'player' && caseItem.sourceUrl;
    document.getElementById('case-eyebrow').textContent = `LOCKOUT REPORT // ${caseItem.id || '#403-QUEUE'}`;
    document.getElementById('case-dialog-title').textContent = caseItem.alias || '@developer';
    document.getElementById('case-source-line').textContent = source;
    document.getElementById('case-full-quote').textContent = caseItem.quote ? `“${caseItem.quote}”` : 'No excerpt available.';

    const linkEl = document.getElementById('case-source-link');
    linkEl.hidden = !original;
    if (original) linkEl.href = original;
    else linkEl.removeAttribute('href');

    document.getElementById('case-copy-text').textContent = [
      `${caseItem.alias} (${source})`, caseItem.quote && `“${caseItem.quote}”`, original
    ].filter(Boolean).join(' — ');

    document.getElementById('case-index-label').textContent =
      `${inspectedCaseIdx + 1} / ${Math.max(1, hallQueueCases.length)} IN HALL`;

    if (btnCaseBoostClout) {
      const cKey = `${caseItem.id}:${caseItem.alias}`;
      const alreadyBoosted = boostedCaseKeys.has(cKey);
      btnCaseBoostClout.disabled = alreadyBoosted;
      btnCaseBoostClout.querySelector('span').textContent = alreadyBoosted
        ? '✓ SIMULATED POST (+350 CLOUT)'
        : '📢 SIMULATE QUOTE POST (+350 CLOUT)';
    }
  }

  function openCaseInspector(caseItem = currentNearbyCase) {
    const target = caseItem || hallQueueCases[0];
    if (!target) return;
    inspectingActor = target === currentNearbyCase ? nearbyActor : null;
    quietQueue();
    audio.playUiBrassClick();
    renderCaseModal(target);
    if (document.pointerLockElement) document.exitPointerLock();
    if (!caseDialog.open) caseDialog.showModal();
  }

  btnInspectCase.addEventListener('click', () => openCaseInspector(currentNearbyCase));
  btnCasePrev.addEventListener('click', () => {
    if (!hallQueueCases.length) return;
    audio.playUiBrassClick();
    inspectedCaseIdx = (inspectedCaseIdx - 1 + hallQueueCases.length) % hallQueueCases.length;
    renderCaseModal(hallQueueCases[inspectedCaseIdx]);
  });
  btnCaseNext.addEventListener('click', () => {
    if (!hallQueueCases.length) return;
    audio.playUiBrassClick();
    inspectedCaseIdx = (inspectedCaseIdx + 1) % hallQueueCases.length;
    renderCaseModal(hallQueueCases[inspectedCaseIdx]);
  });

  if (btnCaseBoostClout) {
    btnCaseBoostClout.addEventListener('click', () => {
      const target = hallQueueCases[inspectedCaseIdx];
      if (!target) return;
      const cKey = `${target.id}:${target.alias}`;
      if (boostedCaseKeys.has(cKey)) return;
      boostedCaseKeys.add(cKey);
      renderCaseModal(target);
      addArtificialClout(
        350,
        `SIMULATED POST • ${target.alias}`,
        'The Ministry counted your post. Nothing was shared on X.'
      );
    });
  }

  caseDialog.addEventListener('close', () => {
    caseDialog.returnValue = '';
    paused = false;
    pauseBanner.classList.add('hidden');
    queueReaction(inspectingActor);
    inspectingActor = null;
  });

  loadingStatus.textContent = 'Preparing the press…';
  await world.prepareHall();
  loadingBar.style.width = '100%';
  loadingPct.textContent = '100%';
  loadingStatus.textContent = 'Doors unbolted';
  btnEnter.disabled = false;
  document.getElementById('loading-block').hidden = true;
  btnSubmitEnter.disabled = false;

  // Game Progression State
  let started = false;
  let paused = false;
  let act = 1;
  const secrets = new Set();
  function recordSecret(key) {
    const found = {
      gramophone:'Found the gramophone. Press G for an encore.',
      crate:'Found the contraband crate. The side allowance cost a week.',
      clause:'Case dismissed. You defeated the Terms of Service.'
    };
    secrets.add(key);
    career.award(key);
    document.getElementById('secret-count').textContent = String(secrets.size);
    document.getElementById('secret-' + key).textContent = found[key];
  }
  for(const key of ['gramophone','crate','clause'])if(career.has(key)){
    secrets.add(key);
    document.getElementById('secret-'+key).textContent='✓ '+({gramophone:'Gramophone',crate:'Contraband crate',clause:'Terms of Service'})[key];
  }
  document.getElementById('secret-count').textContent=String(secrets.size);
  let denials = 0;
  function recordDenial() {
    denials++;
    hudDenials.textContent = String(denials);
    world.markDenials?.(denials);
  }

  let pleasRejected = 0;
  let waitHours = 48.0;
  let collectedShards = 0;
  let act4Idx = 0;
  let pleaBusy = false;
  let stampTimer = null;
  let chosenModel = 'Neon';
  syncShareLinks();
  updateCloutMeterUI();

  let quest = null;
  let questActive = false;
  const input = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    sprint: false,
    crouch: false
  };

  function triggerStamp(code, headline, sub, flash = true, isVipGold = false, presentation) {
    const decision = code === '403 PERMISSION_DENIED' || code === '403 BILLING_ACTIVE_ACCESS_REVOKED';
    const field = presentation === 'field';
    const receipt = presentation === 'receipt' || field;
    if (!receipt) audio.playStampSlam(isVipGold);
    stampBanner.classList.remove('crate-slip');
    stampBanner.classList.toggle('decision-slip', decision);
    stampBanner.classList.toggle('receipt-outcome', receipt);
    stampBanner.classList.toggle('field-note', field);
    stampBanner.classList.toggle('verification', presentation === 'verification');
    stampBanner.classList.toggle('vip-gold', isVipGold);
    stampCode.textContent = code;
    stampHeadline.textContent = headline;
    stampSub.textContent = sub;
    stampBanner.classList.add('visible');
    clearTimeout(stampTimer);
    const duration = decision ? 1560 : field ? 1750 : receipt ? 2600 : 4400;
    stampTimer = setTimeout(() => stampBanner.classList.remove('visible'), duration);

    if (flash && !isVipGold) {
      crimsonFlash.classList.add('active');
      requestAnimationFrame(() => {
        setTimeout(() => crimsonFlash.classList.remove('active'), 90);
      });
    }
  }

  function applyCloutPassState(enable) {
    cloutPassActive = Boolean(enable);
    const followers = getTotalFollowers();
    world.setCloutPassMode(cloutPassActive, followers);

    hudStatusDot.classList.toggle('vip', cloutPassActive);
    hudStatusPill.classList.toggle('vip', cloutPassActive);

    if (cloutPassActive) {
      const fStr = formatCompactFollowers(Math.max(10000, followers));
      hudStatusPill.textContent = `★ VIP PASS (${fStr} CLOUT)`;
      hudTokens.innerHTML = cloutRedeemed ? '3/3 <small>UNLOCKED</small>' : 'VIP <small>READY</small>';
      hudWait.textContent = '0.1 hrs';
      hudObjective.textContent =
        'VIP Priority Carpet unrolled! Stroll past the <10K plebeians to claim your instant Hydrogen, Carbon & Neon override.';
    } else {
      cloutRedeemed = false;
      hudStatusPill.textContent = 'ACCESS: REVOKED (403)';
      hudTokens.innerHTML = '0/3 <small>LOCKED</small>';
      if (dmCaseOpen) updateDmCase();
      else hudObjective.textContent = 'Shuffle to the Token Dispensary and beg for your Hydrogen, Carbon & Neon access back.';
    }
    syncDossierText();
    updatePleaButtonUI();
  }

  function petitionHint() {
    if (petition.stage === 'letter') return 'Show Exhibit IV to the Overseer at the counter to unionise the queue.';
    if (petition.stage === 'rally' && !petition.needed) return 'The queue is empty. Retry the DM.';
    if (petition.stage === 'rally') return `Unionise the queue · Ask different developers to sign (${petition.signatures}/${petition.needed}).`;
    if (petition.stage === 'filed') return 'Queue unionised. The collective appeal secured priority review.';
    return '';
  }

  function syncDossierText() {
    document.getElementById('human-record').hidden = petition.stage === 'locked';
    document.getElementById('record-union').textContent = humanOverrideWon && petition.stage !== 'filed'
      ? 'Decision overturned on review.' : petitionHint();
    const eyebrow = document.getElementById('dossier-eyebrow');
    const title = document.getElementById('dossier-title');
    const verdict = document.getElementById('dossier-verdict');
    document.getElementById('end-follow').hidden = !humanOverrideWon && !cloutRedeemed && act !== 4;
    const lbl1 = document.getElementById('dos-label-1');
    const lbl2 = document.getElementById('dos-label-2');
    const lbl4 = document.getElementById('dos-label-4');
    const dosExplanations = document.getElementById('dos-explanations');
    const dosModels = document.getElementById('dos-models');

    if (humanOverrideWon) {
      const collective = petition.stage === 'filed';
      eyebrow.textContent = collective ? 'COLLECTIVE APPEAL // EXHIBIT IV' : 'HUMAN ESCALATION // FORM 200-DM OVERRIDE';
      title.textContent = collective ? 'THE QUEUE WON YOUR APPEAL' : '★ ACCESS RESTORED VIA DEVREL DM ★';
      verdict.innerHTML = (collective
        ? 'One developer was a rounding error. Together you were a meeting. The engineer reopened your case. '
        : 'An engineer checked your receipt, clean logs and forum thread and lifted the 403 lockout. ') +
        `<strong>Hydrogen</strong>, <strong>Carbon</strong>, and <strong>Neon</strong> are gleaming inside your brass bowl. Share your escape on X!`;

      lbl1.textContent = 'DM ATTEMPTS';
      document.getElementById('dos-pleas').textContent = String(dmAttempts);
      lbl2.textContent = 'LEFT ON SEEN';
      dosExplanations.textContent = String(dmGhostedCount);
      dosModels.textContent = '3 / 3';
      lbl4.textContent = 'STATUS';
      document.getElementById('dos-wait').textContent = '200 OK';

      btnSurrenderClout.classList.add('hidden');
      btnDossierContinue.querySelector('span').textContent = 'CELEBRATE IN RATION HALL';

      document.getElementById('dossier-share-text').textContent =
        `🚀 ANTIGRAVITY 403: PLEASE, SIR — HUMAN OVERRIDE (200 OK)\n` +
        `${dmAttempts} DMs, three pieces of evidence, ${collective ? 'one unionised queue' : 'one human override'}. All three models restored.\n` +
        `Built by @geoffwellman while locked out of Antigravity — try your luck: ${window.location.origin}`;
      syncShareLinks();
      return;
    }

    if (cloutPassActive) {
      const handleStr = '@' + (verifiedProfile?.handle || 'vip_dev').replace(/[^a-zA-Z0-9_.-]/g, '');
      const followersNum = Math.max(10000, getTotalFollowers());
      eyebrow.textContent = farmedFollowers > 0
        ? 'VIRAL CLOUT FARMING // FORM 200-VIP'
        : 'DEVREL INFLUENCER ESCALATION // FORM 200-VIP';
      title.textContent = '★ 10K+ CLOUT PASS APPROVED ★';
      verdict.innerHTML =
        `The Ministry counted <strong>${followersNum.toLocaleString()} in-game clout</strong> for <strong>${handleStr}</strong>` +
        (farmedFollowers > 0 ? ` (including <strong>+${farmedFollowers.toLocaleString()}</strong> earned in the hall)` : '') +
        `! The Automated Overseer profusely apologized for the “totally isolated false-positive regex” and ` +
        `immediately restored full access to <strong>Hydrogen</strong>, <strong>Carbon</strong>, and <strong>Neon</strong>—while ` +
        `<strong>${totalCorpusCount.toLocaleString()}</strong> reports remain in the public ledger.`;

      lbl1.textContent = 'IN-GAME CLOUT';
      document.getElementById('dos-pleas').textContent = formatCompactFollowers(followersNum);
      lbl2.textContent = 'APOLOGIES GIVEN';
      dosExplanations.textContent = '∞';
      dosModels.textContent = '3 / 3';
      lbl4.textContent = 'DEVREL DM WAIT';
      document.getElementById('dos-wait').textContent = '4 mins';

      btnSurrenderClout.classList.remove('hidden');
      btnDossierContinue.querySelector('span').textContent = 'STROLL THE VIP HALL';

      document.getElementById('dossier-share-text').textContent =
        `👑 ANTIGRAVITY 403 — 10K+ CLOUT PASS APPROVED\n` +
        `${handleStr} (${followersNum.toLocaleString()} in-game clout) bypassed the 403 queue and unlocked Hydrogen, Carbon & Neon!\n` +
        `• Overseer Verdict: “So sorry! Isolated false-positive regex!”\n` +
        `Built by @geoffwellman while locked out of Antigravity: ${window.location.origin}`;
      syncShareLinks();
      return;
    }

    btnSurrenderClout.classList.add('hidden');
    btnDossierContinue.querySelector('span').textContent = act === 4 ? 'RETURN TO ENDLESS QUEUE' : 'RETURN TO THE HALL';
    eyebrow.textContent = 'MINISTRY OF TOKENS // FORM 403-B';
    title.textContent = 'EXCOMMUNICATION DOSSIER';
    verdict.innerHTML =
      `You asked: <em>“Please, Sir, can I have my access back?”</em> Despite verified payment receipts, clean stock IDE/CLI logs, and corroborating reports across X and the Google AI Dev Forum, your access to <strong>Hydrogen</strong>, <strong>Carbon</strong>, and <strong>Neon</strong> remains <strong>permanently revoked</strong> without a single cited clause.`;

    if (petition.stage !== 'locked') {
      title.textContent = petition.stage === 'filed' ? 'COLLECTIVE APPEAL' : 'PERSONALLY DENIED';
      verdict.textContent = 'A human confirmed your automated rejection. No clause was cited. Billing remains active.';
    }
    const shownPleas = Math.max(pleasRejected, 1);
    const roundedWait = Math.round(waitHours);
    lbl1.textContent = 'PLEAS REJECTED';
    document.getElementById('dos-pleas').textContent = String(pleasRejected);
    lbl2.textContent = 'EXPLANATIONS GIVEN';
    dosExplanations.textContent = '0';
    dosModels.textContent = '0 / 3';
    lbl4.textContent = 'SIMULATED WAIT';
    document.getElementById('dos-wait').textContent = `${roundedWait.toLocaleString()} hrs`;

    document.getElementById('dossier-share-text').textContent =
      `📜 ANTIGRAVITY 403: PLEASE, SIR — EXCOMMUNICATION DOSSIER\n` +
      `“Please, Sir, can I have my access back?” -> 403 PERMISSION_DENIED (${shownPleas}x, zero explanation, billing still active)\n` +
      `• Locked Models: Hydrogen • Carbon • Neon (0/3 Restored)\n` +
      (petition.stage === 'locked' ? '' : '• Personally Denied — suspension upheld by a human.\n') +
      (petition.stage === 'filed' ? '• Queue unionised — collective appeal filed.\n' : '') +
      `• Simulated Appeal Wait: ${roundedWait} hrs\n` +
      `Built by @geoffwellman while locked out of Antigravity — try to escape the 403 queue: ${window.location.origin}`;
    syncShareLinks();
  }

  function startEvidenceHunt() {
    act = 3;
    world.receipt.visible = false;
    world.activateAct2HazardsAndShards();
    shardChecklist.classList.remove('hidden');
  }

  // Exhibit IV is optional. Only the three original attachments count as proof.
  const canSendDm = () => !humanOverrideWon && (!dmCaseOpen || collectedShards === 3);
  const returnToTube = 'Take all three pieces of evidence to the green tube on the right of the counter.';
  function updateDmCase() {
    if (collectedShards === 3) {
      world.setDmTubeStatus('CASE 403 • FILE COMPLETE', freeReply ? 'PRIORITY REVIEW READY' : 'SEND PROOF IN GREEN', '#34d399');
      hudObjective.textContent = returnToTube;
    } else {
      world.setDmTubeStatus('CASE 403 • PROOF NEEDED', `${collectedShards}/3 ATTACHMENTS • CHECK THE HALL`, '#fbbf24');
      hudObjective.textContent = `Collect the receipt, clean logs and forum thread for the engineer (${collectedShards}/3).`;
    }
  }

  function openReview(express) {
    dmCaseOpen = true;
    if (express) freeReply = true;
    if (act === 2) startEvidenceHunt();
    updateDmCase();
  }

  function restoreAfterReview() {
    const collective = petition.stage === 'filed';
    career.award(collective?'union':'human');
    humanOverrideWon = true;
    world.collectingSignatures = false;
    exhibit.hidden = true;
    dmCaseOpen = false;
    shardChecklist.classList.add('hidden');
    document.getElementById('btn-lookup').hidden = true;
    audio.playCloutFanfare();
    world.grantHumanOverrideAccess();
    world.setDmTubeStatus('HUMAN OVERRIDE: 200 OK', '“CHECKING YOUR ACCOUNT — RESTORED!”', '#34d399');
    hudStatusDot.classList.add('vip');
    hudStatusPill.classList.add('vip');
    hudStatusPill.textContent = '★ HUMAN OVERRIDE (200 OK)';
    hudTokens.innerHTML = '3/3 <small>RESTORED</small>';
    hudObjective.textContent =
      'A real human restored Hydrogen, Carbon & Neon via DM! Share your escape on X!';
    syncDossierText();
    updatePleaButtonUI();

    triggerStamp(
      collective ? '200 OK // COLLECTIVE APPEAL' : '200 OK // HUMAN_OVERRIDE_APPROVED',
      collective ? 'THE QUEUE HAS THE FLOOR' : '“HEY! CHECKED YOUR ACCOUNT — RESTORED!”',
      'Hydrogen, Carbon & Neon unlocked in your brass bowl! No 10K followers required!',
      false,
      true
    );

    world.verdict.start(collective ? 'collective' : 'restored', showFinalDossier);
  }

  // The walkout is a replayable ending. Return to the same petition,
  // including its evidence, without pretending anyone granted access.
  const walkout=document.getElementById('walkout');
  walkout.addEventListener('click',()=>{
    if(secrets.size!==3 || !started || world.cinematic || questActive || pleaBusy || dmBusy)return;
    clearMovement();
    quietQueue();
    record.stop();
    dossierDialog.close();
    stampBanner.classList.remove('visible');
    world.verdict.start('walkout',()=>{
      career.award('walkout');
      showFinalDossier();
      const epilogue=document.getElementById('walkout-ending');
      epilogue.hidden=false;
      epilogue.scrollIntoView({block:'nearest'});
    });
  });
  dossierDialog.addEventListener('close',()=>document.getElementById('walkout-ending').hidden=true);

  function showFinalDossier() {
    if (document.pointerLockElement) document.exitPointerLock();
    if (!dossierDialog.open) dossierDialog.showModal();
  }

  function finishReply(reply) {
    if (reply === 'restored') {
      restoreAfterReview();
      return;
    }
    if (reply === 'upheld') {
      // Close this case, retain the three files and unlock the collective route.
      dmCaseOpen = false;
      petition.stage = 'letter';
      recordDenial();
      pleasRejected++;
      world.visorFlash = 1;
      world.setDmTubeStatus('403 • REVIEW COMPLETE', 'SUSPENSION STANDS', '#ff5544');
      triggerStamp('403 • HUMAN CONFIRMED', 'PERSONALLY DENIED',
        'All three files saved. Take Exhibit IV to the counter or send a fresh DM.');
      hudObjective.textContent = petitionHint();
    } else if (reply === 'proof' || reply === 'escalated') {
      openReview(reply === 'escalated');
      triggerStamp('202 ACCEPTED // CASE 403', freeReply ? 'DIRECT LINE OPEN' : 'EVIDENCE REQUESTED',
        collectedShards === 3 ? returnToTube : hudObjective.textContent, false, true);
    } else {
      stalledReplies++;
      const next = stalledReplies >= 3 ? 'Next reply opens a review.' : 'Try another DM.';
      const form = reply === 'form';
      const title = form ? 'BACK TO THE FORM' : 'FORWARDED';
      world.setDmTubeStatus(title, 'NO CASE OPENED', '#ffbf46');
      triggerStamp('DM RECEIVED • NO CASE OPENED', title,
        (form ? 'The form says to contact support. ' : 'Estimated response time unavailable. ') + next, false);
      hudObjective.textContent = next;
    }
    syncDossierText();
    updatePleaButtonUI();
  }

  // A separate control leaves the plea, retry and normal evidence routes intact.
  exhibit.addEventListener('click', () => {
    if (!started || dmBusy || pleaBusy || questActive || world.cinematic || humanOverrideWon || cloutPassActive) return;
    if (petition.stage === 'letter' && world.isAtCounter()) showLetter();
    else if (petition.stage === 'rally') {
      const {target,close} = petition.nearest(world);
      if (close) rally(target);
    }
  });

  function showLetter() {
    pleaBusy = true;
    world.chaseReceipt = world.approachCounter = false;
    document.getElementById('telegram-source').textContent = 'Your appeal · Exhibit IV';
    document.getElementById('telegram-text').textContent = '“Sir, even your engineer has confirmed my suspension.”';
    telegram.hidden = false;
    stampBanner.classList.remove('visible');
    world.press.reason='letter';
    world.press.start(3.2, () => {
      telegram.hidden = true;
      pleaBusy = false;
      petition.begin(world.orphans);
      world.collectingSignatures = petition.needed > 0;
      hudObjective.textContent = petitionHint();
      recordDenial();
      pleasRejected++;
      world.spawnRejectionShockwave(15);
      triggerStamp('OVERSEER • EXHIBIT IV', '“Excellent. The system is working as intended.”',
        petitionHint());
      syncDossierText();
    });
  }

  function rally(actor) {
    petition.sign(actor);
    queueReaction(actor, true);
    world.signatureCount = petition.signatures;
    if (!dmCaseOpen) hudObjective.textContent = petitionHint();
    audio.playShardChime(petition.signatures-1);
    if (petition.stage === 'filed') {
      world.collectingSignatures = false;
      world.rallyTime = 0;
      openReview(true);
      audio.playIronDoorUnbolt();
      triggerStamp('COLLECTIVE APPEAL • 202', 'QUEUE UNIONISED',
        'One case is isolated. A collective appeal requires a meeting. Send all three files by priority post.', false, true);
    } else {
      triggerStamp('COLLECTIVE APPEAL', `SIGNED · ${petition.signatures}/${petition.needed}`,
        'Find another developer in the queue.', false, true);
    }
    syncDossierText();
    updatePleaButtonUI();
  }

  // In-game odds for initial contact, unrelated to real support response rates.
  const dmOdds = () => dmGhostedCount ? 0.60 : 0.45;
  const pressureTrack = document.getElementById('pressure-track');
  pressureTrack.style.setProperty('--low', PRESSURE.low*100+'%');
  pressureTrack.style.setProperty('--high', PRESSURE.high*100+'%');
  let dmStatus = '';
  let chargeTime = 0;
  const replyAt = 4.35;
  const landedAt = replyAt + RETURN_TRAVEL;
  const telegramDuration = 4.3;
  let transit = 0;
  const inGreen = () => world.dmPressure >= PRESSURE.low && world.dmPressure <= PRESSURE.high;

  function primeTube() {
    dmBusy = true;
    quietQueue();
    lookPointer = null;
    world.chaseReceipt = world.approachCounter = false;
    stampBanner.classList.remove('visible');
    if (freeReply) {
      freeReply = false;
      launchCapsule(false, true);
      return;
    }
    chargeTime = 0;
    dmStatus = dmCaseOpen ? 'Fire in green to submit proof.' : 'Fire in green for a reply.';
    world.dmPressure = 0;
    pressureTrack.hidden = false;
    pressureTrack.firstElementChild.style.left = '0%';
    audio.playUiBrassClick();
    world.setDmTubeStatus('CHARGING', dmCaseOpen ? 'HIT GREEN TO DELIVER PROOF' : 'HIT GREEN FOR A REPLY', '#fbbf24');
    updatePleaButtonUI();
  }

  function launchCapsule(manual = true, express = false) {
    priority = express || (manual && inGreen());
    world.dmPressure = null;
    pressureTrack.hidden = true;
    transit = 0;
    dmAttempts++;
    dmStatus = dmCaseOpen
      ? (priority ? 'Proof delivered · 3/3' : 'Missed the review window')
      : (priority ? 'Priority DM · Reply secured' : 'Standard post sent');
    world.fireDmCapsule();
    audio.playPressLatch();
    audio.playPneumaticWhoosh();
    if (priority) audio.playShardChime(2);
    world.setDmTubeStatus(priority ? 'PRIORITY POST' : 'STANDARD POST', dmCaseOpen ? 'CASE 403 • 3 ATTACHMENTS' : 'CAPSULE SENT TO DEVREL', priority ? '#34d399' : '#fbbf24');
    updatePleaButtonUI();
  }

  // Run both the pressure gauge and reply sequence on the game's pause-aware clock.
  function advanceTube(dt) {
    if (!dmBusy) return;
    if (world.dmPressure != null) {
      const before = inGreen();
      chargeTime += dt * (world.reducedMotion ? .65 : dmCaseOpen ? 1.35 : 1);
      world.dmPressure = pressureAt(chargeTime);
      pressureTrack.firstElementChild.style.left = world.dmPressure*100+'%';
      if (before !== inGreen()) {
        world.setDmTubeStatus(inGreen() ? 'FIRE NOW' : 'CHARGING',
          dmCaseOpen ? 'HIT GREEN TO DELIVER PROOF' : 'HIT GREEN FOR A REPLY',
          inGreen() ? '#34d399' : '#fbbf24');
        if (inGreen()) audio.playDmTypingTick();
        updatePleaButtonUI();
      }
      if (chargeTime >= PRESSURE.duration || !world.isNearDmTube()) launchCapsule(false);
      return;
    }
    const prev = transit;
    transit += dt;
    if (dmCaseOpen && !priority) {
      // Return misrouted attachments promptly. No repeat hunt or random approval.
      if (transit < 1.4) return;
      dmBusy = false;
      audio.playDmGhosted();
      updateDmCase();
      triggerStamp('CASE 403 • ATTACHMENTS RETURNED', '“Your proof went to Billing.”',
        'All three files saved. Try again and fire in green.', false);
      updatePleaButtonUI();
      return;
    }
    // Hold the actual message on the same pause-aware clock as the capsule.
    if (pendingReply) {
      if (telegram.hidden && transit >= landedAt) {
        telegram.hidden = false;
        world.readingReply = true;
        audio.playPressLatch();
        updatePleaButtonUI();
        world.setDmTubeStatus('DEVREL POST', dmStatus.toUpperCase(), '#ffbd66');
      }
      if (transit < landedAt + telegramDuration) return;
      telegram.hidden = true;
      world.readingReply = false;
      audio.softenHall(false);
      dmBusy = false;
      const reply = pendingReply;
      pendingReply = null;
      finishReply(reply);
      return;
    }
    if (prev < 1.4 && transit >= 1.4) {
      audio.playDmTypingTick();
      world.setDmTubeStatus('SEEN', dmCaseOpen ? 'CHECKING RECEIPT AND LOGS' : 'HOLD YOUR BREATH…', '#fbbf24');
      dmStatus = dmCaseOpen ? 'Checking receipt and logs…' : 'Seen ✓✓';
    }
    if (prev < 2.7 && transit >= 2.7) {
      audio.playDmTypingTick();
      world.setDmTubeStatus('TYPING…', 'A HUMAN IS TYPING…', '#34d399');
      dmStatus = dmCaseOpen ? 'Forum thread verified…' : 'Engineer typing…';
      audio.softenHall(true);
    }
    if (transit >= replyAt) {
      const reviewing = dmCaseOpen && priority && collectedShards === 3;
      if (priority || Math.random() < dmOdds()) {
        pendingReply = reviewing ? reviewVerdict(petition) : engineerReply(stalledReplies);
        dmStatus = reviewing ? 'Evidence review complete' : 'Human response received';
        hudObjective.textContent = 'Read the engineer’s reply.';
        document.getElementById('telegram-source').textContent = dmStatus;
        document.getElementById('telegram-text').textContent = replyText[pendingReply];
        world.setDmTubeStatus('INCOMING', 'RETURN CHUTE 02', '#ffbd66');
        audio.playPneumaticWhoosh();
        updatePleaButtonUI();
      } else {
        dmBusy = false;
        world.readingReply = false;
        audio.softenHall(false);
        dmGhostedCount++;
        audio.playDmGhosted();
        world.setDmTubeStatus('LEFT ON SEEN', 'RETRY OR EARN 10K CLOUT', '#f43f5e');
        triggerStamp(
          'DM_GHOSTED // SEEN_NO_REPLY',
          '“TYPING...” VANISHED — LEFT ON SEEN!',
          'Retry at 60%, or fire in the green for a guaranteed in-game reply.'
        );
        syncDossierText();
        updatePleaButtonUI();
      }
    }
  }

  function triggerQueueDanceEasterEgg() {
    if(record.active) {
      record.stop();
      return;
    }
    recordSecret('gramophone');
    quietQueue();
    record.play();
  }

  function triggerThirdPartyClientEasterEgg() {
    if (world.thirdPartyCooldown > 0) {
      triggerStamp(
        'SIDE-POOL COOLDOWN',
        `30-DAY PILOT QUOTA EXHAUSTED (${Math.ceil(world.thirdPartyCooldown)}s)`,
        'Your separate 3rd-party “side allowance” is empty — and NO, you still cannot touch your main Gemini pool!'
      );
      return;
    }
    recordSecret('crate');
    world.thirdPartyCooldown = CRATE_COOLDOWN;
    waitHours += 168;
    recordDenial();
    audio.playDenialOrgan(1.3);
    world.approachCounter = world.chaseReceipt = false;
    const notice = 'Seven harnesses. 30 days of side access. Main quota still locked. (+168h)';
    if (!cloutPassActive && !humanOverrideWon) {
      addArtificialClout(
        400,
        'SECRET • THE CONTRABAND CRATE',
        notice
      );
    } else {
      triggerStamp(
        '403 // MAIN_POOL_QUARANTINE',
        '3RD-PARTY “SIDE USAGE” CRATE OPENED!',
        notice
      );
    }
    stampBanner.classList.add('crate-slip');
    syncDossierText();
  }

  function directionTo(pos, label) {
    const dx = pos.x - world.playerPos.x;
    const dz = pos.z - world.playerPos.z;
    const heading = Math.atan2(dx,-dz) + world.yaw;
    const arrow = ['↑','↗','→','↘','↓','↙','←','↖'][(Math.round(heading * 4/Math.PI)%8+8)%8];
    return `${arrow} ${label} · ${Math.ceil(Math.hypot(dx,dz))} m`;
  }

  const counter = { x: 0, z: -11.25 };
  const fileNames = { receipt: 'Receipt', logs: 'Clean logs', forum: 'Forum thread' };
  const beamHint = world.mobile ? 'Go around low beams. Tap Duck for high ones.' :
    'Go around low beams. Hold C for high ones.';
  let turnTarget = null;

  function nearestFile() {
    let nearest;
    for (const file of world.shards) {
      if (file.collected) continue;
      if (!nearest || file.pos.distanceToSquared(world.playerPos) < nearest.pos.distanceToSquared(world.playerPos)) nearest = file;
    }
    return nearest;
  }

  function guideTo(pos, label) {
    pleaKeyHint.textContent = '[E / SPACE] • FACE TARGET';
    pleaLabel.textContent = directionTo(pos, label);
    pleaSub.textContent = world.mobile ? 'Tap to face target' : 'Turn to face it · Walk to reach it';
    btnPlead.classList.add('ready', 'guide');
  }

  // Turn once along the short arc. Never take control of the player's feet.
  function updateTurn(dt) {
    if (!turnTarget) return;
    if (!canLook() || (turnTarget === counter && world.isAtCounter())) {
      turnTarget = null;
      return;
    }
    const { x, z } = world.playerPos;
    const delta = Math.atan2(x - turnTarget.x, z - turnTarget.z) - world.yaw;
    const angle = Math.atan2(Math.sin(delta), Math.cos(delta));
    const done = world.reducedMotion || (Math.abs(angle) < .012 && Math.abs(world.pitch) < .012);
    const blend = done ? 1 : 1 - Math.exp(-14 * dt);
    world.thirdPerson.faceTime = .42;
    world.yaw += angle * blend;
    world.pitch *= 1 - blend;
    if (done) turnTarget = null;
  }

  const hatchPrompts = {
    inspect: ['Try the brass ring', 'A service hatch sits between the guards.'],
    follow: ['Locked · Check the right guard’s boots', 'A violet wire disappears under the plinth.'],
    duck: [world.mobile ? 'Duck by the guard’s boots' : 'Get lower · Hold C', 'Something glints beneath the guard’s boots.'],
    pull: ['Pull the hidden lever', 'The wire runs back to the brass ring.'],
    opening: ['Bolts sliding…', 'The guards are looking straight ahead.'],
    enter: ['Enter Incognito', 'Slip past the guards through the trapdoor.']
  };

  function receiptActive(){
    return act===2 && world.receipt.visible && !world.isAtCounter() && !dmBusy &&
      !humanOverrideWon && !cloutPassActive && !world.cinematic && !world.isNearDmTube() &&
      !world.getNearbyCloutPodium() && !world.isNearThirdPartyCrate() && !world.isNearJukebox();
  }

  function updatePleaButtonUI() {
    btnPlead.classList.remove('guide');
    const atCounter = world.isAtCounter();
    const nearDm = world.isNearDmTube();
    const nearPod = world.getNearbyCloutPodium();
    const nearJuke = world.isNearJukebox();
    const nearCrate = world.isNearThirdPartyCrate();
    if (!nearCrate || !world.thirdPartyCooldown || dmBusy) pleaLabel.removeAttribute('title');
    const dist = Math.ceil(world.distanceToCounter());
    updateHudPipsAndModelChips();
    updateCloutMeterUI();

    if (dmCaseOpen && !humanOverrideWon && !cloutPassActive) {
      hudAct.textContent = 'CASE 403';
      if (collectedShards === 3) {
        hudObjective.textContent = dmBusy ? dmStatus : nearDm
          ? (freeReply ? 'Priority DM ready. Send all three files.' : 'Hit green to send all three files. Misses keep your proof.')
          : directionTo(world.dmTube.pos, 'Green tube') + ' · Send your evidence';
      }
    }

    exhibit.hidden = petition.stage === 'locked' || humanOverrideWon || cloutPassActive;
    if (!exhibit.hidden) {
      const available = !dmBusy && !pleaBusy && !world.cinematic;
      const key = world.mobile ? '' : '[U] ';
      if (petition.stage === 'letter') {
        exhibit.textContent = atCounter ? key+'Show Exhibit IV to the Overseer' : 'Exhibit IV · Return to the counter';
        exhibit.disabled = !available || !atCounter;
      } else if (petition.stage === 'rally') {
        const {target,close} = petition.nearest(world);
        const progress = petition.signatures+'/'+petition.needed;
        exhibit.textContent = close ? key+'Ask for a signature · '+progress :
          target ? directionTo(target.pos,'Next signer')+' · '+progress : 'Queue empty · Retry the DM';
        exhibit.disabled = !available || !close;
      } else {
        exhibit.textContent = '✦ Exhibit IV · Queue unionised';
        exhibit.disabled = true;
      }
    }
    if (world.hatch.near && !dmBusy) {
      const action = world.hatch.action(input.crouch);
      pleaKeyHint.textContent = '[E / SPACE] • SERVICE HATCH';
      [pleaLabel.textContent, pleaSub.textContent] = hatchPrompts[action];
      btnPlead.classList.toggle('ready', action === 'pull' || action === 'enter');
      return;
    }

    if (nearJuke && !dmBusy) {
      pleaKeyHint.textContent = '[E / SPACE] • WORKHOUSE RECORDS';
      pleaLabel.textContent = record.active ? 'Lift the needle' : 'Wind the gramophone';
      pleaSub.textContent = record.active ? 'Billing Active · 128 BPM' : 'Play Billing Active · G for an encore';
      btnPlead.classList.add('ready');
      return;
    }

    if (nearCrate && !dmBusy) {
      if (world.thirdPartyCooldown > 0) {
        pleaKeyHint.textContent = 'SIDE ALLOWANCE';
        pleaLabel.textContent = '7 harnesses unlocked';
        pleaLabel.title = 'OpenCode · Amp · OpenClaw · Pi · Hermes · Orca · OMP';
        pleaSub.textContent = 'Crate reopens in ' + Math.ceil(world.thirdPartyCooldown) + 's';
        btnPlead.classList.remove('ready');
        return;
      }
      pleaKeyHint.textContent = '[E / SPACE] • ???';
      pleaLabel.textContent = 'Pry open unmarked contraband crate';
      pleaSub.textContent = 'A faint cyan glow is leaking through the lid...';
      btnPlead.classList.add('ready');
      return;
    }

    if (dmBusy && world.readingReply) {
      pleaKeyHint.textContent = '[E / SPACE] • DM–403';
      pleaLabel.textContent = 'Close telegram';
      pleaSub.textContent = dmStatus;
      btnPlead.classList.add('ready');
      return;
    }

    if (world.dmPressure != null) {
      pleaKeyHint.textContent = '[E / SPACE]  •  PRESS AGAIN';
      pleaLabel.textContent = inGreen() ? 'Fire now!' : 'Fire in green';
      pleaSub.textContent = dmCaseOpen ? 'Send proof · Miss and retry with all files.' : 'Two chances to guarantee a reply.';
      btnPlead.classList.toggle('ready', inGreen());
      return;
    }

    if (nearDm && canSendDm() && dmCaseOpen && !dmBusy) {
      pleaKeyHint.textContent = '[SPACE / E] • CASE 403';
      pleaLabel.textContent = 'Send evidence · 3/3';
      pleaSub.textContent = freeReply ? 'Priority DM ready. Skip the timing check.'
        : world.reducedMotion ? 'Hit green for human review.' : 'Faster gauge. Hit green for human review.';
      btnPlead.classList.add('ready');
      return;
    }

    if ((nearDm && canSendDm()) || dmBusy) {
      pleaKeyHint.textContent = pendingReply ? 'INCOMING TELEGRAM' :
        dmBusy ? 'CAPSULE IN TRANSIT...' : '[SPACE / E] • PNEUMATIC POST';
      pleaLabel.textContent = dmBusy
        ? (pendingReply ? 'Return chute 02 ↓' : dmStatus)
        : freeReply ? 'Priority DM · In-game reply' : `${dmGhostedCount ? 'Retry DM' : 'DM an engineer'} · ${Math.round(100*dmOdds())}% reply`;
      pleaSub.textContent = dmBusy
        ? (dmCaseOpen ? 'Evidence review · Case 403' : pendingReply ? 'Developer Relations · DM–403' : 'Waiting for a human reply…')
        : stalledReplies >= 3 ? 'Next reply opens a review.' : 'Ask for a review. Decisions come after evidence.';
      btnPlead.classList.toggle('ready', !dmBusy);
      return;
    }

    if (nearPod && !cloutPassActive && !humanOverrideWon) {
      const cd = Math.ceil(nearPod.cooldown);
      pleaKeyHint.textContent = cd > 0 ? `COOLDOWN (${cd}s)` : `[SPACE / E] • +${nearPod.gain.toLocaleString()} CLOUT`;
      pleaLabel.textContent = `📢 ${nearPod.title}`;
      pleaSub.textContent = cd > 0
        ? `Algorithm cooling down (${cd}s) — try another podium!`
        : nearPod.sub;
      btnPlead.classList.toggle('ready', cd <= 0);
      return;
    }

    pleaKeyHint.textContent = atCounter ? '[SPACE / E] • AT DISPENSARY' : `[SPACE / E] • ${dist}M AHEAD`;
    if (humanOverrideWon) {
      hudAct.textContent = '200 OK';
      pleaLabel.textContent = '★ ACCESS RESTORED BY HUMAN OVERRIDE ★';
      pleaSub.textContent = 'Hydrogen, Carbon & Neon are back — open Dossier to share on X!';
      btnPlead.classList.add('ready');
      return;
    }

    if (cloutPassActive) {
      const fStr = formatCompactFollowers(Math.max(10000, getTotalFollowers()));
      hudAct.textContent = 'VIP PASS';
      pleaLabel.textContent = cloutRedeemed
        ? '★ FULL ACCESS RESTORED — REQUEST BONUS RATIONS ★'
        : `“Excuse me, Sir! I have ${fStr} clout!”`;
      pleaSub.textContent = atCounter
        ? 'Flash your 10K+ Clout Pass for instant Hydrogen, Carbon & Neon restoration'
        : `Stroll ${dist}m down the VIP carpet to the Token Dispensary`;
      btnPlead.classList.add('ready');
      return;
    }

    if (dmCaseOpen && collectedShards === 3 && !atCounter) {
      return guideTo(world.dmTube.pos, 'Green tube');
    }

    if (act === 1) {
      hudAct.textContent = 'ACT I';
      pleaLabel.textContent = '“Please, Sir, can I have my access back?”';
      if (atCounter) {
        const appeal = appealAt(world.playerPos.x);
        pleaKeyHint.textContent = '[SPACE / E]   ·   ' + appeal.model.toUpperCase() + ' APPEAL';
        pleaSub.textContent = '← Move to choose →   ·   ' + appeal.difficulty + ' catch  +' + appeal.bonus;
        if (world.mobile) {
          pleaLabel.textContent = 'Beg for ' + appeal.model;
          pleaSub.textContent = '◀ Choose ▶ · ' + appeal.difficulty + ' +' + appeal.bonus;
        }
      } else pleaSub.textContent = world.mobile ? 'Drag to look · Arrows to walk' : 'WASD to walk · Shift to run · V for view';
      if (!atCounter) pleaLabel.textContent = world.approachCounter ? 'Approaching…' : 'Walk to the counter';
      btnPlead.classList.toggle('ready', !world.approachCounter);
      return;
    } else if (act === 2) {
      hudAct.textContent = 'ACT II';
      if (receiptActive()) {
        const slip = world.receipt;
        const chasing = world.chaseReceipt || slip.reel >= 0;
        const lead = slip.time < slip.appeal.start && !chasing;
        const perfect = slip.ready && !chasing;
        pleaKeyHint.textContent = '[E / SPACE]   ·   PROOF OF PAYMENT';
        pleaLabel.textContent = slip.reel >= 0 ? 'Caught!' : perfect ? 'Catch now  +' + slip.appeal.bonus :
          lead ? 'Catch on green' : directionTo(slip.position,chasing ? 'Chasing' : 'Chase receipt');
        pleaSub.textContent = slip.reel >= 0 ? 'Proof of payment saved' : perfect || lead ? 'Time the catch for bonus clout' :
          'Furnace in ' + slip.remaining.toFixed(1) + ' s';
      }else{
        pleaLabel.textContent = atCounter
          ? (collectedShards ? 'Show the paid receipt' : '“Please, Sir, I pay for AI Ultra!”')
          : 'Return to the counter';
        pleaSub.textContent = atCounter ? 'Present your active paid subscription at the counter' : 'Walk back to plead again.';
      }
    } else if (act === 3) {
      if (!dmCaseOpen) hudAct.textContent = 'ACT III';
      if (collectedShards < 3) {
        const file = nearestFile();
        if (file) guideTo(file.pos, fileNames[file.id]);
        return;
      }
      if (!atCounter) return guideTo(counter, 'Counter');
      pleaLabel.textContent = world.mobile ? 'Submit all three files' : '“PLEASE, SIR! BEHOLD MY PROOF—RESTORE MY ACCESS!”';
      pleaSub.textContent = 'Present all 3 Evidence Shards to the Ration Overseer!';
    } else {
      if (!dmCaseOpen) hudAct.textContent = 'ACT IV // ENDLESS';
      if (!atCounter) return guideTo(counter, 'Counter');
      pleaLabel.textContent = '“Please, Sir, just one Hydrogen or Neon call...”';
      pleaSub.textContent = 'Beg for your access back again in the Endless Queue';
    }
    btnPlead.classList.add('ready');
  }

  function handlePleadAction({ instantForTest = false } = {}) {
    if (!started || paused || questActive || perksDialog.open || dossierDialog.open || lookupDialog.open || caseDialog.open || pleaBusy || world.cinematic) return;
    if (dmBusy) {
      if (world.dmPressure != null) launchCapsule();
      else if (world.readingReply) transit = landedAt + telegramDuration;
      return;
    }
    turnTarget = null;
    audio.ensureContext();

    if (world.hatch.near) {
      const crouching = input.crouch;
      if (world.hatch.action(crouching) === 'enter') clearMovement();
      quietQueue();
      world.approachCounter=world.chaseReceipt=false;
      world.hatch.interact(crouching, startQuest);
      updatePleaButtonUI();
      return;
    }

    // 0. Check Easter Egg Stations first!
    if (world.isNearJukebox()) {
      world.thirdPerson.interact(world.jukeboxStation.pos);
      triggerQueueDanceEasterEgg();
      return;
    }
    if (world.isNearThirdPartyCrate()) {
      world.thirdPerson.interact(world.thirdPartyCrate.pos);
      triggerThirdPartyClientEasterEgg();
      return;
    }

    // 1. Check DevRel DM Pneumatic Tube interaction!
    if (world.isNearDmTube() && canSendDm()) {
      primeTube();
      return;
    }

    // 2. Check Viral X Clout Farming Podiums!
    const pod = world.getNearbyCloutPodium();
    if (pod && !cloutPassActive && !humanOverrideWon) {
      if (pod.cooldown > 0) {
        triggerStamp(
          'X RATE LIMIT',
          `PODIUM COOLING DOWN (${Math.ceil(pod.cooldown)}s)`,
          'Try another gold Clout Farm podium or inspect a fellow dev to quote-post their case!'
        );
        return;
      }
      world.thirdPerson.interact(pod.pos);
      world.triggerCloutPodiumBurst(pod);
      addArtificialClout(pod.gain, pod.title, pod.stuntMsg);
      updatePleaButtonUI();
      return;
    }

    if (humanOverrideWon) {
      if (document.pointerLockElement) document.exitPointerLock();
      if (!dossierDialog.open) dossierDialog.showModal();
      return;
    }

    if (world.isAtCounter()) {
      audio.playBowlRaiseClink();
      world.pleaAnim = 1.25;
    }

    // ==================== SPECIAL 10K+ X CLOUT PASS OVERRIDE! ====================
    if (cloutPassActive) {
      if (!world.isAtCounter()) {
        const dist = Math.ceil(world.distanceToCounter());
        world.velZ = -12.0;
        triggerStamp(
          'VIP PRIORITY LANE',
          'RIGHT THIS WAY, INFLUENCER!',
          `Gliding ${dist}m down the velvet carpet toward the Token Dispensary...`,
          false,
          true
        );
        return;
      }

      pleaBusy = true;
      audio.playVoice('plea_vip_clout', { bus: 'player' });
      const fStr = formatCompactFollowers(Math.max(10000, getTotalFollowers()));
      const beatMs = instantForTest ? 120 : 1950;

      setTimeout(() => {
        audio.playCloutFanfare();
        audio.playVoice('overseer_vip_approve', { bus: 'overseer_vip' });
        triggerStamp(
          `200 OK // ${fStr}_CLOUT_APPROVED`,
          '“SO SORRY FOR THE MIX-UP, SIR!”',
          'Dispensing full Hydrogen, Carbon & Neon access directly into your brass bowl...',
          false,
          true
        );

        world.triggerCloutPassDispense(() => {
          pleaBusy = false;
          cloutRedeemed = true;
          hudTokens.innerHTML = '3/3 <small>UNLOCKED</small>';
          hudObjective.textContent =
            'Hydrogen, Carbon & Neon restored! Inspect your VIP Clout Pass Dossier (or remove disguise to try the <10K queue).';
          syncDossierText();
          updatePleaButtonUI();

          triggerStamp(
            '200 OK // CLOUT_ESCALATION_COMPLETE',
            'HYDROGEN • CARBON • NEON UNLOCKED!',
            '“Must have been an isolated false-positive regex! Please post a nice update thread!”',
            false,
            true
          );

          setTimeout(() => {
            if (document.pointerLockElement) document.exitPointerLock();
            if (!questActive && !perksDialog.open && !dossierDialog.open) dossierDialog.showModal();
          }, 1150);
        });
      }, beatMs);
      return;
    }

    if (dmCaseOpen && collectedShards === 3 && !world.isAtCounter()) {
      turnTarget = world.dmTube.pos;
      return;
    }
    if (act === 3 && collectedShards < 3) {
      turnTarget = nearestFile()?.pos;
      return;
    }

    if (!world.isAtCounter()) {
      if (receiptActive()) {
        if (world.receipt.reel >= 0 || world.chaseReceipt) return;
        world.chaseReceipt = !world.receipt.intercept();
        updatePleaButtonUI();
        return;
      }
      if (act === 1 || act === 2) {
        world.approachCounter = true;
        return;
      }
      turnTarget = counter;
      return;
    }

    if (act === 1) {
      pleaBusy = true;
      const appeal = appealAt(world.playerPos.x);
      chosenModel = appeal.model;
      world.press.reason='first';
      world.press.file(appeal);
      receiptMeter.style.setProperty('--catch-left', (1 - appeal.end / burnTime) * 100 + '%');
      receiptMeter.style.setProperty('--catch-right', (1 - appeal.start / burnTime) * 100 + '%');
      audio.playVoice('plea_act1', { bus: 'player' });
      world.press.plead(instantForTest ? .08 : 3.3, () => {
        pleaBusy = false;
        recordDenial();
        pleasRejected++;
        waitHours += 48;
        syncDossierText();

        audio.playDenialOrgan(1.0);
        audio.playVoice('overseer_act1_deny', { bus: 'overseer', delayMs: 90 });
        world.spawnRejectionShockwave(22);
        triggerStamp(
          '403 PERMISSION_DENIED',
          'Access denied',
          'Hydrogen, Carbon & Neon remain locked. Violation of Terms of Service. (Which term? Classified.)'
        );

        act = 2;
        document.body.classList.remove('opening');
        world.revealStations();
        incognito.hidden = false;
        document.getElementById('secret-ledger').hidden = false;
        // The blast throws side-window petitioners back into the main aisle,
        // away from the DM tube and crate, with the invoice in reach.
        world.velX = -3.85 * world.playerPos.x;
        world.receipt.release(appeal);
        hudObjective.textContent = 'Catch the gold receipt before it burns, or plead again at the counter.';
        updatePleaButtonUI();
      });
    } else if (act === 2) {
      pleaBusy = true;
      world.receipt.visible = false;
      audio.playVoice('plea_act2', { bus: 'player' });
      world.press.reason='billing';
      world.press.plead(instantForTest ? .08 : 3.35, () => {
        pleaBusy = false;
        recordDenial();
        pleasRejected++;
        waitHours += 72;
        syncDossierText();

        audio.playDenialOrgan(1.4);
        audio.playVoice('overseer_act2_deny', { bus: 'overseer', delayMs: 90 });
        world.spawnRejectionShockwave(23);
        startEvidenceHunt();

        triggerStamp(
          '403 BILLING_ACTIVE_ACCESS_REVOKED',
          'BILLING ACTIVE • ACCESS REVOKED',
          beamHint
        );

        hudObjective.textContent =
          `Walk to each file. ${beamHint}`;
        updatePleaButtonUI();
      });
    } else if (act === 3 && collectedShards >= 3) {
      pleaBusy = true;
      audio.playVoice('plea_act3', { bus: 'player' });
      clearMovement();
      if(cleanRun)career.award('clean');
      world.submitEvidence(instantForTest ? .08 : 2.1, () => {
        audio.playLadleFakeout();
        audio.playVoice('overseer_act3_tease', { bus: 'overseer' });
        triggerStamp(
          'THREE FILES VERIFIED',
          'Restoring access…',
          `Paid Receipt: VALID • Clean ${chosenModel} Logs: VALID • Unlocking the token ladle...`,
          false, true, 'verification'
        );

        world.triggerAct3LadleFakeout(() => {
          pleaBusy = false;
          recordDenial();
          pleasRejected++;
          waitHours += 96;
          syncDossierText();

          audio.playVoice('overseer_act3_slam', { bus: 'overseer' });
          triggerStamp(
            '403 EXCOMMUNICATION_UPHELD',
            'ACCESS PERMANENTLY DENIED!',
            'The Overseer dumped the ladle and dropped a corroded 403 slab. Hydrogen, Carbon & Neon remain locked.'
          );

          act = 4;
          syncDossierText();
          hudObjective.textContent =
            dmCaseOpen ? returnToTube : 'Act IV (Endless Queue): Excommunication upheld. Share your Dossier or beg forever.';
          updatePleaButtonUI();

          world.verdict.start('denied', showFinalDossier);
        });
      });
    } else if (act === 4) {
      pleaBusy = true;
      audio.playVoice('plea_act4', { bus: 'player' });
      world.press.reason='repeat';
      world.press.plead(instantForTest ? .08 : 2.7, () => {
        pleaBusy = false;
        const exIdx = act4Idx;
        const ex = ACT4_EXCUSES[exIdx % ACT4_EXCUSES.length];
        act4Idx++;
        recordDenial();
        pleasRejected++;
        waitHours += 72;
        syncDossierText();

        audio.playDenialOrgan(1.2);
        const voiceClip = `overseer_act4_${(exIdx % 3) + 1}`;
        audio.playVoice(voiceClip, { bus: 'overseer', delayMs: 90 });
        world.spawnRejectionShockwave(18);
        triggerStamp(ex.code, ex.headline, ex.sub);
        updatePleaButtonUI();
      });
    }
  }

  function startHallSession() {
    audio.ensureContext();
    audio.playIronDoorUnbolt();
    document.body.classList.add('playing');
    started = true;
    syncMouseLockHint();
    gateOverlay.classList.add('hidden');
    updatePleaButtonUI();
    requestMouseLook();
  }

  btnEnter.addEventListener('click', startHallSession, { once: true });
  intakeForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (act === 1 || humanOverrideWon || btnSubmitEnter.disabled) return;
    const alias = handleInput.value.trim();
    const quote = reportInput.value.trim();
    btnSubmitEnter.disabled = handleInput.readOnly = reportInput.readOnly = true;
    try {
      const profile = await inspectHandleClout(alias);
      let match = findMatchedCaseByHandle(alias);
      if (quote) {
        const res = await fetch('/api/cases', {
          method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({alias,quote})
        });
        const result = await res.json();
        if (!res.ok || !result.caseItem) throw Error(result.error || 'Could not publish the report.');
        match = result.caseItem;
        track('report');
        reportInput.value = '';
        btnSubmitEnter.querySelector('span').textContent = 'Use handle';
        const fresh = await fetchSuspensionCorpus();
        allCorpusCases = fresh.cases;
        updateCorpusBadges(allCorpusCases.length);
      }
      if (!lookupDialog.open || humanOverrideWon) return;
      verifiedProfile = profile || null;
      if (match) {
        if (!world.playerSupplicant) world.spawnPlayerSupplicant(match);
        waitHours = Math.max(48, Number(match.waitHours) || 72);
        if (match.hasCloutPass && !profile?.hasCloutPass) {
          verifiedProfile = {handle:alias, followers:match.followersCount, hasCloutPass:true};
        }
      }
      updateCloutMeterUI();
      if (getTotalFollowers() >= 10000) applyCloutPassState(true);
      else if (cloutPassActive) applyCloutPassState(false);
      if (match || cloutPassActive) lookupDialog.close();
      else cloutBadge.textContent = 'No matching report or VIP pass. You can keep playing.';
    } catch (error) {
      cloutBadge.textContent = error.message;
    } finally {
      btnSubmitEnter.disabled = handleInput.readOnly = reportInput.readOnly = false;
    }
  });

  btnSurrenderClout.addEventListener('click', () => {
    dossierDialog.close();
    farmedFollowers = 0;
    if (verifiedProfile) verifiedProfile = { ...verifiedProfile, followers: 0, hasCloutPass: false };
    updateCloutMeterUI();
    applyCloutPassState(false);
    triggerStamp(
      '403 CLOUT_REVOKED',
      'WELCOME TO THE <10K QUEUE',
      'VIP carpet rolled up! Now beg the Overseer like an ordinary developer.',
      true,
      false
    );
  });

  btnResume.addEventListener('click', () => {
    paused = false;
    pauseBanner.classList.add('hidden');
    requestMouseLook();
  });

  dossierDialog.addEventListener('close', () => {
    dossierDialog.returnValue = '';
    paused = false;
    pauseBanner.classList.add('hidden');
  });

  const escHintEl = document.querySelector('.esc-hint');
  const mouseHint = document.getElementById('mouse-hint');
  const finePointer = matchMedia('(pointer: fine)');
  const hintText = mouseHint.querySelector('span');
  const clickPrompt = hintText.textContent;
  let triedClick = false;
  function syncMouseLockHint() {
    const locked = document.pointerLockElement === canvas;
    if (locked) {
      triedClick = false;
      hintText.textContent = clickPrompt;
    }
    escHintEl.hidden = !locked;
    document.body.classList.toggle('mouse-captured', locked);
    mouseHint.hidden = !started || locked || !finePointer.matches;
  }

  function mouseLockFailed() {
    if (triedClick && !document.pointerLockElement) hintText.textContent = 'Drag to look · Click to retry';
    syncMouseLockHint();
  }

  function requestMouseLook() {
    if (!finePointer.matches || document.pointerLockElement) return;
    if (!canvas.requestPointerLock) {
      hintText.textContent = 'Drag to look around';
      syncMouseLockHint();
      return;
    }
    // Some browsers reject an immediate recapture after Escape. A fresh
    // click can retry, and dragging the canvas still works in the meantime.
    canvas.requestPointerLock()?.catch?.(mouseLockFailed);
  }

  finePointer.addEventListener('change', syncMouseLockHint);
  document.addEventListener('pointerlockerror', mouseLockFailed);
  window.addEventListener('focus', syncMouseLockHint);
  syncMouseLockHint();

  document.addEventListener('pointerlockchange', () => {
    const locked = document.pointerLockElement === canvas;
    lookPointer = null;
    paused = false;
    pauseBanner.classList.add('hidden');
    if (!locked) {
      input.forward = input.backward = input.left = input.right = input.sprint = input.crouch = false;
    }
    syncMouseLockHint();
  });

  canvas.addEventListener('click', () => {
    if (started && !perksDialog.open && !questActive && !world.cinematic && !dossierDialog.open && !caseDialog.open && !lookupDialog.open && !document.pointerLockElement) {
      triedClick = true;
      requestMouseLook();
    }
  });

  // Leave enough downward travel to look through the floor grates.
  function lookVertical(delta) {
    world.pitch = Math.max(-1.22, Math.min(.68, world.pitch - delta));
  }
  let lookPointer = null;
  let lastDragX = 0;
  let lastDragY = 0;
  const canLook = () => started && !dmBusy && !perksDialog.open && !questActive && !world.cinematic &&
    !paused && !dossierDialog.open && !caseDialog.open && !lookupDialog.open;

  document.addEventListener('mousemove', (e) => {
    if (document.pointerLockElement !== canvas || !canLook()) return;
    if (e.movementX || e.movementY) turnTarget = null;
    world.yaw -= e.movementX * 0.0022;
    lookVertical(e.movementY * 0.002);
  });

  // The other thumb can release a movement button without ending this drag.
  canvas.addEventListener('pointerdown', (e) => {
    if (!canLook() || document.pointerLockElement || lookPointer !== null) return;
    lookPointer = e.pointerId;
    canvas.setPointerCapture(e.pointerId);
    lastDragX = e.clientX;
    lastDragY = e.clientY;
  });
  canvas.addEventListener('lostpointercapture', (e) => {
    if (e.pointerId === lookPointer) lookPointer = null;
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId !== lookPointer || document.pointerLockElement || !canLook()) return;
    const touch = e.pointerType === 'touch';
    turnTarget = null;
    world.yaw -= (e.clientX - lastDragX) * (touch ? .006 : .0035);
    lookVertical((e.clientY - lastDragY) * (touch ? .005 : .003));
    lastDragX = e.clientX;
    lastDragY = e.clientY;
  });

  const viewButton = document.getElementById('btn-view');
  viewButton.hidden = !world.thirdPerson.root;
  viewButton.setAttribute('aria-pressed', String(!!world.thirdPerson.enabled));
  function toggleView() {
    if (!canLook() || viewButton.hidden) return;
    world.thirdPerson.enabled = !world.thirdPerson.enabled;
    viewButton.setAttribute('aria-pressed', String(world.thirdPerson.enabled));
  }
  viewButton.addEventListener('click', toggleView);

  // Keyboard Controls (WASD, Shift Surge, C/Ctrl Duck, F Inspect Queue, Space/E Plead, Esc Free Mouse)
  window.addEventListener('keydown', (e) => {
    if (!started || perksDialog.open || dossierDialog.open || caseDialog.open || lookupDialog.open || world.cinematic) return;
    if (questActive) {
      quest.key(e);
      return;
    }
    if (!e.repeat && e.code === 'KeyV') {
      toggleView();
      return;
    }
    if (!e.repeat && e.code === 'KeyI') {
      startQuest();
      return;
    }
    if (!e.repeat && e.code === 'KeyP' && act > 1) {
      document.querySelector('.hud-toolbar .perks-button').click();
      return;
    }
    if (e.code === 'KeyH' && act > 1 && !humanOverrideWon && !pleaBusy) {
      document.getElementById('btn-lookup').click();
      return;
    }
    if (e.code === 'Escape') {
      if (document.pointerLockElement) document.exitPointerLock();
      lookPointer = null;
      pauseBanner.classList.add('hidden');
      syncMouseLockHint();
      return;
    }

    if (e.repeat) return;
    switch (e.code) {
      case 'KeyW':
      case 'ArrowUp':
        input.forward = true;
        break;
      case 'KeyS':
      case 'ArrowDown':
        input.backward = true;
        break;
      case 'KeyA':
      case 'ArrowLeft':
        input.left = true;
        break;
      case 'KeyD':
      case 'ArrowRight':
        input.right = true;
        break;
      case 'ShiftLeft':
      case 'ShiftRight':
        input.sprint = true;
        break;
      case 'KeyC':
      case 'ControlLeft':
        if (!input.crouch) audio.playCrouchRustle(true);
        input.crouch = true;
        break;
      case 'KeyF':
        if (currentNearbyCase) {
          e.preventDefault();
          openCaseInspector(currentNearbyCase);
        }
        break;
      case 'KeyU':
        if (!exhibit.hidden) exhibit.click();
        break;
      case 'KeyG':
        e.preventDefault();
        if (act > 1 && !dmBusy && !pleaBusy) triggerQueueDanceEasterEgg();
        break;
      case 'Space':
      case 'KeyE':
        e.preventDefault();
        handlePleadAction();
        break;
    }
  });

  window.addEventListener('keyup', (e) => {
    switch (e.code) {
      case 'KeyW':
      case 'ArrowUp':
        input.forward = false;
        break;
      case 'KeyS':
      case 'ArrowDown':
        input.backward = false;
        break;
      case 'KeyA':
      case 'ArrowLeft':
        input.left = false;
        break;
      case 'KeyD':
      case 'ArrowRight':
        input.right = false;
        break;
      case 'ShiftLeft':
      case 'ShiftRight':
        input.sprint = false;
        break;
      case 'KeyC':
      case 'ControlLeft':
        if (input.crouch) audio.playCrouchRustle(false);
        input.crouch = false;
        break;
    }
  });

  btnPlead.addEventListener('click', () => handlePleadAction());

  document.querySelectorAll('[data-move]').forEach((btn) => {
    const dir = btn.dataset.move;
    if (dir === 'crouch') {
      btn.addEventListener('click', () => {
        input.crouch = !input.crouch;
        audio.playCrouchRustle(input.crouch);
      });
      return;
    }
    const setDir = (val) => {
      if (started && !paused) input[dir] = val;
    };
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      btn.setPointerCapture(e.pointerId);
      setDir(true);
    });
    btn.addEventListener('pointerup', () => setDir(false));
    btn.addEventListener('pointerleave', () => setDir(false));
    btn.addEventListener('pointercancel', () => setDir(false));
  });

  const duckButton = document.querySelector('[data-move="crouch"]');
  window.addEventListener('blur', () => {
    for (const key of Object.keys(input)) input[key] = false;
    lookPointer = null;
  });

  const perkMessage = document.getElementById('perk-message');
  const followMessage = document.getElementById('follow-message');
  const claimFollow = document.getElementById('claim-follow');
  const perkCode = document.getElementById('perk-code');
  const incognito = document.getElementById('btn-incognito');
  claimFollow.disabled = false;
  document.getElementById('redeem-code').disabled = false;
  let codeUsed = false;
  let skipScan = false;
  const clearMovement = () => {
    lookPointer = null;
    for (const key of Object.keys(input)) input[key] = false;
    if (document.pointerLockElement) document.exitPointerLock();
  };
  for (const button of document.querySelectorAll('.perks-button')) {
    button.addEventListener('click', clearMovement);
  }
  claimFollow.addEventListener('click', () => {
    if (claimFollow.disabled) return;
    if (dmBusy || pleaBusy || world.cinematic) {
      followMessage.textContent = 'Finish your current appeal before claiming.';
      return;
    }
    if (humanOverrideWon || cloutPassActive) {
      followMessage.textContent = 'You already have access. No more clout needed.';
      return;
    }
    claimFollow.disabled = true;
    claimFollow.textContent = 'Pass claimed ✓';
    document.querySelector('.pass-amount').textContent = '✓';
    if (act === 1) {
      farmedFollowers += 2500;
      audio.playCloutBoostFanfare();
    } else {
      addArtificialClout(2500, 'FOLLOWER PASS', 'The Ministry appreciates your influence.');
    }
    updateCloutMeterUI();
    followMessage.textContent = act === 1 ? '+2,500 in-game clout. Your meter appears after the first denial.'
      : 'Pass claimed. You now have '+getTotalFollowers().toLocaleString()+' in-game clout.';
  });
  perkCode.addEventListener('submit', event => {
    event.preventDefault();
    const code = perkCode.elements.code.value.trim().toUpperCase();
    if (code === 'MOUSTACHE') {
      if (skipScan || quest?.run.steps === 8) {
        perkMessage.textContent = 'The checkpoint is already cleared.';
        return;
      }
      skipScan = true;
      perkMessage.textContent = 'Disguise approved. Incognito will open directly in Billing.';
    } else if (code === 'FIRSTCLASS') {
      if (codeUsed || freeReply || humanOverrideWon || dmBusy) {
        if (dmBusy) perkMessage.textContent = 'Wait for the current in-game DM to finish.';
        else if (humanOverrideWon) perkMessage.textContent = 'Access is already restored in this game.';
        else if (freeReply) perkMessage.textContent = 'Your next in-game DM already has priority.';
        else perkMessage.textContent = 'You’ve already used this perk code in this game.';
        return;
      }
      codeUsed = freeReply = true;
      perkMessage.textContent = 'Priority DM ready. Your next in-game DM skips the timing check.';
    } else {
      perkMessage.textContent = 'Unknown perk code. Check @geoffwellman’s posts on X.';
      return;
    }
    audio.playShardChime(1);
    perkCode.reset();
  });

  function startQuest() {
    if (act === 1 || pleaBusy || dmBusy || world.cinematic || perksDialog.open || questActive) return;
    clearMovement();
    quietQueue();
    document.body.classList.remove('cinematic');
    quest ??= createSideQuest(world, () => {
      questActive = false;
      incognito.querySelector('small').textContent = quest.run.stage === 'won' ? 'Replay' : 'Resume';
      incognito.focus({preventScroll:true});
      updatePleaButtonUI();
    }, () => {
      recordSecret('clause');
      if (quest.run.voidEnding) career.award('void');
      if (!quest.run.rewarded && !humanOverrideWon) {
        freeReply = true;
        if (dmCaseOpen) updateDmCase();
        else hudObjective.textContent = 'Priority DM earned. Take it to the green tube for a guaranteed in-game reply.';
      }
      quest.run.accessRestored = humanOverrideWon;
      const score = quest.run.health;
      const post = quest.run.grade + '! I beat the Terms of Service in Antigravity 403 with ' +
        score + ' appeal' + (score === 1 ? '' : 's') + ' left and ' + quest.run.perfects +
        '/3 payments stamped. '+quest.run.returns+' scrolls returned. Can you clear the basement without getting spotted? Built by @geoffwellman';
      document.getElementById('quest-share').href = 'https://x.com/intent/tweet?text='+encodeURIComponent(post)+'&url='+encodeURIComponent(location.origin);
    });
    if (skipScan && quest.run.steps < 8) {
      quest.run.steps = 8;
      quest.run.change('billing');
      skipScan = false;
    }
    stampBanner.classList.remove('visible');
    record.stop();
    questActive = true;
    quest.run.best=career.best;
    quest.enter();
  }
  incognito.addEventListener('click', startQuest);

  const btnAudio = document.getElementById('btn-toggle-audio');
  btnAudio.addEventListener('click', () => {
    const muted = audio.toggleMute();
    btnAudio.setAttribute('aria-pressed', String(muted));
    btnAudio.textContent = muted ? 'Sound off' : 'Sound on';
  });

  document.getElementById('btn-open-dossier').addEventListener('click', () => {
    audio.playUiBrassClick();
    if (document.pointerLockElement) document.exitPointerLock();
    syncDossierText();
  });

  // Anonymous play counts for /analytics: milestones only, nothing about who is playing.
  watchGame(() => ({
    started,
    act,
    denials,
    clout: getTotalFollowers(),
    vip: cloutPassActive,
    restored: cloutRedeemed || humanOverrideWon,
    evidence: collectedShards,
    questActive,
    questStage: quest?.run.stage
  }));

  window.__WORKHOUSE_403__ = {
    world,
    audio,
    triggerPlea: (opts) => handlePleadAction(opts),
    openCaseInspector,
    getState: () => ({
      act,
      cloutPassActive,
      cloutRedeemed,
      followers: verifiedProfile?.followers || 0,
      denials,
      pleasRejected,
      waitHours,
      collectedShards,
      dmCaseOpen, dmAttempts, humanOverrideWon, stalledReplies,
      petition: petition.stage, signatures: petition.signatures,
      chosenModel,
      hasVipSupplicant: Boolean(world.playerSupplicant),
      pos: world.playerPos.clone()
    })
  };

  // ==================== ANIMATION LOOP ====================
  let lastTime = performance.now();
  let fpsFrames = 0;
  let fpsTimer = 0;
  const fpsEl = document.getElementById('hud-fps');
  if (new URLSearchParams(location.search).has('debug')) document.documentElement.classList.add('debug-hud');
  let nextHudUpdate = 0;
  let lastOrphanAlias = '';

  function animate(now) {
    requestAnimationFrame(animate);
    const elapsed = (now - lastTime) / 1000;
    const dt = Math.min(0.05, elapsed);
    lastTime = now;

    fpsFrames++;
    fpsTimer += elapsed;
    if (fpsTimer >= 0.5) {
      fpsEl.textContent = `${Math.round(fpsFrames / fpsTimer)} FPS`;
      fpsFrames = 0;
      fpsTimer = 0;
    }

    if (!started || paused || perksDialog.open || dossierDialog.open || caseDialog.open || lookupDialog.open) return;
    world.quality.frame(elapsed);
    if (questActive) {
      quest.frame(dt);
      return;
    }
    advanceTube(dt);
    if (world.usingPost !== dmBusy) document.body.classList.toggle('posting',dmBusy);
    world.usingPost = dmBusy;
    world.dmReplyAnim = pendingReply ? transit - replyAt : -1;
    if (world.receipt.visible || !receiptMeter.hidden) {
      const catching = receiptActive();
      const snatch = catching && world.receipt.ready && !world.chaseReceipt;
      // Update the label on the same frame the needle enters or leaves green.
      if (catching === receiptMeter.hidden || snatch !== btnPlead.classList.contains('snatch')) {
        if (snatch) audio.playBowlRaiseClink();
        nextHudUpdate = 0;
        receiptMeter.hidden = !catching;
        document.body.classList.toggle('catching', catching);
        btnPlead.classList.toggle('snatch', snatch);
      }
      if (catching) receiptMeter.value = world.receipt.remaining;
    }
    if (!world.cinematic) {
      incognito.disabled = pleaBusy || dmBusy;
      if (!cloutPassActive) {
        waitHours += dt * 0.35;
        hudWait.textContent = `${waitHours.toFixed(1)} hrs`;
      }
      if (duckButton.getAttribute('aria-pressed') !== String(input.crouch)) {
        duckButton.setAttribute('aria-pressed', String(input.crouch));
        duckButton.textContent = input.crouch ? 'Rise' : 'Duck';
      }
      if (input.crouch) {
        stancePill.textContent = world.mobile ? 'DUCKING' : 'DUCKING [C]';
        stancePill.classList.remove('hidden');
      } else {
        stancePill.classList.add('hidden');
      }
      // HUD text and distances need not force DOM layout every rendered frame.
      if (now >= nextHudUpdate) {
        updatePleaButtonUI();
        nextHudUpdate = now + 85;
      }
    }

    document.body.classList.toggle('cinematic', world.cinematic);
    if(pleaBusy || dmBusy || world.cinematic) record.stop();
    world.danceBeat=record.beat();
    updateTurn(dt);
    world.update(dt, now * 0.001, input, {
      onReceiptLost: () => {
        if (petition.stage !== 'locked') return;
        audio.playPaperBurn();
        triggerStamp('BILLING DEPARTMENT', 'PROOF INCINERATED',
          'Your subscription survived. Find the duplicate in the hall.', false, false, 'receipt');
        hudObjective.textContent = 'Plead again or try the green DM tube to find the duplicate.';
      },
      onShardCollected: (shard, outcome) => {
        turnTarget = null;
        collectedShards++;
        if(outcome==='perfect')career.award('catch');
        if(collectedShards===3)career.award('proof');
        shardCountEl.textContent = String(collectedShards);
        const row = document.getElementById(`shard-item-${shard.id}`);
        if (row) {
          row.classList.add('collected');
          row.querySelector('.shard-box').textContent = '✦';
        }
        if (act === 2) {
          hudObjective.textContent = 'Show the Overseer your receipt or try the green DM tube on the right.';
          if (outcome === 'perfect') addArtificialClout(world.receipt.appeal.bonus, 'CLEAN CATCH', 'Proof of payment saved. Your reflexes went viral.', 'receipt');
          else triggerStamp('1/3 EVIDENCE SAVED', 'RECEIPT RESCUED', 'Billing is active. Surely that changes everything?', false, true, 'receipt');
          return;
        }
        triggerStamp(
          `EVIDENCE FILED · ${collectedShards}/3`,
          fileNames[shard.id],
          collectedShards === 3
            ? (dmCaseOpen ? 'Deliver to the green tube.' : 'Submit at the counter.')
            : (collectedShards === 2 ? 'One file left.' : 'Two files left.'),
          false, true, 'field'
        );
        if (dmCaseOpen) {
          updateDmCase();
        } else if (collectedShards === 3) {
          hudObjective.textContent =
            'All three files collected. Submit them at the counter.';
        } else {
          hudObjective.textContent = `Walk to each file. ${beamHint}`;
        }
        updatePleaButtonUI();
      },
      onSweeperHit: (high) => {
        cleanRun=false;
        recordDenial();
        waitHours += 12;
        let cloutNote = '12 hours added to your wait.';
        if (farmedFollowers > 0 && !cloutPassActive) {
          const loss = Math.min(farmedFollowers, 600);
          farmedFollowers -= loss;
          updateCloutMeterUI();
          cloutNote = `−${loss} clout · 12 hours added to your wait.`;
        }
        syncDossierText();
        audio.playVoice('overseer_sweeper_hit', { bus: 'overseer', delayMs: 80 });
        triggerStamp(
          high ? '403 · HIGH BEAM' : '403 · LOW BEAM',
          high ? (world.mobile ? 'Tap Duck to slip under' : 'Hold C to slip under') : 'Walk around the end',
          cloutNote, true, false, 'field'
        );
      },
      onNearbyOrphan: (c, actor) => {
        if (!c || !started || act === 1 || dmBusy || pleaBusy || world.cinematic || paused || dossierDialog.open || lookupDialog.open || caseDialog.open) {
          currentNearbyCase = null;
          nearbyActor = null;
          if (lastOrphanAlias !== '') {
            whisperCard.classList.add('hidden');
            lastOrphanAlias = '';
          }
          return;
        }
        currentNearbyCase = c;
        if (actor !== nearbyActor) {
          nearbyActor = actor;
          greetAt = now + 600;
        }
        if (!record.active && !actor.isVip && !stampBanner.classList.contains('visible') && !world.hatch.near) {
          if (greetAt && now >= greetAt) {
            greetAt = 0;
            if (now >= nextGreeting && now >= audio.nextWhisper && subtitleBar.classList.contains('hidden'))
              queueReaction(actor,false,true);
          }
          if (!greetAt) audio.maybePlayQueueWhisper(actor,world.orphans);
        }
        if (c.alias !== lastOrphanAlias) {
          lastOrphanAlias = c.alias;

          whisperHandle.textContent = c.alias;
          whisperMeta.textContent = reportByline(c);
          whisperQuote.textContent = `“${c.quote}”`;
          if (c.avatarUrl) {
            whisperAvatar.onerror = () => whisperAvatar.classList.add('hidden');
            whisperAvatar.src = c.avatarUrl;
            whisperAvatar.classList.remove('hidden');
          } else {
            whisperAvatar.classList.add('hidden');
          }
          whisperCard.classList.remove('hidden');
        }
      }
    });
  }

  syncDossierText();
  requestAnimationFrame(animate);
}

boot().catch((err) => {
  document.getElementById('loading-status').textContent = 'Could not start the hall. Check WebGL and reload.';
  console.error('[Workhouse 403] Boot error:', err);
});
