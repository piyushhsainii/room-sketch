export const screenVertex = /* glsl */ `
varying vec2 coord;
void main(){ coord=uv; gl_Position=vec4(position.xy,0.,1.); }`

// Reuse the main depth buffer. All distances below are in metres.
export const occlusionFragment = /* glsl */ `
varying vec2 coord;
uniform sampler2D depthMap;
uniform mat4 inverseProjection;
uniform float projectionY, aspect;
uniform int taps;
vec3 positionAt(vec2 uv) {
    vec4 p=inverseProjection*vec4(uv*2.-1.,texture2D(depthMap,uv).x*2.-1.,1.);
    return p.xyz/p.w;
}
void main() {
    vec3 p=positionAt(coord);
    vec3 normal=cross(dFdx(p),dFdy(p));
    vec3 n=normal/max(1.e-9,length(normal));
    if (-p.z>45. || dot(n,n)<.5) { gl_FragColor=vec4(1.); return; }
    float radius=clamp(.13*projectionY/max(.01,-p.z),.001,.13);
    vec2 dir=vec2(1.,0.);
    float occ=0.;
    for(int i=0;i<12;i++){
        if(i>=taps) break;
        dir=mat2(-.7374,.6755,-.6755,-.7374)*dir;
        vec2 uv=coord+dir*vec2(aspect,1.)*radius*((float(i)+.6)/float(taps));
        if(any(lessThan(uv,vec2(0.))) || any(greaterThan(uv,vec2(1.)))) continue;
        vec3 delta=positionAt(uv)-p;
        float d=max(.001,length(delta));
        occ+=max(0.,(dot(n,delta)-.002)/d-.07)*(1.-smoothstep(.035,.30,d));
    }
    gl_FragColor=vec4(1.-min(.36,occ*1.65/float(taps)),clamp(-p.z/45.,0.,1.),0.,1.);
}`

export const bloomFragment = /* glsl */ `
varying vec2 coord;
uniform sampler2D image;
uniform vec2 pixel;
void main() {
    vec3 total=vec3(0.);
    for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++) {
        vec3 c=texture2D(image,coord+vec2(float(x),float(y))*pixel*1.4).rgb;
        total+=clamp(c-vec3(1.25),0.,5.);
    }
    gl_FragColor=vec4(total/9.,1.);
}`

// A 1x1 metering pass avoids a synchronous GPU readback.
export const meterFragment = /* glsl */ `
uniform sampler2D image;
uniform sampler2D previousMeter;
uniform float blendWeight;
void main() {
    float mean=0.;
    for(int y=0;y<8;y++) for(int x=0;x<8;x++){
        vec2 uv=(vec2(float(x),float(y))+.5)/8.;
        float luma=dot(texture2D(image,uv).rgb,vec3(.2126,.7152,.0722));
        mean+=log(clamp(luma,.04,2.));
    }
    float gain=clamp(pow(.32/exp(mean/64.),.33),.78,1.35);
    if(blendWeight<1.) gain=mix(texture2D(previousMeter,vec2(.5)).r,gain,blendWeight);
    gl_FragColor=vec4(vec3(gain),1.);
}`

export const gradeFragment = /* glsl */ `
#include <tonemapping_pars_fragment>
varying vec2 coord;
uniform sampler2D image, occlusion, highlights, meter;
uniform vec2 blurPixel;
uniform float bloom, exposure, contrast, saturation;
uniform bool useAO, automatic;
uniform bool smoothEdges, depthAware;
uniform sampler2D depthMap;
uniform mat4 inverseProjection;
uniform vec2 pixel;
uniform vec3 balance;
float luma(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
vec3 filterEdges(vec3 center) {
    vec2 dx=vec2(pixel.x,0.),dy=vec2(0.,pixel.y);
    float l=luma(texture2D(image,coord-dx).rgb),r=luma(texture2D(image,coord+dx).rgb);
    float t=luma(texture2D(image,coord-dy).rgb),b=luma(texture2D(image,coord+dy).rgb);
    float peak=max(max(l,r),max(t,b));
    if(peak-min(min(l,r),min(t,b))<max(.035,.18*peak)) return center;
    vec2 tangent=vec2(t-b,r-l);
    vec2 stepUV=pixel*.65*tangent/max(.001,length(tangent));
    vec3 side=.5*(texture2D(image,coord-stepUV).rgb+texture2D(image,coord+stepUV).rgb);
    return mix(center,side,.5);
}
void main() {
    vec3 c=texture2D(image,coord).rgb;
    if(smoothEdges) c=filterEdges(c);
    if(useAO) {
        vec2 shade=texture2D(occlusion,coord).rg;
        if(depthAware) {
            vec4 p=inverseProjection*vec4(coord*2.-1.,texture2D(depthMap,coord).r*2.-1.,1.);
            float gap=abs(-p.z/p.w-shade.g*45.);
            shade.r=mix(shade.r,1.,smoothstep(.10,.28,gap));
        }
        c*=shade.r;
    }
    if(bloom>0.) {
        vec3 light=vec3(0.);
        for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++)
            light+=texture2D(highlights,coord+vec2(float(x),float(y))*blurPixel).rgb;
        c+=light*(bloom/9.);
    }
    float gain=automatic ? texture2D(meter,vec2(.5)).x : 1.;
    c=ACESFilmicToneMapping(max(vec3(0.),c*balance*exposure*gain));
    c=mix(vec3(dot(c,vec3(.2126,.7152,.0722))),c,saturation);
    gl_FragColor=sRGBTransferOETF(vec4(clamp((c-.18)*contrast+.18,0.,1.),1.));
}`
