// Model-space metres. The ladle pivots at the wrist, the other two
// assemblies mount flush to a counter panel at z=0, facing +Z.
import * as T from 'three';
import { model } from './build-post.mjs';

const {PI}=Math;
const turn=(section,n=36)=>new T.LatheGeometry(section.map(([r,h])=>new T.Vector2(r,h)),n);
const bolt=new T.CylinderGeometry(.023,.026,.021,6);

async function ladle(){
  const {group,save}=model();
  const cup=group('ServingCup');
  // A hollow shell with a foot, a rolled lip and an inner lining.
  cup.shape('copper',turn([[0,-.49],[.19,-.49],[.26,-.45],[.37,-.36],
    [.455,-.24],[.48,-.17],[.492,.022],[.48,.04],[.45,.04],[.435,-.16],
    [.37,-.265],[.25,-.37],[.14,-.405],[0,-.405]]),0,0,0);
  cup.shape('brass',turn([[.47,-.015],[.524,-.015],[.54,.004],[.54,.038],
    [.506,.061],[.455,.061],[.442,.039],[.455,-.015]]),0,0,0);
  cup.shape('enamel',turn([[.478,-.173],[.497,-.158],[.507,-.034],[.49,-.018]]),0,0,0);
  for(const [r,y] of [[.49,-.17],[.50,-.025],[.18,-.49]]){
    cup.band('brass',r,.018,0,y,0,PI/2);
  }
  for(let i=0;i<12;i++){
    const a=i*PI/6,s=Math.sin(a),c=Math.cos(a);
    cup.shape('brass',bolt,s*.505,-.093,c*.505,PI/2,a);
    // Fluted ribs follow the curvature below the enamel girdle.
    const rib=new T.SphereGeometry(1,6,4).scale(.029,.211,.036);
    cup.shape('brass',rib,s*.352,-.333,c*.352,.735,a);
  }
  cup.pin('brass',.166,.28,0,-.075,-.583,PI/2);
  cup.pin('enamel',.139,.18,0,-.075,-.747,PI/2);
  cup.band('brass',.14,.025,0,-.075,-.831);
  cup.finish();
  await save('ration_ladle');
}

async function gauge(){
  const {group,save}=model();
  const g=group('Bezel');
  // The glass face and the moving hand are fitted in-game.
  g.shape('iron',turn([[.32,0],[.426,0],[.44,.03],[.44,.06],[.395,.1],
    [.393,.14],[.34,.14],[.32,0]],48),0,0,0,PI/2);
  g.shape('brass',turn([[.374,.088],[.397,.103],[.41,.148],[.4,.173],
    [.372,.191],[.348,.178],[.34,.158],[.34,.124]],48),0,0,0,PI/2);
  g.band('brass',.432,.013,0,0,.053);
  g.pin('brass',.052,.032,0,0,.199,PI/2);
  for(let i=0;i<8;i++){
    const a=PI*(i+.5)/4;
    g.shape('iron',bolt,.375*Math.cos(a),.375*Math.sin(a),.189,PI/2);
  }
  g.finish();
  await save('pressure_dial');
}

async function register(){
  const {group,save}=model();
  const v=group('Louvres');
  v.box('iron',.692,.53,.028,0,-.134,.02);
  for(let i=0;i<5;i++){
    const y=-.324+i*.094;
    v.box('iron',.624,.064,.086,0,y,.071,.46);
    v.box('brass',.594,.014,.019,0,y-.046,.099);
  }
  for(const s of [-1,1]){
    v.box('brass',.039,.546,.068,s*.339,-.134,.055);
    v.box('brass',.69,.036,.068,0,-.134+s*.256,.055);
    for(const e of [-1,1])v.shape('iron',bolt,s*.339,-.134+e*.241,.096,PI/2);
  }
  v.finish();
  await save('air_register');
}
await ladle();
await gauge();
await register();
