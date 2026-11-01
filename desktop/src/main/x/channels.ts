// IPC channels between XHost (main) and the x.com preload (src/preload/x.ts).
// Plain constants in a module of their own, so the sandboxed preload can
// import them without pulling in any main-process code.

export const X_CHANNELS = {
  /** main → preload: ids of the posts in the queue ("picked"). Payload: string[]. */
  picked: 'x:picked',
  /** preload → main: "Reply with Kotodama" (button or R) on a picked post. Payload: post id. */
  openPost: 'x:open-post',
  /** preload → main, demo pages only: the user pressed Reply on the demo composer. Payload: DemoPostedMessage. */
  demoPosted: 'x:demo-posted',
  /** preload → main, demo pages only: the user pressed Next on the demo sign-in page. No payload. */
  demoSignedIn: 'x:demo-signed-in',
} as const;

export interface DemoPostedMessage {
  /** What the demo reply box held when the user pressed Reply. */
  text: string;
}
