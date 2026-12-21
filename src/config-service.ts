import * as vscode from 'vscode';
import { readConfig, type PingNotesConfig } from './config';

export class ConfigService implements vscode.Disposable {
  private cached: PingNotesConfig;
  private readonly emitter = new vscode.EventEmitter<PingNotesConfig>();
  private readonly subscription: vscode.Disposable;

  readonly onDidChange = this.emitter.event;

  constructor() {
    this.cached = this.read();
    this.subscription = vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration('pingnotes')) {
        this.cached = this.read();
        this.emitter.fire(this.cached);
      }
    });
  }

  current(): PingNotesConfig {
    return this.cached;
  }

  dispose(): void {
    this.subscription.dispose();
    this.emitter.dispose();
  }

  private read(): PingNotesConfig {
    return readConfig((section) => vscode.workspace.getConfiguration().get(section));
  }
}
