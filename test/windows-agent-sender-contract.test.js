const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { AgentBridge } = require('../src/core/agent-bridge');

const projectRoot = path.join(__dirname, '..');
const senderPath = path.join(projectRoot, 'scripts', 'windows-agent-event-sender.ps1');
const windowsOnlyTest = (name, fn) => test(name, { skip: process.platform !== 'win32' }, fn);

function sessionDigest(provider, sessionId) {
  return crypto.createHash('sha256').update(`${provider}\0${sessionId}`).digest('hex');
}

function leasePathFor(directory, provider, sessionId) {
  return path.join(directory, `${sessionDigest(provider, sessionId)}.json`);
}

function readLease(directory, provider, sessionId) {
  const leasePath = leasePathFor(directory, provider, sessionId);
  return fs.existsSync(leasePath) ? JSON.parse(fs.readFileSync(leasePath, 'utf8')) : null;
}

function runSender({ provider, input, leaseDirectory, settingsPath }) {
  const result = spawnSync('powershell.exe', [
    '-NoLogo',
    '-NoProfile',
    '-NonInteractive',
    '-ExecutionPolicy',
    'Bypass',
    '-File',
    senderPath,
    '--provider',
    provider,
    '--socket-path',
    '\\\\.\\pipe\\blobfish-sender-contract-no-listener',
  ], {
    env: {
      ...process.env,
      BLOBFISH_SETTINGS: settingsPath,
      BLOBFISH_TASK_LEASES: leaseDirectory,
    },
    input: JSON.stringify(input),
    encoding: 'utf8',
    timeout: 5_000,
    windowsHide: true,
  });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
}

function runSenderAsync({ provider, input, socketPath }) {
  return new Promise((resolve, reject) => {
    const environment = { ...process.env };
    delete environment.BLOBFISH_SETTINGS;
    delete environment.BLOBFISH_TASK_LEASES;
    delete environment.BLOBFISH_SOCKET;
    let stderr = '';
    let settled = false;
    const child = spawn('powershell.exe', [
      '-NoLogo',
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      senderPath,
      '--provider',
      provider,
      '--socket-path',
      socketPath,
    ], {
      env: environment,
      stdio: ['pipe', 'ignore', 'pipe'],
      windowsHide: true,
    });
    const finish = (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) reject(error);
      else resolve();
    };
    const timer = setTimeout(() => {
      child.kill();
      finish(new Error('Windows sender production-path test timed out'));
    }, 10_000);
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.once('error', finish);
    child.stdin.once('error', finish);
    child.once('close', (code, signal) => {
      if (code === 0) finish();
      else finish(new Error(`Windows sender exited ${code ?? signal}: ${stderr.trim()}`));
    });
    child.stdin.end(JSON.stringify(input));
  });
}

function startSenderBehindInputBarrier({ provider, input, leaseDirectory, settingsPath }) {
  const inputText = JSON.stringify(input);
  let stderr = '';
  const child = spawn('powershell.exe', [
    '-NoLogo',
    '-NoProfile',
    '-NonInteractive',
    '-ExecutionPolicy',
    'Bypass',
    '-File',
    senderPath,
    '--provider',
    provider,
    '--socket-path',
    '\\\\.\\pipe\\blobfish-sender-contract-no-listener',
  ], {
    env: {
      ...process.env,
      BLOBFISH_SETTINGS: settingsPath,
      BLOBFISH_TASK_LEASES: leaseDirectory,
    },
    stdio: ['pipe', 'ignore', 'pipe'],
    windowsHide: true,
  });
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk) => { stderr += chunk; });
  const completion = new Promise((resolve) => {
    child.once('error', (error) => resolve({ error }));
    child.once('close', (code, signal) => resolve({ code, signal }));
  });
  const ready = new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('spawn', () => {
      child.stdin.write(inputText.slice(0, 1), (error) => {
        if (error) {
          reject(error);
          return;
        }
        // PowerShell exposes no hook before Read-BoundedStandardInput. Keeping
        // stdin incomplete for a full startup interval places the process at
        // that read barrier while preserving its earlier monotonic timestamp.
        setTimeout(() => {
          if (child.exitCode === null) resolve();
          else reject(new Error(`Delayed Windows sender exited before its input barrier: ${stderr.trim()}`));
        }, 1_000);
      });
    });
  });
  return {
    ready,
    async release() {
      child.stdin.end(inputText.slice(1));
      const result = await completion;
      assert.ifError(result.error);
      assert.equal(result.code, 0, stderr || `sender exited ${result.signal}`);
    },
    async terminate() {
      if (child.exitCode === null) child.kill();
      await completion;
    },
  };
}

function holdWindowsSessionLock(lockPath) {
  const command = [
    "$ErrorActionPreference = 'Stop'",
    "$lock = [IO.File]::Open($env:BLOBFISH_TEST_LOCK_PATH, 'OpenOrCreate', 'ReadWrite', 'None')",
    "[Console]::Out.WriteLine('locked')",
    '[Console]::Out.Flush()',
    '[Console]::In.ReadLine() | Out-Null',
    '$lock.Dispose()',
  ].join('; ');
  let stdout = '';
  let stderr = '';
  const child = spawn('powershell.exe', [
    '-NoLogo',
    '-NoProfile',
    '-NonInteractive',
    '-Command',
    command,
  ], {
    env: { ...process.env, BLOBFISH_TEST_LOCK_PATH: lockPath },
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
  });
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', (chunk) => { stdout += chunk; });
  child.stderr.on('data', (chunk) => { stderr += chunk; });
  const completion = new Promise((resolve) => {
    child.once('error', (error) => resolve({ error }));
    child.once('close', (code, signal) => resolve({ code, signal }));
  });
  return {
    ready: waitFor(() => stdout.includes('locked'), 5_000),
    async release() {
      child.stdin.end('\n');
      const result = await completion;
      assert.ifError(result.error);
      assert.equal(result.code, 0, stderr || `lock holder exited ${result.signal}`);
    },
    async terminate() {
      if (child.exitCode === null) child.kill();
      await completion;
    },
  };
}

function runWindowsPrune(leaseDirectory) {
  const result = spawnSync('powershell.exe', [
    '-NoLogo',
    '-NoProfile',
    '-NonInteractive',
    '-ExecutionPolicy',
    'Bypass',
    '-File',
    senderPath,
    '--prune',
    '--lease-directory',
    leaseDirectory,
  ], {
    encoding: 'utf8',
    timeout: 5_000,
    windowsHide: true,
  });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
}

async function waitFor(predicate, timeoutMs = 2_000) {
  const deadline = Date.now() + timeoutMs;
  while (!predicate()) {
    if (Date.now() >= deadline) throw new Error('Timed out waiting for Windows sender event');
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

function createFixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'blobfish-windows-sender-'));
  const leaseDirectory = path.join(root, 'leases');
  const settingsPath = path.join(root, 'settings.json');
  fs.writeFileSync(settingsPath, JSON.stringify({ privacy: { includeTaskTitles: true } }));
  return {
    root,
    leaseDirectory,
    settingsPath,
    dispose: () => fs.rmSync(root, { recursive: true, force: true }),
  };
}

test('Windows sender source keeps lifecycle mutations behind explicit state guards', () => {
  const source = fs.readFileSync(senderPath, 'utf8');
  assert.equal(Buffer.from(source, 'utf8').every((byte) => byte < 0x80), true);
  assert.match(source, /\$MaximumInputBytes\s*=\s*2\s*\*\s*1024\s*\*\s*1024/);
  assert.match(source, /function Read-BoundedStandardInput/);
  assert.match(source, /function Test-SafeLeaseTarget/);
  assert.match(source, /\[Diagnostics\.Stopwatch\]::Frequency/);
  assert.doesNotMatch(source, /\[Environment\]::TickCount64/);
  assert.match(source, /\$provider -eq 'claude-code'[\s\S]+?-not \$hasInputTurn[\s\S]+?\$HookName -ne 'SessionEnd'/);
  assert.match(source, /\$null -eq \$existing -and \$canFallbackToSocket/);
  assert.match(source, /\$TerminalEvents -contains \[string\]\$existing\.event/);
  assert.match(source, /\$existingTurn -ne \$InputTurnId/);
  assert.match(source, /\$IncludeTaskTitles -and \$null -eq \$lease\.title/);
  assert.match(source, /\$TerminalEvents -contains \$eventName -or -not \$IncludeTaskTitles/);
});

windowsOnlyTest('Windows sender and bridge share the production raw socket path contract', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'blobfish-windows-production-path-'));
  const socketPath = path.join(root, 'agent-events.sock');
  const settingsPath = path.join(root, 'settings.json');
  const leaseDirectory = path.join(root, 'agent-task-leases');
  const received = [];
  const errors = [];
  const bridge = new AgentBridge(socketPath, {
    platform: 'win32',
    onEvent: (event) => received.push(event),
    onError: (error) => errors.push(error),
  });
  fs.writeFileSync(settingsPath, JSON.stringify({ privacy: { includeTaskTitles: true } }));
  try {
    assert.equal(path.isAbsolute(socketPath), true);
    await bridge.start();
    await runSenderAsync({
      provider: 'codex',
      socketPath,
      input: {
        hook_event_name: 'UserPromptSubmit',
        session_id: 'production-path-session',
        turn_id: 'production-path-turn',
        prompt: 'production path title',
      },
    });
    await waitFor(() => received.length === 1);

    assert.deepEqual(errors, []);
    assert.equal(received[0].event, 'started');
    assert.equal(received[0].turnId, 'production-path-turn');
    assert.equal(received[0].title, 'production path title');
    const lease = readLease(leaseDirectory, 'codex', 'production-path-session');
    assert.equal(lease.event, 'started');
    assert.equal(lease.turnId, 'production-path-turn');
    assert.equal(lease.title, 'production path title');
  } finally {
    await bridge.stop();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

windowsOnlyTest('delayed older started hooks cannot replace a newer active or terminal generation', async () => {
  const fixture = createFixture();
  const oldActive = startSenderBehindInputBarrier({
    provider: 'codex',
    input: {
      hook_event_name: 'UserPromptSubmit',
      session_id: 'delayed-active-session',
      turn_id: 'old-active-turn',
      prompt: 'old active title',
    },
    leaseDirectory: fixture.leaseDirectory,
    settingsPath: fixture.settingsPath,
  });
  const oldTerminal = startSenderBehindInputBarrier({
    provider: 'codex',
    input: {
      hook_event_name: 'UserPromptSubmit',
      session_id: 'delayed-terminal-session',
      turn_id: 'old-terminal-turn',
      prompt: 'old terminal title',
    },
    leaseDirectory: fixture.leaseDirectory,
    settingsPath: fixture.settingsPath,
  });
  try {
    await Promise.all([oldActive.ready, oldTerminal.ready]);
    const send = (input) => runSender({
      provider: 'codex',
      input,
      leaseDirectory: fixture.leaseDirectory,
      settingsPath: fixture.settingsPath,
    });

    send({
      hook_event_name: 'UserPromptSubmit',
      session_id: 'delayed-active-session',
      turn_id: 'new-active-turn',
      prompt: 'new active title',
    });
    send({
      hook_event_name: 'UserPromptSubmit',
      session_id: 'delayed-terminal-session',
      turn_id: 'new-terminal-turn',
      prompt: 'new terminal title',
    });
    send({
      hook_event_name: 'Stop',
      session_id: 'delayed-terminal-session',
      turn_id: 'new-terminal-turn',
    });

    await Promise.all([oldActive.release(), oldTerminal.release()]);
    const active = readLease(fixture.leaseDirectory, 'codex', 'delayed-active-session');
    assert.equal(active.event, 'started');
    assert.equal(active.turnId, 'new-active-turn');
    assert.equal(active.title, 'new active title');
    const terminal = readLease(fixture.leaseDirectory, 'codex', 'delayed-terminal-session');
    assert.equal(terminal.event, 'ended');
    assert.equal(terminal.turnId, 'new-terminal-turn');
    assert.equal(Object.hasOwn(terminal, 'title'), false);
  } finally {
    await Promise.all([oldActive.terminate(), oldTerminal.terminate()]);
    fixture.dispose();
  }
});

windowsOnlyTest('prune defers a locked session so a concurrent fresh lease is never deleted', async () => {
  const fixture = createFixture();
  const provider = 'codex';
  const sessionId = 'prune-refresh-session';
  const digest = sessionDigest(provider, sessionId);
  const leasePath = leasePathFor(fixture.leaseDirectory, provider, sessionId);
  const lockPath = path.join(fixture.leaseDirectory, `${digest}.lock`);
  fs.mkdirSync(fixture.leaseDirectory, { recursive: true });
  const staleTimestamp = Date.now() - (3 * 60 * 60 * 1000);
  fs.writeFileSync(leasePath, JSON.stringify({
    version: 1,
    provider,
    event: 'running',
    sessionId,
    turnId: 'stale-turn',
    timestamp: staleTimestamp,
    startedAt: staleTimestamp,
    _generationStartedAtTicks: 1,
  }));
  const lockHolder = holdWindowsSessionLock(lockPath);
  let released = false;
  try {
    await lockHolder.ready;
    runWindowsPrune(fixture.leaseDirectory);

    // A prune implementation that reads/deletes without the sender's lock
    // removes this stale path here and can later race a fresh atomic replace.
    assert.equal(fs.existsSync(leasePath), true);
    assert.equal(readLease(fixture.leaseDirectory, provider, sessionId).turnId, 'stale-turn');

    const freshTimestamp = Date.now();
    fs.writeFileSync(leasePath, JSON.stringify({
      version: 1,
      provider,
      event: 'running',
      sessionId,
      turnId: 'fresh-turn',
      timestamp: freshTimestamp,
      startedAt: freshTimestamp,
      _generationStartedAtTicks: 2,
    }));
    await lockHolder.release();
    released = true;
    runWindowsPrune(fixture.leaseDirectory);
    const fresh = readLease(fixture.leaseDirectory, provider, sessionId);
    assert.equal(fresh.event, 'running');
    assert.equal(fresh.turnId, 'fresh-turn');
    assert.equal(fresh.timestamp, freshTimestamp);
  } finally {
    if (!released) await lockHolder.terminate();
    fixture.dispose();
  }
});

windowsOnlyTest('Windows sender persists only the current Codex generation', () => {
  const fixture = createFixture();
  try {
    const send = (input) => runSender({
      provider: 'codex',
      input,
      leaseDirectory: fixture.leaseDirectory,
      settingsPath: fixture.settingsPath,
    });

    send({ hook_event_name: 'PostToolUse', session_id: 'orphan-session', turn_id: 'orphan-turn' });
    assert.equal(readLease(fixture.leaseDirectory, 'codex', 'orphan-session'), null);

    send({
      hook_event_name: 'UserPromptSubmit',
      session_id: 'codex-session',
      turn_id: 'turn-1',
      prompt: 'first title',
    });
    send({ hook_event_name: 'PostToolUse', session_id: 'codex-session', turn_id: 'turn-1' });
    let lease = readLease(fixture.leaseDirectory, 'codex', 'codex-session');
    assert.equal(lease.event, 'running');
    assert.equal(lease.turnId, 'turn-1');
    assert.equal(lease.title, 'first title');
    assert.ok(lease._generationStartedAtTicks > 0);
    assert.ok(Number.isInteger(lease._generationBootTimeSeconds));
    const firstStartedAt = lease.startedAt;

    send({
      hook_event_name: 'UserPromptSubmit',
      session_id: 'codex-session',
      turn_id: 'turn-2',
      prompt: 'second title',
    });
    lease = readLease(fixture.leaseDirectory, 'codex', 'codex-session');
    assert.equal(lease.event, 'started');
    assert.equal(lease.turnId, 'turn-2');
    assert.equal(lease.title, 'second title');
    assert.ok(lease.startedAt >= firstStartedAt);

    const currentGeneration = JSON.stringify(lease);
    send({ hook_event_name: 'PostToolUse', session_id: 'codex-session', turn_id: 'turn-1' });
    assert.equal(JSON.stringify(readLease(fixture.leaseDirectory, 'codex', 'codex-session')), currentGeneration);
    send({ hook_event_name: 'Stop', session_id: 'codex-session', turn_id: 'turn-1' });
    assert.equal(JSON.stringify(readLease(fixture.leaseDirectory, 'codex', 'codex-session')), currentGeneration);

    send({ hook_event_name: 'Stop', session_id: 'codex-session', turn_id: 'turn-2' });
    lease = readLease(fixture.leaseDirectory, 'codex', 'codex-session');
    assert.equal(lease.event, 'ended');
    assert.equal(lease.turnId, 'turn-2');
    assert.equal(lease.startedAt, JSON.parse(currentGeneration).startedAt);
    assert.equal(Object.hasOwn(lease, 'title'), false);

    const terminalGeneration = JSON.stringify(lease);
    send({ hook_event_name: 'PostToolUse', session_id: 'codex-session', turn_id: 'turn-2' });
    assert.equal(JSON.stringify(readLease(fixture.leaseDirectory, 'codex', 'codex-session')), terminalGeneration);
  } finally {
    fixture.dispose();
  }
});

windowsOnlyTest('Windows sender never guesses a Claude generation without prompt_id', () => {
  const fixture = createFixture();
  try {
    const send = (input) => runSender({
      provider: 'claude-code',
      input,
      leaseDirectory: fixture.leaseDirectory,
      settingsPath: fixture.settingsPath,
    });
    send({
      hook_event_name: 'UserPromptSubmit',
      session_id: 'claude-session',
      prompt_id: 'prompt-1',
      prompt: 'claude title',
    });
    const started = JSON.stringify(readLease(fixture.leaseDirectory, 'claude-code', 'claude-session'));

    send({ hook_event_name: 'PostToolUse', session_id: 'claude-session' });
    assert.equal(JSON.stringify(readLease(fixture.leaseDirectory, 'claude-code', 'claude-session')), started);
    send({ hook_event_name: 'Stop', session_id: 'claude-session' });
    assert.equal(JSON.stringify(readLease(fixture.leaseDirectory, 'claude-code', 'claude-session')), started);
    send({ hook_event_name: 'PermissionRequest', session_id: 'claude-session' });
    assert.equal(JSON.stringify(readLease(fixture.leaseDirectory, 'claude-code', 'claude-session')), started);

    send({ hook_event_name: 'PostToolUse', session_id: 'claude-session', prompt_id: 'prompt-1' });
    let running = readLease(fixture.leaseDirectory, 'claude-code', 'claude-session');
    assert.equal(running.event, 'running');
    assert.equal(running.turnId, 'prompt-1');
    assert.equal(running.title, 'claude title');

    send({ hook_event_name: 'SessionEnd', session_id: 'claude-session' });
    const terminal = readLease(fixture.leaseDirectory, 'claude-code', 'claude-session');
    assert.equal(terminal.event, 'ended');
    assert.equal(terminal.turnId, 'prompt-1');
    assert.equal(Object.hasOwn(terminal, 'title'), false);

    send({ hook_event_name: 'PostToolUse', session_id: 'claude-session', prompt_id: 'prompt-1' });
    running = readLease(fixture.leaseDirectory, 'claude-code', 'claude-session');
    assert.equal(running.event, 'ended');
    assert.equal(Object.hasOwn(running, 'title'), false);
  } finally {
    fixture.dispose();
  }
});
