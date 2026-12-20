import { BRANCH_TOAST_COOLDOWN_MS, UNCLASSIFIED } from '../constants';

export interface RepoRef {
  rootUri: string;
  headName: string | null;
}

export function selectRepository(repos: readonly RepoRef[], activeDocumentUri: string | undefined): RepoRef | undefined {
  if (repos.length === 0) {
    return undefined;
  }
  if (activeDocumentUri) {
    const matches = repos.filter((repo) => isWithin(activeDocumentUri, repo.rootUri));
    if (matches.length > 0) {
      return [...matches].sort((a, b) => b.rootUri.length - a.rootUri.length)[0];
    }
  }
  return repos[0];
}

export function scopeFromHead(headName: string | null | undefined): string {
  const name = headName?.trim();
  return name ? name : UNCLASSIFIED;
}

export function currentScope(repo: RepoRef | undefined): string {
  return scopeFromHead(repo?.headName);
}

export interface BranchChange {
  initialized: boolean;
  switched: boolean;
  previous: string;
  next: string;
}

/** The first observation records the branch. Only a later name change is a switch. */
export function classifyBranchChange(initialized: boolean, previous: string, next: string): BranchChange {
  if (!initialized) {
    return { initialized: true, switched: false, previous, next };
  }
  return {
    initialized: true,
    switched: previous !== next && next !== UNCLASSIFIED,
    previous,
    next,
  };
}

export function shouldToastBranch(input: {
  switched: boolean;
  openCount: number;
  lastToastAt: number | undefined;
  now: number;
  cooldownMs?: number;
}): boolean {
  if (!input.switched || input.openCount <= 0) {
    return false;
  }
  const cooldown = input.cooldownMs ?? BRANCH_TOAST_COOLDOWN_MS;
  if (input.lastToastAt === undefined) {
    return true;
  }
  return input.now - input.lastToastAt >= cooldown;
}

function isWithin(documentUri: string, rootUri: string): boolean {
  const documentPath = normalizeUri(documentUri);
  const rootPath = normalizeUri(rootUri);
  return documentPath === rootPath || documentPath.startsWith(`${rootPath}/`);
}

function normalizeUri(value: string): string {
  return value.replace(/\\/g, '/').replace(/\/+$/, '');
}
