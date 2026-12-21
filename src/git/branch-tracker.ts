import * as vscode from 'vscode';
import { UNCLASSIFIED } from '../constants';
import { noopLogger, type Logger } from '../util/logger';
import { currentScope, selectRepository } from './branch';
import type { GitApi, GitExtensionApi, GitRepository } from './api';

export class BranchTracker implements vscode.Disposable {
  private api: GitApi | undefined;
  private scope = UNCLASSIFIED;
  private published = false;
  private disposed = false;
  private readonly disposables: vscode.Disposable[] = [];
  private readonly apiEvents: vscode.Disposable[] = [];
  private readonly repoSubscriptions: vscode.Disposable[] = [];
  private readonly emitter = new vscode.EventEmitter<string>();
  readonly onDidChangeScope = this.emitter.event;

  constructor(private readonly logger: Logger = noopLogger) {
    this.disposables.push(this.emitter);
  }

  getScope(): string {
    return this.scope;
  }

  async start(): Promise<void> {
    if (this.disposed) {
      return;
    }
    const extension = vscode.extensions.getExtension<GitExtensionApi>('vscode.git');
    if (!extension) {
      this.publish();
      return;
    }
    let git: GitExtensionApi;
    try {
      git = extension.isActive ? extension.exports : await extension.activate();
    } catch (error) {
      this.logger.error('Failed to activate vscode.git extension', error);
      this.publish();
      return;
    }
    if (this.disposed) {
      return;
    }
    const attach = () => {
      if (this.disposed) {
        return;
      }
      this.api = git.enabled ? git.getAPI(1) : undefined;
      this.bindRepositories();
    };
    this.disposables.push(git.onDidChangeEnablement(attach));
    this.disposables.push(vscode.window.onDidChangeActiveTextEditor(() => this.publish()));
    attach();
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.repoSubscriptions.forEach((item) => item.dispose());
    this.repoSubscriptions.length = 0;
    this.apiEvents.forEach((item) => item.dispose());
    this.apiEvents.length = 0;
    this.disposables.forEach((item) => item.dispose());
    this.disposables.length = 0;
  }

  private bindRepositories(): void {
    this.apiEvents.forEach((item) => item.dispose());
    this.apiEvents.length = 0;
    if (this.disposed || !this.api) {
      this.refreshRepositories();
      return;
    }
    this.apiEvents.push(
      this.api.onDidOpenRepository(() => this.refreshRepositories()),
      this.api.onDidCloseRepository(() => this.refreshRepositories()),
    );
    this.refreshRepositories();
  }

  private refreshRepositories(): void {
    this.repoSubscriptions.forEach((item) => item.dispose());
    this.repoSubscriptions.length = 0;
    if (this.disposed) {
      return;
    }
    for (const repo of this.api?.repositories ?? []) {
      this.repoSubscriptions.push(repo.state.onDidChange(() => this.publish()));
    }
    this.publish();
  }

  private publish(): void {
    if (this.disposed) {
      return;
    }
    const repos = (this.api?.repositories ?? []).map((repo: GitRepository) => ({
      rootUri: repo.rootUri.toString(),
      headName: repo.state.HEAD?.name ?? null,
    }));
    const active = vscode.window.activeTextEditor?.document.uri.toString();
    const next = currentScope(selectRepository(repos, active));
    const changed = next !== this.scope;
    this.scope = next;
    if (changed || !this.published) {
      this.published = true;
      this.emitter.fire(next);
    }
  }
}
