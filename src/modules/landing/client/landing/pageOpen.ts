/**
 * The page opens when section 1 is truly there: every picture you can see in it is decoded and its fonts are in.
 * This runs as an inline script, straight after section 1 in the page, because waiting for React to start would
 * hold the curtain for seconds longer on a slow phone. Ten seconds is the most it ever waits.
 *
 * Until then, and until she has fallen through, the page is held still (`data-page-held`, see Curtain.module.css) and at its
 * top, or whoever scrolls while waiting would come out somewhere in the middle of the story. The top is set again on opening,
 * because after a reload the browser puts back part of the old place in between, and it goes on trying until everything
 * is loaded (`remember`).
 *
 * The ring does not show the real progress: that comes in jumps, one for each picture. It travels at one steady speed,
 * easing off only if loading takes long, and when all is there it carries on from its own speed and glides shut. Its
 * whole way is handed to the browser at once as rotations, so a page that is busy starting up cannot make it stutter.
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
function free(){delete root.dataset.pageHeld}
function open(){if(root.dataset.pageOpen)return;root.dataset.pageOpen='1';window.__opening=false;top();setTimeout(free,1400);window.dispatchEvent(new Event('undone:open'))}
var run,closing=false;
function way(t){return t<2600?0.55*t/2600:0.94-0.39*Math.exp((2600-t)/1844)}
function turn(at,ms){
var steps=[];for(var i=0;i<=60;i++)steps.push(at(i/60*ms));
[[0,1],[0,0.5],[0.5,1]].forEach(function(part,n){
var el=document.querySelector('[data-ring="'+n+'"]');
if(el&&el.animate)run=el.animate(steps.map(function(p){return{transform:'rotate('+360*(Math.min(part[1],Math.max(part[0],p))-part[0])+'deg)'}}),{duration:ms,fill:'forwards'})
})}
function close(){
if(closing)return;closing=true;
var t=run&&run.currentTime||0,from=way(t),left=1-from,ms=450+750*left,speed=Math.min(3,(way(t+1)-from)*ms/left);
turn(function(t){var x=t/ms;return from+left*(speed*(x*x*x-2*x*x+x)+3*x*x-2*x*x*x)},ms);
setTimeout(open,ms);
}
turn(way,10000);
setTimeout(close,8800);
function look(){
var hero=document.getElementById('hero');
if(!hero||!hero.offsetHeight)return setTimeout(look,40);
var wait=[document.fonts.ready];
hero.querySelectorAll('*').forEach(function(el){
if(el.closest('[data-curtain]'))return;
var r=el.getBoundingClientRect();
if(!r.width||r.bottom<0||r.top>innerHeight||r.right<0||r.left>innerWidth)return;
if(el.tagName==='IMG')return wait.push(el.decode().catch(function(){}));
var url=/url\\("([^"]+)"\\)/.exec(getComputedStyle(el).backgroundImage);
if(url){var picture=new Image();picture.src=url[1];wait.push(picture.decode().catch(function(){}))}
});
Promise.all(wait).then(close);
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
