import { randomUUID } from 'node:crypto';
import { lstat, mkdir, mkdtemp, readFile, writeFile, rename, rm } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { hostCommand } from './desktop.mjs';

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
  const data = await hostCommand(['thread', 'read', id], signal);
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
    const receipt = await hostCommand(
      ['thread', 'answer', id, '--interaction=' + item.interactionId, '--answers-file', path],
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
  if (code === 'HARNESS_NOT_FOUND') return 'agentMissing';
  if (code === 'QUESTION_NOT_PENDING') return 'stale';
  if (code === 'MAILBOX_FULL') return 'full';
  if (code === 'THREAD_BUSY') return 'busy';
  if (code === 'FORBIDDEN' || code === 'THREAD_NOT_FOUND' || code === 'UNSUPPORTED')
    return 'unavailable';
  if (code === 'INVALID_ARGUMENT') return 'invalid';
  return write ? 'uncertain' : 'unavailable';
}

async function hostSettings(file) {
  const root = process.env.CODEXHOST_DATA_DIR || join(homedir(), '.codexhost');
  try {
    return JSON.parse(await readFile(join(root, file), 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return {};
    problem('unavailable');
  }
}

// The local CLI requires an explicit workspace even for a projectless chat.
async function newWorkspace() {
  const settings = await hostSettings('projectless-workspace-settings-v1.json');
  const root = settings.root ?? join(homedir(), 'Documents', 'Codex');
  if (typeof root !== 'string' || !isAbsolute(root)) problem('workspace');
  const date = new Date();
  const day = [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((value) => String(value).padStart(2, '0'))
    .join('-');
  const folder = join(root, day);
  try {
    for (const path of [root, folder]) {
      await mkdir(path, { recursive: true, mode: 0o700 });
      if (!(await lstat(path)).isDirectory()) problem('workspace');
    }
    return await mkdtemp(join(folder, 'new-chat-'));
  } catch {
    problem('workspace');
  }
}

function validateMessage(text) {
  if (!nonempty(text) || Buffer.byteLength(text) > 262144) problem('invalid');
}

const validAgent = (id) => typeof id === 'string' && /^[a-z][a-z0-9._-]{0,127}$/.test(id);

// CH stores tiers separately in preferences but exposes complete CLI IDs on inspect.
function preferenceId(model) {
  if (!model?.id) return;
  if (model.serviceTier === 'priority') return model.id + '~fast';
  if (model.serviceTier === 'ultrafast') return model.id + '~ultrafast';
  return model.id;
}

async function inspectAgent(id, saved, signal, local) {
  const result = await hostCommand(['harness', 'inspect', id], signal);
  const { status, catalog, capabilities } = result.inspection;
  if (result.harnessId !== id || status !== 'ready') problem('agentMissing');
  const { selectModel, selectThinkingOption } = capabilities.configuration;
  const models = [];
  for (const model of catalog.models) {
    const activeOnly =
      catalog.thinkingOptionsScope === 'activeModel' && model.ref.id === catalog.defaultModel?.id;
    const supported =
      model.supportedThinkingOptionIds ??
      (activeOnly ? catalog.thinkingOptions.map((item) => item.id) : []);
    const thinking = selectThinkingOption ? supported : [];
    models.push({ id: model.ref.id, label: model.label, thinking });
    if (model.fastModel)
      models.push({ id: model.fastModel.id, label: model.label + ' · Fast', thinking });
  }
  const preferred = selectModel && preferenceId(saved?.model);
  const remembered = selectModel ? models.find((item) => item.id === local?.model) : undefined;
  const model =
    remembered ??
    models.find((item) => item.id === preferred) ??
    models.find((item) => item.id === catalog.defaultModel?.id);
  const level = local && (remembered || !selectModel) ? local.thinking : saved?.thinkingOptionId;
  return {
    models,
    selectModel,
    model: model?.id,
    thinkingOptions: selectThinkingOption ? catalog.thinkingOptions : [],
    defaultThinking: catalog.defaultThinkingOptionId,
    thinking: model?.thinking.includes(level) ? level : undefined,
  };
}

function configurationArgs(catalog, { model, thinking }) {
  if (!catalog) problem('invalid');
  const selected = catalog.models.find((item) => item.id === model);
  if (model !== undefined && (!catalog.selectModel || !selected)) problem('invalid');
  const effective = selected ?? catalog.models.find((item) => item.id === catalog.model);
  if (thinking !== undefined && !effective?.thinking.includes(thinking)) problem('invalid');
  const args = [];
  if (model) args.push('--model=' + model);
  if (thinking) args.push('--thinking=' + thinking);
  return args;
}

async function readChoices(path) {
  if (!path) return {};
  try {
    const data = JSON.parse(await readFile(path, 'utf8'));
    if (
      validAgent(data?.lastHarness) &&
      data.byHarness &&
      typeof data.byHarness === 'object' &&
      !Array.isArray(data.byHarness)
    )
      return data;
  } catch (error) {
    if (error.code !== 'ENOENT') console.warn('Otto Island could not read session preferences');
  }
  return {};
}

// Save only catalog IDs. A partial write must not replace the last usable choices.
async function remember(path, local, { harnessId, model, thinking }) {
  const previous = local.byHarness?.[harnessId];
  if (
    !path ||
    (local.lastHarness === harnessId && previous?.model === model && previous?.thinking === thinking)
  )
    return;
  const next = {
    lastHarness: harnessId,
    byHarness: { ...local.byHarness, [harnessId]: { model, thinking } },
  };
  const temp = path + '.' + randomUUID();
  try {
    await writeFile(temp, JSON.stringify(next), { mode: 0o600, flag: 'wx' });
    await rename(temp, path);
    Object.assign(local, next);
  } catch {
    await rm(temp, { force: true }).catch(() => {});
    problem('saveFailed');
  }
}

function newSession(signal, dataDir) {
  const path = dataDir && join(dataDir, 'session-preferences.json');
  const requestId = randomUUID();
  const catalogs = new Map();
  let preferences,
    local,
    agents,
    cwd,
    submitted = false;
  return async (action, params) => {
    if (signal.aborted) problem('stale');
    if (action === 'new') {
      preferences ??=
        (await hostSettings('harness-preferences-v1.json')).scopes?.external?.newThread ?? {};
      local ??= await readChoices(path);
      const harnessId = local.lastHarness ?? preferences.lastHarness ?? 'codex';
      if (!validAgent(harnessId)) problem('unavailable');
      agents ??= new Set([harnessId]);
      return { harnessId };
    }
    if (!agents) problem('invalid');
    if (action === 'agents') {
      const { harnesses } = await hostCommand(['harness', 'list'], signal);
      // Put previously configured agents first without probing every adapter.
      const configured = (id) =>
        id === 'codex' ||
        Object.hasOwn(local.byHarness ?? {}, id) ||
        Object.hasOwn(preferences.byHarness ?? {}, id);
      const ids = harnesses
        .filter(validAgent)
        .sort((a, b) => Number(configured(b)) - Number(configured(a)));
      for (const id of ids) agents.add(id);
      return { agents: ids.map((id) => ({ id })) };
    }
    const { harnessId } = params;
    if (!agents.has(harnessId)) problem('invalid');
    if (action === 'catalog') {
      if (!catalogs.has(harnessId)) {
        const pending = inspectAgent(
          harnessId,
          preferences.byHarness?.[harnessId],
          signal,
          local.byHarness?.[harnessId],
        ).catch((error) => {
          catalogs.delete(harnessId);
          throw error;
        });
        catalogs.set(harnessId, pending);
      }
      return catalogs.get(harnessId);
    }
    if (!['remember', 'create'].includes(action) || params.id !== undefined) problem('invalid');
    const options = configurationArgs(await catalogs.get(harnessId), params);
    if (submitted) problem('busy');
    if (action === 'remember') {
      await remember(path, local, params);
      return {};
    }
    validateMessage(params.text);
    submitted = true;
    try {
      cwd ??= await newWorkspace();
      const result = await hostCommand(
        [
          'delegate',
          'start',
          '--harness',
          harnessId,
          ...options,
          '--cwd',
          cwd,
          '--task-file',
          '-',
          '--watch',
          'false',
          '--request-id',
          requestId,
        ],
        signal,
        params.text,
        40000,
      );
      if (!validId(result.threadId) || result.harnessId !== harnessId) problem('uncertain');
      const saved = await remember(path, local, params).then(
        () => true,
        () => false,
      );
      return { receipt: 'created', threadId: result.threadId, saved };
    } catch (error) {
      if (failure(error, true) !== 'uncertain') submitted = false;
      throw error;
    }
  };
}

export function messages(row, signal, dataDir) {
  if (!row) return newSession(signal, dataDir);
  const target = {
    id: row.threadId,
    title: row.title || row.project,
    project: row.project,
    harness: row.harness?.name,
  };
  let receipt;
  return async function request(action, params) {
    if (signal.aborted) problem('stale');
    if (action === 'target') return { target };
    const { id } = params;
    if (!validId(id) || id !== target.id) problem('stale');
    if (action === 'questions') {
      const questions = await pending(id, signal);
      return { questions };
    }
    if (receipt) problem('busy');
    if (action === 'answer') {
      const item = params.item;
      if (!item || !Array.isArray(item.fields)) problem('stale');
      receipt = await answer(id, item, params.values, signal);
    } else if (action === 'send') {
      validateMessage(params.text);
      if (!['mailbox', 'steer'].includes(params.mode)) problem('invalid');
      const result = await hostCommand(
        ['thread', 'send', id, '--message-file', '-', '--' + params.mode, 'true'],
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
