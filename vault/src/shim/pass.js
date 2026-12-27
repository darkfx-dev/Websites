// n8ao only needs a base class from the 'postprocessing' package. This saves shipping the rest.
export class Pass {
  constructor(name = 'Pass') { this.name = name; this.enabled = true; this.needsSwap = true; this.needsDepthTexture = false; this.renderToScreen = false; }
}
