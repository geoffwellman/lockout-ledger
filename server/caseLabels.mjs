/**
 * Reads a lockout report and answers a fixed set of closed questions about it.
 * The answers come from Google's Gemini Decision model through OpenRouter's Decisions API, each with a
 * probability, so an unsure answer can be shown as unclear instead of being guessed.
 * Worker-safe: no Node APIs. Only the text of a public post is sent, with email addresses, @handles,
 * links and quoted usernames taken out first. The author's own handle, name and link are never sent.
 */
import { redactPII } from './caseQuality.mjs';

export const LABEL_MODEL = 'google/gemini-decision-2';
/** Raise this when a question changes, so older answers can be found and redone. */
export const LABEL_VERSION = 1;
const MAX_TEXT = 6000;

export const QUESTIONS = {
  first_person: {
    type: 'noul',
    instructions: 'Is the author reporting that their own access was disabled, suspended, banned, blocked or restricted, either to Google Antigravity or to the Google AI subscription or Google account they use it with?',
    criteria: {
      true: 'The author says it happened to them or to their own account, even if they name the subscription or the account and not Antigravity itself. This includes short replies such as "same here" or "me too" when they add that their own account is affected.',
      false: 'The author is only commenting, giving advice, asking a question, sharing news, replying as staff, or describing what happened to someone else.'
    }
  },
  plan: {
    type: 'choice',
    instructions: 'Which Google AI subscription does the author say they had when access was lost?',
    criteria: {
      ultra: 'Google AI Ultra, including a plan described as about US$200 or US$250 a month.',
      pro: 'Google AI Pro, including Gemini Advanced or a plan described as about US$20 a month.',
      paid_other: 'Says they pay or are a paying subscriber without naming Pro or Ultra, or names another paid plan such as Workspace or a team plan.',
      free: 'Says they are on the free plan or do not pay.',
      not_stated: 'The text does not say which plan they have.'
    }
  },
  tooling: {
    type: 'choice',
    instructions: 'What does the author say about using third-party tools with their Antigravity or Google AI account?',
    criteria: {
      third_party: 'Says they used a third-party or unofficial client, plugin, proxy or wrapper with their Antigravity login or quota, for example OpenCode, Cline, Roo Code, OpenClaw or CLIProxyAPI.',
      official_only: 'Explicitly says they only used the official Antigravity app or official Google tools, or that they never used third-party tools.',
      not_stated: 'Does not say either way.'
    }
  },
  vpn: {
    type: 'noul',
    instructions: 'Does the author say they used a VPN or a network proxy, or changed country or IP address, around the time access was lost?'
  },
  appealed: {
    type: 'noul',
    instructions: 'Does the author say they submitted an appeal form or contacted Google support about the lockout through an official channel?',
    criteria: {
      true: 'Says they filled in the appeal or review form, emailed or messaged Google support, or opened a support case.',
      false: 'Does not mention an appeal or support request. Writing this post, or asking for help in it, does not count by itself.'
    }
  },
  reply: {
    type: 'choice',
    instructions: 'What response from Google does the author describe to their appeal or support request?',
    criteria: {
      none: 'Says they appealed or contacted Google and have had no reply so far, or are still waiting to hear back.',
      automated: 'Says they received only an automatic, templated or bot reply, including an automatic rejection.',
      human: 'Says a person at Google or a support agent replied about their case.',
      not_stated: 'Does not say whether Google responded, or has not contacted Google.'
    }
  },
  outcome: {
    type: 'choice',
    instructions: 'At the time of writing, what is the state of the author\'s own access to Antigravity?',
    criteria: {
      locked: 'Access is still disabled, or an appeal is still pending.',
      denied: 'Google reviewed the appeal and refused to restore access, or said the decision is final.',
      restored: 'Access has been restored or the account was reinstated.',
      not_stated: 'The text does not make the current state clear.'
    }
  },
  reason: {
    type: 'choice',
    instructions: 'What reason does the author say Google gave for disabling their access?',
    criteria: {
      no_specific_reason: 'Only a general message about violating the Terms of Service or policies, including when the author quotes that standard error message, or no reason at all.',
      third_party_tool: 'Google named the use of third-party tools, unofficial clients or automated access.',
      usage: 'Google named excessive use, abuse, suspicious activity or account sharing.',
      payment: 'Google named a billing, payment, refund or chargeback problem.',
      other: 'Google named another specific reason, such as age, region or identity.',
      not_stated: 'The text does not say what Google told them.'
    }
  },
  still_billed: {
    type: 'noul',
    instructions: 'Does the author complain that they are paying for, or have paid for, a subscription they cannot use while access is disabled?',
    criteria: {
      true: 'Says they are still being charged, that their paid subscription is active but unusable, or that they paid and then lost access.',
      false: 'Does not raise it. Naming their plan, without saying they are paying for something they cannot use, does not count.'
    }
  },
  refund: {
    type: 'choice',
    instructions: 'What does the author say about a refund?',
    criteria: {
      received: 'Says they received a refund.',
      wants: 'Asks for a refund, has requested one, or says they are owed one.',
      refused: 'Says Google refused a refund.',
      not_mentioned: 'Does not mention a refund.'
    }
  },
  scope: {
    type: 'choice',
    instructions: 'Which Google services does the author say are affected?',
    criteria: {
      antigravity_only: 'Says only Antigravity is blocked, or that other Google services such as the Gemini app, AI Studio or Gmail still work.',
      wider: 'Says other Google services or the whole Google account are blocked as well, for example Gemini CLI, the Gemini app, AI Studio or Google Cloud.',
      not_stated: 'Does not say whether other services are affected.'
    }
  },
  duration: {
    type: 'choice',
    instructions: 'How long has the author been locked out so far? Answer only from a start date or a length of time that the author gives. When they give the date it started, count from that date to the date of the post. When they only say how long ago they appealed, use that as the length. When they give neither a date nor a length of time, answer not_stated.',
    criteria: {
      under_3_days: 'The author says it started today, yesterday, "just now" or within the last two days.',
      days_3_to_7: 'From three days up to one week.',
      weeks_1_to_4: 'More than one week and up to four weeks.',
      over_1_month: 'More than a month.',
      not_stated: 'The author gives no start date and no length of time. Words such as "recently" are not enough.'
    }
  },
  work_impact: {
    type: 'noul',
    instructions: 'Does the author say the lockout is stopping or harming their work, business, studies or a project with a deadline?'
  }
};

/** A forum post that was withdrawn has only a placeholder left where the text was. */
export const isWithdrawnText = (text) => String(text || '').trim().length < 25 || /^\(?(?:topic|post) (?:deleted|withdrawn) by (?:the )?author/i.test(String(text).trim());

/** Other people's handles, links and forum quote headers add nothing to the questions, so they are not sent. */
const anonymise = (text) =>
  redactPII(String(text))
    .replace(/\[quote=[^\]]*\]/gi, '[quote]')
    .replace(/https?:\/\/\S+/gi, '[link]')
    .replace(/(^|[^\w@])@[A-Za-z0-9_][\w.-]*/g, '$1@user');

/** The text the model reads. The date lets it work out "since 4 December" as a length of time. */
export function labelState({ platform, title = '', text = '', date = '' }) {
  const where = platform === 'x' ? 'A post on X.' : 'A post on the Google AI Developers Forum.';
  const body = anonymise(text).slice(0, MAX_TEXT);
  return (
    where +
    (/^\d{4}-\d{2}-\d{2}/.test(date) ? '\nDate of the post: ' + date.slice(0, 10) : '') +
    (title ? '\nThread title: ' + anonymise(title).slice(0, 200) : '') +
    '\n\nText of the post:\n' +
    body
  );
}

const round = (n) => Math.round(n * 100) / 100;

/**
 * Compact answers for storage: a yes/no question keeps its probability of yes,
 * a choice keeps [winning option, its probability]. A refused or missing answer is left out.
 */
export function packAnswers(answers = {}) {
  const out = {};
  for (const [key, q] of Object.entries(QUESTIONS)) {
    const a = answers[key];
    if (!a || a.type !== q.type) continue;
    if (q.type === 'noul' && typeof a.noul === 'number') out[key] = round(a.noul);
    if (q.type === 'choice' && typeof a.choice === 'string' && a.choice in q.criteria) {
      const p = typeof a.confidence === 'number' ? a.confidence : a.probabilities?.[a.choice];
      out[key] = [a.choice, round(typeof p === 'number' ? p : 0)];
    }
  }
  return out;
}

/**
 * The whole text of a forum post, by its post id. Stored reports keep only a short excerpt.
 * Resolves { text, title }, or 'gone' when the post was deleted or withdrawn (the excerpt is then all there is),
 * or null when the forum did not answer this time and it is worth trying again later.
 */
export async function fetchForumPost(postId, { signal } = {}) {
  if (!/^\d+$/.test(String(postId))) return 'gone';
  try {
    const res = await fetch('https://discuss.ai.google.dev/posts/' + postId + '.json', { headers: { 'User-Agent': 'Workhouse403/2.0' }, signal });
    if (res.status === 404 || res.status === 403 || res.status === 410) return 'gone';
    if (!res.ok) return null;
    const post = await res.json();
    const text = String(post.raw || '');
    return isWithdrawnText(text) ? 'gone' : { text, title: String(post.topic_slug || '').replace(/-/g, ' ') };
  } catch {
    return null;
  }
}

/** Asks every question about one report. Throws on a failed request. */
export async function askLabels(apiKey, state, { signal } = {}) {
  const res = await fetch('https://openrouter.ai/api/v1/decisions', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: LABEL_MODEL, state, questions: QUESTIONS }),
    signal
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.answers) {
    const err = new Error('decisions ' + res.status + ': ' + String(json?.error?.message || '').slice(0, 160));
    // A bad key, an empty balance, a rate limit or an outage says nothing about this report. Only a 4xx about the request does.
    err.transient = res.ok || [401, 402, 403, 408, 429].includes(res.status) || res.status >= 500;
    throw err;
  }
  const labels = packAnswers(json.answers);
  // Without the first answer the report would count as read while saying nothing, and would never be retried.
  if (typeof labels.first_person !== 'number') throw new Error('decisions: no usable answers');
  return { labels, cost: Number(json.usage?.cost || 0), tokens: Number(json.usage?.input_tokens || 0) };
}
