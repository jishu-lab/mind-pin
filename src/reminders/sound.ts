import { spawn, type SpawnOptions } from 'node:child_process';
import { existsSync } from 'node:fs';

export const SOUND_COALESCE_MS = 80;

export type SoundPlatform = NodeJS.Platform;

export interface SoundCommand {
  command: string;
  args: string[];
}

export interface SoundChild {
  once(event: 'error', listener: () => void): unknown;
  unref(): void;
}

export interface ReminderSoundOptions {
  wavPath: string;
  enabled: () => boolean;
  platform?: SoundPlatform;
  spawnPlayer?: (command: string, args: readonly string[], options: SpawnOptions) => SoundChild;
  fileExists?: (path: string) => boolean;
  coalesceMs?: number;
  schedule?: (handler: () => void, delayMs: number) => unknown;
  cancel?: (id: unknown) => void;
}

/**
 * Plays the bundled reminder chime without blocking the extension host.
 * Concurrent fires share one playback, and any OS audio error is ignored.
 */
export class ReminderSound {
  private pending: unknown;
  private readonly wavPath: string;
  private readonly enabled: () => boolean;
  private readonly platform: SoundPlatform;
  private readonly spawnPlayer: (command: string, args: readonly string[], options: SpawnOptions) => SoundChild;
  private readonly fileExists: (path: string) => boolean;
  private readonly coalesceMs: number;
  private readonly schedule: (handler: () => void, delayMs: number) => unknown;
  private readonly cancel: (id: unknown) => void;

  constructor(options: ReminderSoundOptions) {
    this.wavPath = options.wavPath;
    this.enabled = options.enabled;
    this.platform = options.platform ?? process.platform;
    this.spawnPlayer = options.spawnPlayer ?? defaultSpawn;
    this.fileExists = options.fileExists ?? existsSync;
    this.coalesceMs = options.coalesceMs ?? SOUND_COALESCE_MS;
    this.schedule = options.schedule ?? ((handler, delayMs) => setTimeout(handler, delayMs));
    this.cancel = options.cancel ?? ((id) => clearTimeout(id as ReturnType<typeof setTimeout>));
  }

  play(): void {
    try {
      if (!this.enabled()) {
        return;
      }
      if (this.pending !== undefined) {
        return;
      }
      this.pending = this.schedule(() => {
        this.pending = undefined;
        this.playNow();
      }, this.coalesceMs);
    } catch {
      // Reminder audio must never surface as an extension error.
    }
  }

  dispose(): void {
    if (this.pending !== undefined) {
      this.cancel(this.pending);
      this.pending = undefined;
    }
  }

  private playNow(): void {
    try {
      if (!this.enabled() || !this.fileExists(this.wavPath)) {
        return;
      }
      const commands = playerCommands(this.platform, this.wavPath);
      this.tryPlayers(commands, 0);
    } catch {
      // Ignore missing players, permission errors, and unexpected spawn failures.
    }
  }

  private tryPlayers(commands: readonly SoundCommand[], index: number): void {
    const next = commands[index];
    if (!next) {
      return;
    }
    try {
      const child = this.spawnPlayer(next.command, next.args, {
        detached: this.platform !== 'win32',
        stdio: 'ignore',
        windowsHide: true,
      });
      child.once('error', () => {
        this.tryPlayers(commands, index + 1);
      });
      child.unref();
    } catch {
      this.tryPlayers(commands, index + 1);
    }
  }
}

export function playerCommands(platform: SoundPlatform, wavPath: string): SoundCommand[] {
  if (platform === 'win32') {
    return [
      {
        command: 'powershell',
        args: [
          '-NoProfile',
          '-NonInteractive',
          '-WindowStyle',
          'Hidden',
          '-Command',
          `(New-Object System.Media.SoundPlayer '${escapePowerShellSingleQuoted(wavPath)}').PlaySync()`,
        ],
      },
    ];
  }
  if (platform === 'darwin') {
    return [{ command: 'afplay', args: [wavPath] }];
  }
  return [
    { command: 'paplay', args: [wavPath] },
    { command: 'aplay', args: [wavPath] },
  ];
}

export function escapePowerShellSingleQuoted(value: string): string {
  return value.replace(/'/g, "''");
}

function defaultSpawn(command: string, args: readonly string[], options: SpawnOptions): SoundChild {
  return spawn(command, [...args], options);
}
