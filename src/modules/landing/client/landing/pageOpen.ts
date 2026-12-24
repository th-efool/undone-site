/**
 * The page opens when section 1 is truly there: every picture you can see in it is decoded and its fonts are in.
 * This runs as an inline script, right behind the curtain at the start of section 1, because waiting for React to start would
 * hold the curtain for seconds longer on a slow phone. Eight and a half seconds is the most it ever waits before the way down begins.
 *
 * Until then, and until you have fallen all the way through, the page is held still (`data-page-held`, see Curtain.module.css)
 * and at its top, or whoever scrolls while waiting would come out somewhere in the middle of the story. The top is set again on
 * opening, because after a reload the browser puts back part of the old place in between, and it goes on trying until
 * everything is loaded (`remember`).
 *
 * The fall is one number, `z`: how deep you are, as the logarithm of how much you have zoomed in. Every picture hangs at its
 * own depth inside the black circle of the one before, so its size follows from `z` alone. Three moves share it, each taking
 * over at the speed of the last: `lean` (towards her eye, while nothing is ready), `sink` (on down to the eclipse, when the
 * deeper pictures are there but the page is not) and `dive` (all the way out, into the page). Each is handed to the browser
 * whole, so a page that is busy starting up cannot make it stutter.
 */
export const OPENING = `(function(){
var root=document.documentElement;
if(root.dataset.pageOpen||window.__opening)return;
window.__opening=true;
root.dataset.pageHeld='1';
function top(){if(!location.hash)scrollTo(0,0)}
history.scrollRestoration='manual';
function remember(){setTimeout(function(){history.scrollRestoration='auto'},1000)}
if(document.readyState==='complete')remember();else addEventListener('load',remember,{once:true});
top();
function free(){delete root.dataset.pageHeld;try{localStorage.setItem('undone_fell','1')}catch(e){}}
function open(){if(root.dataset.pageOpen)return;root.dataset.pageOpen='1';window.__opening=false;top();window.dispatchEvent(new Event('undone:open'))}

var curtain=document.querySelector('[data-curtain]'),calm=!curtain||!curtain.animate||matchMedia('(prefers-reduced-motion: reduce)').matches;
/* When the page is already on this device, there is no fall: it is simply there. That is known only once her picture is in, so
   somebody who has been here before gets 0.9 s in which she keeps out of the way. */
var seen=false,moved=document.readyState==='complete';try{seen=!calm&&!!localStorage.getItem('undone_fell')}catch(e){}
function kept(){var e=performance.getEntriesByName(curtain.querySelector('img').currentSrc).pop();return !!e&&(e.transferSize<e.encodedBodySize||moved&&e.responseEnd<born)}
var born=performance.now(),began=born,path=function(){return 0},closing=false,deep=false,parts={},D=[];
if(!calm){
curtain.querySelectorAll('[data-part]').forEach(function(el){parts[el.dataset.part]=el});
var W=curtain.offsetWidth,H=curtain.offsetHeight,S=Math.ceil(Math.hypot(W,H));
/* Laid out at half its size and drawn at double: a quarter of the memory, and the pictures have no more detail than that. */
curtain.style.setProperty('--s',S/2+'px');
/* Her picture covers the screen: where its eye is, and how wide the iris is there. */
var f=W>H*1.1?{w:1536,h:864,x:718,y:318,d:186,px:.45,py:.05}:{w:864,h:1536,x:339,y:601,d:162,px:.3,py:.15};
var fit=Math.max(W/f.w,H/f.h),EX=(W-f.w*fit)*f.px+f.x*fit,EY=(H-f.h*fit)*f.py+f.y*fit,iris=f.d*fit;
/* How much of each picture its black circle takes up: her pupil, the window of the helmet, the eclipse. */
var hole=[0,.41,.224,.284];
D=[0,Math.log(S/iris)];
for(var k=1;k<4;k++)D.push(D[k]-Math.log(hole[k]));
D[4]+=.06;
}
function clamp(x){return Math.min(1,Math.max(0,x))}
function pose(part,z){
/* The eye travels from where it was painted to the middle. */
var far=Math.exp(-D[1]),near=Math.max(0,(Math.exp(-z)-far)/(1-far)),x=W/2+(EX-W/2)*near,y=H/2+(EY-H/2)*near;
if(part==='sky')return{opacity:z<D[3]?1:0};
if(part==='dark')return{opacity:1-clamp((z-D[3])/.35)};
if(part==='0'){var s=Math.exp(z);return{opacity:z<D[1]?1:0,transform:'translate('+(x-s*EX)+'px,'+(y-s*EY)+'px) scale('+s+')'}}
var n=+part,there=n===1?clamp((z/D[1]-.12)/.3):clamp((z-D[n-1]+1)/.9);
return{opacity:n<3&&z>=D[n+1]?0:there,transform:'translate('+(x-S/4)+'px,'+(y-S/4)+'px) rotate('+(z-D[n])*-9+'deg) scale('+2*Math.exp(z-D[n])+')'};
}
function move(next,ms){
path=next;began=performance.now();
for(var part in parts){
var steps=[];for(var i=0;i<=100;i++)steps.push(pose(part,next(ms*i/100)));
parts[part].animate(steps,{duration:ms,fill:'forwards'});
}}
function now(){var t=performance.now()-began;return{z:path(t),v:path(t+1)-path(t)}}
/* Settles on a depth without ever stopping short. */
function settle(to,pace,ms){var a=now(),A=a.z-to,B=a.v+A/pace;move(function(t){return to+(A+B*t)*Math.exp(-t/pace)},ms)}
function sink(){if(!closing&&!calm)settle(D[3]-.1,1500,10000)}
function close(){
if(closing)return;closing=true;
if(calm){open();return setTimeout(free,400)}
/* Four seconds from her face to the page, and less from further down. Without the deeper pictures it ends in the dark of her eye. */
var end=deep?D[4]:D[2],a=now(),left=end-a.z,ms=Math.min(4000,Math.max(1600,4000*left/(D[4]-D[1]*.3))),speed=Math.min(3,a.v*ms/left);
function z(t){var x=t/ms;return x>=1?end:a.z+left*(speed*(x*x*x-2*x*x+x)+3*x*x-2*x*x*x+1.2*(x*x*x-x*x))}
move(z,ms);
var at=0;while(at<ms&&z(at)<(deep?D[3]:D[2]-.5))at+=16;
if(!deep)curtain.animate([{opacity:1},{opacity:0}],{delay:at,duration:ms-at,fill:'forwards'});
setTimeout(open,at);setTimeout(free,ms);
}
function skip(){
if(closing)return;closing=true;open();
if(performance.now()-born<900){curtain.style.display='none';return free()}
curtain.animate([{opacity:1},{opacity:0}],{duration:300,fill:'forwards'});setTimeout(free,300);
}
function after(ms,then){setTimeout(then,Math.max(0,born+ms-performance.now()))}
function lean(){if(!closing&&!deep)settle(D[1]*.3,1100,10000)}
if(seen){parts[0].animate([{opacity:0},{opacity:0}],{duration:900,fill:'forwards'});setTimeout(lean,900)}else if(!calm)lean();
var under=calm?Promise.resolve():Promise.all([].map.call(curtain.querySelectorAll('[data-deep]'),function(img){return img.decode()})).then(function(){deep=true;after(900,sink)}).catch(function(){});
setTimeout(close,8500);
function look(){
var hero=document.getElementById('hero');
/* All of section 1 has arrived once something comes after it. */
if(!hero||!hero.offsetHeight||!hero.nextElementSibling&&document.readyState==='loading')return setTimeout(look,40);
var wait=[document.fonts.ready];
hero.querySelectorAll('*').forEach(function(el){
if(el.closest('[data-curtain]'))return;
var r=el.getBoundingClientRect();
if(!r.width||r.bottom<0||r.top>innerHeight||r.right<0||r.left>innerWidth)return;
if(el.tagName==='IMG')return wait.push(el.decode().catch(function(){}));
var url=/url\\("([^"]+)"\\)/.exec(getComputedStyle(el).backgroundImage);
if(url){var picture=new Image();picture.src=url[1];wait.push(picture.decode().catch(function(){}))}
});
/* The way down is worth up to three seconds more. */
Promise.all(wait).then(function(){if(seen&&kept())return skip();return Promise.race([under,new Promise(function(then){setTimeout(then,3000)})]).then(function(){calm?close():after(600,close)})});
}
look();
})()`;

/** Runs `then` once the page is open, or at once if it already is. Returns its undo. */
export function whenOpen(then: () => void): () => void {
  if (document.documentElement.dataset.pageOpen) {
    then();
    return () => {};
  }
  window.addEventListener('undone:open', then, { once: true });
  return () => window.removeEventListener('undone:open', then);
}
