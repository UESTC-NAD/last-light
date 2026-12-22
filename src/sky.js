import { THREE, U, mat, fsMat, pass, rt } from './lib.js';

export class Sky {
  constructor(r, scene) {
    this.r = r;
    const o = { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, wrapS: THREE.RepeatWrapping };
    this.day = rt(1024, 512); this.out = rt(1024, 512, o); this.last = -1;
    pass(r, fsMat(`
    const float Re=6360e3, Ra=6440e3; const vec3 bR=vec3(5.8e-6,13.5e-6,33.1e-6), bO=vec3(.65e-6,1.881e-6,.085e-6); const float bM=9e-6;
    float hit(vec3 o,vec3 d,float R){ float b=dot(o,d),c=dot(o,o)-R*R,q=b*b-c; return q<0.?-1.:-b+sqrt(q); }
    vec3 dens(float h){ return vec3(exp(-h/8000.),exp(-h/1200.),max(0.,1.-abs(h-25000.)/15000.)); }
    float fb(vec2 p){ float s=0.,a=.5; for(int i=0;i<5;i++){ s+=a*texture2D(uNoise,p).x; p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.55; } return s; }
    void main(){
      float az=(vUv.x-.5)*2.*PI, th=(1.-vUv.y)*PI; vec3 d=vec3(sin(th)*sin(az),cos(th),-sin(th)*cos(az));
      float below=smoothstep(0.,-.12,d.y); vec3 dd=normalize(vec3(d.x,max(d.y,.004),d.z)); vec3 L=normalize(uSunDir-vec3(0.,.055,0.));
      vec3 o=vec3(0.,Re+3200.,0.); float tm=hit(o,dd,Ra),dt=tm/40.; vec3 od=vec3(0.),sR=vec3(0.),sM=vec3(0.);
      for(int i=0;i<40;i++){ vec3 p=o+dd*(float(i)+.5)*dt; vec3 de=dens(length(p)-Re)*dt; od+=de; float tl=hit(p,L,Ra)/10.; vec3 ol=vec3(0.);
        for(int j=0;j<10;j++) ol+=dens(max(length(p+L*(float(j)+.5)*tl)-Re,0.))*tl;
        vec3 t=exp(-(bR*(od.x+ol.x)+bM*1.1*(od.y+ol.y)+bO*(od.z+ol.z))); sR+=t*de.x; sM+=t*de.y; }
      float mu=dot(dd,L); float pR=3./(16.*PI)*(1.+mu*mu); float g=.77; float pM=3./(8.*PI)*((1.-g*g)*(1.+mu*mu))/((2.+g*g)*pow(1.+g*g-2.*g*mu,1.5));
      vec3 c=(sR*bR*pR+sM*bM*pM)*mix(vec3(19.,18.,19.5),vec3(22.,16.2,19.),exp(-max(dd.y,0.)*7.));
      c+=vec3(.010,.016,.034)*(1.-exp(-3.*max(dd.y,0.)));              // multiple scattering lift
      // high cirrus, lit from below
      if(dd.y>.02){ vec2 q=dd.xz/(dd.y+.13); vec2 w=vec2(q.x*.8+q.y*.35,q.y-q.x*.3); float n=fb(w*vec2(.055,.16)+.13)+fb(w*vec2(.21,.42)+.7)*.42;
        float cl=smoothstep(.06,.62,n+.10)*smoothstep(.02,.14,dd.y)*(1.-smoothstep(.55,.95,dd.y)*.6);
        vec3 cc=mix(vec3(.42,.19,.19),vec3(1.9,.86,.38),pow(max(mu,0.),3.)); cc+=vec3(2.6,1.4,.6)*pow(max(mu,0.),24.); c=mix(c,cc*.62,cl*.62); }
      c=mix(c,c*.55+vec3(.02,.025,.04),below);
      gl_FragColor=vec4(min(c,vec3(9.)),1.);
    }`), this.day);
    this.mix = fsMat(`uniform sampler2D uDay; void main(){
      float th=(1.-vUv.y)*PI,az=(vUv.x-.5)*2.*PI; vec3 d=vec3(sin(th)*sin(az),cos(th),-sin(th)*cos(az)); 
      vec3 day=texture2D(uDay,vUv).rgb; float n=texture2D(uNoise,d.xz/(abs(d.y)+.25)*.06).x+texture2D(uNoise,d.xz/(abs(d.y)+.25)*.19).x*.5;
      float gl=pow(max(dot(normalize(vec3(d.x,0.,d.z)),normalize(vec3(uSunDir.x,0.,uSunDir.z))),0.),3.);
      vec3 ni=mix(vec3(.062,.082,.122),vec3(.030,.043,.070),smoothstep(0.,.6,d.y))*(1.+n*.38); ni+=vec3(.055,.030,.028)*gl*exp(-abs(d.y)*6.); ni=mix(ni,ni*.45,smoothstep(0.,-.3,d.y));
      gl_FragColor=vec4(mix(day,ni,uUnder),1.); }`, { uDay: { value: this.day.texture } });
    U.uSky.value = this.out.texture;
    this.update(true);
    // dome
    const m = mat({
      vert: `varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position*20000.,1.); gl_Position=p.xyww; }`,
      frag: `varying vec3 vD; void main(){ vec3 d=normalize(vD); vec3 c=skyL(d,0.); float mu=dot(d,uSunDir); float day=1.-uUnder;
        float disc=smoothstep(.99990,.99996,mu); c+=day*(uSunCol*vec3(1.,.92,.75)*disc*26.+uSunCol*(pow(max(mu,0.),900.)*.55+pow(max(mu,0.),70.)*.10));
        gl_FragColor=vec4(c,1.); }`, side: THREE.BackSide, depthWrite: false, depthFunc: THREE.LessEqualDepth,
    });
    const s = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), m); s.frustumCulled = false; s.renderOrder = 100; scene.add(s);
  }
  update(force) {
    const u = U.uUnder.value; if (!force && Math.abs(u - this.last) < 0.004 && !(u !== this.last && (u === 0 || u === 1))) return;
    this.last = u; pass(this.r, this.mix, this.out);
  }
}
