// The field contains projected phrase anchors, never the mesh faces.
// Equal-depth ink stays vivid; only a nearer letter can make a mark recede.
export const INK_CELL = 6;
export function depthShade(z, near, neighborDistance = 0) {
 const start = .010 + .005*z;
 const span = .037 + .016*z;
 const p = Math.max(0,Math.min(1,(z-near-start-neighborDistance*(.005+.0025*z))/span));
 return p*p*(3-2*p);
}
// Smooth shares on either side of a sample center; no hard cell boundary.
export function inkBlend(t){return t*t*(3-2*t);}
// Restore front-stroke coverage at the widest framing, easing off as you zoom.
export function overviewInkStrength(zoom,narrowTouch){
 const t=Math.max(0,Math.min(1,(zoom-1)/.65));
 return (narrowTouch?1:.8)*(1-inkBlend(t));
}
export function softContrast(shade){return 1-Math.pow(Math.max(0,1-shade),1.5);}
export function inkOpacity(shade, underPetal) {
 return 1-(underPetal?.87:.70)*shade;
}
export const depthShadeGLSL = `
float depthShade(float z, float nearest, float offset){
 float start=.010+.005*z;
 float span=.037+.016*z;
 return smoothstep(0.,1.,(z-nearest-start-offset*(.005+.0025*z))/span);
}
float softContrast(float s){return 1.-pow(max(0.,1.-s),1.5);}
float inkOpacity(float shade, float underPetal){return 1.-mix(.70,.87,underPetal)*shade;}
`;
