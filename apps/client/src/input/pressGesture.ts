/**
 * Was that press a camera drag rather than a tap?
 *
 * A camera orbit is a press that travels, and the browser still delivers the
 * `click` that follows it: two of those inside the double-click interval made a
 * `dblclick`, which recentres the camera on the plant, so tilting the view down
 * twice zoomed the player into themselves.
 *
 * The rule is for the mouse only. A finger's tap drifts further than any mouse
 * slop, and a browser withholds `click` after a touch drag or scroll all by
 * itself, so applying a travel rule to touch cannot filter anything the browser
 * has not already filtered - it can only lose real taps: a tap that moved a
 * dozen pixels while the finger came off would stop selecting a part, and a tap
 * in the aim would stop placing the joint.
 *
 * `pointerType` is `''` when a synthetic event omits it, which is read as a
 * mouse: such events come from a pointer device the page cannot identify, and
 * the conservative answer for an unidentified press is the mouse rule.
 */
export function pressWasDrag(pointerType: string, travelPx: number, slopPx: number): boolean {
  const mouseLike = pointerType === 'mouse' || pointerType === '';
  return mouseLike && travelPx > slopPx;
}

/**
 * Is this press still inside the dead zone where the view must not move?
 *
 * A finger's tap drifts, and the orbit starts from the first pixel: a tap that
 * moved a dozen pixels while the finger came off turned the camera four degrees,
 * which was enough for the part under the finger to slide away before the click
 * landed, so the tap selected nothing even though nothing suppressed it. Until
 * the travel passes the slop the press is treated as a possible tap and the
 * camera stays put; past it the drag is a drag and the orbit takes over.
 */
export function pressInsideTapSlop(pointerType: string, travelPx: number, slopPx: number): boolean {
  return (pointerType === 'touch' || pointerType === 'pen') && travelPx <= slopPx;
}
