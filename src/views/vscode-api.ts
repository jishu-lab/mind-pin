export function vscodeApi(): VsCodeWebviewApi {
  if (typeof acquireVsCodeApi === 'function') {
    return acquireVsCodeApi();
  }
  return {
    postMessage(_message: unknown) {
      return undefined;
    },
    getState() {
      return undefined;
    },
    setState(_state: unknown) {
      return undefined;
    },
  };
}
