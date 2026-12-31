import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { thread } from './desktop.mjs';

const validId = (id) => typeof id === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.test(id);
const nonempty = (value) => typeof value === 'string' && !!value.trim();

function problem(code) {
  throw Object.assign(new Error(code), { reason: code });
}

// Only an explicit Question can be answered. An approval always stays in CH.
function question(item, id) {
  const request = item?.request;
  if (
    !nonempty(item?.interactionId) ||
    !request ||
    request.isSecret ||
    request.secret ||
    (request.threadId && request.threadId !== id)
  )
    return;
  if (item.expiresAt && Date.parse(item.expiresAt) <= Date.now()) return;
  const asyncQuestion = item.kind === 'requestUserInputAsync';
  if (!asyncQuestion && item.kind !== 'requestUserInput') return;
  const prompts = asyncQuestion
    ? [{ id: 'answer', question: request.title, options: request.options, isOther: true }]
    : request.questions;
  if (!Array.isArray(prompts) || !prompts.length) return;
  const fields = [];
  for (const q of prompts) {
    if (
      !nonempty(q?.id) ||
      !nonempty(q.question) ||
      q.isSecret ||
      q.secret ||
      fields.some((f) => f.id === q.id)
    )
      return;
    if (q.options != null && !Array.isArray(q.options)) return;
    const options = (q.options || []).map((opt) =>
      typeof opt === 'string' ? { label: opt } : { label: opt?.label, description: opt?.description },
    );
    if (options.some((o) => !nonempty(o.label))) return;
    fields.push({
      id: q.id,
      prompt: q.question,
      options,
      multiple: q.multiSelect === true || q.multiple === true,
      other: q.isOther === true,
      optional: q.optional === true,
    });
  }
  return { interactionId: item.interactionId, turnId: item.turnId, asyncQuestion, fields };
}

function resultFor(item, values) {
  if (!Array.isArray(values) || values.length !== item.fields.length) problem('invalid');
  const answers = Object.create(null);
  item.fields.forEach((field, index) => {
    const selected = values[index];
    if (
      !Array.isArray(selected) ||
      (!field.optional && !selected.length) ||
      (!field.multiple && selected.length > 1) ||
      !selected.every(nonempty) ||
      new Set(selected).size !== selected.length
    )
      problem('invalid');
    if (
      field.options.length &&
      !field.other &&
      selected.some((value) => !field.options.some((option) => option.label === value))
    )
      problem('invalid');
    answers[field.id] = { answers: selected };
  });
  return item.asyncQuestion ? { answer: values[0][0] } : { answers };
}

async function pending(id, signal) {
  const data = await thread(['read', id], signal);
  if (data.threadId !== id) problem('stale');
  return (data.pendingQuestions || []).map((item) => question(item, id)).filter(Boolean);
}

async function answer(id, item, values, signal) {
  const current = await pending(id, signal);
  const match = current.find((q) => JSON.stringify(q) === JSON.stringify(item));
  if (!match) problem('stale');
  const result = resultFor(match, values);
  // CH's answers-file option requires a path, unlike message-file which supports stdin.
  const dir = await mkdtemp(join(tmpdir(), 'otto-'));
  try {
    const path = join(dir, 'answer.json');
    await writeFile(path, JSON.stringify(result), { mode: 0o600, signal });
    const receipt = await thread(
      ['answer', id, '--interaction=' + item.interactionId, '--answers-file', path],
      signal,
    );
    if (receipt.threadId !== id || receipt.interactionId !== item.interactionId) problem('uncertain');
    return 'answered';
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export function failure(error, write) {
  if (error.reason) return error.reason;
  let code;
  try {
    const reply = JSON.parse(error.stderr);
    code = reply.error?.code || reply.code;
  } catch {}
  if (code === 'QUESTION_NOT_PENDING') return 'stale';
  if (code === 'MAILBOX_FULL') return 'full';
  if (code === 'THREAD_BUSY') return 'busy';
  if (code === 'FORBIDDEN' || code === 'THREAD_NOT_FOUND' || code === 'UNSUPPORTED')
    return 'unavailable';
  if (code === 'INVALID_ARGUMENT') return 'invalid';
  return write ? 'uncertain' : 'unavailable';
}

// One editor holds its own target set. Never resolve a submission via the current focus.
export function messages(row, signal) {
  const targets = new Map();
  if (row)
    targets.set(row.threadId, {
      id: row.threadId,
      title: row.title || row.project,
      project: row.project,
      harness: row.harness?.name,
      harnessId: row.harness?.id,
      state: row.state,
    });
  let receipt;
  return async function request(action, params) {
    if (signal.aborted) problem('stale');
    if (action === 'list') {
      if (!row && !targets.size) {
        const data = await thread(['list', '--sort', 'recency-desc', '--limit', '50'], signal);
        for (const item of data.threads) {
          if (!validId(item.threadId) || item.archived || item.readOnly) continue;
          targets.set(item.threadId, {
            id: item.threadId,
            title: item.title,
            project: item.cwd && basename(item.cwd),
            harness: item.harnessId,
            harnessId: item.harnessId,
            state: item.status,
            updated: item.recencyAt || item.updatedAt,
          });
        }
      }
      return { targets: [...targets.values()] };
    }
    const { id } = params;
    if (!validId(id) || !targets.has(id)) problem('stale');
    if (action === 'questions' && id === row?.threadId) {
      const questions = await pending(id, signal);
      return { questions };
    }
    if (receipt) problem('busy');
    if (action === 'answer') {
      const item = params.item;
      if (!item || id !== row?.threadId || !Array.isArray(item.fields)) problem('stale');
      receipt = await answer(id, item, params.values, signal);
    } else if (action === 'send') {
      if (
        !nonempty(params.text) ||
        Buffer.byteLength(params.text) > 262144 ||
        !['mailbox', 'steer'].includes(params.mode)
      )
        problem('invalid');
      const result = await thread(
        ['send', id, '--message-file', '-', '--' + params.mode, 'true'],
        signal,
        params.text,
        40000,
      );
      if (result.threadId !== id) problem('uncertain');
      receipt = result.delivery === 'mailbox' ? 'queued' : 'sent';
    } else problem('invalid');
    return { receipt };
  };
}
