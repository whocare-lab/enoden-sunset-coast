import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// Use carriage coordinates for grain and stitching, track distance for passing shade.
export const travel={value:0};
const surfaces={
  inSeal:`c=vec3(.105,.126,.13)+.11*pow(1.-abs(dot(n,eye)),2.);`,
  inPanel:`c=vec3(.22,.34,.31)+.055*sin(p.y*5.)+.08*max(0.,r.y);`,
  inSeat:`
    vec2 weave=vec2(p.x,p.y+p.z)*310.;
    vec2 aa=1.-smoothstep(vec2(.8),vec2(3.),fwidth(weave));
    float yarn=dot(sin(weave),aa)*.05+.20*(noise(floor(p.xy*410.+p.z*210.))-.5);
    float seam=smoothstep(.43,.48,abs(uv0.x-.5));
    c=vec3(.58,.21,.17)*(.93+yarn-.19*seam+.14*n.y);
    c+=vec3(.29,.19,.12)*pow(1.-abs(dot(n,eye)),3.);
    c*=.67+.33*smoothstep(1.65,1.79,p.y)+.25*max(n.y,0.);`,
  inFloor:`
    float plank=floor(p.z*7.);
    float across=fract(p.z*7.);
    float knot=noise(vec2(plank,1.));
    float wave=sin(p.x*3.+knot*30.)*.05+sin(p.x*9.)*.013;
    float grain=sin(92.*(across+wave)+sin(40.*across));
    float joint=step(.016,across)*step(.006,fract(p.x*.48+knot));
    c=vec3(.51,.32,.19)*(.73+.25*knot+.06*grain)*(.48+.52*joint);
    c+=vec3(.36,.22,.12)*pow(1.-abs(dot(eye,n)),2.);
    // Broken reflection from the bank of windows in the floor varnish.
    float panes=smoothstep(.05,.17,abs(fract((p.x-r.x*.58)/1.1)-.5));
    float band=exp(-14.*pow(abs(p.z+.13+.055*sin(3.*p.x)),2.));
    c+=vec3(.32,.19,.09)*band*panes*(.46+.33*sin((travel+p.x)*.65));
    c*=1.-.67*smoothstep(.34,.75,abs(p.z));`,
  inAlu:`
    float strip=pow(.5+.5*sin(13.*r.x+7.*r.y),9.);
    c=mix(vec3(.12,.14,.15),vec3(.83,.76,.65),smoothstep(-.35,.45,r.y));
    c+=.44*strip+.24*pow(1.-abs(dot(n,eye)),4.);`,
  inWall:`c=vec3(.75,.67,.54)*(.72+.26*smoothstep(1.35,2.6,p.y));`,
  inGlass:`
    float line=abs(r.y-.24+.05*r.x);
    float lamp=1.-smoothstep(.005,.032,line);
    c=mix(vec3(.42,.61,.66),vec3(1.,.88,.65),lamp);
    float gleam=pow(max(0.,cos(8.*r.x+.08*travel+1.4*r.y)),24.);
    c+=vec3(.5,.32,.16)*gleam;
    alpha=.075+.16*gleam+.22*lamp+.24*pow(1.-abs(dot(eye,n)),3.);`
};
export function cabinMaterials(){
  return Object.fromEntries(Object.entries(surfaces).map(([name,body])=>[name,new THREE.ShaderMaterial({
    transparent:name==='inGlass',depthWrite:name!=='inGlass',
    uniforms:{travel},
    vertexShader:`
      varying vec3 p,n0,v;
      varying vec2 uv0;
      void main(){
        p=position;uv0=uv;n0=normal;
        v=(inverse(modelMatrix)*vec4(cameraPosition,1.)).xyz-p;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      varying vec3 p,n0,v;
      varying vec2 uv0;
      uniform float travel;
      float noise(vec2 a){return fract(sin(dot(a,vec2(23.47,71.2)))*8654.);}
      void main(){
        vec3 n=normalize(n0),eye=normalize(v),r=reflect(-eye,n),c;
        float alpha=1.;
        ${body}
        float x=p.x-.48*p.z+.32*p.y;
        float sash=smoothstep(.03,.12,abs(fract(x/1.1)-.5));
        float shade=smoothstep(.12,.33,abs(fract((travel+x)/13.)-.5));
        float sun=sash*(.24+.76*shade)*smoothstep(2.47,3.8,p.y+1.5+p.z*.38);
        float glint=exp(-36.*pow(abs(p.y-1.68),2.))*sash*shade;
        c+=vec3(.16,.082,.033)*glint;
        c*=vec3(.69,.73,.80)+sun*vec3(.65,.44,.22);
        gl_FragColor=vec4(c,alpha);
      }`
  })]));
}

export function bench(parts,a,b,side,z){
  const count=Math.round((b-a)/.55),pitch=(b-a)/count;
  for(let i=0;i<count;i++){
    const x=a+(i+.5)*pitch;
    const pad=new RoundedBoxGeometry(pitch-.006,.145,.51,3,.058);
    const back=new RoundedBoxGeometry(pitch-.006,.56,.128,3,.05);
    pad.translate(x,1.613,side*(z-.28));
    back.rotateX(side*.09).translate(x,1.955,side*(z-.085));
    (parts.inSeat ||= []).push(pad,back);
  }
}

// Outside face only. Use the view vector to reflect the sunset above the sill.
export function exteriorGlass(){
  const material=new THREE.MeshBasicMaterial({toneMapped:false});
  material.onBeforeCompile=shader=>{
    shader.uniforms.travel=travel;
    shader.vertexShader='varying vec2 pane; varying vec3 sight;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      pane=uv;
      sight=(modelMatrix*vec4(position,1.)).xyz-cameraPosition;`);
    shader.fragmentShader='varying vec2 pane; varying vec3 sight; uniform float travel;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 viewRay=normalize(sight);
      float sky=smoothstep(-.06,.08,viewRay.y+.045*(pane.y-.5));
      float edge=1.-abs(viewRay.z);
      float sun=pow(max(0.,dot(viewRay,normalize(vec3(-.89,.13,-.45)))),20.);
      float post=1.-smoothstep(.025,.105,abs(fract(viewRay.x*3.+travel*.024)-.5));
      float divider=smoothstep(.007,.028,abs(pane.x-.5));
      float lamp=smoothstep(.80,.84,pane.y)*(1.-smoothstep(.88,.92,pane.y));
      vec3 reflection=mix(vec3(.034,.056,.071),vec3(.62,.37,.20),sky);
      reflection+=sun*vec3(1.,.46,.13);
      reflection*=1.-.32*post;
      vec3 cabin=vec3(.65,.285,.071)*(.4+.6*pane.y)+lamp*vec3(.5,.39,.27);
      outgoingLight=mix(cabin,reflection,.48+.48*edge)*(.27+.73*divider);
      #include <opaque_fragment>`);
  };
  return material;
}
