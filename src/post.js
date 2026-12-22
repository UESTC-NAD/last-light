import { THREE, U, fsMat, pass, rt } from './lib.js';

export class Post {
  constructor(r) {
    this.r = r; this.w = 0;
    this.u = {
      tScene: { value: null }, tDepth: { value: null }, tCloud: { value: null }, tRays: { value: null }, tBloom: { value: null }, tC: { value: null },
      uIVP: { value: new THREE.Matrix4() }, uPVP: { value: new THREE.Matrix4() }, uRes: { value: new THREE.Vector2() }, uSunS: { value: new THREE.Vector3() },
      uBlur: { value: 1 }, uExp: { value: 1 }, uFrame: { value: 0 }, uTexel: { value: new THREE.Vector2() }, uNF: { value: new THREE.Vector2() }, uFade: { value: 1 }, uFlash: { value: 0 }, uFrost: { value: 0 }, uDes: { value: 0 },
    };
    const D = `uniform sampler2D tScene,tDepth,tCloud,tRays,tBloom,tC; uniform mat4 uIVP,uPVP; uniform vec2 uRes,uTexel,uNF; uniform vec3 uSunS; uniform float uBlur,uExp,uFrame,uFade,uFlash,uFrost,uDes;
      vec3 wpos(vec2 uv,float z){ vec4 p=uIVP*vec4(vec3(uv,z)*2.-1.,1.); return p.xyz/p.w; }
      float lin(float z){ return uNF.x*uNF.y/(uNF.y-z*(uNF.y-uNF.x)); }\n`;
    const M = (f, light = true) => fsMat(D + f, this.u, { light });

    // ---- sea of clouds ----
    this.mCloud = M(`
    float gLod; float tN(vec2 u,float s){ return textureLod(uNoise,u*s,max(0.,gLod+log2(s*512.))).x; }
    float topH(vec2 p,int hi){
      float far=smoothstep(140.,2600.,length(vec2(p.x,max(-p.y-2925.,0.)*.8+max(p.y+2925.,0.)*.10))); 
      vec2 q=p+vec2(uTime*2.2,uTime*.8);
      float a=tN(q,.000105), b=tN(q+837.8,.00037), c=tN(q+538.4+uTime*.3,.0013);
      float h=(a*150.+(1.-abs(b)*2.2)*95.-60.)*far+(1.-abs(c)*2.)*mix(9.,34.,far);
      if(hi>0) h+=(1.-abs(tN(q+uTime*.17,.0052))*2.)*mix(5.,10.,far);
      return uCloud.y+h-14.;
    }
    void main(){
      float z=texture2D(tDepth,vUv).r; vec3 wp=wpos(vUv,z); vec3 rd=wp-uCam; float md=length(rd); rd/=md; if(z>=1.) md=26000.; 
      float tmax=uCloud.y+235., bot=uCloud.x; float t0=0.,t1=md;
      if(uCam.y>tmax){ if(rd.y>=-1e-4){ gl_FragColor=vec4(0.,0.,0.,1.); return; } t0=(tmax-uCam.y)/rd.y; }
      if(uCam.y<bot){ if(rd.y<=1e-4){ gl_FragColor=vec4(0.,0.,0.,1.); return; } t0=(bot-uCam.y)/rd.y; }
      if(rd.y<-1e-4) t1=min(t1,(bot-uCam.y)/rd.y); else if(rd.y>1e-4) t1=min(t1,(tmax-uCam.y)/rd.y);
      if(t1<=t0){ gl_FragColor=vec4(0.,0.,0.,1.); return; }
      float j=ign(gl_FragCoord.xy+5.588*mod(uFrame,8.)); float t=t0; vec3 col=vec3(0.); float T=1.; float mu=dot(rd,uSunDir);
      float ph=.32+.55*pow(max(mu,0.),3.)+1.7*pow(max(mu,0.),18.);
      vec3 ambT=skyL(vec3(0.,1.,0.),6.)*1.9, ambB=skyL(vec3(0.,.3,0.),6.); float fade=1.-uUnder*.93; float tav=0.,wv=0.;
      t+=j*2.;
      for(int i=0;i<72;i++){
        if(t>=t1||T<.02) break; vec3 p=uCam+rd*t; gLod=log2(t*2.4/uRes.y/max(abs(rd.y),.12)+.01); float tp=topH(p.xz,t<3500.?1:0); float g=tp-p.y; 
        float ms=1.2+t*.0045;
        if(g<0.){ t+=max(ms*(.7+.6*j),-g*.62/max(-rd.y+.55*length(rd.xz)*.35,.12)); continue; }
        float st=min(ms*(1.+.25*float(i)*.1),t1-t); 
        float ero=tN(p.xz+p.y*.8+uTime*.1,.021)*3.2+tN(p.zx+p.y*.9,.055)*1.4;
        float de=clamp((g+ero*(t<1400.?1.:.0))*.11,0.,1.)*smoothstep(bot,bot+16.,p.y); 
        if(de>.001){
          float s1=topH(p.xz+uSunDir.xz*26.,0)-(p.y+uSunDir.y*26.), s2=topH(p.xz+uSunDir.xz*95.,0)-(p.y+uSunDir.y*95.), s3=topH(p.xz+uSunDir.xz*300.,0)-(p.y+uSunDir.y*300.);
          float od=clamp(g,0.,40.)*.030+clamp(s1,0.,60.)*.018+clamp(s2,0.,90.)*.012+clamp(s3,0.,120.)*.006;
          float sh=exp(-od*1.7)*.82+exp(-od*.42)*.26; 
          vec3 li=uSunCol*sh*ph*.60*fade+mix(ambB*.55,ambT,exp(-g*.030))*.95;
          li*=mix(1.,.80,exp(-g*.35));
          float a=1.-exp(-de*st*.085); vec3 fp=applyFog(li,p); col+=T*a*fp; T*=1.-a; 
        }
        t+=st*(.85+.3*j);
      }
      if(t<t1&&T>.02&&rd.y<0.&&uCam.y>uCloud.y+20.){ vec3 p=uCam+rd*t; vec3 li=uSunCol*.34*ph*.6*fade+ambT*.7; col+=T*applyFog(li,p); T=0.; }
      gl_FragColor=vec4(col,T);
    }`);
    // ---- light shafts ----
    this.mMask = M(`void main(){ float z=texture2D(tDepth,vUv).r; vec4 cl=texture2D(tCloud,vUv); vec3 c=texture2D(tScene,vUv).rgb*cl.a; float o=step(1.,z)*cl.a; gl_FragColor=vec4(min(c,vec3(5.))*o,1.); }`);
    this.mRays = M(`void main(){ vec2 d=(uSunS.xy-vUv); float j=ign(gl_FragCoord.xy+5.588*mod(uFrame,8.)); vec3 s=vec3(0.); float w=1.; vec2 as=vec2(uRes.x/uRes.y,1.); 
      for(int i=0;i<28;i++){ float t=(float(i)+j)/28.; vec2 q=vUv+d*t*.92; float r=length((q-uSunS.xy)*as); s+=texture2D(tC,q).rgb*exp(-r*5.5)*(1.-t*.55); } gl_FragColor=vec4(s/28.*uSunS.z,1.); }`);
    // ---- composite + camera motion blur ----
    this.mComp = M(`
    vec4 cloudUp(vec2 uv,float z){ if(uUnder>.995) return vec4(0.,0.,0.,1.); vec2 hr=uRes*.5; vec2 f=uv*hr-.5; vec2 b=floor(f); f-=b; float lz=lin(z); vec4 s=vec4(0.); float w=0.;
      for(int j=0;j<2;j++)for(int i=0;i<2;i++){ vec2 o=(b+vec2(i,j)+.5)/hr; float q=lin(texture2D(tDepth,o).r); float k=(i==0?1.-f.x:f.x)*(j==0?1.-f.y:f.y)+.002; k/=.02+abs(q-lz)/(lz+1.); s+=texture2D(tCloud,o)*k; w+=k; } return s/w; }
    void main(){ float z=texture2D(tDepth,vUv).r; vec4 c0=texture2D(tScene,vUv); vec4 cl=cloudUp(vUv,z);
      vec3 col=c0.rgb;
      vec3 wp=wpos(vUv,z); vec4 pp=uPVP*vec4(wp,1.); vec2 v=(vUv-(pp.xy/pp.w*.5+.5))*uBlur; float vl=length(v*vec2(uRes.x/uRes.y,1.)); v*=min(1.,.020/max(vl,1e-5));
      if(c0.a>.5&&vl>.0008){ float j=ign(gl_FragCoord.xy+5.588*mod(uFrame,8.))-.5; vec3 s=vec3(0.); float w=0.; for(int i=0;i<9;i++){ vec2 q=vUv+v*((float(i)+.5+j)/9.-.5); vec4 k=texture2D(tScene,q); float m=step(.5,k.a)+1e-4; s+=min(k.rgb,vec3(40.))*m; w+=m; } col=s/w; }
      col=col*cl.a+cl.rgb; gl_FragColor=vec4(max(col,vec3(0.)),1.); }`);
    // ---- bloom ----
    this.mDown = M(`uniform float dummy; void main(){ vec2 t=uTexel; vec3 a=texture2D(tC,vUv).rgb*4.; a+=texture2D(tC,vUv+t).rgb+texture2D(tC,vUv-t).rgb+texture2D(tC,vUv+vec2(t.x,-t.y)).rgb+texture2D(tC,vUv+vec2(-t.x,t.y)).rgb; gl_FragColor=vec4(min(a/8.,vec3(60.)),1.); }`);
    this.mUp = M(`void main(){ vec2 t=uTexel; vec3 a=vec3(0.); for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++) a+=texture2D(tC,vUv+t*vec2(i,j)).rgb*float((2-abs(i))*(2-abs(j))); gl_FragColor=vec4(a/16.*.86,1.); }`);
    this.mUp.blending = THREE.CustomBlending; this.mUp.blendSrc = THREE.OneFactor; this.mUp.blendDst = THREE.OneFactor; this.mUp.transparent = true;
    // ---- final grade ----
    this.mFinal = M(`
    vec3 agx(vec3 v){ const mat3 A=mat3(.842479062253094,.0423282422610123,.0423756549057051,.0784335999999992,.878468636469772,.0784336,.0792237451477643,.0791661274605434,.879142973793104);
      v=A*v; v=clamp((log2(max(v,1e-10))+12.47393)/16.5,0.,1.); vec3 x2=v*v,x4=x2*x2; return 15.5*x4*x2-40.14*x4*v+31.96*x4-6.868*x2*v+.4298*x2+.1191*v-.00232; }
    vec3 agxE(vec3 v){ const mat3 B=mat3(1.19687900512017,-.0528968517574562,-.0529716355144438,-.0980208811401368,1.15190312990417,-.0980434501171241,-.0990297440797205,-.0989611768448433,1.15107367264116); return max(B*v,vec3(0.)); }
    void main(){ vec2 c=vUv-.5; float r2=dot(c,c); vec2 uv=vUv;
      float fr=0.; if(uFrost>.001){ vec4 n=texture2D(uNoise,vUv*vec2(uRes.x/uRes.y,1.)*1.3); fr=smoothstep(.75-uFrost*.5,1.05,length(c*vec2(1.25,1.4))*1.25+n.x*.25)*uFrost; uv+=texture2D(uNoise,vUv*vec2(uRes.x/uRes.y,1.)*.35).yz*.004*fr; }
      vec2 ca=c*r2*.0045; vec3 col=vec3(texture2D(tC,uv+ca).r,texture2D(tC,uv).g,texture2D(tC,uv-ca).b);
      vec3 bl=texture2D(tBloom,uv).rgb/5.; col=mix(col,bl,.075+.10*uUnder); col+=texture2D(tRays,uv).rgb*.62;
      col+=vec3(.75,.85,1.)*fr*(.16*(1.-uUnder)+.02);
      col*=uExp*(1.-r2*.62); 
      col=agx(col); 
      float l=dot(col,vec3(.2126,.7152,.0722)); col=pow(col,vec3(1.17)); col=mix(vec3(l),col,1.30-uDes);
      col=mix(col*mix(vec3(.93,.985,1.10),vec3(1.05,1.0,.94),smoothstep(.12,.75,l)),col,.25);
      col=agxE(col); col=clamp(col,0.,1.);
      col+=(hash1(gl_FragCoord.xy+mod(uFrame,61.)*17.3)-.5)*.022*(1.-l*.6); col=mix(col,vec3(.93,.95,1.),uFlash); gl_FragColor=vec4(col*uFade,1.); }`);
  }
  size(w, h) {
    if (w === this.w && h === this.h) return; this.w = w; this.h = h;
    for (const t of [this.scene, this.comp, this.cloud, this.q1, this.q2, ...(this.b || [])]) if (t) t.dispose();
    const dt = new THREE.DepthTexture(w, h, THREE.UnsignedIntType); dt.minFilter = dt.magFilter = THREE.NearestFilter;
    this.scene = rt(w, h, { samples: 4, depthBuffer: true, depthTexture: dt }); this.comp = rt(w, h);
    this.cloud = rt(w >> 1, h >> 1); this.q1 = rt(w >> 2, h >> 2); this.q2 = rt(w >> 2, h >> 2); this.b = [];
    let a = w, b = h; for (let i = 0; i < 6; i++) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); this.b.push(rt(a, b)); }
    this.u.uRes.value.set(w, h); this.first = true;
  }
  render(scene, cam) {
    const { r, u } = this; cam.updateMatrixWorld(); const vp = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    u.uIVP.value.copy(vp).invert(); if (this.first) { u.uPVP.value.copy(vp); this.first = false; } u.uNF.value.set(cam.near, cam.far); u.uFrame.value++;
    r.setRenderTarget(this.scene); r.setClearColor(0x000000, 1); r.clear(); r.render(scene, cam);
    u.tScene.value = this.scene.texture; u.tDepth.value = this.scene.depthTexture;
    if (U.uUnder.value < 0.995) pass(r, this.mCloud, this.cloud); u.tCloud.value = this.cloud.texture;
    pass(r, this.mComp, this.comp);
    const s = U.uSunDir.value.clone().multiplyScalar(1000).add(cam.position).project(cam), f = U.uSunDir.value.dot(cam.getWorldDirection(new THREE.Vector3()));
    const e = Math.max(0, 1 - Math.max(0, Math.max(Math.abs(s.x), Math.abs(s.y)) - 1) * 1.4) * (f > 0.1 ? 1 : 0) * (1 - U.uUnder.value);
    u.uSunS.value.set(s.x * .5 + .5, s.y * .5 + .5, e);
    if (e > 0) { pass(r, this.mMask, this.q1); u.tC.value = this.q1.texture; pass(r, this.mRays, this.q2); } else { r.setRenderTarget(this.q2); r.clear(); } u.tRays.value = this.q2.texture;
    let src = this.comp; for (const t of this.b) { u.tC.value = src.texture; u.uTexel.value.set(1 / src.width, 1 / src.height); pass(r, this.mDown, t); src = t; }
    r.autoClear = false; for (let i = this.b.length - 1; i > 0; i--) { u.tC.value = this.b[i].texture; u.uTexel.value.set(1 / this.b[i].width, 1 / this.b[i].height); pass(r, this.mUp, this.b[i - 1]); } r.autoClear = true;
    u.tBloom.value = this.b[0].texture; u.tC.value = this.comp.texture; pass(r, this.mFinal, null);
    u.uPVP.value.copy(vp);
  }
}
