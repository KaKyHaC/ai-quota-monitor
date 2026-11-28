'use strict';

const { spawn } = require('node:child_process');
const { accessSync, constants } = require('node:fs');
const { homedir } = require('node:os');
const path = require('node:path');
const { quotaWindow } = require('./quota');

const MAX_OUTPUT = 1024 * 1024;
const TIMEOUT = 15000;

class QuotaError extends Error {}
class MissingExecutable extends QuotaError {}

function findExecutable(override, installed, command) {
  const extensions = process.platform === 'win32' ? ['.exe', '.cmd', '.bat', ''] : [''];
  const names = (base) => extensions.map((ext) => base.toLowerCase().endsWith(ext) && ext ? base : base + ext);
  const candidates = override ? [override] : [...installed.flatMap(names), ...(process.env.PATH ?? '')
    .split(path.delimiter).filter(path.isAbsolute).flatMap((dir) => names(path.join(dir, command)))];
  for (const candidate of candidates) {
    if (!path.isAbsolute(candidate)) continue;
    try {
      accessSync(candidate, constants.X_OK);
      return candidate;
    } catch {
      // PATH entries and bundled locations can be absent.
    }
  }
  throw new (override ? QuotaError : MissingExecutable)(override ? `Проверьте абсолютный путь к ${command} в настройках AI Quotas.` :
    `Не найден ${command}. Укажите путь в настройках AI Quotas.`);
}

function readProcess(executable, args, cwd, { onLine, env } = {}) {
  return new Promise((resolve, reject) => {
    const isBatch = process.platform === 'win32' && /\.(cmd|bat)$/i.test(executable);
    if (isBatch && /[\"%\r\n!&|<>^]/.test(executable)) {
      reject(new QuotaError('Unsupported characters in CLI path.'));
      return;
    }
    const command = isBatch ? (process.env.ComSpec || 'cmd.exe') : executable;
    const commandArgs = isBatch ? ['/d', '/s', '/c', `""${executable}" ${args.map((arg) => `"${arg}"`).join(' ')}"`] : args;
    const child = spawn(command, commandArgs, { cwd, env, windowsVerbatimArguments: isBatch, stdio: [onLine ? 'pipe' : 'ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let pending = '';
    let total = 0;
    let settled = false;
    const timer = setTimeout(() => finish(new QuotaError('Истекло время ожидания ответа.')), TIMEOUT);

    function finish(error, result) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      child.stdin?.destroy();
      if (child.exitCode === null && child.signalCode === null && child.pid) {
        child.kill();
        const killTimer = setTimeout(() => {
          if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
        }, 1000);
        killTimer.unref();
      }
      if (error) reject(error);
      else resolve(result);
    }

    function consume(chunk, stream) {
      if (settled) return;
      total += Buffer.byteLength(chunk);
      if (total > MAX_OUTPUT) {
        finish(new QuotaError('Ответ CLI слишком большой.'));
        return;
      }
      if (stream === 'stderr') {
        stderr += chunk;
      } else if (!onLine) {
        stdout += chunk;
      } else {
        const lines = (pending + chunk).split('\n');
        pending = lines.pop();
        for (const line of lines) {
          if (settled) break;
          try {
            const result = onLine(line, send);
            if (result !== undefined) finish(undefined, result);
          } catch (error) {
            finish(error);
          }
        }
      }
    }

    function send(message) {
      child.stdin.write(`${JSON.stringify(message)}\n`);
    }

    child.stdout.setEncoding('utf8').on('data', (chunk) => consume(chunk, 'stdout'));
    child.stderr.setEncoding('utf8').on('data', (chunk) => consume(chunk, 'stderr'));
    child.stdin?.on('error', () => finish(new QuotaError('Не удалось связаться с Codex App Server.')));
    child.on('error', () => finish(new QuotaError('Не удалось запустить CLI. Проверьте путь и права на запуск.')));
    child.on('close', (code) => {
      if (onLine) finish(new QuotaError('Codex App Server завершился до получения квот.'));
      else finish(undefined, { code, stdout, stderr });
    });
    if (onLine) {
      send({ id: 1, method: 'initialize', params: { clientInfo: { name: 'ai_quota_monitor', version: '0.1.0' } } });
    }
  });
}

function codexGroups(result) {
  const buckets = Object.entries(result?.rateLimitsByLimitId ?? {});
  if (!buckets.length && result?.rateLimits) buckets.push(['codex', result.rateLimits]);

  return buckets.flatMap(([key, bucket]) => {
    if (!bucket) return [];
    const id = bucket.limitId || key;
    const windows = [bucket.primary, bucket.secondary];
    const readWindow = (duration) => {
      const match = windows.find((window) => window?.windowDurationMins === duration);
      if (!Number.isFinite(match?.usedPercent)) return undefined;
      const seconds = match.resetsAt;
      return quotaWindow(100 - match.usedPercent, Number.isFinite(seconds) ? seconds * 1000 : null);
    };
    const weekly = readWindow(10080);
    const fiveHour = readWindow(300);
    return weekly || fiveHour ? [{ id, name: bucket.limitName || (id === 'codex' ? 'Codex' : id), weekly, fiveHour }] : [];
  });
}

function googleGroups(result) {
  const groups = result?.command?.name === 'usage' && result.status === 'SUCCESS' ? result.command.data?.groups : undefined;
  if (!Array.isArray(groups)) throw new QuotaError('Antigravity CLI вернул неизвестный формат квот.');

  return groups.flatMap((group) => {
    if (typeof group?.name !== 'string' || !Array.isArray(group.buckets)) return [];
    const weeklyBucket = group.buckets.find((bucket) => bucket?.window === 'weekly');
    const fiveHourBucket = group.buckets.find((bucket) => bucket?.window === '5h');
    const readWindow = (bucket) => {
      if (!Number.isFinite(bucket?.remaining_fraction)) return undefined;
      return quotaWindow(bucket.remaining_fraction * 100, Date.parse(bucket.reset_time));
    };
    const weekly = readWindow(weeklyBucket);
    const fiveHour = readWindow(fiveHourBucket);
    const bucketId = weeklyBucket?.id || fiveHourBucket?.id;
    const id = typeof bucketId === 'string' ? bucketId.replace(/-(weekly|5h)$/, '') : group.name;
    return weekly || fiveHour ? [{ id, name: group.name, weekly, fiveHour }] : [];
  });
}

function supportsGoogleUsage(output) {
  const version = output.trim().match(/^v?(\d+)\.(\d+)\.(\d+)(?:[-+][\w.-]+)?$/);
  if (!version) return false;
  const [, major, minor, patch] = version.map(Number);
  return major > 1 || (major === 1 && (minor > 1 || (minor === 1 && patch >= 11)));
}

function requireGroups(groups) {
  if (!groups.length) throw new QuotaError('Аккаунт не предоставил недельную или пятичасовую квоту.');
  return groups;
}

function createProviders(vscode, cwd) {
  let checkedAgy;
  const config = () => vscode.workspace.getConfiguration('aiQuotaMonitor');

  return {
    async codex() {
      const openai = vscode.extensions.getExtension('openai.chatgpt');
      const bundled = openai ? [path.join(openai.extensionPath, 'bin',
        `${process.platform === 'darwin' ? 'macos' : process.platform}-${process.arch === 'arm64' ? 'aarch64' : 'x86_64'}`,
        process.platform === 'win32' ? 'codex.exe' : 'codex')] : [];
      const executable = findExecutable(config().get('codexPath'), bundled, 'codex');
      const result = await readProcess(executable, ['app-server', '--listen', 'stdio://'], cwd, {
        onLine(line, send) {
          let message;
          try { message = JSON.parse(line); } catch { return; }
          if (message?.id === 1 && !message.error) {
            send({ method: 'initialized' });
            send({ id: 2, method: 'account/rateLimits/read' });
          } else if (message?.id === 1) {
            throw new QuotaError('Codex App Server не поддерживает инициализацию.');
          } else if (message?.id === 2) {
            if (message.error) throw new QuotaError('Codex не вернул квоты. Проверьте вход в аккаунт ChatGPT в Codex.');
            return message.result ?? {};
          }
        }
      });
      return requireGroups(codexGroups(result));
    },

    async google() {
      const executable = findExecutable(config().get('agyPath'), [path.join(homedir(), '.gemini', 'bin', 'agy')], 'agy');
      if (checkedAgy !== executable) {
        const version = await readProcess(executable, ['--version'], cwd);
        if (version.code !== 0 || !supportsGoogleUsage(version.stdout)) {
          throw new QuotaError('Для чтения квот нужен Antigravity CLI версии 1.1.11 или новее.');
        }
        checkedAgy = executable;
      }
      const result = await readProcess(executable,
        ['--print', '/usage', '--output-format', 'json', '--print-timeout', '10s'], cwd);
      if (result.code !== 0) {
        const diagnostic = `${result.stderr}\n${result.stdout}`;
        if (/login|sign.in|authenticat|GEMINI_API_KEY/i.test(diagnostic)) {
          throw new QuotaError('Проверьте вход в Antigravity CLI под тем же аккаунтом.');
        }
        throw new QuotaError('Antigravity CLI не смог получить квоты.');
      }
      let payload;
      try { payload = JSON.parse(result.stdout); } catch {
        throw new QuotaError('Antigravity CLI вернул неизвестный формат квот.');
      }
      return requireGroups(googleGroups(payload));
    }
  };
}

module.exports = { QuotaError, MissingExecutable, findExecutable, createProviders, codexGroups, googleGroups, supportsGoogleUsage };
