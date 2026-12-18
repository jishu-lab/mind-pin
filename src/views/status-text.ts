export interface StatusPresentation {
  text: string;
  warning: boolean;
  tooltip: string;
  ariaLabel: string;
}

export function statusBarPresentation(openCount: number, highCount: number, accent: boolean): StatusPresentation {
  const warning = accent && highCount > 0;
  const text = warning ? `$(note) ${openCount} Notes · ${highCount} High` : `$(note) ${openCount} Notes`;
  const notes = openCount === 1 ? '1 open note' : `${openCount} open notes`;
  const high = highCount === 1 ? '1 high priority' : `${highCount} high priority`;
  const detail = warning ? `${notes}, ${high}` : notes;
  return {
    text,
    warning,
    tooltip: `MindPin — ${detail}. Click to capture a note.`,
    ariaLabel: `MindPin, ${detail}`,
  };
}
