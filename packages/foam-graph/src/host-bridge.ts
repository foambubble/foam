import type { FoamGraph } from './foam-graph';
import type { ExtensionMessage, WebviewMessage } from './protocol';

export const VIEW_STATE_DEBOUNCE_MS = 250;

type HostElement = Pick<
  FoamGraph,
  'graphData' | 'graphStyle' | 'selectNote' | 'applyViewState' | 'getViewState'
>;

/**
 * Wires a FoamGraph element to the extension host: applies incoming
 * messages, and reports view-state changes back, debounced.
 *
 * The view the current state belongs to is taken from each restore and
 * echoed with every save, so a save debounced across a view switch still
 * lands in the bucket it was made in.
 */
export function createHostBridge(
  element: HostElement,
  post: (message: WebviewMessage) => void
) {
  let currentViewName: string | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const postViewState = () => {
    post({
      type: 'webviewDidChangeViewState',
      payload: { viewName: currentViewName, state: element.getViewState() },
    });
  };

  const flushPendingViewState = () => {
    if (timer === undefined) return;
    clearTimeout(timer);
    timer = undefined;
    postViewState();
  };

  return {
    handleMessage(message: ExtensionMessage) {
      switch (message.type) {
        case 'didUpdateGraphData':
          element.graphData = message.payload;
          break;
        case 'didUpdateStyle':
          flushPendingViewState();
          element.graphStyle = message.payload;
          break;
        case 'didRestoreViewState':
          flushPendingViewState();
          currentViewName = message.payload.viewName;
          element.applyViewState(message.payload.state);
          break;
        case 'didSelectNote':
          element.selectNote(message.payload);
          break;
      }
    },
    scheduleViewStateSave() {
      clearTimeout(timer);
      timer = setTimeout(() => {
        timer = undefined;
        postViewState();
      }, VIEW_STATE_DEBOUNCE_MS);
    },
    /** A save still pending is dropped, not flushed. */
    resetViewState() {
      clearTimeout(timer);
      timer = undefined;
      post({
        type: 'webviewDidResetViewState',
        payload: { viewName: currentViewName },
      });
    },
    flushPendingViewState,
  };
}
